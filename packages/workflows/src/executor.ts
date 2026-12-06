// The step-list executor (ARCHITECTURE §10.1, §10.3, §10.14; docs/plan.md §1.2, §1.86). It walks
// one process of a client agent's pinned bundle against a StepRunner, so the same code runs inside
// Cloudflare's RunWorkflow and in unit tests. Everything with a side effect (step_run rows, agent
// calls, inbox items, notifications) happens inside a named `runner.do`, so a replayed run repeats
// nothing.
//
// It runs a v5 workflow on its engine steps (`./step-model` loads them, `executeLoaded` runs them).
//
// Durable names: a step's name is its id, or `${forEachName}:${index}:${childId}` inside a loop
// (so nested loops chain). Suffixes after `:` that are not an index (`:check`, `:wait`, `:done`,
// `:approval:<n>:…`, `:confer:<n>`, `:notify:<n>`, `:help`) can't collide with them because step
// ids never contain `:`.

import {
  type AnomalySignal,
  type Approval,
  answerFields,
  automationSkillRef,
  CONTINUED_ON_DRAFT,
  type ConverseLine,
  collectRefs,
  DEFAULT_APPROVAL,
  type DeliveredKind,
  type Duration,
  evaluateRules,
  // v0.26 (§10.26, build stage 3)
  FLOW_FIX_NODE_TYPE,
  FLOW_FIX_TEST_ROUND,
  FLOW_FIX_TEST_ROUNDS,
  FLOW_FIXES_PER_RUN,
  type FlowFixTested,
  // Collect reports (owner, 2026-11-24): each link is a "Request info" step.
  FORMS_REQUEST_SKILL,
  flowFixTestEventType,
  // Hand off and wait (2026-12-01)
  handoffReplyEventType,
  isoToday,
  isPlainObject,
  LEAD_ASSIGNEE,
  lookupSkill,
  // v0.13 W2-I
  OVERSIGHT_DEFAULT_MAX_PER_RUN,
  OVERSIGHT_MAX_PER_STEP,
  OWNER_ASK_DEADLINE,
  // v0.25 (§10.26, build stage 4)
  OWNER_CALL_NODE_TYPE,
  OWNER_CALL_ROUND,
  OWNER_CALL_ROUNDS,
  OWNER_CALLS_PER_LOOP,
  OWNER_CHANGES_PER_RUN,
  OWNER_MOVES_PER_RUN,
  OWNER_UNWATCHED_FAILED,
  type OwnerCallOutcome,
  type OwnerCallRecord,
  // Wave 6
  type OwnerCheckAttempt,
  type OwnerCheckEntry,
  type OwnerCheckReason,
  // R6
  type OwnerWatchedStep,
  ownerAllowedActions,
  ownerCallAnswer,
  ownerCallEventType,
  ownerStepApproval,
  ownerWatches,
  parseDuration,
  personAnswer,
  processes,
  type Rules,
  type RunContext,
  renderSummary,
  renderTemplate,
  renderText,
  resolvePath,
  resolveTemplate,
  reviewsFailures,
  runErrorKey,
  shortRunId,
  singleRef,
  stepPathOf,
  steps,
  TIMELINE_WORDS,
  type TimelineWords,
  // v0.13 M32
} from "@countersign/core";
import {
  type AutomationResolver,
  ExpandError,
  expandProcesses,
  type ProcessExpansions,
} from "./expand";
// R6: the owner's watch over the v0.13 loop (one loop, one port).
import {
  type AfterSuccess,
  type OwnerWatch,
  ownerAfterSuccess,
  ownerErrorKey,
  ownerReviewsFailureOf,
  ownerStepInput,
} from "./oversight";
import {
  type AgentPort,
  type ChoicePort,
  type CollectPort,
  // v0.13 W2-I
  type ConclusionPort,
  type ConclusionVerdict,
  type ConferPort,
  type ContinueOnDraft,
  type ConversationPort,
  type ConversationRequest,
  type ConversationResult,
  conversationEventType,
  type FlowFixPort,
  type HandoffPort,
  type HandoffReply,
  type HoursAnswer,
  type HoursPort,
  type InboxPort,
  InboxResolution,
  type MatchNote,
  type MatchPort,
  type MatchResult,
  NeedsHelp,
  type NotifyPort,
  type OversightPort,
  type OversightVerdict,
  type OwnerCallPort,
  // Wave 6
  type OwnerCheckLog,
  type OwnerExchange,
  type PendingApproval,
  type ResolvedAction,
  type RunInfo,
  type StepCatalog,
  type StepLog,
  type StepOutcome,
  type StepRunUpdate,
  type StepWait,
} from "./ports";
import {
  type ActionStep,
  askView,
  clientLabel,
  gateApproval,
  type LoadedProcess,
  type NotifyStep,
  type PersonStep,
  ProcessLoadError,
  personView,
  type SkillStep,
  stepStateLabel,
  storedKind,
  toolOf,
  workView,
} from "./process";
import { inboxEventType, isWaitTimeout, type StepConfig, type StepRunner } from "./runner";
// The step model (docs/step-model-plan.md): a v5 workflow's steps on today's engines.
import {
  carryStepModel,
  catalogKindOf,
  incomingTranslation,
  type LoadedStepModel,
  loadStepModel,
  loopRequest,
  MATCH_SKILL,
  STEP_MODEL_WRITE_ACTIONS,
  type StepLoop,
  type StepModelRun,
  translates,
  WRITTEN_SKILL,
  writtenInStep,
} from "./step-model";

export interface ExecutorContext {
  run: RunInfo;
  agent: AgentPort;
  inbox: InboxPort;
  notify: NotifyPort;
  log: StepLog;
  /** Skill and tool definitions for summary templates; without them summaries fall back. */
  catalog?: StepCatalog;
  /** Retries and timeout for skill and action steps. */
  stepConfig?: StepConfig;
  /** How long a write waits for approval when its step names no timeout. */
  approvalTimeout?: Duration;
  // v0.12 W1-E: retry from the failed step (ARCHITECTURE §10.10; docs/plan.md §1.40).
  /** A retry: the top-level steps before `from` are not run again, their outputs reused. */
  resume?: RunResume;
  // v0.12 W2-B: automations (ARCHITECTURE §10.7; docs/plan.md §1.45).
  /** The automation versions the workflow's process steps pin, loaded in the run's load step. */
  automations?: AutomationResolver;
  // v0.13 W2-I: run oversight (ARCHITECTURE §10.11; docs/plan.md §1.54).
  /** The run's own agent reviewing failed steps; absent: no step is reviewed, as before. */
  oversight?: ExecutorOversight;
  /** Supervisor audit (2026-12-06): the run's conclusion as it ends; absent: none. */
  conclusion?: ConclusionPort;
  // Wave 6 (docs/plan.md §1.86 "Run audit (wave 6)")
  /** Where the owner's check on each attempt at a native v4 step is kept; absent: nowhere. */
  ownerChecks?: OwnerCheckLog;
  // R3: the process model (ARCHITECTURE §10.14; docs/plan.md §1.86, §9).
  /** Stored business hours and away dates; absent: the default week in `run.timeZone`. */
  hours?: HoursPort;
  /** Conversation steps; absent: a conversation step fails the run. */
  conversation?: ConversationPort;
  /** Collect reports: checks on what owners send; absent: a report that came in fails the run. */
  collect?: CollectPort;
  /** AI reviewers for confer checks; absent: an AI reviewer's verdict is `no_answer`. */
  confer?: ConferPort;
  // M61 (ARCHITECTURE v0.17 §10.14; docs/plan.md §1.99)
  /**
   * The agent choosing an `if`'s path or judging a repeat's pass; absent: it is unsure (the if
   * takes its `ifUnsure`) or gives no answer (the repeat ends at its limit).
   */
  choice?: ChoicePort;
  // Hand off (owner, 2026-11-11; docs/plan.md §1.96)
  /** Hand-off steps start other agents' runs through it; absent, a live hand-off step fails. */
  handoff?: HandoffPort;
  /**
   * Setup-plan §4.1: who fills each seat the process names, as the run started (`run.config`).
   * Absent: seats fall back as an empty seat does (the default approver, else the client admin).
   */
  seats?: processes.Seats;
  /**
   * A run a hand-off step started: it starts at the top-level step `at` (the steps before it are
   * skipped: no rows, no outputs) and that step's input is `input`, as handed over.
   */
  start?: { at: string; input: unknown };
  /** A test of some of the steps: see `RunRange`. */
  range?: RunRange;
  // The step model (docs/step-model-plan.md §7)
  /** Match steps (stream D's engine); absent: a Match step fails, nothing matched or saved. */
  match?: MatchPort;
  /**
   * The step model (stream F): the step skill the run's agent version pins for a step written in
   * the step (`custom:step-<agent>-<step>@N` in its `definition.skills`), by step id; undefined:
   * none pinned, and the step fails. Read from the pinned version, so a replay resolves the same.
   */
  stepSkill?: (stepId: string) => string | undefined;
  // v0.26 (§10.26, build stage 3)
  /**
   * Drafting a fix to the flow when the owner decides `fix_flow`; absent (a draft's own test
   * run, a run already going on on a draft): `fix_flow` is never offered.
   */
  flowFix?: FlowFixPort;
  // v0.25 (§10.26, build stage 4)
  /**
   * Starting another of the client's processes when the owner decides `call`, and reading how
   * that run stands; absent: `call` is never offered.
   */
  ownerCall?: OwnerCallPort;
}

/**
 * A test of some of a process's top-level steps (owner, 2026-11-22: "select one step or
 * multiple… it then runs through the steps and we see the output of each step… until the last
 * step selected"; docs/plan.md §1.185). Small JSON, kept on the run's row with its trigger.
 */
// DECISION: top-level steps only, as a retry's `resume` and a hand-off's `start` are: a decision
// or a loop is tested whole. Unlike a retry, a step before `from` with nothing given is not run
// (the point is to run only what was picked), so a later step that reads it fails saying so.
export interface RunRange {
  /** The first top-level step run; the ones before it are not run. Absent: from the top. */
  from?: string;
  /** The last top-level step run: the run ends after it, succeeded. Absent: to the end. */
  to?: string;
  /** What steps before `from` are taken to have produced, by step id, for later steps to read. */
  given?: Record<string, unknown>;
}

/** What a retry starts from. Small JSON: apps/api loads it in a durable step. */
export interface RunResume {
  /** The top-level step the retry runs from (the failed one, or the fork or loop it was in). */
  from: string;
  /** The run retried, as people see it (`R-1a2b3c`), for the reused steps' summaries. */
  of: string;
  /**
   * Top-level step id → its row in the run retried (succeeded or skipped, or wave 5: failed and
   * carried on past with `onError: continue`), output as stored. `record`: how it ended, rebuilt
   * from the run retried's rows and items (core's `reusedStepOf`), for a later `if` to route on
   * as the run retried did; absent, its outcome word is read from the row alone.
   */
  reused: Record<
    string,
    {
      status: "succeeded" | "skipped" | "failed";
      output: unknown;
      /** What later steps read as its output (absent: `processes.scopeOutputOfRow`). */
      stepOutput?: unknown;
      record?: processes.StepRecord;
    }
  >;
  /**
   * §10.26 (v0.26): words for the first step that runs again (`at`: the step at `from`, or the
   * step inside it that failed), handed to it beside its input as `help`, as a skill's re-run
   * after the lead's answer is (`needsHelp`): data, never instructions (invariant 9).
   */
  help?: { at: string; words: string };
}

export type RunEndStatus = "succeeded" | "failed" | "cancelled";

export interface RunResult {
  status: RunEndStatus;
  /** Why the run ended before its last step, e.g. `rejected`, `timeout`, `stop`, an error. */
  reason?: string;
  /** The durable name of the step that ended it. */
  nodeId?: string;
  /** A failure's `error.key`: `<tool id or step kind>:<code>` of the step that failed (W1-E). */
  errorKey?: string;
  // v0.13 W2-I
  /** A failure the run's agent reviewed: its last decision's note (operator side only). */
  diagnosis?: string;
  /** Supervisor audit (2026-12-06): the run's conclusion, when one was made. */
  conclusion?: ConclusionVerdict;
  // The step model (docs/step-model-plan.md §9)
  /**
   * What the End that ended the run passed on (its `pass_on` output), evaluated over the run: what
   * other agents' hand-off triggers receive (`run.succeeded`). Absent: nothing passed on.
   */
  passedOn?: { output: unknown; sources: string[] };
  /**
   * v0.26 (§10.26, build stage 3): the run ended (cancelled, `continued_on_draft`) to go on on a
   * draft fix that passed its checks and its test run: apps/api starts the continuation.
   */
  continueOn?: ContinueOnDraft;
  /** A stop step's name, for the reason a run it failed gives (`stop` alone said nothing). */
  stoppedAt?: string;
}

// v0.13 W2-I: run oversight (ARCHITECTURE §10.11; docs/plan.md §1.54). R6: the owner, whose
// `settings` are the agent's `definition.oversight` (absent: `off`, a step may still say `always`)
// and whose `watch` (v4 processes) adds the cheap watch's signals.
export interface ExecutorOversight extends OwnerWatch {
  port: OversightPort;
}

/** How one attempt at a skill or action step ended. */
interface Attempt {
  stepRunId: string;
  outcome: StepOutcome;
  rejected: boolean;
  // R3
  /** Nobody answered its approval and `ifNoAnswer` is `skip`: skipped whatever `onReject` says. */
  skipped?: boolean;
  /** It proposed a write (an approval was asked, or a test run's write was recorded unmade). */
  proposed?: boolean;
  // Wave 5
  /** Nobody answered its approval (`ifNoAnswer` `stop` or `skip`): not a person's no. */
  unanswered?: boolean;
  /** Each approval decided, in order: what a later step reads as `steps.<id>.approval`. */
  approvals?: ApprovalRecord[];
}

/** Wave 5: one approval as `steps.<id>.approval` reads it. */
type ApprovalRecord = NonNullable<processes.StepRecord["approval"]>;

/** Wave 5: why a work step didn't run on (`work`'s `ran: false`), as its outcome says it. */
type NotRun = "rejected" | "no_answer" | "skipped";

/** Wave 5: what one approval's asking came to, as a later step reads it. */
function approvalRecord(decided: Decided): ApprovalRecord | null {
  const { resolution } = decided;
  if (decided.proceeded || decided.skip || decided.unanswered) return { outcome: "no_answer" };
  // P-6: a withdrawn item (a conversation taken over) is no decision.
  if (resolution.withdrawn === true) return null;
  return {
    outcome: resolution.approved === true ? "approved" : "rejected",
    by: resolution.by ?? null,
  };
}

/** An oversight retry (or R3: the re-run after the lead's help): its place, input and keys. */
interface AttemptRetry {
  seq: number;
  input: unknown;
  keyNode: string;
  /** R3: its durable name, when not `${name}:retry:${seq}`. */
  at?: string;
  /** The input is the action's, as the step's resolves (its tool refused that one): map it. */
  map?: boolean;
}

// R3: what a v4 work step adds to an attempt.
interface WorkOptions {
  /**
   * Signed record saves: the step carries its own approval check (an approver the operator
   * added, or a v4 step's own), not the default filled in for a step with none.
   */
  ownApproval?: boolean;
  /**
   * The approval check on the writes the step proposes, its approvers (who is away already
   * known): its mode, deadlines and `ifNoAnswer`. Absent (no check), the gate's approval decides.
   */
  plan?: ApprovalPlan;
  /** A skill step's customization, for the runtime (instructions, rule rows). */
  customize?: processes.SkillCustomization;
  /** Reshape data (2026-11-11): a Reshape step's mapping, for the runtime to run. */
  reshape?: processes.ReshapeMapping;
  /** The step model: a Loop's goal, reads and limits, for the runtime's loop (§8). */
  loop?: StepLoop;
  /** The step's row kind: the engine step's own (its port view of a write is an `action`). */
  nodeType: "read" | "skill" | "write" | "conversation";
  // R6
  /** The step the owner watches. */
  watched: OwnerWatchedStep;
  /**
   * v0.26 (§10.26): what the step's result would bring on next: an `ends_short` signal when the
   * fork right after it would take a path whose End fails, so the owner looks before it does.
   */
  lookahead?: (output: unknown) => AnomalySignal | null;
  /**
   * Before the approval of each write the step proposes: its confer (a native skill), under `at`
   * (the step's own name for the first attempt's first proposal, else the approval's name).
   */
  beforeApproval?: (proposal: { at: string; input: unknown; output: unknown }) => Promise<void>;
  /** After an attempt that did its work, before the owner reviews it: a read's or skill's confer. */
  afterRun?: (output: unknown) => Promise<void>;
  /** The confer verdicts so far, for the owner's watch. */
  verdicts?: () => ConferEntry[] | undefined;
  /**
   * Skill model (2026-11-10): an action write step's input, resolved, as its tool takes it
   * (`processes.actionToolInput`). Throws `processes.ActionInputError` when the tool can't take it.
   */
  mapInput?: (input: unknown) => unknown;
  /** The connection an action's channel resolved to (`ActionStepRequest.binding`). */
  binding?: { connector: string; connectionId: string };
  /**
   * A test run: the earlier steps this step's input reads that rest on a write the test never made
   * (`Executor.restsOnUnwritten`). Absent: none, and the step runs as in a live run.
   */
  afterUnwritten?: readonly string[];
  /**
   * A step that isn't a skill or action (a conversation): how the owner's loop runs it again, in
   * place of `Executor.attempt`. Throws as an attempt does; the loop turns that into `thrown`.
   */
  rerun?: (retry: AttemptRetry) => Promise<Attempt>;
  /** A conversation that stopped part-way: what was said so far, for the owner's review. */
  transcript?: () => readonly ConverseLine[] | undefined;
}

/** A step the owner's loop (`Executor.overseen`) runs: a skill or action step, or a conversation. */
type OverseenStep = SkillStep | ActionStep | processes.ConversationStep;

/** What `Executor.work` comes back with: the step ran on, or why it didn't (wave 5). */
type WorkDone =
  | {
      ran: true;
      output: unknown;
      stepRunId: string;
      proposed: boolean;
      approvals?: ApprovalRecord[];
    }
  | { ran: false; output: unknown; why: NotRun; approvals?: ApprovalRecord[] };

/** One approver of an approval check, planned before the step runs. */
interface PlannedApprover {
  who?: string | undefined;
  deadline?: processes.Deadline | undefined;
  away: boolean;
}

interface ApprovalPlan {
  check: processes.ApprovalCheck;
  approvers: PlannedApprover[];
}

/** How an approval's asking ended. */
interface Decided {
  resolution: InboxResolution;
  /** Nobody answered; `ifNoAnswer: proceed`. */
  proceeded?: boolean;
  /** Nobody answered; `ifNoAnswer: skip`. */
  skip?: boolean;
  /** Nobody answered; `ifNoAnswer: stop` (the resolution reads as not approved). */
  unanswered?: boolean;
}

/** How one approval is asked (`Executor.approve`): a write's gate approval or a sign-off. */
interface ApprovalAsking {
  /** Asks one more approver; null when the port can't (only the gate's item is asked). */
  ask: Asker | null;
  /** The item the gate made for the first approver present (a write); absent: asked here. */
  first?: string;
  /** How long the first approver has when their deadline isn't set. */
  fallback: Duration;
  /** Approver k's durable name. */
  nameOf: (k: number) => string;
}

/** One confer reviewer's answer, as checks read it (`confer.<n>.verdict`); null: not asked. */
type ConferEntry = { verdict: processes.ConferVerdict; note: string; by: string } | null;

/** One confer reviewer's verdict, as the owner's watch reads it. */
function verdictsOf(entries: readonly ConferEntry[] | undefined): processes.ConferVerdict[] {
  return (entries ?? []).flatMap((e) => (e ? [e.verdict] : []));
}

/** Who an approver without a `who` is: the client's admin, as the gate's default asks. */
const DEFAULT_APPROVER = "client_admin";

/** A Match's unsure question with nobody named: the client admin, seven days, then left unsure. */
const MATCH_ASK_DEADLINE: processes.Deadline = {
  after: "7 days",
  hours: "clock",
  ifNoAnswer: "skip",
};

/**
 * Who a Match step's unsure items are asked of, and by when: the first person its confer names
 * (seats already filled), else the client admin (`Executor.matchAsk`).
 */
function matchAsker(step: Pick<processes.Step, "checks">): {
  who: string;
  deadline: processes.Deadline;
} {
  for (const c of step.checks?.confer?.with ?? []) {
    if ("person" in c) return { who: c.person, deadline: c.deadline };
  }
  return { who: DEFAULT_APPROVER, deadline: MATCH_ASK_DEADLINE };
}

/** Asks one more person (an approver, an escalation): creates the item, says how long to wait. */
type Asker = (
  base: string,
  who: string,
  deadline: processes.Deadline | undefined,
) => Promise<{ item: string; timeout: Duration }>;

function failedAttempt(a: Attempt | { thrown: unknown }): boolean {
  return "thrown" in a || a.outcome.kind === "failed";
}

/**
 * Wave 6: how an attempt ended, for the owner's check. Review: an escalation (a budget reached), a
 * person's no and nobody answering are named as such, not as a failure or as nothing off.
 */
function attemptOutcomeOf(a: Attempt | { thrown: unknown }): OwnerCheckAttempt {
  if ("thrown" in a) return "failed";
  if (a.outcome.kind === "escalated") return "escalated";
  if (a.outcome.kind !== "done") return "failed";
  if (a.rejected) return a.unanswered ? "unanswered" : "rejected";
  return "succeeded";
}

function withDiagnosis(diagnosis: string | undefined): { diagnosis?: string } {
  return diagnosis === undefined ? {} : { diagnosis };
}

/** A conversation that stopped part-way and may be taken up again: the owner's to review. */
function stopsPartWay(r: ConversationResult): boolean {
  return r.status === "failed" && r.declined !== true && r.resumable === true;
}

/** A review's transcript, when there is one: lines only (`OversightRequest.transcript`). */
function transcriptOf(lines: readonly ConverseLine[] | undefined): {
  transcript?: readonly ConverseLine[];
} {
  return lines && lines.length > 0 ? { transcript: lines } : {};
}

/**
 * v0.13 M32: a step's key among the checkpoints. Inside a use step (`…${use}/${inner}`, the use
 * step's own name may carry a loop's `${loop}:${i}:`), the use step's id and the inner step's id.
 */
function checkpointKey(name: string, stepId: string): string {
  const slash = name.indexOf("/");
  if (slash < 0) return stepId;
  const useName = name.slice(0, slash);
  const useId = useName.slice(useName.lastIndexOf(":") + 1);
  return `${useId}/${stepId}`;
}

// DECISION: a write step whose approval names no timeout waits 7 days, then counts as not
// approved (its onReject applies). An unanswered approval must never turn into a write.
export const DEFAULT_APPROVAL_TIMEOUT: Duration = "7 days";

/** Follow-up 6: how many undo windows a run waits out after its approval's time ran out. */
const HOLD_ROUNDS = 3;

/**
 * The most items one for each takes (audit 4.4). Each item's steps are durable steps of the run's
 * one instance, which the engine caps; a longer list fails at the step's start, before any item.
 */
// DECISION (2026-12-05, the UCC participation agent: about 600 filings a month): 1,000 items, held
// to FOR_EACH_STEP_BUDGET too. The audit's 200 refused a month's file of a few steps per item that
// sits well inside the engine's 10,000 steps per instance (about one durable step per step).
export const FOR_EACH_MAX_ITEMS = 1000;
/** The most steps one for each may run: its items times the steps inside it, plus one each. */
// DECISION: 8,000, under Cloudflare Workflows' 10,000 steps per instance (Workers Paid default),
// leaving room for the run's other steps.
export const FOR_EACH_STEP_BUDGET = 8000;

/**
 * The most a step's output may hold, serialized (audit 4.4). It is part of the step's durable
 * result, which the engine keeps up to 1 MiB: a larger one fails the step on its own row, with its
 * size, rather than the run's instance on the engine's limit.
 */
export const STEP_OUTPUT_MAX_BYTES = 900 * 1024;

/** A value's size as JSON in UTF-8, without TextEncoder (this package has no DOM or Node types). */
export function jsonBytes(value: unknown): number {
  const json = JSON.stringify(value ?? null) ?? "null";
  let n = 0;
  for (let i = 0; i < json.length; i++) {
    const c = json.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

// DECISION (R3): a skill that needs help asks the lead, who has one business day to answer; no
// answer stops the run (owner, 2026-11-10: "ask the lead").
const HELP_DEADLINE: processes.Deadline = {
  after: "1 day",
  hours: "business",
  ifNoAnswer: "stop",
};

/**
 * Wave 5 review: a v4 notice's durable step, retried as skill and action steps are (apps/api's
 * step config) rather than on the platform's defaults, so its last try is known: only that try's
 * failure is final (`notice`).
 */
const NOTICE_STEP_CONFIG = {
  retries: { limit: 3, delay: "10 seconds", backoff: "exponential" },
} as const satisfies StepConfig;

/** A person conferee's quick answers. */
const CONFER_CHOICES: NonNullable<PersonStep["choices"]> = [
  { value: "agree", label: "Agree" },
  { value: "disagree", label: "Disagree" },
  { value: "unsure", label: "Not sure" },
];

/**
 * Wave 5: a failure the step itself reported (a failed or escalated outcome, help nobody gave, a
 * conversation that failed), which a step with `onError: continue` goes on past. What it carries
 * comes from stored durable results only, so a replay goes on the same way. Absent on a RunEnd: the
 * run ends whatever the step says (a person's no, nobody answering with `stop`, a stop step, a
 * write that may have happened, an exception).
 */
interface Continued {
  outcome: "failed" | "needs_help";
  /** The error as the step's row says it. */
  error: string;
  /** The approvals decided before it failed. */
  approvals?: NonNullable<processes.StepRecord["approval"]>[];
}

class RunEnd extends Error {
  constructor(
    readonly result: RunResult,
    readonly continued?: Continued,
  ) {
    super(`run ended: ${result.status}${result.reason ? ` (${result.reason})` : ""}`);
  }
}

/** The error of a failure a step went on past, as its row keeps it. */
function carriedError(ended: RunEnd | undefined): string {
  return ended?.continued?.error ?? ended?.result.reason ?? "";
}

/**
 * Wave 6 review: how an attempt the run ended in the middle of ended, for the owner's check. Only a
 * person can end a run inside an attempt today (a confer reviewer nobody answered with `stop`):
 * a cancel is their no, a timeout nobody answering.
 */
function endedOutcome(end: RunEnd): OwnerCheckAttempt {
  if (end.result.status === "cancelled") return "rejected";
  return end.result.reason === "timeout" ? "unanswered" : "failed";
}

/** A RunEnd a step with `onError: continue` may go on past. */
function continuable(error: unknown): error is RunEnd & { continued: Continued } {
  return error instanceof RunEnd && error.result.status === "failed" && !!error.continued;
}

interface Frame {
  /** Prepended to step ids for durable names: "" at the top, `${loop}:${i}:` inside a loop. */
  prefix: string;
  scope: RunContext;
  /** The workflow's own step list (not a fork path or a loop): where a retry resumes. */
  top?: boolean;
  // v0.12 W2-B
  /** Inside a use step: the automation (`slug@version`) its steps come from. */
  automation?: string;
  // Wave 6 review
  /**
   * Inside a for each: the loop's owner checks, written together in one durable step when the
   * outermost loop ends (`Executor.writeChecks`), not one per attempt.
   */
  checks?: OwnerCheckEntry[];
  /** v0.26: the step after the one running, in the same list (none after the last). */
  next?: processes.Step;
}

type WorkStep = processes.ReadStep | processes.SkillStep | processes.WriteStep;

/**
 * Runs a v5 workflow for `ctx.run` with `trigger` as the trigger payload. Returns how the run
 * ended; apps/api records it on `run`. Throws only if the runner itself fails outside any step.
 */
export async function executeWorkflow(
  runner: StepRunner,
  ctx: ExecutorContext,
  workflow: steps.Workflow,
  trigger: unknown,
): Promise<RunResult> {
  // Pure over immutable versions, so a replay or a retry reads the same steps.
  let loaded: LoadedStepModel;
  try {
    // The step model: each step on the engine its kind, done by and uses pick (`./step-model`).
    loaded = loadStepModel(
      workflow,
      catalogKindOf(ctx.catalog?.tools),
      ctx.stepSkill ?? (() => undefined),
    );
  } catch (error) {
    if (!(error instanceof ProcessLoadError)) throw error;
    return loadFailed(error);
  }
  return executeLoaded(runner, ctx, loaded, trigger, translates(workflow));
}

function loadFailed(error: ProcessLoadError): RunResult {
  return {
    status: "failed",
    reason: error.message,
    errorKey: runErrorKey({ tool: null, kind: "run" }, error.message),
  };
}

/**
 * Runs loaded engine steps: what `executeWorkflow` does after loading. Exported for tests of the
 * engines, which build their steps directly (`stepModel` absent: every step is an engine's own).
 */
export async function executeLoaded(
  runner: StepRunner,
  ctx: ExecutorContext,
  start: LoadedProcess & { stepModel?: StepModelRun },
  trigger: unknown,
  translating = false,
): Promise<RunResult> {
  let loaded: LoadedProcess = start;
  const stepModel = start.stepModel;
  try {
    // Setup-plan §4.1: a process's seats become the people in them before anything runs, so the
    // engine and the ports see plain user ids. Pure over the run's snapshot, so a replay reads
    // the same people.
    if (processes.namesSeats(loaded.process)) {
      const filled = processes.fillSeats(loaded.process, ctx.seats ?? {});
      // The step model: what it knows of each engine step moves to the filled copy.
      if (stepModel) carryStepModel(stepModel, loaded.process, filled);
      loaded = { ...loaded, process: filled };
    }
  } catch (error) {
    if (!(error instanceof ProcessLoadError)) throw error;
    return loadFailed(error);
  }
  // v0.12 W2-B: automations expand before execution (ARCHITECTURE §10.7; docs/plan.md §1.45).
  // DECISION: a pinned version the run can't load fails the run at its use step before any step
  // runs, rather than part-way through.
  let expansions: ProcessExpansions;
  try {
    expansions = expandProcesses(loaded.process, ctx.automations ?? {});
  } catch (error) {
    if (!(error instanceof ExpandError)) throw error;
    return {
      status: "failed",
      reason: error.message,
      nodeId: error.stepId,
      errorKey: runErrorKey({ tool: null, kind: "process" }, error.message),
    };
  }
  // v0.18 (docs/plan.md §1.103): a missing step is never published, so a run never meets one; if
  // a version had one anyway, the run fails before any step runs, rather than part-way through.
  const missing = processes.allSteps(loaded.process).find((l) => l.step.kind === "missing");
  if (missing) {
    const reason = `the step "${missing.step.name}" is missing and can't run`;
    return {
      status: "failed",
      reason,
      nodeId: missing.step.id,
      errorKey: runErrorKey({ tool: null, kind: "missing" }, reason),
    };
  }
  // Hand off: the step the run starts at is in the version it is pinned to (checked when it was
  // started); a version without it fails rather than running from its first step.
  if (ctx.start && !loaded.process.steps.some((s) => s.id === ctx.start?.at)) {
    const reason = `the step "${ctx.start.at}" this hand-off starts at isn't in this version`;
    return { status: "failed", reason, errorKey: runErrorKey({ tool: null, kind: "run" }, reason) };
  }
  const ex = new Executor(runner, ctx, expansions, stepModel);
  // The step model: a run whose steps translate what comes in reads one "today", the client's
  // date when it started, in a durable step, so a replay translates the same way.
  if (translating) {
    ex.today = await runner.do("run:today", async () => isoToday(new Date(), ctx.run.timeZone));
  }
  // v0.13 M32: checkpoints, from the version's steps and the automations they expand to. Pure over
  // immutable versions, so a replay computes the same set.
  if (ctx.oversight) ex.checkpoints = checkpointsOf(loaded, ctx, expansions);
  const scope: RunContext = { trigger, steps: {} };
  let result: RunResult;
  try {
    await ex.runList(loaded.process.steps, { prefix: "", scope, top: true });
    result = { status: "succeeded", ...(ex.passedOn ? { passedOn: ex.passedOn } : {}) };
  } catch (error) {
    if (!(error instanceof RunEnd)) throw error;
    // Staging, 2026-11-28..30: runs a Stop step failed read only "stop". DECISION: a run's
    // reason names the Stop step that failed it; inside the run, `stop` keeps meaning a stop.
    const { stoppedAt, ...ended } = error.result;
    if (ended.status === "failed" && ended.reason === "stop" && stoppedAt) {
      result = { ...ended, reason: `stopped at "${stoppedAt}"` };
    } else {
      result =
        ex.passedOn && ended.status === "succeeded" ? { ...ended, passedOn: ex.passedOn } : ended;
    }
  }
  return ex.conclude(result, scope);
}

/**
 * v0.13 M32: the run's checkpoints, by core's rule (`processes.processCheckpoints`), its process
 * steps' inner checkpoints as `${processStepId}/${innerId}`.
 */
function checkpointsOf(
  loaded: LoadedProcess,
  ctx: ExecutorContext,
  expansions: ProcessExpansions,
): Set<string> {
  const typing = {
    ...(ctx.catalog?.skills ? { skills: ctx.catalog.skills } : {}),
    ...(ctx.catalog?.tools ? { tools: ctx.catalog.tools } : {}),
  };
  return new Set(
    processes.processCheckpoints(loaded.process, {
      ...typing,
      // The pinned versions as the run reads them, with the step's approval overrides.
      processes: Object.fromEntries(Object.values(expansions).map((e) => [e.ref, e])),
    }),
  );
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The required reports that didn't come in, by name. */
function missingNames(results: readonly processes.CollectItemResult[]): string {
  return results
    .filter((r) => r.required && r.status !== "received" && r.status !== "skipped")
    .map((r) => r.name)
    .join(", ");
}

/** A business-hours wait as the runner takes it: whole seconds until `dueAt`, at least one. */
function untilDue(dueAt: string): Duration {
  return `${Math.max(1, Math.ceil((Date.parse(dueAt) - Date.now()) / 1000))} seconds`;
}

/** How long to wait for a deadline due at `dueAt`: a clock deadline's own duration, as before. */
function timeoutOf(deadline: processes.Deadline, dueAt: string): Duration {
  return deadline.hours === "business" ? untilDue(dueAt) : deadline.after;
}

/** A deadline's `ifNoAnswer`, `stop` when the stored step left it out. */
function thenOf(d: processes.Deadline | undefined): processes.DeadlineThen {
  return d?.ifNoAnswer ?? "stop";
}

/** The shortest slice a waiting hand-off waits before it reads the run it started again. */
const HANDOFF_SLICE_MS = 15 * 60_000;
/** At most this many slices, so a long wait stays a few dozen durable steps. */
const HANDOFF_MAX_SLICES = 48;

// DECISION: a waiting hand-off reads the run it started again at least every 15 minutes, or
// every 1/48 of its wait when that is longer (a day's wait: every 30 minutes), so a lost wake
// costs at most one slice and a long wait at most 96 durable steps.
/** A waiting hand-off's `after`, as the timeouts of its slices, in order; they add up to it. */
export function handoffWaitSlices(after: Duration): Duration[] {
  const total = parseDuration(after);
  const slice = Math.max(HANDOFF_SLICE_MS, Math.ceil(total / HANDOFF_MAX_SLICES / 1000) * 1000);
  const out: Duration[] = [];
  for (let left = total; left > 0; left -= slice) {
    out.push(`${Math.ceil(Math.min(slice, left) / 1000)} seconds` as Duration);
  }
  return out.length > 0 ? out : [after];
}

class Executor {
  constructor(
    readonly runner: StepRunner,
    readonly ctx: ExecutorContext,
    // v0.12 W2-B
    readonly expansions: ProcessExpansions = {},
    // R3
    // The step model (docs/step-model-plan.md): a v5 workflow's steps beside their engines'.
    readonly stepModel?: StepModelRun,
  ) {}

  /** The step model: what the End that ended the run passed on (`RunResult.passedOn`). */
  passedOn: { output: unknown; sources: string[] } | undefined;

  /**
   * Supervisor audit (owner, 2026-12-06): the run's conclusion, once it ended (`ConclusionPort`),
   * in one durable step so a replay concludes the same way. A flagged success still succeeds,
   * but what it would hand on to another process is held. A conclusion that can't be made never
   * changes how the run ended.
   */
  // DECISION: a run that is waiting never gets here (it ends later and concludes then); a
  // cancelled one concludes too, so the operator sees where and why it stopped.
  async conclude(result: RunResult, scope: RunContext): Promise<RunResult> {
    const port = this.ctx.conclusion;
    // The supervisor switched off (or an agent from before it) concludes nothing.
    const settings = this.ctx.oversight?.settings;
    if (!port || !settings || settings.review === "off") return result;
    let verdict: ConclusionVerdict;
    try {
      verdict = await this.runner.do(
        "run:conclusion",
        () =>
          port.conclude({
            run: this.ctx.run,
            status: result.status,
            ...(result.reason !== undefined ? { reason: result.reason } : {}),
            ...(result.nodeId !== undefined ? { nodeId: result.nodeId } : {}),
            ...(result.diagnosis !== undefined ? { diagnosis: result.diagnosis } : {}),
            ...(result.passedOn ? { delivered: result.passedOn.output } : {}),
            outputs: scope.steps as Record<string, unknown>,
          }),
        this.ctx.stepConfig,
      );
    } catch {
      return result;
    }
    if (verdict.verdict === "flagged" && result.status === "succeeded") {
      const { passedOn: _held, ...rest } = result;
      return { ...rest, conclusion: verdict };
    }
    // DECISION: a conclusion that changes nothing about how the run ended stays off its result;
    // it is kept as the run's decision (and, for a failure, its diagnosis is already there).
    return result;
  }

  /** The step model: a merged action's step, resolved, by the concrete step that runs it. */
  readonly mergedCalls = new WeakMap<object, { action: string; connector: string }>();

  /** The step model: the client's date a translation reads as "today", fixed for the run. */
  today: string | undefined;

  /** The step model: the v5 step an engine step runs, if the run is a v5 workflow's. */
  source(step: processes.Step): steps.Step | undefined {
    return this.stepModel?.sources.get(step);
  }

  // v0.13 W2-I
  /** Oversight decisions taken in this run so far (each counts toward `maxPerRun`). */
  interventions = 0;
  /** v0.25 (§10.26): the changes the owner proposed in this run (at most OWNER_CHANGES_PER_RUN). */
  ownerChanges = 0;
  /** v0.26 (§10.26): the fixes to the flow the owner drafted in this run (FLOW_FIXES_PER_RUN). */
  flowFixes = 0;
  /** v0.25 (§10.26, build stage 4): the processes the owner called (OWNER_CALLS_PER_LOOP). */
  ownerCalls = 0;
  /**
   * v0.25 (§10.26): the owner's moves in this run (each decision, lookup and change), at most
   * OWNER_MOVES_PER_RUN. `interventions` counts the steps it stepped into (`maxPerRun`).
   */
  ownerMoves = 0;
  /**
   * Supervisor audit (2026-12-06, R-01a2486d): the steps it stepped into, by step path (loop
   * indexes dropped). The same step on a later item of a loop counts toward neither `maxPerRun`
   * nor the run's moves again, so one wrong field on every item doesn't use up the owner on the
   * first few; each item still has its own limit per step, and the cost limit holds.
   */
  steppedPaths = new Set<string>();
  /**
   * v0.13 M32: the workflow's checkpoints (`workflowCheckpoints`): a step by its id, an
   * automation's inner step as `${useStepId}/${innerId}`.
   */
  checkpoints: ReadonlySet<string> = new Set();
  /**
   * A test run's scope entries whose output rests on a write the test never made: a write's own
   * (recorded as proposed; its output is the tool's stand-in, or nothing), and the entry of every
   * step whose input read one of those. Entries, not ids, so a loop's copies of the scope share
   * them; rebuilt on every replay from the steps' durable results, like the scope itself.
   */
  readonly unwritten = new WeakSet<object>();

  get testRun(): boolean {
    return this.ctx.run.mode === "test";
  }

  /**
   * Owner, 2026-11-27: a test run with people in it ("Ask me"): its approvals wait for the test
   * person's decision instead of reading as given. Its writes are still never made.
   */
  get testPeople(): boolean {
    return this.testRun && this.ctx.run.testPeople !== undefined;
  }

  /** The platform's words on the client timeline, in the client's language. */
  get words(): TimelineWords {
    return TIMELINE_WORDS[this.ctx.run.language ?? "en"];
  }

  /**
   * Wave 5: a step's place in the run scope: its output and, in a native v4 process, how it ended
   * (`processes.StepRecord`), for an `if` after it to route on. Every value comes from the step's
   * stored durable results, so a replayed run records the same and takes the same path.
   */
  record(
    frame: Frame,
    step: processes.Step,
    output: unknown,
    rec: processes.StepRecord = {},
    unwritten = false,
  ) {
    const entry: RunContext["steps"][string] = { output };
    for (const [k, v] of Object.entries(rec)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (v !== undefined) (entry as unknown as Record<string, unknown>)[k] = v;
    }
    if (unwritten && this.testRun) this.unwritten.add(entry);
    frame.scope.steps[step.id] = entry;
  }

  /**
   * A test run: the earlier steps a step's input reads (`{{steps.<id>…}}`) whose output rests on a
   * write the test never made (`unwritten`). Their stand-in values (QuickBooks' "0") or missing
   * fields name records that don't exist, so the step can't be tried on them as a live run would.
   */
  restsOnUnwritten(step: { input?: unknown }, frame: Frame): string[] {
    if (!this.testRun || step.input === undefined) return [];
    const ids = new Set<string>();
    for (const ref of collectRefs(step.input).refs) {
      const [root, id] = ref.path;
      if (root !== "steps" || id === undefined) continue;
      const entry = frame.scope.steps[id];
      if (entry && this.unwritten.has(entry)) ids.add(id);
    }
    return [...ids];
  }

  /** Wave 5: whether the step goes on past a failure it reported (`onError: continue`). */
  continues(step: processes.Step): boolean {
    return step.onError === "continue";
  }

  async runList(steps: readonly processes.Step[], frame: Frame): Promise<void> {
    const resume = frame.top ? this.ctx.resume : undefined;
    let reached = !resume || !steps.some((s) => s.id === resume.from);
    // Hand off: a run a hand-off started skips the top-level steps before its entry step.
    const start = frame.top ? this.ctx.start : undefined;
    let entered = !start;
    // A test of some of the steps (§1.185): the ones before its first are not run (what was given
    // for one stands as its output), and the run ends after its last.
    const range = frame.top ? this.ctx.range : undefined;
    const first = range?.from;
    let picked = first === undefined || !steps.some((s) => s.id === first);
    for (const step of steps) {
      if (start && !entered) {
        if (step.id !== start.at) continue;
        entered = true;
      }
      if (resume && !reached) {
        if (step.id === resume.from) reached = true;
        else if (resume.reused[step.id]) {
          await this.reuse(step, resume, frame);
          continue;
        }
      }
      if (range && !picked) {
        if (step.id === first) picked = true;
        else {
          if (range.given && Object.hasOwn(range.given, step.id)) {
            await this.given(step, range.given[step.id], frame);
          }
          continue;
        }
      }
      // v0.26 (§10.26): the step after it, so a result that would send the run down a failing
      // path is seen before the run takes it.
      const after = steps[steps.indexOf(step) + 1];
      await this.runStep(step, after ? { ...frame, next: after } : withoutNext(frame));
      if (range && range.to === step.id) {
        throw new RunEnd({ status: "succeeded", reason: "range", nodeId: step.id });
      }
    }
  }

  /**
   * A step before a test's first step, with what the tester gave as its output: not run. Its row
   * says so, and later steps read the output as they would its own.
   */
  async given(step: processes.Step, output: unknown, frame: Frame): Promise<void> {
    await this.runner.do(`${step.id}:given`, async () => {
      const skillRef = this.skillRefOf(step);
      const id = await this.ctx.log.start({
        runId: this.ctx.run.id,
        nodeId: step.id,
        nodeType: storedKind(step) as never,
        ...(skillRef ? { skillRef } : {}),
      });
      await this.ctx.log.update(id, {
        status: "succeeded",
        output,
        summary: "given for this test, not run",
      });
      return null;
    });
    const row = { status: "succeeded" as const, output };
    const outcome = processes.outcomeOfStoredRow(step, row);
    this.record(
      frame,
      step,
      processes.scopeOutputOfRow(row.status, row.output, step.kind),
      outcome ? { outcome } : {},
    );
  }

  /** `step_run.skill_ref` for a step: its skill, or the skill a converted read or write ran. */
  skillRefOf(step: processes.Step): string | undefined {
    return step.kind === "skill" ? step.skill : undefined;
  }

  /**
   * A retry's step before the failed one (ARCHITECTURE §10.10): not run again. Its row is copied
   * from the run retried, with its output, and the summary says where it came from.
   */
  async reuse(step: processes.Step, resume: RunResume, frame: Frame): Promise<void> {
    const row = resume.reused[step.id];
    if (!row) return;
    await this.runner.do(`${step.id}:reused`, async () => {
      const skillRef = this.skillRefOf(step);
      const id = await this.ctx.log.start({
        runId: this.ctx.run.id,
        nodeId: step.id,
        nodeType: storedKind(step) as never,
        ...(skillRef ? { skillRef } : {}),
      });
      // DECISION: a step skipped in the run retried (a write a person turned down, a person step
      // that timed out with `continue`) stays skipped: copying it as succeeded would misreport it.
      // Wave 5 review: one failed and carried on past stays failed, its error kept in its output.
      await this.ctx.log.update(id, {
        status: row.status,
        output: row.output,
        summary: `reused from ${resume.of}`,
      });
      return null;
    });
    // Wave 5: a reused step records how it ended in the run retried, whole (outcome, approval,
    // confer, quick answer, counts, error), so a later `if` routes as it did there, and its
    // output as later steps read it there (a failed row's output holds its error, which is the
    // record's: `scopeOutputOfRow`).
    const outcome = processes.outcomeOfStoredRow(step, row);
    this.record(
      frame,
      step,
      "stepOutput" in row
        ? row.stepOutput
        : processes.scopeOutputOfRow(row.status, row.output, step.kind),
      row.record ?? (outcome ? { outcome } : {}),
    );
  }

  async runStep(step: processes.Step, frame: Frame): Promise<void> {
    const name = `${frame.prefix}${step.id}`;
    try {
      // The step model: what runs beside the engines (docs/step-model-plan.md §7, §9).
      const v5 = this.source(step);
      if (v5) {
        if (v5.kind === "end" && step.kind === "stop") return await this.end(v5, step, name, frame);
        if (v5.kind === "do" && v5.uses?.type === "match") {
          return await this.match(v5, v5.uses.match, step, name, frame);
        }
        if (writtenInStep(v5) && step.kind === "skill" && step.skill === WRITTEN_SKILL) {
          throw new Error(
            `the step "${v5.name}" has no saved version of what is written in it: save the workflow and publish it again`,
          );
        }
      }
      switch (step.kind) {
        case "read":
        case "skill":
        case "write":
          return await this.workStep(step, name, frame);
        case "person":
          return await this.person(step, name, frame);
        case "conversation":
          return await this.conversation(step, name, frame);
        case "if":
          return await this.fork(step, name, frame);
        case "for_each":
          return await this.forEach(step, name, frame);
        // v0.17
        case "repeat":
          return await this.repeat(step, name, frame);
        case "wait":
          return await this.wait(step, name, frame);
        case "notify":
          return await this.notifyStep(step, name, frame);
        case "stop":
          return await this.stop(step, name);
        // v0.12 W2-B
        case "process":
          return await this.useAutomation(step, name, frame);
        // Hand off (owner, 2026-11-11)
        case "handoff":
          return await this.handoff(step, name, frame);
        // Collect reports (owner, 2026-11-24)
        case "collect":
          return await this.collect(step, name, frame);
        // v0.18: refused (the check above fails the run first; this holds whatever reaches here).
        case "missing":
          throw new Error(`the step "${step.name}" is missing and can't run`);
      }
    } catch (error) {
      if (error instanceof RunEnd) {
        // The innermost step that failed names the error (`error.key`, docs/plan.md §1.40).
        if (error.result.status === "failed" && error.result.errorKey === undefined) {
          error.result.errorKey = this.errorKeyOf(step, error.result.reason);
        }
        throw error;
      }
      await this.recordFailure(step, name, message(error));
      const diagnosis = await this.diagnoseFailure(step, name, message(error));
      throw new RunEnd({
        status: "failed",
        reason: message(error),
        nodeId: name,
        errorKey: this.errorKeyOf(step, message(error)),
        ...withDiagnosis(diagnosis),
      });
    }
  }

  /**
   * Supervisor audit (owner, 2026-12-06: "every failure, of any step kind"; R-01a2484b): a step
   * the owner doesn't watch (a fork, a for each, a tell, a person, a collect, a hand off, a wait)
   * failed. The owner reviews it once, to say why and propose the fix to the operator; it can
   * only `stop`, so the run fails as it would have, with the owner's diagnosis on it. A watched
   * step's failures went through its own loop (`overseen`) and an End is the plan's own.
   */
  // DECISION: one review, no retry: these steps fail on how they were built (a list that isn't
  // one, a rule over a missing field), which running them again doesn't change, and a passing
  // fault inside them (a send) is retried by the platform's durable step first.
  async diagnoseFailure(
    step: processes.Step,
    name: string,
    error: string,
  ): Promise<string | undefined> {
    const oversight = this.ctx.oversight;
    if (!oversight || ownerWatches(step) || step.kind === "stop") return undefined;
    if (!reviewsFailures(oversight.settings, step as { review?: "auto" | "off" | "always" }))
      return undefined;
    const maxPerRun = oversight.settings?.maxPerRun ?? OVERSIGHT_DEFAULT_MAX_PER_RUN;
    if (this.interventions >= maxPerRun || this.ownerMoves >= OWNER_MOVES_PER_RUN) return undefined;
    const { run, log } = this.ctx;
    try {
      const verdict = await this.runner.do(
        `${name}:oversee:1`,
        async () => {
          // The row its failure was recorded on (the upsert finds it).
          const stepRunId = await log.start({
            runId: run.id,
            nodeId: name,
            nodeType: storedKind(step) as never,
          });
          return oversight.port.review({
            run,
            step,
            nodeId: name,
            stepRunId,
            seq: 1,
            cause: "failed",
            input: "input" in step ? (step.input ?? null) : null,
            error,
            errorKey: this.errorKeyOf(step, error),
            attempts: 1,
            allowed: OWNER_UNWATCHED_FAILED,
          });
        },
        this.ctx.stepConfig,
      );
      if (verdict.action === "none") return undefined;
      this.stepIn(false, name);
      return verdict.note;
    } catch {
      // A review that fails never hides the step's own error.
      return undefined;
    }
  }

  /** `<tool id or step kind>:<code>`: a write or read names its tool. */
  errorKeyOf(step: processes.Step, reason: string | undefined): string {
    return runErrorKey({ tool: toolOf(step), kind: storedKind(step) }, reason ?? null);
  }

  /** Best effort: the step's row says why it failed. The run fails either way. */
  async recordFailure(step: processes.Step, name: string, error: string): Promise<void> {
    try {
      await this.runner.do(`${name}:failed`, async () => {
        const id = await this.ctx.log.start({
          runId: this.ctx.run.id,
          nodeId: name,
          nodeType: storedKind(step) as never,
        });
        await this.ctx.log.update(id, {
          status: "failed",
          error,
          summary: `${stepStateLabel(step, false)}: ${this.words.failed}`,
        });
        return null;
      });
    } catch {
      // The log itself failing must not hide the step's own error.
    }
  }

  // ── R3: hours and deadlines ───────────────────────────────────────────────────────────────────

  /** Whose hours: the stored ones, or the default week in the client's zone. */
  async hoursOf(who: string): Promise<HoursAnswer> {
    const { hours, run } = this.ctx;
    if (hours) return hours.hoursFor({ tenantId: run.tenantId, who });
    // DECISION: without stored hours, the default week (Mon to Fri, 8 to 6) in the run's zone.
    return { client: processes.defaultBusinessHours(run.timeZone ?? "UTC") };
  }

  /**
   * When a deadline asked of `who` now is due, and its reminders. Clock time as before
   * (`now + after`); business time on the person's hours (a role's: while any one is working).
   * Called inside a durable step, so a replay keeps the first due time.
   */
  async dueOf(
    who: string,
    deadline: processes.Deadline,
    // Collect reports: a time counted from another (an escalation after a report's due date).
    from?: Date,
  ): Promise<{ dueAt: string; remindAt: string[] }> {
    const start = from ?? new Date();
    const offsets = deadline.remind ?? [];
    // DECISION: each `remind` is a time after the asking (one reminder each); a person's
    // `remindEvery` is one reminder.
    if (deadline.hours !== "business") {
      const at = (d: Duration) => new Date(start.getTime() + parseDuration(d)).toISOString();
      return { dueAt: at(deadline.after), remindAt: offsets.map(at) };
    }
    const h = await this.hoursOf(who);
    // DECISION: hours with no open time for five years (an all-closed week, an away range years
    // long) count the deadline in clock time rather than failing the run: it still comes due, and
    // its `ifNoAnswer` still applies, so nothing is loosened (R4's "never as always closed").
    const at = (d: Duration) => {
      try {
        return (
          h.people && h.people.length > 0
            ? processes.dueAtForMany(start, d, { hours: "business", people: h.people })
            : processes.dueAt(start, d, {
                hours: "business",
                businessHours: processes.effectiveHours(h.client, h.person),
                away: h.person?.away,
              })
        ).toISOString();
      } catch (error) {
        if (!(error instanceof processes.NoOpenTimeError)) throw error;
        return new Date(start.getTime() + parseDuration(d)).toISOString();
      }
    };
    return { dueAt: at(deadline.after), remindAt: offsets.map(at) };
  }

  /** Whether `who` is away today (a role: everyone in it), on the stored hours. */
  async isAway(who: string): Promise<boolean> {
    if (!this.ctx.hours) return false;
    const h = await this.hoursOf(who);
    const now = new Date();
    if (h.people && h.people.length > 0) {
      return h.people.every((p) =>
        processes.isAway(now, { hours: p.businessHours, away: [...(p.away ?? [])] }, h.client),
      );
    }
    return h.person ? processes.isAway(now, h.person, h.client) : false;
  }

  /** A deadline passed: its `tell` people are told (only `operator` without the port's `tell`). */
  async tell(
    to: readonly string[] | undefined,
    notice: { nodeId: string; inboxItemId: string | null; reason: string },
  ): Promise<void> {
    if (!to || to.length === 0) return;
    const { notify, run } = this.ctx;
    if (notify.tell) {
      await notify.tell({ run, ...notice, to: [...to] });
      return;
    }
    if (to.includes("operator") && notice.inboxItemId) {
      await notify.notifyOperator({
        run,
        nodeId: notice.nodeId,
        inboxItemId: notice.inboxItemId,
        reason: notice.reason,
      });
    }
  }

  /**
   * An `escalate` chain: the same question to `to`, with its own deadline, then its own
   * `ifNoAnswer`, recursively. Ends with an answer, or with `stop`, `proceed` or `skip`.
   */
  async escalate(
    base: string,
    then: processes.DeadlineThen,
    ask: Asker | null,
    depth = 1,
  ): Promise<{ resolution: InboxResolution } | { ended: "stop" | "proceed" | "skip" }> {
    if (typeof then === "string") return { ended: then };
    // DECISION: an escalation with nobody to ask it through (a port without `askApprover`) stops,
    // the safe side: it never turns into `proceed` without a person.
    if (!ask) return { ended: "stop" };
    const { to, deadline } = then.escalate;
    const b = `${base}:esc${depth}`;
    const asked = await ask(b, to, deadline);
    const answer = await this.awaitResolution(b, asked.item, asked.timeout);
    if (answer) return { resolution: answer };
    if (deadline.tell?.length) {
      await this.runner.do(`${b}:tell`, async () => {
        await this.tell(deadline.tell, {
          nodeId: b,
          inboxItemId: asked.item,
          reason: `no answer from ${to} within ${deadline.after}`,
        });
        return null;
      });
    }
    return this.escalate(base, thenOf(deadline), ask, depth + 1);
  }

  /** Asks a person through the inbox (a conferee, an escalated question, a sign-off). */
  personAsker(
    stepRunId: string,
    item: {
      stepId: string;
      name: string;
      title: string;
      payload: unknown;
      mode?: "ask" | "approve";
      choices?: PersonStep["choices"];
      fields?: PersonStep["fields"];
    },
  ): Asker {
    return async (b, who, deadline) => {
      const d = deadline ?? { after: DEFAULT_APPROVAL_TIMEOUT, hours: "clock", ifNoAnswer: "stop" };
      const created = await this.runner.do(`${b}:ask`, async () => {
        const { dueAt, remindAt } = await this.dueOf(who, d);
        const view = askView({
          id: item.stepId,
          name: item.name,
          who,
          title: item.title,
          after: d.after,
          ...(item.mode ? { mode: item.mode } : {}),
          ...(item.choices ? { choices: item.choices } : {}),
          ...(item.fields ? { fields: item.fields } : {}),
        });
        const made = await this.ctx.inbox.createForPerson({
          run: this.ctx.run,
          step: view,
          nodeId: b,
          stepRunId,
          kind: item.mode === "approve" ? "approval" : "request",
          title: item.title,
          payload: item.payload,
          dueAt,
          ...(remindAt.length > 0 ? { remindAt } : {}),
        });
        return { item: made.id, dueAt };
      });
      return { item: created.item, timeout: timeoutOf(d, created.dueAt) };
    };
  }

  // ── skill and action steps ────────────────────────────────────────────────────────────────────

  /**
   * The step's timeline line. A test run's write says what would have been done, in one place for
   * every tool (its summary template describes a write that happened). A template that can't fill
   * every slot falls back to the label: never a sentence with a gap.
   */
  summaryFor(
    step: SkillStep | ActionStep,
    output: unknown,
    rejected: boolean,
    notWritten = false,
    standIn = false,
    afterUnwritten = false,
  ): string {
    if (rejected) return `${stepStateLabel(step, false)}: ${this.words.notApproved}`;
    const delivered = this.delivering.get(step);
    if (delivered) return this.words.delivered(delivered.kind, delivered.name, notWritten);
    // A read or skill a test run couldn't try on what an unmade write would have returned.
    if (notWritten && afterUnwritten && !this.writes(step)) {
      return this.words.wouldAfterUnwritten(step.name);
    }
    if (notWritten) return this.words.wouldWrite(step.name, standIn);
    const catalog = this.ctx.catalog ?? {};
    const template =
      step.kind === "skill"
        ? lookupSkill(step.skill, catalog)?.summary
        : catalog.tools?.[step.tool]?.summary;
    if (template) {
      try {
        const line = renderSummary(template, output, this.ctx.run.language);
        if (line) return line;
      } catch {
        // A broken template falls back to the label: the timeline never shows model text.
      }
    }
    return `${clientLabel(step)}: ${this.words.done}`;
  }

  /**
   * Whether a step's own work is a write to a client's tool: an action step whose tool the catalog
   * says is external, or doesn't know (a write, to be safe in what the timeline says). Skills: no.
   */
  writes(step: SkillStep | ActionStep): boolean {
    if (step.kind === "skill") return false;
    const spec = this.ctx.catalog?.tools?.[step.tool];
    return spec === undefined || spec.sideEffect === "external";
  }

  /**
   * Records an outcome on the step's row (inside the caller's `do`) and returns it, turning a
   * test run's approval into "would have done": test runs never wait on, or make, a write.
   */
  async settle(
    step: SkillStep | ActionStep,
    stepRunId: string,
    outcome: StepOutcome,
    rejected: boolean,
    // R3: a write that went ahead without an answer says so on its row.
    extra: Pick<StepRunUpdate, "proceededWithoutAnswer" | "externalActionId"> = {},
  ): Promise<StepOutcome> {
    // A test run with people in it waits for the test person's decision; the port never makes
    // the write once they approve (it comes back done, `notWritten`).
    const done: StepOutcome =
      outcome.kind === "approval" && this.testRun && !this.testPeople
        ? { kind: "done", output: outcome.output ?? null, notWritten: true }
        : outcome;
    // Audit 4.4: an output too large to hand on fails the step on its one row, saying why.
    if (done.kind === "done") {
      const bytes = jsonBytes(done.output);
      if (bytes > STEP_OUTPUT_MAX_BYTES) {
        const error = `its output is ${Math.ceil(bytes / 1024)} KiB, over the ${STEP_OUTPUT_MAX_BYTES / 1024} KiB a step may hand on`;
        return this.settle(step, stepRunId, { kind: "failed", error }, rejected, extra);
      }
    }
    // P-6: a person who ended the step (a live conversation) turned it down (§1.68).
    const turnedDown = rejected || (done.kind === "done" && done.declined === true);
    let update: StepRunUpdate;
    switch (done.kind) {
      case "done":
        update = {
          status: turnedDown ? "skipped" : "succeeded",
          output: done.output,
          summary: this.summaryFor(
            step,
            done.output,
            turnedDown,
            this.testRun && done.notWritten === true,
            done.standIn === true,
            done.afterUnwritten === true,
          ),
          ...extra,
        };
        if (done.costUsd !== undefined) update.costUsd = done.costUsd;
        if (done.tokensIn !== undefined) update.tokensIn = done.tokensIn;
        if (done.tokensOut !== undefined) update.tokensOut = done.tokensOut;
        break;
      case "approval":
        update = {
          status: "waiting",
          // Not done yet: "Itemize the bill", never the done label "Itemized the bill".
          summary: `${stepStateLabel(step, false)}: ${
            // P-4: a conversation handed to a person waits for their answer (§1.66).
            done.pending.waitingFor === "answer"
              ? this.words.waitingForAnswer
              : this.words.waitingForApproval
          }`,
        };
        break;
      case "waiting":
        update = {
          status: "waiting",
          summary: `${stepStateLabel(step, false)}: ${
            done.wait.reason === "release"
              ? this.words.waitingForRelease
              : done.wait.reason === "change"
                ? "checking a change it started"
                : "waiting for a reply"
          }`,
        };
        break;
      case "escalated":
        update = {
          status: "failed",
          error: `escalated: ${done.reason}`,
          summary: `${stepStateLabel(step, false)}: ${this.words.needsOperator}`,
        };
        break;
      case "failed":
        update = {
          status: "failed",
          error: done.error,
          summary: `${stepStateLabel(step, false)}: ${this.words.failed}`,
        };
        break;
    }
    await this.ctx.log.update(stepRunId, update);
    return done;
  }

  /**
   * R3: a read, skill or write step, with its checks in order: confer, then approval, then the
   * step's write, then notify. A write confers on its input before it is proposed. A skill that
   * proposes a write confers on it before its approval is decided (the gate's approval, in the
   * check's mode, deadlines and `ifNoAnswer`), so the write follows both. A read, or a skill that
   * proposed no write, runs first, confers on its output, and its approval is a sign-off of that
   * output.
   */
  async workStep(
    step: WorkStep,
    name: string,
    frame: Frame,
    mapInput?: (input: unknown) => unknown,
    binding?: { connector: string; connectionId: string },
  ): Promise<void> {
    // Skill model (2026-11-10): an action resolves to its tool first (durably), then runs exactly
    // as a write step calling that tool, its input mapped to the tool's when each attempt starts.
    if (step.kind === "write" && step.action !== undefined) {
      const { action, via: _via, ...rest } = step;
      const resolved = await this.resolveAction(name, action, step.via);
      const concrete: processes.WriteStep = {
        ...rest,
        tool: resolved.tool,
        name: processes.actionStepLabel(action, resolved.connector, step.name),
      };
      return this.workStep(
        concrete,
        name,
        frame,
        (input) => processes.actionToolInput(action, resolved.tool, input),
        resolved.connectionId
          ? { connector: resolved.connector, connectionId: resolved.connectionId }
          : undefined,
      );
    }
    // The step model: a merged action that isn't one of today's write actions resolves to its tool
    // for this run's agent first (durably), then runs as a step calling that tool, through the gate.
    if (
      (step.kind === "read" || step.kind === "write") &&
      step.tool !== undefined &&
      this.stepModel?.merged.has(step)
    ) {
      const action = step.tool;
      const resolved = await this.resolveMerged(name, action);
      const concrete = { ...step, tool: resolved.tool } as WorkStep;
      this.mergedCalls.set(concrete, { action, connector: resolved.connector });
      const port = this.ctx.agent;
      // The action's input in the words of the tool it resolved to (the merge's mappings).
      const toTool = (input: unknown) => {
        const own = mapInput ? mapInput(input) : input;
        return port.mergedInput ? port.mergedInput(action, resolved.connector, own) : own;
      };
      return this.workStep(
        concrete,
        name,
        frame,
        toTool,
        resolved.connectionId
          ? { connector: resolved.connector, connectionId: resolved.connectionId }
          : binding,
      );
    }
    const source = this.source(step);
    const checks = step.checks;
    const check = checks?.approval;
    // A read, or a skill the catalog knows writes nothing and contacts nobody: its output exists
    // when its approval is asked (the validator's rule), so the approval signs off that output.
    const readLike = processes.outputBeforeChecks(step, this.typing());
    let runs: WorkStep = step;
    let custom: processes.CustomizedSkill | undefined;
    if (step.kind === "skill" && step.customize) {
      custom = this.customized(step, step.customize);
      // The step's two layers; the skill's defaults and the agent's own settings for the skill
      // are the runtime's, beneath them (run-agent's `resolveSkillSettings`).
      const settings = processes.stepSkillSettings(
        { settings: [] },
        { step: step.settings, customization: custom.settings },
      );
      // DECISION: a step `model` beats the customization's.
      const model = step.model ?? step.customize.model;
      runs = {
        ...step,
        ...(Object.keys(settings).length > 0 ? { settings } : {}),
        ...(model ? { model } : {}),
      };
    }
    // Only the customized output's fields, when the customization keeps some.
    const shape = (output: unknown): unknown =>
      custom && step.kind === "skill" && step.customize?.keep
        ? keptFields(output, custom.definition.output)
        : output;

    // Confer: before a write step's write is proposed (once), before each write a skill proposes
    // (its own durable names), or else once on a read's or skill's output. `conferred` is the
    // latest verdicts, which the approval's and notifications' conditions read.
    let conferred: ConferEntry[] | undefined;
    let outputConferred = false;
    let proposalConferred = false;
    const conferOn = async (
      at: string,
      data: { input: unknown; output?: unknown; own?: { id: string; output: unknown } },
    ) => {
      if (!checks?.confer) return;
      conferred = await this.confer(step, at, frame.scope, checks.confer, data);
    };
    const input = () => this.inputOf(step, frame);
    if (step.kind === "write") await conferOn(name, { input: input() });
    const conferOutput = async (output: unknown) => {
      // A skill whose proposed writes were conferred on isn't conferred on again.
      if (outputConferred || proposalConferred) return;
      outputConferred = true;
      await conferOn(name, { input: input(), output, own: { id: step.id, output } });
    };

    // The approval is planned (who is away known).
    const plan = check ? await this.approverPlan(name, check) : undefined;
    const firstWho = plan?.approvers.find((a) => !a.away)?.who ?? null;
    let gate = gateApproval(check, plan ? firstWho : undefined);
    // An approval limited to some runs (`when`) doesn't apply on the others: the gate decides
    // those as `not_required` (still held to the matrix, the grant and the mode, §9.5). A sign-off's
    // `when` reads the step's own output, after it runs (below). Before the run, a `when` that
    // reads what isn't there yet (a skill's verdicts, which come after its proposal) applies.
    // DECISION: the gate takes a write's approval before the skill runs, so a `when` that reads
    // the verdicts of the confer on a skill's proposed write keeps the approval required: once
    // the write is proposed, only the gate could loosen it, and it has already decided. Where the
    // `when` can still decide after the confer (the sign-off of a skill that proposed no write),
    // it is read there. A verdict never loosens a write.
    if (gate && check?.when && !(plan && readLike)) {
      const applies = await this.runner.do(`${name}:approval:when`, async () =>
        approvalApplies(
          check.when as NonNullable<typeof check.when>,
          checkScope(frame.scope, undefined, conferred),
        ),
      );
      if (!applies) gate = { ...gate, required: "not_required" };
    }
    const view = workView(runs, gate);
    const approval: Approval =
      view.kind === "action" ? view.approval : (view.approval ?? DEFAULT_APPROVAL);
    // A test run: what this step reads from writes the test never made (none in a live run).
    const afterUnwritten = this.restsOnUnwritten(step, frame);
    const opts: WorkOptions = {
      ...(afterUnwritten.length > 0 ? { afterUnwritten } : {}),
      // Any write the step proposes is signed in the native check's mode (a read-like skill's too,
      // should it propose one after all).
      ...(plan ? { plan } : {}),
      ...(check ? { ownApproval: true } : {}),
      ...(step.kind === "skill" && step.customize ? { customize: step.customize } : {}),
      ...(step.kind === "skill" && step.reshape ? { reshape: step.reshape } : {}),
      // The step model: a Loop's reads (Get actions only) and limits, for the runtime's loop.
      ...(source?.kind === "loop"
        ? { loop: loopRequest(source, (a) => this.actionKind(a) === "get") }
        : {}),
      nodeType: step.kind,
      // R6: the owner watches the step itself.
      watched: step,
      // v0.26: the goal check, before the run takes the next step: a fork's path or an End that
      // fails right after this step.
      ...(frame.next?.kind === "if" || frame.next?.kind === "stop"
        ? {
            lookahead: (output: unknown) =>
              endsShortAfter(frame.next as processes.Step, step.id, output, frame.scope),
          }
        : {}),
      verdicts: () => conferred,
      ...(mapInput ? { mapInput } : {}),
      ...(binding ? { binding } : {}),
    };
    if (step.kind === "skill" && checks?.confer) {
      opts.beforeApproval = async (proposal) => {
        proposalConferred = true;
        await conferOn(proposal.at, { input: proposal.input, output: proposal.output });
      };
    }
    if (step.kind !== "write" && checks?.confer) {
      opts.afterRun = async (output) => {
        // A request for help isn't the step's result: it is conferred on once answered.
        if (needsHelpOf(output)) return;
        await conferOutput(shape(output));
      };
    }
    // Wave 5: how it ended, for a later `if` (`steps.<id>.outcome`, `.approval`, `.confer`).
    let approvals: ApprovalRecord[] = [];
    const recorded = (outcome: string, extra: processes.StepRecord = {}): processes.StepRecord => ({
      outcome,
      approval: processes.combinedApproval(approvals),
      ...(conferred ? { confer: processes.conferRecord(conferred) } : {}),
      ...extra,
    });
    let output: unknown;
    let proposed: boolean;
    let stepRunId: string;
    let why: NotRun | undefined;
    try {
      const done = await this.work(view, name, frame, approval, opts);
      approvals = done.approvals ?? [];
      if (!done.ran) {
        this.record(frame, step, done.output, recorded(done.why), afterUnwritten.length > 0);
        return;
      }
      output = done.output;
      proposed = done.proposed;
      stepRunId = done.stepRunId;

      // R3: a native skill that couldn't do it asks the lead, then runs once more with the answer.
      // Wave 4: so does a native read or write step whose tool asked (a recorded script whose page
      // changed answers `needsHelp`, docs/plan.md §1.86 "Scripts (wave 4)").
      // DECISION: any work step's `needsHelp` output asks.
      const helped = await this.needsHelp(view, name, frame, approval, done, opts);
      output = helped.output;
      proposed = helped.proposed;
      why = helped.why;
      if (helped.approvals) approvals = [...approvals, ...helped.approvals];
    } catch (error) {
      // Wave 5 review: a skill or write whose failure came with a write made, or one that may have
      // been (the runtime's `notWritten` missing on a failed action), is never gone on past, here
      // or by a loop or sub-process around it: the run ends there and the operator checks it.
      if (
        step.kind !== "read" &&
        continuable(error) &&
        error.result.nodeId === name &&
        (await this.wrote(name))
      ) {
        throw new RunEnd(error.result);
      }
      // Wave 5: `onError: continue` goes on past a failure the step reported, its row already
      // failed; it records the outcome and a plain reason. Nothing is retried, and nothing was
      // written (`wrote` above; a write that may have happened, `finishWork` never lets past).
      if (!this.continues(step) || !continuable(error) || error.result.nodeId !== name) throw error;
      approvals = [...approvals, ...(error.continued.approvals ?? [])];
      this.record(
        frame,
        step,
        null,
        recorded(error.continued.outcome, {
          error: processes.plainError(
            error.continued.error,
            error.continued.outcome === "needs_help" ? "needs_help" : undefined,
          ),
        }),
        afterUnwritten.length > 0,
      );
      return;
    }
    output = shape(output);
    // The step model: a merged action's output back in the action's words, whichever tool ran.
    const merged = this.mergedCalls.get(step);
    if (merged && this.ctx.agent.mergedOutput) {
      output = this.ctx.agent.mergedOutput(merged.action, merged.connector, output);
    }

    if (step.kind !== "write" && checks?.confer) await conferOutput(output);
    // The sign-off: a read's, or a skill's that proposed no write (a proposed write was signed
    // through the gate above, in the check's mode). A write step's approval is only ever the
    // gate's.
    // Collect reports: a report's link is signed as its reach-out's plan (or goes unsent), never
    // signed off again once it has run.
    const signOff =
      plan && step.kind !== "write" && !proposed && !this.reportAsks.has(step) ? plan : undefined;
    const signs =
      signOff &&
      gate?.required !== "not_required" &&
      (!check?.when ||
        (await this.runner.do(`${name}:signoff:when`, async () =>
          approvalApplies(
            check.when as NonNullable<typeof check.when>,
            checkScope(frame.scope, { id: step.id, output }, conferred),
          ),
        )));
    if (signOff && signs) {
      const decided = await this.signOff(step, name, stepRunId, signOff, output);
      if (decided.approval) approvals = [...approvals, decided.approval];
      if (!decided.go) {
        this.record(
          frame,
          step,
          null,
          recorded(decided.why ?? "rejected"),
          afterUnwritten.length > 0,
        );
        return;
      }
    }
    if (checks?.notify?.length) {
      const scope = checkScope(frame.scope, { id: step.id, output }, conferred);
      for (const [i, n] of checks.notify.entries()) {
        await this.notice(n, `${name}:notify:${i}`, scope, clientLabel(view));
      }
    }
    // DECISION (wave 5): a read that found nothing is `empty` (`processes.isEmptyOutput`); a re-run
    // after help that was turned down keeps the output it had and says why.
    const ended =
      why ?? (step.kind === "read" && processes.isEmptyOutput(output) ? "empty" : "done");
    // A test run's write was never made (test runs make none): its output, and what reads it, is
    // only what the write would have returned.
    this.record(frame, step, output, recorded(ended), proposed || afterUnwritten.length > 0);
  }

  /**
   * Skill model (2026-11-10): the tool an action write step runs with for this run's agent
   * (`AgentPort.resolveAction`), resolved once in a durable step (`<name>:action`), so a replay,
   * and every attempt and approval of the step, resolve the same way.
   */
  // DECISION: an action that doesn't resolve (its connection unbound since publish, two without
  // `via`) fails the step before anything is proposed, like a tool that isn't registered; nothing
  // was written, and the run ends there (it isn't a failure `onError: continue` goes on past).
  async resolveAction(
    name: string,
    action: processes.WriteAction,
    via: string | undefined,
  ): Promise<Exclude<ResolvedAction, { refused: string }>> {
    const label = processes.ACTION_SPECS[action].label;
    const port = this.ctx.agent.resolveAction;
    if (!port) throw new Error(`refused: ${label} can't run here: nothing resolves it to a tool`);
    const r = await this.runner.do(`${name}:action`, () =>
      port.call(this.ctx.agent, {
        run: this.ctx.run,
        nodeId: name,
        action,
        ...(via !== undefined ? { via } : {}),
      }),
    );
    if ("refused" in r) throw new Error(`refused: ${r.refused}`);
    if (processes.actionTool(action, r.connector) !== r.tool) {
      throw new Error(`refused: ${label} doesn't run with ${r.tool}`);
    }
    return r;
  }

  /**
   * The step model: the tool a merged action (`spreadsheet.rows.append`) runs on for this run's
   * agent (`AgentPort.resolveMerged`), resolved once in a durable step (`<name>:action`), as an
   * action write step's is. One that doesn't resolve fails the step before anything is proposed.
   */
  async resolveMerged(
    name: string,
    action: string,
  ): Promise<Exclude<ResolvedAction, { refused: string }>> {
    const port = this.ctx.agent.resolveMerged;
    if (!port) throw new Error(`refused: ${action} can't run here: nothing resolves it to a tool`);
    const r = await this.runner.do(`${name}:action`, () =>
      port.call(this.ctx.agent, { run: this.ctx.run, nodeId: name, action }),
    );
    if ("refused" in r) throw new Error(`refused: ${r.refused}`);
    if (!Object.values(steps.mergedAction(action)?.tools ?? {}).includes(r.tool)) {
      throw new Error(`refused: ${action} doesn't run with ${r.tool}`);
    }
    return r;
  }

  /** The step model: an action's kind, from the catalog's tools (absent: unknown). */
  actionKind(action: string): steps.ActionKind | undefined {
    return catalogKindOf(this.ctx.catalog?.tools)(action);
  }

  /**
   * A step's input resolved over the run; hand off: the entry step of a run a hand-off started
   * takes the input handed over instead (data, never rendered as a template: invariant 9).
   */
  inputOf(step: { id: string; input: unknown }, frame: Frame): unknown {
    const start = this.ctx.start;
    if (start && frame.prefix === "" && step.id === start.at) return start.input;
    const resolved = resolveTemplate(step.input, frame.scope);
    // The step model: a Do step's incoming side (stream G). Its translation runs on the resolved
    // input, in code, and the `_` source keys that bring whole earlier outputs in never reach the
    // engine. A field the translation can't fill fails the step in plain words.
    const v5 = this.stepModel?.byId.get(step.id);
    if (v5?.kind !== "do" || !isPlainObject(resolved)) return resolved;
    const t = steps.applyTranslation(
      incomingTranslation(v5) ? v5 : {},
      resolved as Record<string, unknown>,
      { today: this.today ?? "" },
    );
    const problem = t.problems[0];
    if (problem) {
      throw new Error(
        `what comes into "${v5.name}" can't be translated: ${problem.field}: ${problem.message}`,
      );
    }
    this.requireFilled(v5, t.input);
    return this.converted(v5, t.input);
  }

  /**
   * The step model: a Do step's input in the form its action or skill takes, by the conversions
   * the publish checks allow (`steps.fitShape`): money as its amount when the currencies agree, a
   * number as a decimal string. One place, so publish and run agree; the connector's own money
   * fallback (`moneyAsDecimals`) stays a last resort. A conversion that would lose an amount's
   * currency fails the step, naming why.
   */
  converted(v5: steps.DoStep, input: Record<string, unknown>): Record<string, unknown> {
    if (!v5.uses) return input;
    const schema = processes.usesInputSchema(this.ctx.catalog ?? {}, v5.uses);
    if (!schema) return input;
    const c = steps.convertToShape(input, steps.schemaShape(schema));
    const problem = c.problems[0];
    if (problem) throw new Error(`what comes into "${v5.name}" can't be used: ${problem}`);
    return c.value as Record<string, unknown>;
  }

  /**
   * A v5 Do step's required input that came from another step or the trigger and arrived empty
   * fails the step here, naming the field and where it should have come from, before the tool or
   * skill refuses it in its own words (staging, 2026-11-27: "Check the items" failed on its tool's
   * "vendorId: expected string, received undefined", three steps from the cause).
   */
  requireFilled(step: steps.DoStep, input: Record<string, unknown>) {
    if (!step.uses) return;
    const schema = processes.usesInputSchema(this.ctx.catalog ?? {}, step.uses);
    const required = (schema as { required?: unknown } | undefined)?.required;
    if (!Array.isArray(required)) return;
    for (const field of required) {
      if (typeof field !== "string") continue;
      const value = input[field];
      // DECISION (2026-11-28): only nothing at all (undefined, null) fails here; an empty text
      // may be a real value (an email with no words), and the tool's own check still holds.
      if (value !== undefined && value !== null) continue;
      const raw = step.input[field];
      const ref = typeof raw === "string" ? /^\{\{\s*([^{}]+?)\s*\}\}$/.exec(raw)?.[1] : undefined;
      if (!ref) continue;
      const [head, id] = ref.split(".");
      const from =
        head === "steps" && id !== undefined
          ? `"${this.stepModel?.byId.get(id)?.name ?? id}"`
          : head === "trigger"
            ? "what started the run"
            : head === "item"
              ? "the item this step is working on"
              : ref;
      throw new Error(
        `"${step.name}" can't run: ${field} is empty. It comes from {{${ref}}} (${from}), which gave nothing there.`,
      );
    }
  }

  /** A work step's input for an attempt: resolved, and as an action's tool takes it. */
  stepInput(step: SkillStep | ActionStep, frame: Frame, opts: WorkOptions): unknown {
    const input = this.inputOf(step, frame);
    return this.withContinuationHelp(step, frame, opts.mapInput ? opts.mapInput(input) : input);
  }

  /**
   * §10.26 (v0.26): a continuation's help for the step it names (`resume.help.at`), beside its
   * input as `help`, as the re-run after the lead's answer has it (`needsHelp`): data, which the
   * runtime hands the skill as such (invariant 9). A step reused from the run continued never gets
   * here; one whose input isn't an object can't hold the words and fails, saying so.
   */
  // DECISION: every attempt at the named step in this run gets the words (each item of a loop,
  // an oversight retry, the confer before its approval), so whatever reads the step's input reads
  // the same one. Only a skill step takes them (a tool's input is the tool's own: the API refuses
  // help for a step that isn't an AI step, `continuationPlan`); steps inside a use step's
  // automation are never named, their ids being its own.
  withContinuationHelp(step: SkillStep | ActionStep, frame: Frame, input: unknown): unknown {
    const help = this.ctx.resume?.help;
    if (!help || help.at !== step.id || frame.automation || !("skill" in step)) return input;
    if (!isPlainObject(input)) {
      throw new Error(
        "the continuation's help can't be handed to this step: its input isn't an object",
      );
    }
    return { ...input, help: help.words };
  }

  /**
   * Wave 5 review: whether a failed step's writes were made, or may have been (`AgentPort
   * .stepWrites`, read once in a durable step so a replay decides the same way).
   */
  // DECISION (wave 5 review): `onError: continue` goes on past a skill's or a write's failure only
  // when every write the step proposed is known not to have been made (the gate refused it, its
  // input was invalid, its release was refused, its connection was gone, the connector said the
  // provider turned it down): what the external actions say, not the error's words. A skill that
  // made any write and then failed doesn't go on: the run ends with its writes done.
  async wrote(name: string): Promise<boolean> {
    const port = this.ctx.agent.stepWrites;
    if (!port) return false;
    return this.runner.do(`${name}:writes`, () =>
      port.call(this.ctx.agent, { run: this.ctx.run, nodeId: name }),
    );
  }

  /** What the catalog says about skills and tools, as core's typing reads it. */
  typing(): Parameters<typeof lookupSkill>[1] {
    const catalog = this.ctx.catalog ?? {};
    return {
      ...(catalog.skills ? { skills: catalog.skills } : {}),
      ...(catalog.tools ? { tools: catalog.tools } : {}),
    };
  }

  /**
   * A skill step's customization, checked against the catalog's definition
   * (`processes.customizeSkill`, which throws naming every problem): the step fails before it runs.
   */
  // DECISION: a customization the executor can't check (the skill isn't in the catalog), or one
  // that adds instructions or rule rows for a port that doesn't apply them, fails the step: it
  // would otherwise run without what the step says, silently.
  customized(
    step: processes.SkillStep,
    customization: processes.SkillCustomization,
  ): processes.CustomizedSkill {
    const def = lookupSkill(step.skill, this.ctx.catalog ?? {});
    if (!def) {
      throw new Error(
        `the skill ${step.skill} isn't in the catalog, so the step's changes to it can't be checked`,
      );
    }
    const custom = processes.customizeSkill(def, customization);
    if (
      (customization.addInstructions !== undefined || customization.rules !== undefined) &&
      this.ctx.agent.appliesCustomization !== true
    ) {
      throw new Error(
        "the step adds instructions or rule rows to its skill, but the agent port doesn't apply them",
      );
    }
    return custom;
  }

  /**
   * A native approval's approvers, who is away known before the step runs (a durable step, only
   * when stored hours can say so): an away approver is skipped at once, never waited for.
   */
  async approverPlan(name: string, check: processes.ApprovalCheck): Promise<ApprovalPlan> {
    const list: NonNullable<processes.ApprovalCheck["approvers"]> =
      check.approvers && check.approvers.length > 0 ? check.approvers : [{}];
    if (!this.ctx.hours || list.every((a) => !a.who)) {
      return { check, approvers: list.map((a) => ({ ...a, away: false })) };
    }
    const away = await this.runner.do(`${name}:approvers`, async () =>
      Promise.all(list.map((a) => (a.who ? this.isAway(a.who) : false))),
    );
    return { check, approvers: list.map((a, i) => ({ ...a, away: away[i] === true })) };
  }

  /**
   * A skill or action step (as the ports see it) and its approvals and oversight. Returns its
   * output, or that it was turned down or skipped (nothing after it in the step runs).
   */
  async work(
    step: SkillStep | ActionStep,
    name: string,
    frame: Frame,
    approval: Approval,
    opts: WorkOptions,
  ): Promise<WorkDone> {
    // v0.13 W2-I: run oversight (ARCHITECTURE §10.11; docs/plan.md §1.54). Without a port, or when
    // this step's failures aren't reviewed, the first attempt is the only one, exactly as before.
    if (this.oversees(opts)) {
      return this.settleOverseen(
        step,
        name,
        approval,
        await this.overseen(step, name, frame, approval, opts),
        opts,
      );
    }
    // Wave 6: the owner doesn't watch this step (it is off, or the step's review is): recorded too.
    const unwatched = (attemptOutcome: OwnerCheckAttempt) =>
      this.recordCheck(
        name,
        {
          attempt: 1,
          result: "not_watched",
          attemptOutcome,
          signals: [],
          reason: opts.watched?.review === "off" ? "step_off" : "owner_off",
        },
        frame,
      );
    let only: Attempt;
    try {
      only = await this.attempt(step, name, frame, approval, undefined, opts);
    } catch (error) {
      // Wave 6 review: a run a person ended during the attempt records its check too.
      await unwatched(error instanceof RunEnd ? endedOutcome(error) : "failed");
      throw error;
    }
    await unwatched(attemptOutcomeOf(only));
    return this.finishWork(name, approval, only);
  }

  /** What the owner's loop came to, as the step's end (`work`'s rules). */
  async settleOverseen(
    step: SkillStep | ActionStep,
    name: string,
    approval: Approval,
    done: Awaited<ReturnType<Executor["overseen"]>>,
    opts: WorkOptions,
  ): Promise<WorkDone> {
    if (done.kind === "thrown") {
      if (done.diagnosis === undefined) throw done.error;
      const reason = message(done.error);
      await this.recordFailure(step as unknown as processes.Step, name, reason);
      throw new RunEnd({
        status: "failed",
        reason,
        nodeId: name,
        errorKey: ownerErrorKey(opts.watched, reason),
        diagnosis: done.diagnosis,
      });
    }
    if (done.kind === "skipped") return { ran: false, output: null, why: "skipped" };
    // v0.13 M32: stopped at a checkpoint, before the write it feeds.
    if (done.kind === "cancelled") {
      throw new RunEnd({
        status: "cancelled",
        reason: done.reason,
        nodeId: name,
        ...withDiagnosis(done.diagnosis),
      });
    }
    return this.finishWork(name, approval, done.attempt, done.diagnosis);
  }

  /**
   * How the step's last attempt ended decides the run (unchanged by oversight). Wave 5: a failure
   * it reported carries what `onError: continue` needs (`RunEnd.continued`), except one whose
   * write may have happened, which always ends the run (a person checks it, never a route).
   */
  finishWork(
    name: string,
    approval: Approval,
    { outcome, rejected, skipped, unanswered, stepRunId, proposed, approvals = [] }: Attempt,
    diagnosis?: string,
  ): WorkDone {
    if (outcome.kind === "escalated") {
      const reason = `escalated: ${outcome.reason}`;
      throw new RunEnd(
        { status: "failed", reason, nodeId: name },
        { outcome: "failed", error: reason, approvals },
      );
    }
    if (outcome.kind === "failed") {
      throw new RunEnd(
        {
          status: "failed",
          reason: outcome.error,
          nodeId: name,
          // v0.13 W2-I: the last decision's note, for `run.failed` (operator side only).
          ...(diagnosis === undefined ? {} : { diagnosis }),
        },
        // DECISION (wave 5): a failure whose write may have happened (the connector's
        // `UnconfirmedWriteError`) is never gone on past: the action is with the operator to check,
        // and a recovery path must not run beside a write that may be there.
        processes.writeMayHaveHappened(outcome.error)
          ? undefined
          : { outcome: "failed", error: outcome.error, approvals },
      );
    }
    if (outcome.kind !== "done") throw new Error("unreachable");
    if (rejected && approval.onReject === "stop" && !skipped) {
      // DECISION: a rejected write ends the run as `cancelled` (a person's decision, not a fault).
      throw new RunEnd({ status: "cancelled", reason: "rejected", nodeId: name });
    }
    if (rejected) {
      return {
        ran: false,
        output: outcome.output,
        why: unanswered ? "no_answer" : "rejected",
        approvals,
      };
    }
    return { ran: true, output: outcome.output, stepRunId, proposed: proposed === true, approvals };
  }

  /**
   * One attempt at a skill or action step: the step, then its approvals and waits. The first
   * attempt's durable names are the step's own (`name`, `name:approval:n`); v0.13 W2-I: an
   * oversight retry's are under `${name}:retry:${seq}`, on the same step_run row.
   */
  async attempt(
    step: SkillStep | ActionStep,
    name: string,
    frame: Frame,
    approval: Approval,
    retry: AttemptRetry | undefined,
    opts: WorkOptions,
  ): Promise<Attempt> {
    const { run, agent, log } = this.ctx;
    const at = retry ? (retry.at ?? `${name}:retry:${retry.seq}`) : name;
    const keyNode = retry && retry.keyNode !== name ? retry.keyNode : undefined;
    const first = await this.runner.do(
      at,
      async (tried) => {
        // Skill model: an action's input the tool can't take is refused before anything is sent.
        let input: unknown;
        let refused: string | undefined;
        try {
          // Supervisor audit (2026-12-06): an owner's input for a step whose action input the
          // tool refused is the action's, so it becomes the tool's as the step's own does.
          input = retry
            ? retry.map && opts.mapInput
              ? opts.mapInput(retry.input)
              : retry.input
            : this.stepInput(step, frame, opts);
        } catch (error) {
          if (!(error instanceof processes.ActionInputError)) throw error;
          input = retry ? retry.input : this.inputOf(step, frame);
          refused = `refused: ${error.message}`;
        }
        const start = {
          runId: run.id,
          nodeId: name,
          nodeType: opts.nodeType ?? step.kind,
          input,
          // v0.13 W2-I
          ...(retry ? { attempt: retry.seq + 1 } : {}),
          // v0.14 W4-B: a platform retry of this attempt is one more attempt on the step's row.
          ...((tried?.attempt ?? 1) > 1 ? { retried: true } : {}),
        } as const;
        const stepRunId = await log.start(
          step.kind === "skill" ? { ...start, skillRef: step.skill } : start,
        );
        const request = {
          run,
          nodeId: name,
          stepRunId,
          input,
          approval,
          // Signed record saves: whether `approval` is the step's own or the filled-in default.
          ...(opts.ownApproval ? { ownApproval: true } : {}),
          // v0.12 W2-B: an automation's step runs as the using agent, with the automation's skills.
          ...(frame.automation ? { automation: frame.automation } : {}),
          // v0.13 W2-I
          ...(keyNode ? { keyNode } : {}),
          // Follow-up 2: a platform retry of this attempt (its budgets go on from the earlier try).
          ...((tried?.attempt ?? 1) > 1 ? { retried: true } : {}),
        };
        const after = this.testRun ? (opts.afterUnwritten ?? []) : [];
        const ran: StepOutcome =
          refused !== undefined
            ? { kind: "failed", error: refused }
            : step.kind === "skill"
              ? await agent.runSkill({
                  ...request,
                  step,
                  // R3: the runtime applies a v4 step's added instructions and rule rows.
                  ...(opts.customize ? { customize: opts.customize } : {}),
                  // Reshape data (2026-11-11): the step's mapping, which the runtime runs.
                  ...(opts.reshape ? { reshape: opts.reshape } : {}),
                  // The step model: a Loop, reads only (§8).
                  ...(opts.loop ? { loop: opts.loop } : {}),
                })
              : await agent.runAction({
                  ...request,
                  step,
                  ...(opts.binding ? { binding: opts.binding } : {}),
                  // A test run: a write on what an unmade write would have returned.
                  ...(after.length > 0 ? { afterUnwritten: true } : {}),
                });
        // DECISION (test runs never write, invariant 8): a test run's step that reads what a
        // write the test never made would have returned (a stand-in id, or nothing) and fails on
        // it is recorded as what it would have done, not as the run's failure: the record it
        // names only exists in a live run. Its error stays in its output for the operator, and
        // later steps that read it are treated the same way. A live run is unchanged.
        const outcome: StepOutcome =
          after.length > 0 && ran.kind === "failed"
            ? {
                kind: "done",
                output: { wouldHaveDone: true, afterUnwritten: [...after], error: ran.error },
                notWritten: true,
                afterUnwritten: true,
              }
            : ran;
        return { stepRunId, outcome: await this.settle(step, stepRunId, outcome, false) };
      },
      this.ctx.stepConfig,
    );

    const { stepRunId } = first;
    let outcome = first.outcome;
    let rejected = false;
    let skipped = false;
    let unanswered = false;
    const approvals: ApprovalRecord[] = [];
    // A test run's write comes back as done, recorded unmade.
    let proposed =
      outcome.kind === "approval" || (outcome.kind === "done" && outcome.notWritten === true);
    for (let n = 1; outcome.kind === "approval" || outcome.kind === "waiting"; n++) {
      if (outcome.kind === "waiting") {
        outcome = await this.awaitStep(
          step,
          name,
          stepRunId,
          outcome.wait,
          n,
          rejected,
          at,
          keyNode,
          opts.binding,
        );
        continue;
      }
      proposed = true;
      const pending = outcome.pending;
      const base = `${at}:approval:${n}`;
      // R3: a native skill's confer comes before the approval of each write it proposes: a later
      // proposal, a corrected retry's or the re-run after the lead's help, has its own.
      if (opts.beforeApproval) {
        await opts.beforeApproval({
          at: at === name && n === 1 ? name : base,
          input: retry ? retry.input : this.stepInput(step, frame, opts),
          output: outcome.output,
        });
      }
      const decided = await this.decideApproval(step, base, stepRunId, pending, approval, opts);
      const resolution = decided.resolution;
      // P-6: a withdrawn item (a conversation taken over) is no decision: the port goes on (§1.68).
      if (resolution.approved !== true && resolution.withdrawn !== true) rejected = true;
      if (decided.skip) skipped = true;
      // Wave 5: nobody answering is no person's no (`no_answer`, not `rejected`).
      if (decided.skip || decided.unanswered) unanswered = true;
      const decision = approvalRecord(decided);
      if (decision) approvals.push(decision);
      const extra = decided.proceeded
        ? {
            proceededWithoutAnswer: true,
            ...(pending.actionId ? { externalActionId: pending.actionId } : {}),
          }
        : {};
      outcome = await this.runner.do(
        `${base}:resume`,
        async () => {
          const next = await agent.resume({
            run,
            step,
            nodeId: name,
            stepRunId,
            pending,
            resolution,
          });
          return this.settle(step, stepRunId, next, rejected, extra);
        },
        this.ctx.stepConfig,
      );
    }
    // P-6: a step a person ended outside an approval takes its onReject (§1.68).
    if (outcome.kind === "done" && outcome.declined === true) rejected = true;
    return {
      stepRunId,
      outcome,
      rejected,
      ...(skipped ? { skipped } : {}),
      ...(proposed ? { proposed } : {}),
      ...(unanswered ? { unanswered } : {}),
      ...(approvals.length > 0 ? { approvals } : {}),
    };
  }

  /**
   * Who signs a write and what came of it. Without a plan (a step with no check),
   * the gate's item, its timeout, and no answer counts as not approved. With
   * one, the approval engine (`approve`), the gate's item asking the first approver present.
   */
  async decideApproval(
    step: SkillStep | ActionStep,
    base: string,
    stepRunId: string,
    pending: PendingApproval,
    approval: Approval,
    opts: WorkOptions,
  ): Promise<Decided> {
    const fallback = approval.timeout ?? this.ctx.approvalTimeout ?? DEFAULT_APPROVAL_TIMEOUT;
    // DECISION (owner, 2026-11-27): in a test run with people in it, the test person stands in for
    // every approver the check names, so their one answer on the port's item decides.
    if (!opts.plan || this.testPeople) {
      const resolution = await this.awaitResolution(base, pending.inboxItemId, fallback);
      // Wave 5: `unanswered` only says why (for the outcome); it decides as it always did.
      return resolution
        ? { resolution }
        : { resolution: { approved: false, by: null }, unanswered: true };
    }
    const { agent, run } = this.ctx;
    const ask: Asker | null = agent.askApprover
      ? async (b, who, deadline) => {
          const d = deadline ?? { after: fallback, hours: "clock", ifNoAnswer: "stop" };
          const asked = await this.runner.do(`${b}:ask`, async () => {
            const { dueAt, remindAt } = await this.dueOf(who, d);
            const made = await agent.askApprover?.({
              run,
              step,
              nodeId: b,
              stepRunId,
              pending,
              who,
              dueAt,
              ...(remindAt.length > 0 ? { remindAt } : {}),
            });
            if (!made) throw new Error("the agent port can't ask another approver");
            return { item: made.inboxItemId, dueAt };
          });
          return { item: asked.item, timeout: timeoutOf(d, asked.dueAt) };
        }
      : null;
    return this.approve(base, opts.plan, {
      ask,
      first: pending.inboxItemId,
      fallback,
      nameOf: (k) => (k === 0 ? base : `${base}:a${k}`),
    });
  }

  /**
   * The approval engine, for a write's gate approval and a read's or skill's sign-off alike: the
   * check's mode over the approvers present (away ones skipped), each on their own deadline, then
   * `ifNoAnswer` (an escalation asked first). `in_turn`: one at a time, the first answer decides.
   * `any`: everyone at once, the first answer decides. `all`: everyone at once, everyone's yes or
   * the first no. A reject is an answer: it ends the asking at once.
   */
  // DECISION: `all` with more than one approver present and no way to ask more than the gate's
  // one item (a port without `askApprover`) fails the step, the gate's item expired: one signature
  // must never stand for several (invariant 8). `in_turn` and `any` need one answer, so they ask
  // the gate's approver alone and `ifNoAnswer` applies when nobody answers.
  async approve(base: string, plan: ApprovalPlan, how: ApprovalAsking): Promise<Decided> {
    const present = plan.approvers.filter((a) => !a.away);
    const expireFirst = async () => {
      const first = how.first;
      if (!first) return;
      await this.runner.do(`${base}:expire`, async () => {
        await this.ctx.inbox.expire(first);
        return null;
      });
    };
    if (present.length === 0) {
      // Everyone is away: nobody is waited for, and the approval's `ifNoAnswer` applies.
      await expireFirst();
      return this.noAnswer(base, plan.check, how.ask);
    }
    const mode = plan.check.mode ?? "in_turn";
    const { ask } = how;
    if (mode === "all" && present.length > 1 && !ask) {
      await expireFirst();
      throw new Error(
        `the approval needs all ${present.length} approvers to sign, but the agent port can ask only one`,
      );
    }
    const askOne = async (
      k: number,
      a: PlannedApprover,
    ): Promise<{ b: string; item: string; timeout: Duration }> => {
      const b = how.nameOf(k);
      if (k === 0 && how.first) {
        return { b, item: how.first, timeout: await this.firstTimeout(base, a, how.fallback) };
      }
      if (!ask) throw new Error("the agent port can't ask another approver");
      return { b, ...(await ask(b, a.who ?? DEFAULT_APPROVER, a.deadline)) };
    };
    if (mode === "in_turn" || present.length === 1 || !ask) {
      // One at a time, in order; the next once the one before's deadline passes.
      for (const [k, a] of present.entries()) {
        if (k > 0 && !ask) break;
        const asked = await askOne(k, a);
        const resolution = await this.awaitResolution(asked.b, asked.item, asked.timeout);
        if (resolution) return { resolution };
        await this.tellPassed(asked.b, a, asked.item);
      }
      return this.noAnswer(base, plan.check, ask);
    }
    // `any` and `all`: everyone at once.
    const entries: { b: string; item: string; timeout: Duration; a: PlannedApprover }[] = [];
    for (const [k, a] of present.entries()) entries.push({ ...(await askOne(k, a)), a });
    const resolution = await this.awaitGroup(base, entries, mode);
    if (resolution) return { resolution };
    for (const e of entries) await this.tellPassed(e.b, e.a, e.item);
    return this.noAnswer(base, plan.check, ask);
  }

  /** How long the approver the gate asked has: their deadline (business: on their hours). */
  async firstTimeout(base: string, a: PlannedApprover, fallback: Duration): Promise<Duration> {
    const d = a.deadline;
    if (!d) return fallback;
    if (d.hours !== "business") return d.after;
    const { dueAt } = await this.runner.do(`${base}:due`, () =>
      this.dueOf(a.who ?? DEFAULT_APPROVER, d),
    );
    return untilDue(dueAt);
  }

  /** An approver's deadline passed: whoever it tells is told. */
  async tellPassed(b: string, a: PlannedApprover, item: string): Promise<void> {
    if (!a.deadline?.tell?.length) return;
    await this.runner.do(`${b}:tell`, async () => {
      await this.tell(a.deadline?.tell, {
        nodeId: b,
        inboxItemId: item,
        reason: `no answer from ${a.who ?? "the approver"} within ${a.deadline?.after}`,
      });
      return null;
    });
  }

  /** The approval's `ifNoAnswer` once nobody has answered (an escalation asked first). */
  async noAnswer(
    base: string,
    check: processes.ApprovalCheck,
    ask: Asker | null,
  ): Promise<Decided> {
    const notApproved: InboxResolution = { approved: false, by: null };
    const end = await this.escalate(base, check.ifNoAnswer ?? "stop", ask);
    if ("resolution" in end) return { resolution: end.resolution };
    // DECISION: `stop` on a write's approval is what a timeout always was: not approved, so the
    // step's `onReject` applies. A sign-off that
    // nobody answered ends the run as a timeout (`signOff`).
    if (end.ended === "stop") return { resolution: notApproved, unanswered: true };
    if (end.ended === "skip") return { resolution: notApproved, skip: true };
    return { resolution: { approved: true, by: null, proceeded: true }, proceeded: true };
  }

  /**
   * Several items at once (`any`, `all`): wakes on whichever answers, reads them all from the
   * inbox (the truth) in a durable step each round, and decides. `any`: the first answer. `all`:
   * everyone approving, or the first reject. Null once every open item's deadline has passed.
   */
  // DECISION: one waiter per item for the whole asking, raced; each round's decision is read in
  // its own durable step, so a replay decides the same way whichever stored wait wakes it first.
  async awaitGroup(
    base: string,
    entries: { b: string; item: string; timeout: Duration }[],
    mode: "any" | "all",
  ): Promise<InboxResolution | null> {
    const { inbox } = this.ctx;
    const waits = new Map<number, Promise<{ k: number; timedOut: boolean }>>();
    const timedOut = new Set<number>();
    const tries = new Map<number, number>();
    for (let round = 0; ; round++) {
      const answers = (
        await this.runner.do(`${base}:round:${round}`, () =>
          Promise.all(entries.map((e) => inbox.resolution(e.item))),
        )
      ).map((r) => (r ? InboxResolution.parse(r) : null));
      const decided = decideGroup(answers, mode);
      if (decided) {
        await this.runner.do(`${base}:close`, async () => {
          for (const [k, e] of entries.entries()) {
            if (answers[k]) await inbox.received(e.item);
            else await inbox.expire(e.item);
          }
          return null;
        });
        return decided;
      }
      const open = entries.map((_, k) => k).filter((k) => !answers[k] && !timedOut.has(k));
      if (open.length === 0) {
        await this.runner.do(`${base}:close`, async () => {
          for (const [k, e] of entries.entries()) {
            if (answers[k]) await inbox.received(e.item);
            else await inbox.expire(e.item);
          }
          return null;
        });
        return null;
      }
      for (const k of open) {
        if (waits.has(k)) continue;
        const e = entries[k] as (typeof entries)[number];
        const n = tries.get(k) ?? 0;
        tries.set(k, n + 1);
        const p = this.runner
          .waitForEvent(n === 0 ? `${e.b}:wait` : `${e.b}:wait:${n}`, {
            type: inboxEventType(e.item),
            timeout: e.timeout,
          })
          .then(
            () => ({ k, timedOut: false }),
            (error: unknown) => {
              if (!isWaitTimeout(error)) throw error;
              return { k, timedOut: true };
            },
          );
        p.catch(() => {});
        waits.set(k, p);
      }
      const woke = await Promise.race([...waits.values()]);
      waits.delete(woke.k);
      if (woke.timedOut) timedOut.add(woke.k);
    }
  }

  /**
   * A step waiting on something outside the run (a reach-out's reply): check-before-wait, then the
   * event or the timeout, then the port says what came of it (its record is the truth).
   */
  async awaitStep(
    step: SkillStep | ActionStep,
    name: string,
    stepRunId: string,
    wait: StepWait,
    n: number,
    rejected: boolean,
    // v0.13 W2-I: an oversight retry's durable names and key node.
    at: string = name,
    keyNode?: string,
    // Review: an action's resolved channel, for the run again after the wait.
    binding?: { connector: string; connectionId: string },
  ): Promise<StepOutcome> {
    const { agent, run } = this.ctx;
    const { waitDone, afterWait } = agent;
    if (!waitDone || !afterWait) {
      throw new Error(`step ${step.id} waits, but the agent port can't wait`);
    }
    const base = `${at}:wait:${n}`;
    const request = {
      run,
      step,
      nodeId: name,
      stepRunId,
      wait,
      ...(keyNode ? { keyNode } : {}),
      ...(binding ? { binding } : {}),
    };
    const done = await this.runner.do(`${base}:check`, () => waitDone.call(agent, request));
    let timedOut = false;
    if (!done) {
      try {
        await this.runner.waitForEvent(`${base}:wait`, {
          type: wait.eventType,
          timeout: wait.timeout,
        });
      } catch (error) {
        if (!isWaitTimeout(error)) throw error;
        timedOut = true;
      }
    }
    return this.runner.do(
      `${base}:resume`,
      async () => {
        const next = await afterWait.call(agent, { ...request, timedOut });
        return this.settle(step, stepRunId, next, rejected);
      },
      this.ctx.stepConfig,
    );
  }

  /**
   * Check-before-wait (docs/plan.md §1.2 "Waiting on inbox items"): the item may have been
   * resolved before the wait began, and its event would then never arrive. Null on timeout, after
   * marking the item expired.
   */
  async awaitResolution(
    base: string,
    inboxItemId: string,
    timeout: Duration,
  ): Promise<InboxResolution | null> {
    // Recorded once the run holds the resolution, so the cron stops re-sending its event.
    const received = async (resolution: InboxResolution) => {
      await this.runner.do(`${base}:received`, async () => {
        await this.ctx.inbox.received(inboxItemId);
        return null;
      });
      return resolution;
    };
    const early = await this.runner.do(`${base}:check`, () =>
      this.ctx.inbox.resolution(inboxItemId),
    );
    if (early) return received(InboxResolution.parse(early));
    try {
      const event = await this.runner.waitForEvent(`${base}:wait`, {
        type: inboxEventType(inboxItemId),
        timeout,
      });
      return received(InboxResolution.parse(event.payload ?? {}));
    } catch (error) {
      if (!isWaitTimeout(error)) throw error;
      await this.runner.do(`${base}:expire`, async () => {
        await this.ctx.inbox.expire(inboxItemId);
        return null;
      });
      // Audit 3.7: an item answered before the deadline is not expired (only open items are), and
      // its answer may still be inside its undo window, where `resolution` doesn't give it yet.
      // DECISION: the answer stands: the run waits out the rest of the window and takes it, as
      // the card shows it. An undo inside the window opens the item again, and it expires then.
      // DECISION (follow-up 6): a person may undo and sign again inside the hold, so the window
      // is waited out again, up to HOLD_ROUNDS times; after that the item expires as before.
      // DECISION (follow-up 5, the lead's): a run that passed `:expire` before these steps were
      // deployed runs them on its replay, so one whose item was signed inside its window may now
      // take that yes where its stored `:resume` said no. Accepted: the window is narrow (runs
      // whose approval timed out across the deploy) and the old outcome was the bug.
      const heldFor = this.ctx.inbox.heldFor;
      if (!heldFor) return null;
      for (let round = 1; round <= HOLD_ROUNDS; round++) {
        // The first round keeps the names the first release of this used, for runs in flight.
        const at = round === 1 ? base : `${base}:hold${round}`;
        const held = await this.runner.do(`${at}:held`, () =>
          heldFor.call(this.ctx.inbox, inboxItemId),
        );
        if (held === null) return null;
        // A second more than the database said, so the window has surely passed when it is read.
        if (held > 0) await this.runner.sleep(`${at}:hold`, `${Math.ceil(held) + 1} seconds`);
        const late = await this.runner.do(`${at}:late`, () =>
          this.ctx.inbox.resolution(inboxItemId),
        );
        if (late) return received(InboxResolution.parse(late));
        // Undone inside the window: open again. Expired, unless it was signed again meanwhile.
        await this.runner.do(`${at}:expire-late`, async () => {
          await this.ctx.inbox.expire(inboxItemId);
          return null;
        });
      }
      return null;
    }
  }

  // ── R3: confer, sign-off, notifications, help ─────────────────────────────────────────────────

  /**
   * Confer: each reviewer in order (a reviewer's `when` reads the verdicts before it), each its
   * own client-visible row (`${name}:confer:<n>`): "Checked by Dana: agree", "A second check:
   * agree" (never its model, prompt or cost). Advice only: the step's output is never changed.
   */
  async confer(
    step: WorkStep,
    name: string,
    base: RunContext,
    check: processes.ConferCheck,
    data: { input: unknown; output?: unknown; own?: { id: string; output: unknown } },
  ): Promise<ConferEntry[] | undefined> {
    const { run, log } = this.ctx;
    const scopeWith = (verdicts: ConferEntry[]) => checkScope(base, data.own, verdicts);
    if (check.when) {
      const applies = await this.runner.do(`${name}:confer:when`, async () =>
        evaluateRules(check.when as NonNullable<typeof check.when>, scopeWith([])),
      );
      if (!applies) return undefined;
    }
    const verdicts: ConferEntry[] = [];
    for (const [i, reviewer] of check.with.entries()) {
      const b = `${name}:confer:${i}`;
      if (reviewer.when) {
        const applies = await this.runner.do(`${b}:when`, async () =>
          evaluateRules(
            reviewer.when as NonNullable<typeof reviewer.when>,
            scopeWith([...verdicts]),
          ),
        );
        if (!applies) {
          verdicts.push(null);
          continue;
        }
      }
      if ("ai" in reviewer) {
        const entry = await this.runner.do(
          b,
          async () => {
            const id = await log.start({
              runId: run.id,
              nodeId: b,
              nodeType: "confer",
              input: { reviewer: "ai" },
            });
            // The focus is the reviewer's instruction: sent as written, never rendered with run
            // data (invariant 9). What its references stand for goes as data beside it.
            const focus = reviewer.ai.focus;
            const scope = scopeWith([...verdicts]);
            const refs = collectRefs(focus).refs;
            const references =
              refs.length > 0
                ? Object.fromEntries(refs.map((r) => [r.expr, resolvePath(scope, r.path)]))
                : undefined;
            const port = this.ctx.confer;
            // DECISION: without an AI reviewer wired, the verdict is `no_answer`: advice that never
            // came, which conditions can test; the step goes on (confer never blocks a step).
            const answer = port
              ? await port.ai({
                  run,
                  nodeId: b,
                  stepRunId: id,
                  stepId: step.id,
                  stepName: step.name,
                  focus,
                  ...(references ? { references } : {}),
                  ...(reviewer.ai.model ? { model: reviewer.ai.model } : {}),
                  ...(step.kind === "skill" && step.model ? { stepModel: step.model } : {}),
                  input: data.input,
                  ...(data.output !== undefined ? { output: data.output } : {}),
                })
              : { verdict: "no_answer" as const, note: "no reviewer was available" };
            const e = { verdict: answer.verdict, note: answer.note, by: "ai" };
            await log.update(id, {
              status: "succeeded",
              output: e,
              summary: `A second check: ${e.verdict.replace("_", " ")}`,
            });
            return e;
          },
          this.ctx.stepConfig,
        );
        verdicts.push(entry);
        continue;
      }
      verdicts.push(
        await this.conferPerson(
          step,
          b,
          reviewer,
          scopeWith([...verdicts]),
          data.output ?? data.input,
        ),
      );
    }
    return verdicts;
  }

  /** A person conferee: an ask with agree / disagree / not sure, on their deadline. */
  async conferPerson(
    step: WorkStep,
    b: string,
    reviewer: Extract<processes.Conferee, { person: string }>,
    scope: unknown,
    shown: unknown,
  ): Promise<ConferEntry> {
    const { run, log } = this.ctx;
    const who = reviewer.person;
    const label = clientLabel(step);
    const title = `Check: ${label}`;
    const started = await this.runner.do(b, async () => {
      const id = await log.start({
        runId: run.id,
        nodeId: b,
        nodeType: "confer",
        input: { reviewer: who },
      });
      // A person who is away is skipped at once.
      if (await this.isAway(who)) {
        const e = { verdict: "no_answer" as const, note: "away", by: who };
        await log.update(id, { status: "skipped", output: e, summary: `Checked by ${who}: away` });
        return { id, away: e };
      }
      await log.update(id, {
        status: "waiting",
        summary: `${title}: ${this.words.waitingForAnswer}`,
      });
      return { id, away: null };
    });
    if (started.away) return started.away;
    const payload =
      reviewer.show !== undefined ? resolveTemplate(reviewer.show, scope) : { value: shown };
    const ask = this.personAsker(started.id, {
      stepId: step.id,
      name: step.name,
      title,
      payload,
      choices: CONFER_CHOICES,
    });
    const asked = await ask(b, who, reviewer.deadline);
    let answer = await this.awaitResolution(b, asked.item, asked.timeout);
    let by = who;
    if (!answer) {
      if (reviewer.deadline.tell?.length) {
        await this.runner.do(`${b}:tell`, async () => {
          await this.tell(reviewer.deadline.tell, {
            nodeId: b,
            inboxItemId: asked.item,
            reason: `no answer from ${who} to "${title}" within ${reviewer.deadline.after}`,
          });
          return null;
        });
      }
      const end = await this.escalate(b, thenOf(reviewer.deadline), ask);
      if ("resolution" in end) {
        answer = end.resolution;
        by = end.resolution.by ?? who;
      } else if (end.ended === "stop") {
        await this.runner.do(`${b}:done`, async () => {
          await log.update(started.id, {
            status: "failed",
            output: { verdict: "no_answer", note: "", by: who },
            summary: `${title}: ${this.words.noAnswerInTime}`,
          });
          return null;
        });
        throw new RunEnd({ status: "failed", reason: "timeout", nodeId: b });
      }
    }
    const entry = answer ? verdictOf(answer, by) : { verdict: "no_answer" as const, note: "", by };
    await this.runner.do(`${b}:done`, async () => {
      await log.update(started.id, {
        status: answer ? "succeeded" : "skipped",
        output: entry,
        summary: `Checked by ${who}: ${entry.verdict.replace("_", " ")}`,
      });
      return null;
    });
    return entry;
  }

  /**
   * A native read's or skill's approval when it proposed no write: its result signed off before
   * the run goes on, on the approval engine (`approve`), people asked through the inbox. `go`, or
   * `skip` (turned down with `onReject: continue`, or nobody answered with `ifNoAnswer: skip`).
   * Turned down with `onReject: stop` cancels the run (`rejected`); nobody answering with
   * `ifNoAnswer: stop` fails it (`timeout`), as a person step that nobody answered does.
   */
  async signOff(
    step: WorkStep,
    name: string,
    stepRunId: string,
    plan: ApprovalPlan,
    output: unknown,
  ): Promise<{ go: boolean; why?: NotRun; approval: ApprovalRecord | null }> {
    const base = `${name}:signoff`;
    const label = clientLabel(step);
    const ask = this.personAsker(stepRunId, {
      stepId: step.id,
      name: step.name,
      title: label,
      payload: { value: output },
      mode: "approve",
    });
    const decided = await this.approve(base, plan, {
      ask,
      fallback: DEFAULT_APPROVAL_TIMEOUT,
      nameOf: (k) => `${base}:a${k}`,
    });
    // Wave 5: what a later step reads as `steps.<id>.approval`.
    const approval = approvalRecord(decided);
    if (decided.proceeded) return { go: true, approval };
    const { resolution } = decided;
    const answered = !decided.skip && !decided.unanswered;
    if (answered && (resolution.approved === true || resolution.withdrawn === true)) {
      return { go: true, approval };
    }
    await this.runner.do(`${base}:done`, async () => {
      await this.ctx.log.update(stepRunId, {
        status: decided.unanswered ? "failed" : "skipped",
        ...(decided.unanswered ? { error: "no answer to the sign-off in time" } : {}),
        summary: answered
          ? `${stepStateLabel(step, false)}: ${this.words.notApproved}`
          : `${label}: ${this.words.noAnswerInTime}`,
      });
      return null;
    });
    if (decided.unanswered) throw new RunEnd({ status: "failed", reason: "timeout", nodeId: name });
    if (decided.skip) return { go: false, why: "no_answer", approval };
    if (plan.check.onReject === "continue") return { go: false, why: "rejected", approval };
    throw new RunEnd({ status: "cancelled", reason: "rejected", nodeId: name });
  }

  /**
   * A v4 notification (a notify step's or a check's), to the client's team or ours. A test run
   * records it and sends nothing. An urgent one goes at once and needs a "Seen" within
   * `ackWithin`, else its `ifNoAnswer`.
   */
  async notice(
    n: processes.NotifyCheck,
    nodeName: string,
    scope: unknown,
    label: string,
    // Wave 5: a notify step with `onError: continue`: a send that fails is recorded as failed in
    // the durable step's result (so a replay doesn't send again) and the run goes on.
    continues = false,
    delivered?: { kind: DeliveredKind; name: string },
  ): Promise<{ outcome: "sent" | "skipped" | "not_seen" | "failed"; error?: string }> {
    const { run, log, notify } = this.ctx;
    const sent: {
      sent: boolean;
      ack: string | null;
      urgent: string | null;
      skipped?: boolean;
      failed?: string;
      logId?: string;
    } = await this.runner.do(
      nodeName,
      async (attempt) => {
        if (n.when && !evaluateRules(n.when, scope)) {
          return { sent: false, ack: null, urgent: null, skipped: true };
        }
        const text = renderText(n.message, scope);
        const sources = noticeSources(n.sources, scope);
        const channel = n.channel ?? "inbox";
        const id = await log.start({
          runId: run.id,
          nodeId: nodeName,
          nodeType: "notify",
          input: { channel, to: n.to, text, ...(sources.length ? { sources } : {}) },
        });
        if (this.testRun) {
          await log.update(id, {
            status: "succeeded",
            output: { sent: false },
            summary: delivered
              ? this.words.delivered(delivered.kind, delivered.name, true)
              : this.words.wouldSend(label),
          });
          return { sent: false, ack: null, urgent: null };
        }
        try {
          const urgent = n.urgent && (!n.urgent.when || evaluateRules(n.urgent.when, scope));
          const urgentDue = urgent
            ? new Date(Date.now() + parseDuration(n.urgent?.ackWithin ?? "1 hour")).toISOString()
            : null;
          let ack: string | null = null;
          if (notify.notify) {
            const r = await notify.notify({
              run,
              nodeId: nodeName,
              to: [...n.to],
              channel,
              text,
              sources,
              ...(urgentDue ? { urgent: { dueAt: urgentDue } } : {}),
            });
            ack = r.ackItemId ?? null;
          } else {
            // DECISION: without the port's v4 notify, each recipient gets the plain notice (an inbox
            // notice as a thread message, sms as one too); an urgent one isn't waited on.
            const plain: NotifyStep = {
              id: nodeName,
              name: label,
              kind: "notify",
              channel: channel === "email" ? "email" : "thread",
              message: n.message,
              ...(n.sources ? { sources: n.sources } : {}),
            };
            for (const to of n.to) {
              await notify.send({
                run,
                step: plain,
                nodeId: nodeName,
                channel: plain.channel,
                to,
                text,
                sources,
              });
            }
          }
          return { sent: true, ack, urgent: urgentDue, logId: id };
        } catch (error) {
          // DECISION (wave 5 review): the send is retried per `NOTICE_STEP_CONFIG`, like any durable
          // step; only its last try's failure is final. With `onError: continue` that one is the
          // step's stored result (never sent again on replay); an earlier one throws to be retried.
          // A runner that can't say which try it is (no `attempt`) has no retries to wait for.
          const last = !attempt || attempt.attempt > NOTICE_STEP_CONFIG.retries.limit;
          if (!continues || !last) throw error;
          await log.update(id, {
            status: "failed",
            error: message(error),
            summary: `${label}: ${this.words.failed}`,
          });
          return { sent: false, ack: null, urgent: null, failed: message(error) };
        }
      },
      NOTICE_STEP_CONFIG,
    );
    // DECISION (PLATFORM_QA STATE-3): the step's row is marked sent in a durable step of its own,
    // after the send's is stored, so a failure writing the row retries the row, never the send.
    // A result stored before this (no `logId`) was marked sent inside the send's step.
    const logId = sent.logId;
    if (sent.sent && logId) {
      await this.runner.do(
        `${nodeName}:logged`,
        async () => {
          await log.update(logId, {
            status: "succeeded",
            summary: delivered
              ? this.words.delivered(delivered.kind, delivered.name, false)
              : `${label}: ${this.words.sent}`,
          });
          return null;
        },
        NOTICE_STEP_CONFIG,
      );
    }
    if (typeof sent.failed === "string") return { outcome: "failed", error: sent.failed };
    // A test run's notice reads as sent, so it takes the path the live run would.
    if (!sent.sent) return { outcome: sent.skipped || !this.testRun ? "skipped" : "sent" };
    if (!sent.ack || !n.urgent) return { outcome: "sent" };
    const seen = await this.awaitResolution(`${nodeName}:seen`, sent.ack, n.urgent.ackWithin);
    if (seen) return { outcome: "sent" };
    const then = n.urgent.ifNoAnswer ?? "stop";
    if (then === "proceed" || then === "skip") return { outcome: "not_seen" };
    if (then === "stop")
      throw new RunEnd({ status: "failed", reason: "not_seen", nodeId: nodeName });
    // Escalate: the same urgent notice to `to`, with its own time to say "Seen".
    return this.notice(
      {
        ...n,
        to: [then.escalate.to],
        urgent: {
          ackWithin: then.escalate.deadline.after,
          ifNoAnswer: thenOf(then.escalate.deadline),
        },
      },
      `${nodeName}:esc`,
      scope,
      label,
      continues,
    );
  }

  /**
   * R3: a native skill's output said it needs help (`needsHelp`): the lead is asked with what it
   * tried, the answer is kept (`memory.write`) and the step runs once more with `help` in its
   * input, as data. Still stuck after that, the step fails. A tool step's request may name the
   * operator (`to`) and say its answer isn't kept (`keep: false`): a recorded script's does.
   */
  // DECISION (wave 4 review): a script's fixed steps can't change with anyone's answer, so its
  // request for help goes to the operator (the `operator` role, as an escalation's `to` names it),
  // who records the script again and publishes it; once answered the step runs once more, on
  // whatever version is published then, and is failed if it still needs help. The answer is not
  // written to memory: it says what we did to the script, not how to do the work.
  // DECISION (wave 4 integration): the connector says so in the request (`to: "operator"`,
  // `keep: false`, its `scriptNeedsHelp`); the executor names no tool. Both are read only from a
  // tool step's output (code wrote it), never a skill's, whose output may come from a model.
  async needsHelp(
    view: SkillStep | ActionStep,
    name: string,
    frame: Frame,
    approval: Approval,
    done: { output: unknown; stepRunId: string; proposed: boolean },
    opts: WorkOptions,
  ): Promise<{ output: unknown; proposed: boolean; why?: NotRun; approvals?: ApprovalRecord[] }> {
    const need = needsHelpOf(done.output);
    if (!need) return { output: done.output, proposed: done.proposed };
    const { run, log, agent } = this.ctx;
    const label = clientLabel(view);
    // The answer goes into the input as one more field: an input that isn't an object can't hold it.
    const base = this.stepInput(view, frame, opts);
    if (!isPlainObject(base)) {
      throw new Error(
        "the skill needs help, but its input isn't an object the answer can be added to",
      );
    }
    // v0.26 (§10.26): the owner looks first, and answers the step itself when what it can look up
    // or remembers settles it; else the person is asked, as before.
    const settled = await this.helpFromOwner(view, name, frame, approval, done, need, base, opts);
    if (settled) return settled;
    // What a tool step asks for: who answers, and whether the answer is kept as a note.
    const fromTool = "tool" in view;
    const toOperator = fromTool && need.to === "operator";
    const keep = !fromTool || need.keep !== false;
    // Owner, 2026-11-28: an answer that would be kept is the person's call: remember it for next
    // time, or use it just this once. Their words go in a box; the button they press says which.
    const ask = this.personAsker(done.stepRunId, {
      stepId: view.id,
      name: view.name,
      title: need.question,
      payload: {
        tried: need.tried,
        ...(need.screenshots ? { screenshots: need.screenshots } : {}),
      },
      ...(keep ? { choices: HELP_KEEP_CHOICES, fields: HELP_KEEP_FIELDS } : {}),
    });
    const b = `${name}:help`;
    await this.runner.do(`${b}:waiting`, async () => {
      await log.update(done.stepRunId, {
        status: "waiting",
        summary: `${stepStateLabel(view, false)}: ${this.words.waitingForAnswer}`,
      });
      return null;
    });
    const asked = await ask(b, toOperator ? "operator" : LEAD_ASSIGNEE, HELP_DEADLINE);
    const answer = await this.awaitResolution(b, asked.item, asked.timeout);
    if (!answer || answer.approved === false || answer.answer === undefined) {
      const error = toOperator
        ? "needs help: it needs our work first, and we didn't answer in time"
        : "needs help: no answer from the lead";
      await this.runner.do(`${b}:done`, async () => {
        await log.update(done.stepRunId, {
          status: "failed",
          error,
          summary: `${label}: ${this.words.noAnswerInTime}`,
        });
        return null;
      });
      // Wave 5: help nobody gave is the step's own failure (`needs_help`), gone on past with
      // `onError: continue`.
      throw new RunEnd(
        { status: "failed", reason: "needs_help", nodeId: name },
        { outcome: "needs_help", error },
      );
    }
    const { text: help, remember } = helpAnswer(answer.answer);
    // Kept for next time. A note that fails to save never fails the step, but its row says so.
    // An answer the request says not to keep (a script's: what we did to it) is not, and nor is
    // one the person said to use just this once.
    if (keep && remember) {
      await this.runner.do(`${b}:memory`, async () => {
        const text = typeof help === "string" ? help : JSON.stringify(help);
        // DECISION: a browsing skill's answer (one with `remember`) is kept by the port, as the
        // platform's own note in the browse scope, so the same skill on the same sites gets it back
        // and nothing the model writes reads as the lead's answer (invariant 9). Any other answer,
        // or a port without `keepHelp`, is an ordinary memory note.
        const note = `Asked "${need.question}", the lead answered: ${text}`.slice(0, 2000);
        let problem: string | null = null;
        try {
          if (need.remember && agent.keepHelp) {
            await agent.keepHelp({
              run,
              stepRunId: done.stepRunId,
              nodeId: `${b}:memory`,
              remember: need.remember,
              question: need.question,
              answer: text,
              stepName: view.name,
            });
            return null;
          }
          const kept = await agent.runAction({
            run,
            step: {
              id: view.id,
              name: view.name,
              kind: "action",
              tool: "memory.write",
              input: { note },
              approval: DEFAULT_APPROVAL,
            },
            nodeId: `${b}:memory`,
            stepRunId: done.stepRunId,
            input: { note },
            approval: DEFAULT_APPROVAL,
          });
          if (kept.kind === "failed") problem = kept.error;
          else if (kept.kind === "escalated") problem = kept.reason;
          else if (kept.kind !== "done") problem = "it wasn't written at once";
        } catch (error) {
          problem = message(error);
        }
        if (problem !== null) {
          await log.update(done.stepRunId, {
            status: "waiting",
            error: `the lead's answer wasn't kept: ${problem}`,
          });
        }
        return null;
      });
    }
    // Staging, 2026-11-29 (R-96be18): an AI step's is marked as a person's answer, so it knows who
    // said it; a tool's (a native read's script) stays as it was given.
    const input = { ...base, help: view.kind === "skill" ? personAnswer(help) : help };
    // DECISION: the re-run has its own durable name and its own idempotency keys (`${name}:h1`):
    // its input changed, so any write it proposes is decided afresh.
    const rerun = { seq: 1, input, keyNode: `${name}:h1`, at: `${b}:run` };
    let again: WorkDone;
    if (!this.oversees(opts)) {
      again = this.finishWork(
        name,
        approval,
        await this.attempt(view, name, frame, approval, rerun, opts),
      );
    } else {
      // Staging, 2026-11-29 (R-5b57fd): the person's answer asked for something the step can't do
      // (create an account); its re-run came back with nothing done and the run took the path to a
      // person unwatched. A re-run that fails or is about to end short goes to the owner, with the
      // question and the answer, so it can make the change, retry, ask or stop (§10.26).
      const attempt = await this.tryAttempt(view, name, frame, approval, rerun, opts);
      if (!this.stillShort(view, name, attempt, opts)) {
        if ("thrown" in attempt) throw attempt.thrown;
        again = this.finishWork(name, approval, attempt);
      } else {
        const said = typeof help === "string" ? help : JSON.stringify(help);
        again = await this.settleOverseen(
          view,
          name,
          approval,
          await this.overseen(view, name, frame, approval, opts, {
            attempt,
            conversation: [
              {
                question: `The step asked: ${need.question}`.slice(0, 1000),
                answer: `The person answered: ${said}`.slice(0, 2000),
              },
            ],
            // DECISION: its reviews go on from 11 (`${name}:oversee:11`…): the step's first
            // loop used the low numbers, and a decision is keyed by run, node and seq.
            seq: 11,
            attempts: 1,
            input,
            keyNode: `${name}:h1`,
          }),
          opts,
        );
      }
    }
    if (!again.ran) {
      return {
        output: again.output,
        proposed: done.proposed,
        why: again.why,
        ...(again.approvals ? { approvals: again.approvals } : {}),
      };
    }
    if (needsHelpOf(again.output)) throw new Error("still needs help after the lead's answer");
    return {
      output: again.output,
      proposed: done.proposed || again.proposed,
      ...(again.approvals ? { approvals: again.approvals } : {}),
    };
  }

  /**
   * v0.26 (§10.26): a skill step's question, seen by its owner first (`asked_for_help`, a review of
   * its own, `${name}:help:oversee`). The owner may answer it (`retry_with`, with an instruction
   * the step reads beside its input as `help`), pass it to the person (`continue`), or stop the
   * run. Null: the person is asked, as without an owner (no owner, the review off, a review that
   * failed or gave no decision). An owner's answer isn't kept as the step's instruction (the
   * person's are, when they say so); the owner keeps what it learns in its own memory.
   */
  async helpFromOwner(
    view: SkillStep | ActionStep,
    name: string,
    frame: Frame,
    approval: Approval,
    done: { output: unknown; stepRunId: string; proposed: boolean },
    need: NeedsHelp,
    input: Record<string, unknown>,
    opts: WorkOptions,
  ): Promise<{
    output: unknown;
    proposed: boolean;
    why?: NotRun;
    approvals?: ApprovalRecord[];
  } | null> {
    const oversight = this.ctx.oversight;
    // A recorded script's request goes to us, and a tool step's isn't the owner's to answer.
    if (!oversight || "tool" in view || !this.oversees(opts)) return null;
    const maxPerRun = oversight.settings?.maxPerRun ?? OVERSIGHT_DEFAULT_MAX_PER_RUN;
    if (this.interventions >= maxPerRun) return null;
    const { run } = this.ctx;
    let verdict: OversightVerdict;
    try {
      verdict = await this.runner.do(
        `${name}:help:oversee`,
        () =>
          oversight.port.review({
            run,
            step: opts.watched,
            nodeId: `${name}:help`,
            stepRunId: done.stepRunId,
            seq: 1,
            cause: "checkpoint",
            input,
            error: "",
            errorKey: "",
            output: done.output,
            signals: [{ kind: "asked_for_help", question: need.question }],
            attempts: 1,
            allowed: ["continue", "retry_with", "stop"],
            ...(frame.automation ? { automation: frame.automation } : {}),
          }),
        this.ctx.stepConfig,
      );
    } catch {
      return null;
    }
    if (verdict.action === "stop") {
      this.interventions += 1;
      throw new RunEnd(
        { status: "failed", reason: "needs_help", nodeId: name },
        { outcome: "needs_help", error: `needs help: ${verdict.note}` },
      );
    }
    if (verdict.action !== "retry_with") return null;
    this.interventions += 1;
    const again = this.finishWork(
      name,
      approval,
      await this.attempt(
        view,
        name,
        frame,
        approval,
        { seq: 1, input: verdict.input, keyNode: `${name}:ho1`, at: `${name}:help:owner:run` },
        opts,
      ),
    );
    if (!again.ran) {
      return {
        output: again.output,
        proposed: done.proposed,
        why: again.why,
        ...(again.approvals ? { approvals: again.approvals } : {}),
      };
    }
    // Still asking after the owner's answer: the person is asked the step's new question.
    if (needsHelpOf(again.output)) return null;
    return {
      output: again.output,
      proposed: done.proposed || again.proposed,
      ...(again.approvals ? { approvals: again.approvals } : {}),
    };
  }

  // ── person steps ─────────────────────────────────────────────────────────────────────────────

  async person(step: processes.PersonStep, name: string, frame: Frame): Promise<void> {
    const { run, inbox, log } = this.ctx;
    const view = personView(step);
    const deadline = step.deadline;
    const created = await this.runner.do(name, async () => {
      const title = renderText(step.title, frame.scope);
      const payload = resolveTemplate(step.payload, frame.scope);
      const stepRunId = await log.start({
        runId: run.id,
        nodeId: name,
        nodeType: "person",
        input: { title, payload },
      });
      // Inside the `do`, so a replay keeps the first due date. R3: on the assignee's hours.
      const { dueAt, remindAt } = await this.dueOf(step.assignee, deadline);
      const item = await inbox.createForPerson({
        run,
        step: view,
        nodeId: name,
        stepRunId,
        kind: step.mode === "approve" ? "approval" : "request",
        title,
        payload,
        dueAt,
        ...(remindAt.length > 0 ? { remindAt } : {}),
      });
      await log.update(stepRunId, {
        status: "waiting",
        summary: `${clientLabel(view)}: ${step.mode === "approve" ? this.words.waitingForApproval : this.words.waitingForAnswer}`,
      });
      return { stepRunId, inboxItemId: item.id, dueAt };
    });

    let resolution = await this.awaitResolution(
      name,
      created.inboxItemId,
      timeoutOf(deadline, created.dueAt),
    );
    const label = clientLabel(view);
    const reason = `no answer to "${label}" within ${deadline.after}`;
    let told = false;
    if (!resolution && typeof deadline.ifNoAnswer === "object") {
      // R3: escalate, after telling whoever the deadline tells.
      await this.runner.do(`${name}:tell`, async () => {
        await this.tell(deadline.tell, {
          nodeId: name,
          inboxItemId: created.inboxItemId,
          reason,
        });
        return null;
      });
      told = true;
      const ask = this.personAsker(created.stepRunId, {
        stepId: step.id,
        name: step.name,
        title: renderText(step.title, frame.scope),
        payload: resolveTemplate(step.payload, frame.scope),
        mode: step.mode,
        ...(step.choices ? { choices: step.choices } : {}),
        ...(step.fields ? { fields: step.fields } : {}),
      });
      const end = await this.escalate(name, deadline.ifNoAnswer, ask);
      if ("resolution" in end) resolution = end.resolution;
      else return this.personNoAnswer(step, name, frame, created, end.ended, reason, told);
    }
    if (!resolution) {
      const then = thenOf(deadline);
      return this.personNoAnswer(
        step,
        name,
        frame,
        created,
        typeof then === "object" ? "stop" : then,
        reason,
        told,
      );
    }

    // An answer to an `ask` counts as approved unless the resolver said otherwise.
    const approved =
      step.mode === "approve" ? resolution.approved === true : resolution.approved !== false;
    // The fields it asked for by their names (owner, 2026-11-28), beside its own, which win.
    const output = {
      ...(step.fields ? answerFields(step.fields, resolution.answer) : {}),
      approved,
      answer: resolution.answer ?? null,
      by: resolution.by,
    };
    const summary =
      step.mode === "approve"
        ? `${label}: ${approved ? this.words.approved : this.words.notApproved}`
        : `${label}: ${approved ? this.words.answered : this.words.declined}`;
    await this.runner.do(`${name}:done`, async () => {
      await log.update(created.stepRunId, { status: "succeeded", output, summary });
      return null;
    });
    // A declined ask takes its onReject too (R-c1b84d, 2026-11-30): going on hands the next step
    // an answer nobody gave.
    if (!approved && step.onReject === "stop") {
      throw new RunEnd({ status: "cancelled", reason: "rejected", nodeId: name });
    }
    // Wave 5: answered, and the quick answer chosen (one of the step's own values) to route on.
    const choice =
      typeof output.answer === "string" && step.choices?.some((c) => c.value === output.answer)
        ? output.answer
        : undefined;
    this.record(frame, step, output, { outcome: "answered", ...(choice ? { choice } : {}) });
  }

  /**
   * Nobody answered a person step. `stop` fails the run (`timeout`), as a timeout always has;
   * `skip` goes on with the step skipped and its output saying nobody answered. `proceed` goes on
   * as §10.14's table says, as if the answer were yes.
   */
  // DECISION: `proceed` reads as a yes (`approved: true`, `by` null, `proceeded: true`, the row
  // succeeded), as §10.14's table says. A person step writes
  // nothing itself: every write after it still has its own approval (invariant 8).
  async personNoAnswer(
    step: processes.PersonStep,
    name: string,
    frame: Frame,
    created: { stepRunId: string; inboxItemId: string },
    then: "stop" | "proceed" | "skip",
    reason: string,
    told: boolean,
  ): Promise<void> {
    const label = clientLabel(step);
    const yes = then === "proceed";
    const output = yes
      ? { approved: true, answer: null, by: null, proceeded: true }
      : { approved: false, answer: null, by: null };
    await this.runner.do(`${name}:done`, async () => {
      await this.ctx.log.update(created.stepRunId, {
        status: then === "stop" ? "failed" : yes ? "succeeded" : "skipped",
        output,
        summary: `${label}: ${this.words.noAnswerInTime}`,
      });
      // DECISION: `tell: ["operator"]` tells the operator and then ends
      // the run like `stop`: it can't go on without the person, and the operator decides.
      if (!told) {
        await this.tell(step.deadline.tell, {
          nodeId: name,
          inboxItemId: created.inboxItemId,
          reason,
        });
      }
      return null;
    });
    if (then === "stop") throw new RunEnd({ status: "failed", reason: "timeout", nodeId: name });
    this.record(frame, step, output, { outcome: "no_answer" });
  }

  // ── R3: conversation steps ───────────────────────────────────────────────────────────────────

  /**
   * A conversation (R7's port): started in a durable step; while under way the run waits for its
   * event, its `wakeAt` or the step's deadline (on the hours of who it is with), whichever comes
   * first, then asks the port again with what woke it (its record is the truth). Its output is
   * what it found (`processes.ConversationOutput`). Nobody answering in time takes the deadline's
   * `ifNoAnswer`; a conversation turned down (a message not approved, a person ending it) takes
   * `checks.approval.onReject`.
   */
  async conversation(step: processes.ConversationStep, name: string, frame: Frame): Promise<void> {
    const port = this.ctx.conversation;
    if (!port) throw new Error("conversation steps need the conversation service");
    const { run, log } = this.ctx;
    const label = clientLabel(step);
    const waiting = async (stepRunId: string, result: ConversationResult) => {
      if (result.status !== "pending") return;
      const on = result.waitingOn ?? "reply";
      await log.update(stepRunId, {
        status: "waiting",
        summary: `${label}: ${
          on === "signature"
            ? this.words.waitingForApproval
            : on === "answer"
              ? this.words.waitingForAnswer
              : this.words.waitingForReply
        }`,
      });
    };
    const started = await this.runner.do(
      name,
      async () => {
        // Who it is with may be templated; the goal is fixed text, the model's instructions
        // (invariant 9; the validator refuses a templated one), so it goes as written.
        const resolved: processes.ConversationStep = {
          ...step,
          with: renderTemplate(step.with, frame.scope),
          // What earlier steps prepared for it: data, resolved like any step's input.
          ...(step.context
            ? { context: resolveTemplate(step.context, frame.scope) as Record<string, unknown> }
            : {}),
        };
        const stepRunId = await log.start({
          runId: run.id,
          nodeId: name,
          nodeType: "conversation",
          input: { with: resolved.with, goal: resolved.goal, channel: step.channel },
        });
        const { dueAt } = await this.dueOf(resolved.with, step.deadline);
        const request: ConversationRequest = {
          runId: run.id,
          stepId: name,
          step: resolved,
          tenantId: run.tenantId,
          agentVersionId: run.agentVersionId,
          mode: run.mode,
          ...(this.testPeople ? { testPeople: true } : {}),
          stepRunId,
        };
        const result = await port.conversation(request);
        await waiting(stepRunId, result);
        return { stepRunId, dueAt, request, result };
      },
      this.ctx.stepConfig,
    );
    // AP tests, 2026-12-02: the deadline counts from when the first message went (an approval
    // and its undo window take none of it), so it is set again once, when they are first waited on.
    let dueAt = started.dueAt;
    let rebased = started.result.status === "pending" && started.result.waitingOn === "reply";
    const rebase = async (result: ConversationResult) => {
      if (rebased || result.status !== "pending" || result.waitingOn !== "reply") return;
      rebased = true;
      dueAt = await this.runner.do(
        `${name}:due`,
        async () => (await this.dueOf(started.request.step.with, step.deadline)).dueAt,
        this.ctx.stepConfig,
      );
    };
    // Until it ends: each wait under `at` (the step's name, or a retry's own `${name}:r<seq>`).
    const talk = async (first: ConversationResult, at: string): Promise<ConversationResult> => {
      let result = first;
      for (let n = 1; result.status === "pending"; n++) {
        // Check before waiting, as for an inbox item: it may have moved on while the run wasn't
        // listening (a replay after a restart reads the stored result above). A call without a
        // wake only reports where the conversation is; still pending, it is what the run waits on
        // (its event, its wake time) and what the step's row says it waits for.
        result = await this.runner.do(
          `${at}:check:${n}`,
          async () => {
            const now = await port.conversation(started.request);
            await waiting(started.stepRunId, now);
            return now;
          },
          this.ctx.stepConfig,
        );
        if (result.status !== "pending") break;
        await rebase(result);
        const type =
          result.waitFor ??
          (result.conversationId ? conversationEventType(result.conversationId) : null);
        if (!type) throw new Error("the conversation has nothing to wait on");
        // The deadline, or the engine's own wake time if sooner (a reply's wait).
        const wakeAt = result.wakeAt ?? null;
        const deadlineFirst = wakeAt === null || Date.parse(dueAt) <= Date.parse(wakeAt);
        let wake: NonNullable<ConversationRequest["wake"]>;
        try {
          const event = await this.runner.waitForEvent(`${at}:wait:${n}`, {
            type,
            timeout: untilDue(deadlineFirst ? dueAt : (wakeAt as string)),
          });
          wake = event.payload === undefined ? {} : { payload: event.payload };
        } catch (error) {
          if (!isWaitTimeout(error)) throw error;
          wake = deadlineFirst ? { deadlinePassed: true } : { timedOut: true };
        }
        result = await this.runner.do(
          `${at}:result:${n}`,
          async () => {
            const next = await port.conversation({ ...started.request, wake });
            await waiting(started.stepRunId, next);
            return next;
          },
          this.ctx.stepConfig,
        );
        // The deadline passed: whatever the port says, the step stops waiting.
        if (wake.deadlinePassed && result.status === "pending") {
          result = { ...result, status: "no_answer" };
        }
      }
      return result;
    };
    // Owner, 2026-12-01: the owner is the first pass on a failure. A conversation that stopped
    // part-way goes to the owner before the run fails (the work steps' loop, `overseen`): a
    // `retry` takes it up again where it stopped, in the same conversation with the same person
    // and thread, its failed turn tried again and nothing already sent sent again (the engine
    // carries on from its rows; each message is keyed). It is never run with a new input.
    let latest: ConversationResult = started.result;
    const attemptOf = (r: ConversationResult): Attempt => {
      latest = r;
      return {
        stepRunId: started.stepRunId,
        outcome: stopsPartWay(r)
          ? { kind: "failed", error: r.summary || "the conversation failed" }
          : { kind: "done", output: r },
        rejected: false,
      };
    };
    const reviewed: processes.ConversationStep = started.request.step;
    const opts: WorkOptions = {
      nodeType: "conversation",
      watched: reviewed,
      // Asked again with a wake, the engine moves it on from its rows: the failed turn again.
      rerun: async (retry) => {
        const again = await this.runner.do(
          `${name}:retry:${retry.seq}`,
          async () => {
            const next = await port.conversation({ ...started.request, wake: {} });
            await waiting(started.stepRunId, next);
            return next;
          },
          this.ctx.stepConfig,
        );
        return attemptOf(await talk(again, `${name}:r${retry.seq}`));
      },
      transcript: () => (stopsPartWay(latest) ? latest.transcript : undefined),
    };
    let last: Attempt | { thrown: unknown };
    try {
      last = attemptOf(await talk(started.result, name));
    } catch (error) {
      if (error instanceof RunEnd) throw error;
      last = { thrown: error };
    }
    let diagnosis: string | undefined;
    // DECISION: only a conversation that stopped part-way (or whose wait broke) is reviewed; one
    // the contact or the gate ended (declined, nothing could be sent, no answer) is their answer
    // and goes as before, and one that ended well isn't reviewed here.
    if (failedAttempt(last) && this.oversees(opts)) {
      const done = await this.overseen(reviewed, name, frame, ownerStepApproval(reviewed), opts, {
        attempt: last,
        conversation: [],
        seq: 1,
        attempts: 0,
        input: ownerStepInput(reviewed),
        keyNode: name,
      });
      if (done.kind === "skipped") {
        // A person the owner asked said no, and the step's `onReject` is `continue`: the run goes
        // on without it (`overseen` marked the row skipped), as after a person's no in it.
        this.record(frame, step, null, { outcome: "declined" });
        return;
      }
      diagnosis = done.diagnosis;
      if (done.kind === "cancelled") {
        throw new RunEnd({
          status: "cancelled",
          reason: done.reason,
          nodeId: name,
          ...withDiagnosis(diagnosis),
        });
      }
      last = done.kind === "thrown" ? { thrown: done.error } : done.attempt;
    }
    if ("thrown" in last) {
      if (diagnosis === undefined) throw last.thrown;
      const reason = message(last.thrown);
      await this.recordFailure(step, name, reason);
      throw new RunEnd({
        status: "failed",
        reason,
        nodeId: name,
        errorKey: this.errorKeyOf(step, reason),
        diagnosis,
      });
    }
    const result: ConversationResult = latest;
    // What it found is handed on under its own names too (staging, 2026-11-27: a v5 Contact step
    // says its output is `answers`, the fields it finds, but they were only under `found`, so a
    // step reading `answers` got nothing). The conversation's own fields win a clash.
    const found =
      result.found && typeof result.found === "object" && !Array.isArray(result.found)
        ? (result.found as Record<string, unknown>)
        : {};
    const output = {
      ...found,
      status: result.status,
      found: result.found,
      summary: result.summary,
      conversationId: result.conversationId,
      ...(result.sources?.length ? { sources: result.sources } : {}),
      // Owner, 2026-12-01 (R-cea57b): the documents they sent, for a later step to read.
      ...(result.documents?.length ? { documents: result.documents } : {}),
    };
    if (result.declined === true) {
      // A message wasn't approved, or a person ended it: the step's approval `onReject`.
      const onReject = step.checks?.approval?.onReject ?? "stop";
      await this.runner.do(`${name}:done`, async () => {
        await log.update(started.stepRunId, {
          status: "skipped",
          output,
          summary: `${label}: ${this.words.declined}`,
        });
        return null;
      });
      if (onReject === "stop") {
        throw new RunEnd({ status: "cancelled", reason: "rejected", nodeId: name });
      }
      this.record(frame, step, output, { outcome: "declined" });
      return;
    }
    if (result.status === "failed") {
      const error = result.summary || "the conversation failed";
      await this.runner.do(`${name}:done`, async () => {
        await log.update(started.stepRunId, {
          status: "failed",
          output,
          error,
          summary: `${stepStateLabel(step, false)}: ${this.words.failed}`,
        });
        return null;
      });
      // Wave 5: with `onError: continue` the run goes on with what it found and why it failed.
      if (this.continues(step)) {
        this.record(frame, step, output, {
          outcome: "failed",
          error: processes.plainError(error),
        });
        return;
      }
      throw new RunEnd({
        status: "failed",
        reason: result.summary || "conversation failed",
        nodeId: name,
        ...withDiagnosis(diagnosis),
      });
    }
    if (result.status === "no_answer") {
      const then = thenOf(step.deadline);
      let end: { resolution: InboxResolution } | { ended: "stop" | "proceed" | "skip" } =
        typeof then === "string" ? { ended: then } : { ended: "stop" };
      if (typeof then === "object") {
        const ask = this.personAsker(started.stepRunId, {
          stepId: step.id,
          name: step.name,
          title: label,
          payload: { with: started.request.step.with, found: result.found },
        });
        end = await this.escalate(name, then, ask);
      }
      const answered = "resolution" in end ? end.resolution : null;
      const final = answered ? { ...output, answer: answered.answer ?? null } : output;
      const ended = "ended" in end ? end.ended : null;
      await this.runner.do(`${name}:done`, async () => {
        await log.update(started.stepRunId, {
          // `proceed` goes on with what it found so far; `skip` skips the step.
          status:
            answered || ended === "proceed" ? "succeeded" : ended === "stop" ? "failed" : "skipped",
          output: final,
          summary: `${label}: ${answered ? this.words.answered : this.words.noAnswerInTime}`,
        });
        await this.tell(step.deadline.tell, {
          nodeId: name,
          inboxItemId: null,
          reason: `no answer to "${label}" within ${step.deadline.after}`,
        });
        return null;
      });
      if (ended === "stop") throw new RunEnd({ status: "failed", reason: "timeout", nodeId: name });
      // Wave 5: the contact didn't answer in time, whatever the escalation or `ifNoAnswer` did.
      this.record(frame, step, final, { outcome: "no_answer" });
      return;
    }
    await this.runner.do(`${name}:done`, async () => {
      await log.update(started.stepRunId, {
        status: "succeeded",
        output,
        summary: result.summary ? result.summary : `${label}: ${this.words.done}`,
      });
      return null;
    });
    this.record(frame, step, output, { outcome: result.status });
  }

  // ── Collect reports (owner, 2026-11-24) ─────────────────────────────────────────────────────

  /**
   * Collect reports: every report on the list at once, each its own loop. A pass sends its owner a
   * link ("Request info", `forms.request`, run as a step of its own under `${name}:${i}:r${n}:`,
   * so its approval, wait and timeline row are every step's); what comes back is checked in code
   * (the collect port). A file that fails its checks is asked for again with the reasons; no
   * answer by the time the link closes is followed up, at most `followUp.max` times. A report late
   * by `escalate.after`, or out of follow-ups, goes to the escalation: keep asking, go on without
   * it, or stop. Output: what came in (`processes.CollectOutput`).
   */
  /** The link steps collect steps run (`reportAsk`), which take no sign-off of their own. */
  readonly reportAsks = new WeakSet<processes.Step>();

  async collect(step: processes.CollectStep, name: string, frame: Frame): Promise<void> {
    const { run, log } = this.ctx;
    const label = clientLabel(step);
    const started = await this.runner.do(
      name,
      async () => {
        const stepRunId = await log.start({
          runId: run.id,
          nodeId: name,
          nodeType: "collect",
          input: {
            items: step.items.map((i) => ({ id: i.id, name: i.name, owner: i.owner })),
          },
        });
        await log.update(stepRunId, { status: "running" });
        const at = new Date();
        const items = [];
        for (const item of step.items) {
          const { dueAt } = await this.dueOf(item.owner, {
            after: item.due,
            hours: item.hours,
            ifNoAnswer: "stop",
          });
          const escalateAt = step.escalate
            ? (
                await this.dueOf(
                  step.escalate.to,
                  { after: step.escalate.after, hours: step.escalate.hours, ifNoAnswer: "stop" },
                  new Date(dueAt),
                )
              ).dueAt
            : null;
          items.push({
            dueAt,
            escalateAt,
            period: processes.reportPeriod(item.frequency, at, run.timeZone ?? "UTC"),
          });
        }
        // The step's address, kept with the step so every link names the same one.
        const email = this.testRun
          ? null
          : ((await this.ctx.collect?.address?.({
              tenantId: run.tenantId,
              agentId: run.agentId,
              stepId: step.id,
            })) ?? null);
        return { stepRunId, items, email };
      },
      this.ctx.stepConfig,
    );

    // Started by a report (the `report` trigger, on the process's first step): the report that
    // came is taken at once and every other one is listened for by email first.
    const first =
      frame.prefix === "" ? processes.triggerReport(frame.scope.trigger, step.id) : null;
    const results: processes.CollectItemResult[] = new Array(step.items.length);
    await pool(step.items.length, step.items.length, async (i) => {
      const item = step.items[i] as processes.CollectItem;
      const plan = started.items[i] as (typeof started.items)[number];
      const listen = first ? { documents: first.item === item.id ? first.documents : null } : null;
      results[i] = await this.collectItem(
        step,
        name,
        frame,
        started.stepRunId,
        i,
        item,
        plan,
        started.email ?? null,
        listen,
      );
    });

    const output = processes.collectOutput(results);
    // A required report that never came, and that nobody said to go on without, ends the run
    // under `ifMissing: stop`. A test run sends nothing, so nothing comes in: it goes on.
    const stops =
      step.ifMissing === "stop" &&
      !this.testRun &&
      results.some((r) => r.required && r.status !== "received" && r.status !== "skipped");
    await this.runner.do(`${name}:done`, async () => {
      await log.update(started.stepRunId, {
        status: stops ? "failed" : "succeeded",
        output,
        ...(stops ? { error: `missing: ${missingNames(results)}` } : {}),
        summary: `${label}: ${output.summary}`,
      });
      return null;
    });
    if (stops) {
      throw new RunEnd({
        status: "failed",
        reason: `reports missing: ${missingNames(results)}`,
        nodeId: name,
      });
    }
    this.record(frame, step, output, { outcome: output.complete ? "complete" : "incomplete" });
  }

  /** One report's loop: links, checks, follow-ups and the escalation, until it ends. */
  async collectItem(
    step: processes.CollectStep,
    name: string,
    frame: Frame,
    stepRunId: string,
    index: number,
    item: processes.CollectItem,
    plan: { dueAt: string; escalateAt: string | null; period: processes.ReportPeriod | null },
    email: string | null,
    /** A run a report started: the documents it brought for this report, else null to listen. */
    listen: { documents: string[] | null } | null = null,
  ): Promise<processes.CollectItemResult> {
    const port = this.ctx.collect;
    const result: processes.CollectItemResult = {
      id: item.id,
      name: item.name,
      owner: item.owner,
      required: item.required,
      status: "missing",
      period: plan.period,
      dueAt: plan.dueAt,
      documents: [],
      problems: [],
      sends: 0,
      escalations: 0,
    };
    let escalateAt = plan.escalateAt;
    let budget = 1 + item.followUp.max;
    const check = async (at: string, documentIds: string[]) => {
      if (!port) throw new Error("collect steps need the report checks");
      return this.runner.do(
        at,
        () =>
          port.check({
            tenantId: this.ctx.run.tenantId,
            runId: this.ctx.run.id,
            nodeId: at,
            item,
            period: plan.period,
            documentIds,
          }),
        this.ctx.stepConfig,
      );
    };
    // Listening (a run a report started): no link goes out until the report is late. The report
    // that started the run is checked at once; the others are waited for by email until a first
    // link would have closed (its due date and `followUp.after`, never past the escalation).
    // DECISION: a report emailed while listening that fails its checks gets a link asking again
    // with the reasons, as one that failed through a link does; links from then on are follow-ups.
    let listened = false;
    if (listen) {
      listened = true;
      const base = `${name}:${index}:listen`;
      let documents = listen.documents;
      if (!documents) {
        const at = new Date(
          await this.runner.do(`${base}:at`, async () => new Date().toISOString()),
        );
        const closes = processes.linkClosesAt({
          now: at,
          dueAt: new Date(plan.dueAt),
          followUp: item.followUp,
          first: true,
          escalateAt: escalateAt ? new Date(escalateAt) : null,
        });
        try {
          const event = await this.runner.waitForEvent<{ documents?: unknown }>(`${base}:wait`, {
            type: processes.reportEventType(step.id, item.id),
            timeout: untilDue(closes.toISOString()),
          });
          const got = event.payload?.documents;
          documents = Array.isArray(got)
            ? got.filter((d): d is string => typeof d === "string")
            : [];
        } catch (error) {
          if (!isWaitTimeout(error)) throw error;
        }
      }
      if (documents) {
        const checked = await check(`${base}:check`, documents);
        if (checked.ok) {
          result.status = "received";
          result.documents = checked.documents;
          result.rows = checked.rows ?? [];
          result.senderProven = checked.senderProven ?? null;
          return result;
        }
        result.problems = checked.problems;
      }
    }
    for (let n = 1; ; n++) {
      const base = `${name}:${index}:r${n}`;
      const now = new Date(
        await this.runner.do(`${base}:at`, async () => new Date().toISOString()),
      );
      const late = escalateAt !== null && now.getTime() >= Date.parse(escalateAt);
      if (step.escalate && (late || result.sends >= budget)) {
        if (result.escalations < processes.COLLECT_ESCALATIONS_MAX) {
          result.escalations++;
          const choice = await this.escalateReport(step, base, stepRunId, item, result);
          if (choice === "go_on") {
            result.status = "skipped";
            return result;
          }
          // Keep asking: the follow-ups start again, and the next escalation waits for them.
          escalateAt = null;
          budget = result.sends + 1 + item.followUp.max;
        } else if (result.sends >= budget) {
          return result;
        }
      } else if (result.sends >= budget) {
        return result;
      }

      result.sends++;
      const closes = processes.linkClosesAt({
        now,
        dueAt: new Date(plan.dueAt),
        followUp: item.followUp,
        first: result.sends === 1 && !listened,
        escalateAt: escalateAt ? new Date(escalateAt) : null,
      });
      // After listening, every link is a follow-up ("A reminder"), counted as one.
      const ask = this.reportAsk(
        step,
        item,
        plan.period,
        listened ? { ...result, sends: result.sends + 1 } : result,
        email,
      );
      const window = processes.linkWindow(closes.getTime() - now.getTime());
      const inner: processes.SkillStep = { ...ask, input: { ...ask.input, due: window } };
      this.reportAsks.add(inner);
      const scope: RunContext = { ...frame.scope, steps: { ...frame.scope.steps } };
      await this.runStep(inner, { prefix: `${base}:`, scope });
      const entry = scope.steps[inner.id] as
        | { output?: unknown; outcome?: string; error?: unknown }
        | undefined;
      const sent = isPlainObject(entry?.output) ? entry.output : {};
      const outcome = typeof sent.outcome === "string" ? sent.outcome : null;
      // The link's message turned down (its approval, or the reach-out's plan).
      if (entry?.outcome === "rejected" || outcome === "declined") {
        result.status = "declined";
        return result;
      }
      // It never went out: nobody signed in time, the owner can't be reached, a test run, or the
      // step failed. Only the form's own `no_answer` (the link closed unanswered) follows up.
      if (
        (entry?.outcome ?? "done") !== "done" ||
        (outcome !== "submitted" && outcome !== "no_answer")
      ) {
        result.status = "not_sent";
        const why = typeof sent.reason === "string" ? sent.reason : sent.error;
        result.problems = typeof why === "string" ? [why] : [];
        return result;
      }
      if (outcome === "no_answer") continue; // No file before the link closed: follow up.
      // A table answered on the page: its rows are the report; the form checked every one.
      if (item.table) {
        const answers = isPlainObject(sent.answers) ? sent.answers : {};
        const rows = answers[processes.COLLECT_FILE_QUESTION];
        result.status = "received";
        result.documents = [];
        result.rows = Array.isArray(rows) ? rows.filter(isPlainObject) : [];
        result.senderProven = null;
        result.problems = [];
        return result;
      }
      const documentIds = Array.isArray(sent.documents)
        ? sent.documents.filter((d): d is string => typeof d === "string")
        : [];
      if (!port) throw new Error("collect steps need the report checks");
      const check = await this.runner.do(
        `${base}:check`,
        () =>
          port.check({
            tenantId: this.ctx.run.tenantId,
            runId: this.ctx.run.id,
            nodeId: base,
            item,
            period: plan.period,
            documentIds,
          }),
        this.ctx.stepConfig,
      );
      if (check.ok) {
        result.status = "received";
        result.documents = check.documents;
        result.rows = check.rows ?? [];
        result.senderProven = check.senderProven ?? null;
        result.problems = [];
        return result;
      }
      result.problems = check.problems;
    }
  }

  /** The "Request info" step one pass runs: a link for the report's file, to its owner. */
  reportAsk(
    step: processes.CollectStep,
    item: processes.CollectItem,
    period: processes.ReportPeriod | null,
    result: processes.CollectItemResult,
    email: string | null = null,
  ): processes.SkillStep & { input: Record<string, unknown> } {
    const owner = item.owner.startsWith(processes.SEAT_PREFIX)
      ? { role: item.owner.slice(processes.SEAT_PREFIX.length) }
      : { contactId: item.owner };
    const title = period ? `${item.name}, ${period.label}` : item.name;
    const purpose = processes.requestPurpose({
      item,
      period,
      send: result.sends,
      problems: result.problems,
      email,
    });
    const approval = step.checks?.approval;
    return {
      id: "ask",
      kind: "skill",
      name: `Ask for the ${item.name}`,
      client: {
        visible: true,
        label: result.sends > 1 ? `Followed up on the ${item.name}` : `Asked for the ${item.name}`,
      },
      skill: FORMS_REQUEST_SKILL,
      input: {
        to: owner,
        about: [],
        purpose,
        title: title.slice(0, 200),
        ask: {
          required: [
            item.table
              ? {
                  id: processes.COLLECT_FILE_QUESTION,
                  type: "rows",
                  label: title.slice(0, 300),
                  ...(item.describe ? { help: item.describe.slice(0, 500) } : {}),
                  required: true,
                  shown: item.table.shown,
                  columns: item.table.columns,
                }
              : {
                  id: processes.COLLECT_FILE_QUESTION,
                  type: "files",
                  label: title.slice(0, 300),
                  ...(item.describe ? { help: item.describe.slice(0, 500) } : {}),
                  required: true,
                  accept: item.formats,
                  max: 5,
                },
          ],
          maxExtra: 0,
          allowFiles: false,
        },
        // A table's rows are the step's data (rendered when the link goes), never the ask.
        ...(item.table ? { given: { [processes.COLLECT_FILE_QUESTION]: item.table.rows } } : {}),
      },
      // Invariant 8: the link's message is signed as the step's approval says (on by default).
      // A no, or nobody signing in time, ends this report as not sent, never the run.
      // DECISION: a send nobody signed in time is skipped rather than ending the run: the
      // report is then missing, which the escalation and `ifMissing` decide on.
      checks: {
        approval: {
          required: approval?.required ?? "required",
          mode: approval?.mode ?? "in_turn",
          ...(approval?.when ? { when: approval.when } : {}),
          ...(approval?.approvers ? { approvers: approval.approvers } : {}),
          ifNoAnswer: approval?.ifNoAnswer === "stop" || !approval ? "skip" : approval.ifNoAnswer,
          onReject: "continue",
        },
      },
      onError: "continue",
    };
  }

  /** A late report to the escalation's person: keep asking, go on without it, or stop the run. */
  async escalateReport(
    step: processes.CollectStep,
    base: string,
    stepRunId: string,
    item: processes.CollectItem,
    result: processes.CollectItemResult,
  ): Promise<"keep_asking" | "go_on"> {
    const escalate = step.escalate as processes.CollectEscalation;
    const last = result.escalations >= processes.COLLECT_ESCALATIONS_MAX;
    const choices = processes.COLLECT_ESCALATION_CHOICES.filter(
      (c) => !(last && c === "keep_asking"),
    ).map((value) => ({ value, label: processes.COLLECT_CHOICE_LABELS[value] }));
    const title = `The ${item.name} is late`;
    const ask = this.personAsker(stepRunId, {
      stepId: step.id,
      name: step.name,
      title,
      mode: "ask",
      choices,
      payload: {
        report: item.name,
        owner: item.owner,
        dueAt: result.dueAt,
        period: result.period?.label ?? null,
        sent: result.sends,
        problems: result.problems,
      },
    });
    const b = `${base}:esc`;
    const asked = await ask(b, escalate.to, escalate.deadline);
    let answer = (await this.awaitResolution(b, asked.item, asked.timeout))?.answer;
    if (answer === undefined) {
      // Nobody answered in time: the deadline's `ifNoAnswer`, which may ask someone else.
      const end = await this.escalate(b, thenOf(escalate.deadline), ask);
      if ("resolution" in end) answer = end.resolution.answer;
      else if (end.ended === "stop") answer = "stop";
      else answer = "go_on";
      if (escalate.deadline.tell?.length) {
        await this.runner.do(`${b}:tell`, async () => {
          await this.tell(escalate.deadline.tell, {
            nodeId: b,
            inboxItemId: asked.item,
            reason: `no answer about the late ${item.name} within ${escalate.deadline.after}`,
          });
          return null;
        });
      }
    }
    if (answer === "stop") {
      throw new RunEnd({
        status: "failed",
        reason: `stopped: the ${item.name} is late`,
        nodeId: base,
      });
    }
    return answer === "keep_asking" && !last ? "keep_asking" : "go_on";
  }

  // ── logic ────────────────────────────────────────────────────────────────────────────────────

  async fork(step: processes.IfStep, name: string, frame: Frame): Promise<void> {
    if (step.decide === "agent") return this.agentFork(step, name, frame);
    const { run, log } = this.ctx;
    // The choice is made inside the `do`, so a replay takes the same path even if data or the
    // rules engine changed in between.
    const chosen = await this.runner.do(name, async () => {
      const stepRunId = await log.start({
        runId: run.id,
        nodeId: name,
        nodeType: storedKind(step) as never,
      });
      const index = step.paths.findIndex((p) => evaluateRules(p.when, frame.scope));
      const path = index >= 0 ? step.paths[index] : undefined;
      const output = path
        ? { pathId: path.id, pathName: path.name }
        : { pathId: step.otherwise.id, pathName: "Otherwise" };
      await log.update(stepRunId, {
        status: "succeeded",
        output,
        summary: `${clientLabel(step)}: ${path ? output.pathName : this.words.otherwise}`,
      });
      return { index, output, stepRunId };
    });
    const branch = chosen.index >= 0 ? step.paths[chosen.index]?.steps : step.otherwise.steps;
    if (!branch) throw new Error(`fork ${step.id} has no path ${chosen.index}`);
    // Outputs inside the branch are not visible after the join (ARCHITECTURE §10.2), save what
    // its last step gave, which the fork hands on.
    const inner = { ...frame.scope, steps: { ...frame.scope.steps } };
    await this.runList(branch, {
      prefix: frame.prefix,
      scope: inner,
      ...(frame.checks ? { checks: frame.checks } : {}),
    });
    await this.join(name, chosen.stepRunId, frame, step, chosen.output, branch, inner);
  }

  /**
   * Records a fork after its branch ran: which path ran, and what the branch's last step gave
   * (owner, 2026-11-27: "Ask the employee" inside a path, its answer read by the coding after the
   * fork), as a `for_each` hands on its items' results. Nothing else inside the branch is seen
   * after it. An empty branch (or one whose last step gave no fields) hands on the path only.
   */
  async join(
    name: string,
    stepRunId: string | undefined,
    frame: Frame,
    step: processes.Step,
    path: { pathId: string; pathName: string },
    branch: readonly processes.Step[],
    inner: RunContext,
  ) {
    const last = branch.at(-1);
    const entry = last ? inner.steps[last.id] : undefined;
    const given = entry?.output;
    const fields =
      given && typeof given === "object" && !Array.isArray(given)
        ? (given as Record<string, unknown>)
        : {};
    let output: Record<string, unknown> = { ...fields, ...path };
    if (jsonBytes(output) > STEP_OUTPUT_MAX_BYTES) output = { ...path };
    // Kept on the fork's row too, so a retry that reuses the fork hands on the same.
    if (stepRunId && Object.keys(output).length > Object.keys(path).length) {
      await this.runner.do(`${name}:joined`, async () => {
        await this.ctx.log.update(stepRunId, { status: "succeeded", output });
        return null;
      });
    }
    this.record(frame, step, output, {}, !!entry && this.unwritten.has(entry));
  }

  /**
   * M61: an `if` its agent decides. The rules guard what may be picked (an empty rule list always
   * allows); with none allowed the run takes otherwise, with one it takes that one, and with more
   * the agent picks, in a durable step of its own so a replay takes the same path. Unsure (or no
   * port, or an answer that doesn't hold): otherwise, or with `ifUnsure: ask` a person picks.
   */
  async agentFork(step: processes.IfStep, name: string, frame: Frame): Promise<void> {
    const { run, log } = this.ctx;
    const label = clientLabel(step);
    const opened = await this.runner.do(name, async () => {
      const stepRunId = await log.start({
        runId: run.id,
        nodeId: name,
        nodeType: storedKind(step) as never,
      });
      const allowed = step.paths
        .filter((p) => p.when.rules.length === 0 || evaluateRules(p.when, frame.scope))
        .map((p) => p.id);
      return { stepRunId, allowed };
    });
    const allowed = step.paths.filter((p) => opened.allowed.includes(p.id));
    let picked: processes.IfPath | undefined = allowed.length === 1 ? allowed[0] : undefined;
    let by = "";
    let unsure = false;
    if (allowed.length > 1) {
      // Retried as skill and action steps are, not on the platform's defaults.
      const answer = await this.runner.do(
        `${name}:choose`,
        async (): Promise<{ path: string | null; by: string; failed?: string }> => {
          if (!this.ctx.choice) return { path: null, by: "" };
          return this.ctx.choice.choose({
            run,
            nodeId: name,
            stepRunId: opened.stepRunId,
            stepId: step.id,
            stepName: step.name,
            paths: allowed.map((p) => ({ id: p.id, name: p.name, describe: p.describe ?? "" })),
            data: step.show ? resolveTemplate(step.show, frame.scope) : choiceData(frame.scope),
          });
        },
        this.ctx.stepConfig,
      );
      // The agent couldn't be asked: the step fails, with the reason; no path is taken.
      if (answer.failed) await this.choiceFailed(step, name, opened.stepRunId, answer.failed);
      by = answer.by;
      picked = allowed.find((p) => p.id === answer.path);
      unsure = picked === undefined;
    }
    let asked = false;
    if (unsure && step.ifUnsure === "ask") {
      const ask = processes.PersonStep.parse({
        id: step.id,
        kind: "person",
        name: step.name,
        mode: "ask",
        assignee: "client_admin",
        title: `Which way for "${step.name}"?`,
        payload: {
          paths: allowed.map((p) => ({ name: p.name, when: p.describe ?? "" })),
        },
        deadline: { after: "1 day", ifNoAnswer: "stop" },
        choices: allowed.map((p) => ({ value: p.id, label: p.name })),
      });
      await this.person(ask, `${name}:ask`, frame);
      const answer = (frame.scope.steps[step.id]?.output as { answer?: unknown } | undefined)
        ?.answer;
      picked = allowed.find((p) => p.id === answer);
      asked = picked !== undefined;
    }
    const output = picked
      ? { pathId: picked.id, pathName: picked.name }
      : { pathId: step.otherwise.id, pathName: "Otherwise" };
    // The agent's name comes with its answer; without one (no port) the line names the path only.
    const summary = !picked
      ? by
        ? this.words.unsure(by)
        : this.words.otherwise
      : !by
        ? picked.name
        : asked
          ? this.words.askedThenTook(by, picked.name)
          : this.words.chose(by, picked.name);
    await this.runner.do(`${name}:done`, async () => {
      await log.update(opened.stepRunId, {
        status: "succeeded",
        output,
        summary: `${label}: ${summary}`,
      });
      return null;
    });
    const branch = picked ? picked.steps : step.otherwise.steps;
    // Outputs inside the branch are not visible after the join (ARCHITECTURE §10.2), save what
    // its last step gave (`join`).
    const inner = { ...frame.scope, steps: { ...frame.scope.steps } };
    await this.runList(branch, {
      prefix: frame.prefix,
      scope: inner,
      ...(frame.checks ? { checks: frame.checks } : {}),
    });
    await this.join(name, opened.stepRunId, frame, step, output, branch, inner);
  }

  /** An agent's choice that couldn't be made: its step's row fails with the reason, and the run. */
  async choiceFailed(
    step: processes.Step,
    name: string,
    stepRunId: string,
    failed: string,
  ): Promise<never> {
    const reason = `${clientLabel(step)}: ${failed}`;
    await this.runner.do(`${name}:failed`, async () => {
      await this.ctx.log.update(stepRunId, {
        status: "failed",
        error: reason,
        summary: `${stepStateLabel(step, false)}: ${this.words.failed}`,
      });
      return null;
    });
    throw new RunEnd({
      status: "failed",
      reason,
      nodeId: name,
      errorKey: this.errorKeyOf(step, failed),
    });
  }

  async forEach(step: processes.ForEachStep, name: string, frame: Frame): Promise<void> {
    const { run, log } = this.ctx;
    const items = resolveTemplate(step.over, frame.scope);
    if (!Array.isArray(items)) {
      throw new Error(`for_each ${step.id}: "${step.over}" is not a list`);
    }
    // Audit 4.4: a list over the cap fails the step at its start, before any item runs. The check
    // is inside the step's first durable call, so a run already past it (in flight) goes on.
    const inside = processes.stepCount({ steps: step.steps }) + 1;
    const tooMany =
      items.length > FOR_EACH_MAX_ITEMS
        ? `${clientLabel(step)}: ${items.length} items, over the ${FOR_EACH_MAX_ITEMS} one for each may take`
        : items.length * inside > FOR_EACH_STEP_BUDGET
          ? `${clientLabel(step)}: ${items.length} items of ${inside} steps, over the ${FOR_EACH_STEP_BUDGET} steps one for each may run`
          : null;
    const { stepRunId, refused } = await this.runner.do(name, async () => {
      const id = await log.start({
        runId: run.id,
        nodeId: name,
        nodeType: "for_each",
        input: { count: items.length },
      });
      if (tooMany) {
        await log.update(id, {
          status: "failed",
          error: tooMany,
          summary: `${stepStateLabel(step, false)}: ${this.words.failed}`,
        });
        return { stepRunId: id, refused: tooMany };
      }
      await log.update(id, { status: "running" });
      return { stepRunId: id, refused: null as string | null };
    });
    if (refused) {
      throw new RunEnd({
        status: "failed",
        reason: refused,
        nodeId: name,
        errorKey: this.errorKeyOf(step, refused),
      });
    }

    let ended: RunEnd | undefined;
    // Wave 5: with `onError: continue`, an item whose steps failed (a failure they reported) doesn't
    // stop the others; it is counted. Anything else (a no, a stop, no answer) still ends the run.
    const continues = this.continues(step);
    const failedItems = new Set<number>();
    // Wave 6 review: the outermost loop gathers the owner's checks of every attempt inside it.
    const own: OwnerCheckEntry[] | undefined =
      this.ctx.ownerChecks && !frame.checks ? [] : undefined;
    const checks = frame.checks ?? own;
    // Owner, 2026-11-27: what each item's last step gave, in the items' order, handed on as
    // `items` ("Read each receipt" then "Work out what's missing" over what was read). Nothing
    // else inside the loop is seen after it (ARCHITECTURE §10.2); a failed item hands on null.
    const results: unknown[] = items.map(() => null);
    const lastId = step.steps.at(-1)?.id;
    try {
      await pool(items.length, step.concurrency ?? 10, async (i) => {
        try {
          const scope = {
            ...frame.scope,
            steps: { ...frame.scope.steps },
            item: items[i],
            index: i,
          };
          await this.runList(step.steps, {
            prefix: `${name}:${i}:`,
            scope,
            ...(checks ? { checks } : {}),
          });
          if (lastId) results[i] = scope.steps[lastId]?.output ?? null;
        } catch (error) {
          if (!continues || !continuable(error)) throw error;
          failedItems.add(i);
        }
      });
    } catch (error) {
      if (!(error instanceof RunEnd)) {
        await this.writeChecks(name, own);
        throw error;
      }
      ended = error;
    }
    await this.writeChecks(name, own);

    const failed = failedItems.size;
    const counted = failed > 0 ? { count: items.length, failed } : { count: items.length };
    // Kept on the row too, so a retry that reuses this loop hands on the same (`scopeOutputOfRow`);
    // over the most a step may hand on, the loop hands on its count only, and says so.
    const whole = { ...counted, items: results };
    const output =
      jsonBytes(whole) > STEP_OUTPUT_MAX_BYTES ? { ...counted, itemsTooLarge: true } : whole;
    await this.runner.do(`${name}:done`, async () => {
      await log.update(stepRunId, {
        status: ended?.result.status === "failed" ? "failed" : "succeeded",
        output,
        summary: `${clientLabel(step)}: ${this.words.items(items.length)}`,
      });
      return null;
    });
    if (ended) throw ended;
    // DECISION (wave 5): `all_failed` only when there were items and every one failed; a loop over
    // nothing is `done`.
    const outcome = failed === 0 ? "done" : failed === items.length ? "all_failed" : "some_failed";
    this.record(frame, step, output, { outcome, counts: { items: items.length, failed } });
  }

  /**
   * v0.17 (ARCHITECTURE §10.14 "Automations, repeat and the agent's choice"): runs its steps pass
   * by pass until `until` holds after one, at most `maxTimes`, waiting `between` before each pass
   * after the first. Each pass's steps run under `${name}:r${pass}:`, so a write's idempotency key
   * and approval are per pass and a replay finds every pass it already ran. Inside, `{{loop.pass}}`
   * and `{{loop.previous.<id>.output…}}` (the pass before's top-level steps).
   */
  async repeat(step: processes.RepeatStep, name: string, frame: Frame): Promise<void> {
    const { run, log } = this.ctx;
    const label = clientLabel(step);
    const { stepRunId } = await this.runner.do(name, async () => {
      const id = await log.start({
        runId: run.id,
        nodeId: name,
        nodeType: "repeat",
        input: { maxTimes: step.maxTimes },
      });
      await log.update(id, { status: "running" });
      return { stepRunId: id };
    });

    // As a for each: the outermost loop gathers the owner's checks of every attempt inside it.
    const own: OwnerCheckEntry[] | undefined =
      this.ctx.ownerChecks && !frame.checks ? [] : undefined;
    const checks = frame.checks ?? own;
    let previous: Record<string, { output: unknown }> | undefined;
    let passes = 0;
    let done = false;
    let feedback: string | undefined;
    let ended: RunEnd | undefined;
    // DECISION (PLATFORM_QA CONS-2): a pass's own durable names (`:wait`, `:until`) sit beside its
    // steps' (`${name}:r${pass}:<step id>`), so a repeat holding a step whose id is `wait` or
    // `until` takes `~wait` or `~until` for its own (`~` is never in a step id). Every other repeat
    // keeps the names it always had, so a run in flight replays unchanged.
    const inner = new Set(processes.allSteps(step).map((l) => l.step.id));
    const ownName = (pass: number, what: "wait" | "until") =>
      `${name}:r${pass}:${inner.has(what) ? "~" : ""}${what}`;
    try {
      for (let pass = 1; pass <= step.maxTimes; pass += 1) {
        if (pass > 1 && step.between) {
          await this.runner.sleep(ownName(pass, "wait"), step.between);
        }
        const scope: RunContext = {
          ...frame.scope,
          steps: { ...frame.scope.steps },
          loop: {
            pass,
            ...(previous ? { previous } : {}),
            ...(feedback ? { feedback } : {}),
          },
        };
        await this.runList(step.steps, {
          prefix: `${name}:r${pass}:`,
          scope,
          ...(checks ? { checks } : {}),
          ...(frame.automation ? { automation: frame.automation } : {}),
        });
        passes = pass;
        previous = {};
        for (const inner of step.steps) {
          const entry = scope.steps[inner.id];
          if (entry) previous[inner.id] = { output: entry.output };
        }
        // Decided inside a `do`, so a replay ends the loop where it ended.
        const until = step.until;
        const verdict = await this.runner.do(
          ownName(pass, "until"),
          async (): Promise<{ done: boolean | null; feedback?: string; failed?: string }> => {
            if ("rules" in until) return { done: evaluateRules(until.rules, scope) };
            // M61: the agent says. No port, or no answer that held: the repeat ends at its limit.
            if (!this.ctx.choice) return { done: null };
            const answer = await this.ctx.choice.judge({
              run,
              nodeId: name,
              stepRunId,
              stepId: step.id,
              stepName: step.name,
              pass,
              maxTimes: step.maxTimes,
              goal: until.agent.goal,
              data: until.agent.show
                ? resolveTemplate(until.agent.show, scope)
                : { pass, outputs: passData(step, scope) },
            });
            return {
              done: answer.done,
              ...(answer.feedback ? { feedback: answer.feedback } : {}),
              ...(answer.failed ? { failed: answer.failed } : {}),
            };
          },
          // Retried as skill and action steps are, not on the platform's defaults.
          "rules" in step.until ? undefined : this.ctx.stepConfig,
        );
        // The agent couldn't be asked: the repeat fails, with the reason (below, as `ended`).
        if (verdict.failed) {
          throw new RunEnd({
            status: "failed",
            reason: `${label}: ${verdict.failed}`,
            nodeId: name,
            errorKey: this.errorKeyOf(step, verdict.failed),
          });
        }
        if (verdict.done === true) {
          done = true;
          break;
        }
        if (verdict.done === null) break;
        feedback = verdict.feedback;
      }
    } catch (error) {
      if (!(error instanceof RunEnd)) {
        await this.writeChecks(name, own);
        throw error;
      }
      ended = error;
    }
    await this.writeChecks(name, own);

    const last: Record<string, unknown> = {};
    for (const [id, entry] of Object.entries(previous ?? {})) last[id] = entry.output;
    const output = { passes, done, last };
    const stops = !ended && !done && step.onLimit === "stop";
    // The repeat's own failure (its agent couldn't be asked) is kept on its row.
    const ownFailure =
      ended?.result.status === "failed" && ended.result.nodeId === name
        ? ended.result.reason
        : null;
    await this.runner.do(`${name}:done`, async () => {
      await log.update(stepRunId, {
        status: stops || ended?.result.status === "failed" ? "failed" : "succeeded",
        output: { passes, done },
        ...(ownFailure ? { error: ownFailure } : {}),
        ...(ended ? {} : { summary: `${label}: ${this.words.rounds(passes, done)}` }),
      });
      return null;
    });
    if (ended) throw ended;
    if (stops) {
      throw new RunEnd({
        status: "failed",
        reason: `${label}: ${this.words.rounds(passes, false)}`,
        nodeId: name,
        errorKey: "repeat:limit",
      });
    }
    this.record(frame, step, output, { outcome: done ? "done" : "limit" });
  }

  async wait(step: processes.WaitStep, name: string, frame: Frame): Promise<void> {
    const { run, log } = this.ctx;
    const label = clientLabel(step);
    const { stepRunId } = await this.runner.do(name, async () => {
      const id = await log.start({ runId: run.id, nodeId: name, nodeType: "wait" });
      await log.update(id, {
        status: "waiting",
        summary: `${label}: ${this.words.waiting(step.for)}`,
      });
      return { stepRunId: id };
    });
    await this.runner.sleep(`${name}:sleep`, step.for);
    await this.runner.do(`${name}:done`, async () => {
      await log.update(stepRunId, {
        status: "succeeded",
        summary: `${label}: ${this.words.waited(step.for)}`,
      });
      return null;
    });
    // Wave 5: a wait for a duration ends when its time runs out.
    this.record(frame, step, null, { outcome: "timed_out" });
  }

  /** A notify step, sent through `notice`. */
  async notifyStep(step: processes.NotifyStep, name: string, frame: Frame): Promise<void> {
    const ended = await this.notice(
      step.notify,
      name,
      frame.scope,
      step.name,
      this.continues(step),
      this.delivering.get(step),
    );
    // Wave 5: sent, skipped (its `when`), not seen in time (urgent, the run went on), or failed.
    this.record(frame, step, null, {
      outcome: ended.outcome,
      ...(ended.error ? { error: processes.plainError(ended.error) } : {}),
    });
  }

  // ── Hand off (owner, 2026-11-11; docs/plan.md §1.96) ──────────────────────────────────────────

  /**
   * A hand-off step: its input resolved over this run, then another agent's run started at the
   * step it names, with that input (the port: same client, started, not this agent, at most three
   * handoffs deep). Without `wait` it doesn't wait: the run it starts is its own. With `wait`
   * (Hand off and wait, 2026-12-01) this run pauses there until that run replies
   * (`awaitReply`). A test run starts nothing and says what it would have handed off. A refusal
   * fails the step in plain words.
   */
  async handoff(step: processes.HandoffStep, name: string, frame: Frame): Promise<void> {
    const { run, log } = this.ctx;
    const port = this.ctx.handoff;
    const delivered = this.delivering.get(step);
    const waits = step.wait !== undefined;
    const ended = await this.runner.do(name, async () => {
      const input = resolveTemplate(step.input, frame.scope);
      const id = await log.start({ runId: run.id, nodeId: name, nodeType: "handoff", input });
      const request = { run, nodeId: name, to: step.to, input, ...(waits ? { reply: true } : {}) };
      if (this.testRun) {
        const names = port ? await port.names(request) : { name: step.to.agent, at: step.to.step };
        // DECISION: a test run starts nothing, so a waiting hand-off has no reply to read; it
        // hands on `succeeded` with no fields, and the steps after it run on that.
        const output = { ...handoffOutput(step), ...(waits ? { status: "succeeded" } : {}) };
        await log.update(id, {
          status: "succeeded",
          output,
          summary: delivered
            ? this.words.delivered("handoff", delivered.name, true)
            : this.words.wouldHandOff(names.name, names.at),
        });
        return { output };
      }
      const r = port
        ? await port.start(request)
        : { refused: "hand-offs can't start runs here" as string };
      if ("refused" in r) {
        await log.update(id, {
          status: "failed",
          error: r.refused,
          summary:
            "notStarted" in r && r.notStarted
              ? this.words.handOffNotStarted(r.name ?? step.to.agent)
              : `${stepStateLabel(step, false)}: ${this.words.failed}`,
        });
        return { refused: r.refused };
      }
      const output = { runId: r.runId, ...handoffOutput(step) };
      if (step.wait) {
        await log.update(id, {
          status: "waiting",
          output,
          summary: this.words.awaitingHandoff(r.name, shortRunId(r.runId)),
        });
        return { output, stepRunId: id, agentName: r.name };
      }
      await log.update(id, {
        status: "succeeded",
        output,
        summary: delivered
          ? this.words.delivered("handoff", delivered.name, false)
          : this.words.handedOff(r.name, shortRunId(r.runId)),
      });
      return { output };
    });
    if ("refused" in ended) {
      throw new RunEnd({
        status: "failed",
        reason: ended.refused,
        nodeId: name,
        errorKey: this.errorKeyOf(step, ended.refused),
      });
    }
    if (step.wait && "stepRunId" in ended && ended.stepRunId && "runId" in ended.output) {
      return this.awaitReply(step, step.wait, name, frame, {
        output: ended.output,
        runId: ended.output.runId,
        stepRunId: ended.stepRunId,
        agentName: ended.agentName ?? step.to.agent,
      });
    }
    this.record(frame, step, ended.output);
  }

  /**
   * Hand off and wait (owner, 2026-12-01; docs/ap-agents-plan.md §5.1): the run the step started
   * is read (the port, in a durable step); while it is going, this run waits for its end's event
   * (`handoffReplyEventType`), at most `wait.after`, then reads it again. Its reply is the step's
   * output: `{ runId, agent, step, status, ...fields }`, the fields what its End passed on. If it
   * hasn't ended when the time is up: `stop` fails this run there, `proceed` hands on
   * `status: no_reply` and goes on. The reply resumes this run; it starts none.
   */
  // DECISION: the event only wakes the run; what it hands on is read from the run it started (its
  // row and its `run.succeeded`), so a lost or repeated event changes nothing but when it wakes.
  async awaitReply(
    step: processes.HandoffStep,
    wait: processes.HandoffWait,
    name: string,
    frame: Frame,
    started: {
      output: Record<string, unknown>;
      runId: string;
      stepRunId: string;
      agentName: string;
    },
  ): Promise<void> {
    const { run, log } = this.ctx;
    const port = this.ctx.handoff;
    const read = async (): Promise<HandoffReply> =>
      port?.reply ? port.reply({ run, runId: started.runId }) : { status: "running" };
    let reply = await this.runner.do(`${name}:reply`, read);
    // The wait in slices (`handoffWaitSlices`), the started run read again after each: its end's
    // event is sent once, best effort, so if it is lost this run still wakes within a slice of
    // that run ending rather than at the end of `wait.after`. The event, when it comes, wakes it
    // sooner. The first slice keeps the names a run waiting before this change has stored.
    const slices = handoffWaitSlices(wait.after);
    for (let n = 0; reply.status === "running" && n < slices.length; n++) {
      try {
        await this.runner.waitForEvent(n === 0 ? `${name}:wait` : `${name}:wait:${n}`, {
          type: handoffReplyEventType(started.runId),
          timeout: slices[n] as Duration,
        });
      } catch (error) {
        if (!isWaitTimeout(error)) throw error;
      }
      reply = await this.runner.do(n === 0 ? `${name}:replied` : `${name}:replied:${n}`, read);
    }
    const label = clientLabel(step);
    const short = shortRunId(started.runId);
    if (reply.status === "running") {
      const output = { ...started.output, status: "no_reply" };
      await this.runner.do(`${name}:done`, async () => {
        await log.update(started.stepRunId, {
          status: wait.ifNoAnswer === "stop" ? "failed" : "succeeded",
          output,
          summary: `${label}: ${this.words.noAnswerInTime}`,
        });
        return null;
      });
      if (wait.ifNoAnswer === "stop") {
        throw new RunEnd({ status: "failed", reason: "timeout", nodeId: name });
      }
      this.record(frame, step, output, { outcome: "no_answer" });
      return;
    }
    // The fields first, so a field of the same name never hides how the run ended.
    const output = {
      ...reply.fields,
      ...started.output,
      status: reply.status,
      ...(reply.sources.length > 0 ? { sources: reply.sources } : {}),
    };
    await this.runner.do(`${name}:done`, async () => {
      await log.update(started.stepRunId, {
        status: "succeeded",
        output,
        summary:
          reply.status === "succeeded"
            ? this.words.replied(started.agentName, short)
            : this.words.noReply(started.agentName, short),
      });
      return null;
    });
    this.record(frame, step, output);
  }

  // ── v0.12 W2-B: use steps (ARCHITECTURE §10.7; docs/plan.md §1.45); R3: `process` steps ──────

  /**
   * A process (use) step: its input resolved, then the automation's steps under `${name}/`,
   * reading only `{{input...}}` and each other; then its output from the automation's `output`.
   * Nothing after it sees an inner step. Its own row (`skill_ref` `automation:<slug>@<version>`)
   * takes its status from its children.
   */
  async useAutomation(step: processes.SubProcessStep, name: string, frame: Frame): Promise<void> {
    const { run, log } = this.ctx;
    const expanded = this.expansions[step.id];
    if (!expanded) throw new Error(`automation ${step.process} was not expanded`);
    const started = await this.runner.do(name, async () => {
      const input = resolveTemplate(step.input, frame.scope);
      const id = await log.start({
        runId: run.id,
        nodeId: name,
        nodeType: storedKind(step) as never,
        skillRef: automationSkillRef(expanded.ref),
        input,
      });
      await log.update(id, { status: "running" });
      return { stepRunId: id, input };
    });
    // DECISION: inside, only `{{input...}}` and the automation's own steps: not the trigger, not
    // an enclosing loop's item, not the workflow's steps (ARCHITECTURE §10.7). A stop step inside
    // ends the run, as anywhere.
    const inner: Frame = {
      prefix: `${name}/`,
      scope: { trigger: undefined, input: started.input, steps: {} },
      automation: expanded.ref,
      ...(frame.checks ? { checks: frame.checks } : {}),
    };
    let ended: RunEnd | undefined;
    try {
      await this.runList(expanded.steps, inner);
    } catch (error) {
      if (!(error instanceof RunEnd)) throw error;
      ended = error;
    }
    // Wave 5: with `onError: continue`, a stop step inside ends the sub-process alone (`stopped`)
    // and a failure a step inside reported is the process step's (`failed`); a no, nobody
    // answering with `stop`, or an exception still ends the run.
    // DECISION (wave 5): without `onError: continue` a stop inside ends the whole run, as always.
    const goesOn =
      ended !== undefined &&
      this.continues(step) &&
      (ended.result.reason === "stop" || continuable(ended));
    const output = ended ? null : resolveTemplate(expanded.output, inner.scope);
    const label = clientLabel(step);
    await this.runner.do(`${name}:done`, async () => {
      const status = ended?.result.status;
      await log.update(started.stepRunId, {
        // DECISION: a use step's row has no `cancelled` status: one its steps cancelled (a
        // rejected write, a stop) is `skipped`, like a write a person turned down.
        // Wave 5: one gone on past says how it ended: a stop inside `skipped` (stopped), a failure
        // `failed`, whatever the stop's own status.
        status:
          goesOn && ended?.result.reason === "stop"
            ? "skipped"
            : status === "failed"
              ? "failed"
              : status === "cancelled"
                ? "skipped"
                : "succeeded",
        // Fix 3: a stop gone on past keeps how it would have ended the run on the process's own
        // row (`{ stopStatus }`), which a retry copies whole, so a retry of a retry reads it too.
        ...(ended
          ? goesOn && ended.result.reason === "stop"
            ? { output: { stopStatus: ended.result.status } }
            : {}
          : { output }),
        // Wave 5 review: a failure gone on past keeps its error on the row, where a retry that
        // reuses the step reads it back (`steps.<id>.error`).
        ...(goesOn && ended?.result.reason !== "stop" ? { error: carriedError(ended) } : {}),
        summary: `${label}: ${
          status === undefined
            ? this.words.done
            : status === "failed"
              ? this.words.failed
              : this.words.stopped[status]
        }`,
      });
      return null;
    });
    if (ended && !goesOn) throw ended;
    if (ended) {
      const stopped = ended.result.reason === "stop";
      // Wave 5 review: a stop inside keeps how it would have ended the run (`stopStatus`), so a
      // route that ends the run after it ends it the same way.
      this.record(frame, step, null, {
        outcome: stopped ? "stopped" : "failed",
        ...(stopped
          ? { stopStatus: ended.result.status }
          : { error: processes.plainError(carriedError(ended)) }),
      });
      return;
    }
    this.record(frame, step, output, { outcome: "completed" });
  }

  // ── v0.13 W2-I: run oversight (ARCHITECTURE §10.11; docs/plan.md §1.54) ──────────────────────

  /**
   * Whether a failure of this step goes to the run's own agent (its owner, R6): the step it
   * runs for.
   */
  oversees(opts: WorkOptions): boolean {
    return ownerReviewsFailureOf(this.ctx.oversight, opts.watched);
  }

  /**
   * v0.13 M32: whether an attempt that succeeded is reviewed before the run goes on: done (not a
   * write a person turned down), and a checkpoint under `checkpoints`, any step under `all`, or a
   * step with `review: 'always'`. R6: or (v4, with the owner's watch) a signal that its result is
   * plainly off, which rides on the review.
   */
  afterSuccess(
    step: { id: string },
    name: string,
    attempt: Attempt | { thrown: unknown },
    opts: WorkOptions,
  ): AfterSuccess {
    if ("thrown" in attempt || attempt.outcome.kind !== "done" || attempt.rejected) {
      return { review: false, signals: [], found: [] };
    }
    // DECISION (owner, 2026-12-01: the owner is the first pass on a failure): a conversation is
    // reviewed only when it fails. One taken up again that then ends well goes on as one that
    // never failed does, unreviewed, so `checkpoints` and `all` read every conversation alike.
    if (opts.nodeType === "conversation") return { review: false, signals: [], found: [] };
    const verdicts = verdictsOf(opts.verdicts?.());
    const short = opts.lookahead?.(attempt.outcome.output) ?? null;
    return ownerAfterSuccess(this.ctx.oversight, opts.watched, {
      name,
      checkpoint: this.checkpoints.has(checkpointKey(name, step.id)),
      output: attempt.outcome.output,
      ...(verdicts.length > 0 ? { confer: verdicts } : {}),
      ...(short ? { extra: [short] } : {}),
    });
  }

  /** Whether an attempt still needs the owner: it failed, or the watch sees it ending short. */
  stillShort(
    step: { id: string },
    name: string,
    attempt: Attempt | { thrown: unknown },
    opts: WorkOptions,
  ): boolean {
    if (failedAttempt(attempt)) return true;
    return this.afterSuccess(step, name, attempt, opts).signals.length > 0;
  }

  /**
   * Wave 6 (docs/plan.md §1.86 "Run audit (wave 6)"): the owner's check on one attempt at a
   * step, recorded in a durable step of its own (`${name}:owner:${attempt}`), so a replay reuses
   * it; the port keeps one row per run, node and attempt besides.
   */
  // DECISION (wave 6): a check that can't be written never fails the step or the run: the step's
  // own result stands and the run view shows no check for that attempt.
  // DECISION (wave 6 review): inside a for each the check is kept on the loop's frame and the
  // outermost loop writes all of them in one durable step (`${loop}:owner`) when it ends, finished
  // or not; so a v4 run with a loop of n items adds one durable step for the loop, not n.
  async recordCheck(
    name: string,
    entry: Omit<OwnerCheckEntry, "runId" | "nodeId">,
    frame?: Frame,
  ): Promise<void> {
    const log = this.ctx.ownerChecks;
    if (!log) return;
    if (frame?.checks) {
      frame.checks.push({ runId: this.ctx.run.id, nodeId: name, ...entry });
      return;
    }
    try {
      await this.runner.do(
        `${name}:owner:${entry.attempt}`,
        async () => {
          await log.record({ runId: this.ctx.run.id, nodeId: name, ...entry });
          return null;
        },
        this.ctx.stepConfig,
      );
    } catch (error) {
      if (error instanceof RunEnd) throw error;
    }
  }

  /** A loop's owner checks, in one durable step (`${name}:owner`); none: no step. */
  async writeChecks(name: string, batch: readonly OwnerCheckEntry[] | undefined): Promise<void> {
    const log = this.ctx.ownerChecks;
    if (!log || !batch || batch.length === 0) return;
    const entries = [...batch];
    try {
      await this.runner.do(
        `${name}:owner`,
        async () => {
          if (log.recordMany) await log.recordMany(entries);
          else for (const e of entries) await log.record(e);
          return null;
        },
        this.ctx.stepConfig,
      );
    } catch (error) {
      if (error instanceof RunEnd) throw error;
    }
  }

  /**
   * Wave 6 review: the check on an attempt the run ended in the middle of (a person's no, or
   * nobody answering, `ended_by_person`): the owner never looked, and the line says why.
   */
  async recordEnded(
    name: string,
    _opts: WorkOptions,
    frame: Frame,
    attempt: number,
    end: RunEnd,
  ): Promise<void> {
    const attemptOutcome = endedOutcome(end);
    await this.recordCheck(
      name,
      {
        attempt,
        result: attemptOutcome === "failed" ? "flagged" : "clean",
        attemptOutcome,
        signals: [],
        reason: "ended_by_person",
      },
      frame,
    );
  }

  /** The first attempt and its thrown error, if any: a review never hides the step's own error. */
  async tryAttempt(
    step: OverseenStep,
    name: string,
    frame: Frame,
    approval: Approval,
    retry: AttemptRetry | undefined,
    opts: WorkOptions,
  ): Promise<Attempt | { thrown: unknown }> {
    try {
      if (step.kind === "conversation") {
        if (!opts.rerun || !retry) throw new Error("unreachable: a conversation's first attempt");
        return await opts.rerun(retry);
      }
      return await this.attempt(step, name, frame, approval, retry, opts);
    } catch (error) {
      if (error instanceof RunEnd) {
        // Wave 6 review: the run ended during the attempt; its check is recorded all the same.
        await this.recordEnded(name, opts, frame, retry ? retry.seq + 1 : 1, error);
        throw error;
      }
      return { thrown: error };
    }
  }

  /**
   * The step under oversight: while an attempt fails (its outcome `failed`, or an error thrown),
   * the agent reviews it (`${name}:oversee:${seq}`, a durable step) and the executor applies the
   * verdict: run it again (`${name}:retry:${seq}`) as it was or with the corrected input, wait for
   * a person's answer first, or stop. Past 2 reviews for the step or `maxPerRun` for the run, or on
   * a verdict of `none`, the last attempt stands and the step fails exactly as without oversight.
   */
  async overseen(
    step: OverseenStep,
    name: string,
    frame: Frame,
    approval: Approval,
    opts: WorkOptions,
    // Staging, 2026-11-29 (R-5b57fd): the loop taken up again after a step's question was
    // answered and its re-run still came back short: that attempt, what was asked and answered,
    // and where its reviews, retries and keys go on from (their own durable names and keys).
    from?: {
      attempt: Attempt | { thrown: unknown };
      conversation: OwnerExchange[];
      seq: number;
      attempts: number;
      input: unknown;
      keyNode: string;
    },
  ): Promise<
    | { kind: "attempt"; attempt: Attempt; diagnosis?: string }
    | { kind: "thrown"; error: unknown; diagnosis?: string }
    | { kind: "skipped" }
    // v0.13 M32: a checkpoint the agent (or the person it asked) stopped.
    | { kind: "cancelled"; reason: string; diagnosis?: string }
  > {
    const oversight = this.ctx.oversight;
    if (!oversight) throw new Error("unreachable");
    const { run, log } = this.ctx;
    const maxPerRun = oversight.settings?.maxPerRun ?? OVERSIGHT_DEFAULT_MAX_PER_RUN;
    // R6: the owner reviews the step itself.
    const watched = opts.watched;
    // As the owner is shown it: the approvers who are away left out, so an ask goes to the first
    // approver present, as the step's own approval does.
    const reviewed = opts.plan ? presentFirst(opts.watched, opts.plan) : watched;
    const nodeType = opts.nodeType;
    let current = from
      ? from.attempt
      : await this.tryAttempt(step, name, frame, approval, undefined, opts);
    let input: unknown = from?.input;
    let keyNode = from?.keyNode ?? name;
    const firstSeq = from?.seq ?? 1;
    let diagnosis: string | undefined;
    // v0.25 (§10.26): the owner's conversation about this step. An ask answered in words is
    // reviewed again with the answer (the same attempt, no run of the step in between), so the
    // owner can look things up, ask a follow-up, or retry with an instruction.
    const conversation: OwnerExchange[] = from ? [...from.conversation] : [];
    let rereview = false;
    let attemptNo = from?.attempts ?? 0;
    let after: ReturnType<typeof this.afterSuccess> | null = null;
    let attemptOutcome = attemptOutcomeOf(current);
    let seen: readonly AnomalySignal[] = [];
    let due: NonNullable<ReturnType<typeof this.afterSuccess>>["why"] | undefined;
    let off = false;
    // v0.25: this step counts once toward `maxPerRun`, however many moves its loop makes.
    let steppedIn = false;
    // The input the owner was shown is the action's, not the tool's (the tool refused it).
    let unmapped = false;
    const result = () =>
      "thrown" in current
        ? { kind: "thrown" as const, error: current.thrown, ...withDiagnosis(diagnosis) }
        : { kind: "attempt" as const, attempt: current, ...withDiagnosis(diagnosis) };

    // A failed attempt is reviewed when the step's failures are; one that succeeded (v0.13 M32)
    // when it is a checkpoint under `checkpoints`, under `all`, or with `review: 'always'`; R6:
    // or when the owner's watch sees a signal (a v4 read's or skill's confer runs first, so a
    // "no" from it is one).
    for (let seq = firstSeq; ; seq++) {
      const failing = failedAttempt(current);
      if (!rereview) attemptNo += 1;
      if (!rereview && !failing && opts.afterRun && !("thrown" in current) && !current.rejected) {
        if (current.outcome.kind === "done") {
          try {
            await opts.afterRun(current.outcome.output);
          } catch (error) {
            // Wave 6 review: a confer nobody answered ended the run; the check says so.
            if (error instanceof RunEnd) await this.recordEnded(name, opts, frame, seq, error);
            throw error;
          }
        }
      }
      if (!rereview) {
        after = failing ? null : this.afterSuccess(step, name, current, opts);
        // Wave 6: the owner's check on this attempt, recorded whatever came of it.
        attemptOutcome = attemptOutcomeOf(current);
        seen = after?.signals ?? [];
        // Wave 6 review: why a review was due on a step that succeeded (checkpoint, all, always).
        due = after?.why;
        // DECISION (wave 6 review): a check is flagged only when the attempt failed (or escalated)
        // or the watch saw a signal. A clean step whose routine review (a checkpoint, `all`,
        // `always`) wasn't made stays clean, with why the review wasn't made and why it was due.
        off =
          attemptOutcome === "failed" ||
          attemptOutcome === "escalated" ||
          (after?.found.length ?? 0) > 0;
      }
      const cause = failing ? ("failed" as const) : ("checkpoint" as const);
      const flag = (reason: OwnerCheckReason) =>
        this.recordCheck(
          name,
          {
            attempt: attemptNo,
            result: off ? "flagged" : "clean",
            attemptOutcome,
            signals: seen,
            reason,
            cause,
            ...(due ? { reviewDue: due } : {}),
          },
          frame,
        );
      if (!rereview && after && !after.review) {
        // Nothing off, or (an escalation, a signal on a step whose review is off) off and not
        // reviewed by the setting; a person's no or nobody answering, nothing for the owner.
        await this.recordCheck(
          name,
          {
            attempt: attemptNo,
            result: off ? "flagged" : "clean",
            attemptOutcome,
            signals: after.found,
          },
          frame,
        );
        break;
      }
      // DECISION: the executor counts interventions per step and per run (a replay counts the same
      // stored verdicts again); the port holds the cost limit, from the decisions' recorded cost.
      // v0.25: each question the person answered in words buys one more review of the step.
      const answered = Math.min(conversation.length, OWNER_LOOP_ASKS_MAX);
      // The same step on a later item of a loop, already counted on an earlier one.
      const laterItem = !steppedIn && this.steppedPaths.has(stepPathOf(name));
      if (
        seq - firstSeq + 1 > OVERSIGHT_MAX_PER_STEP + answered ||
        (!steppedIn && !laterItem && this.interventions >= maxPerRun) ||
        (!laterItem && this.ownerMoves >= OWNER_MOVES_PER_RUN)
      ) {
        await flag("limit");
        break;
      }
      if (seq === firstSeq && !from && step.kind !== "conversation") {
        try {
          input = this.stepInput(step, frame, opts);
        } catch (error) {
          // Supervisor audit, 2026-12-06 (R-01a2451b): an action's input the tool refused is the
          // step's failure, and the owner reviews it with the input as it was resolved, so it can
          // `retry_with` a corrected one (the gate decides it again). Anything else that can't be
          // resolved isn't reviewed.
          if (!(error instanceof processes.ActionInputError)) {
            await flag("input_unresolved");
            break;
          }
          input = this.inputOf(step, frame);
          unmapped = true;
        }
      }
      const failed = current;
      const error = !failing
        ? ""
        : "thrown" in failed
          ? message(failed.thrown)
          : failed.outcome.kind === "failed"
            ? failed.outcome.error
            : "failed";
      const output =
        !("thrown" in failed) && failed.outcome.kind === "done" ? failed.outcome.output : undefined;
      let verdict: OversightVerdict;
      try {
        verdict = await this.runner.do(
          `${name}:oversee:${seq}`,
          async () => {
            // A step that threw may not have handed back its row: the upsert finds it (or makes it).
            const stepRunId =
              "thrown" in failed
                ? await log.start({
                    runId: run.id,
                    nodeId: name,
                    nodeType,
                    ...(step.kind === "skill" ? { skillRef: step.skill } : {}),
                  })
                : failed.stepRunId;
            return oversight.port.review({
              run,
              step: reviewed,
              nodeId: name,
              stepRunId,
              seq,
              cause,
              input,
              ...(unmapped ? { actionInput: true } : {}),
              error,
              errorKey: failing ? ownerErrorKey(watched, error) : "",
              ...(failing ? {} : { output }),
              ...(after && after.signals.length > 0 ? { signals: after.signals } : {}),
              ...(conversation.length > 0 ? { conversation: [...conversation] } : {}),
              // A conversation that stopped part-way: what was said so far, as data.
              ...transcriptOf(opts.transcript?.()),
              // v0.25: the owner may propose one of the agent's writes, a few per run.
              ...(this.ownerChanges < OWNER_CHANGES_PER_RUN
                ? { changes: { left: OWNER_CHANGES_PER_RUN - this.ownerChanges } }
                : {}),
              // v0.26: a draft fix to the flow, once per run, where nothing smaller can work.
              ...(this.offersFlowFix(frame, failing, after?.signals ?? [], seq, conversation)
                ? { flowFix: { left: FLOW_FIXES_PER_RUN - this.flowFixes } }
                : {}),
              // v0.25 (build stage 4): another of the client's processes, a few per loop.
              ...(this.offersCall(frame)
                ? { calls: { left: OWNER_CALLS_PER_LOOP - this.ownerCalls } }
                : {}),
              attempts: attemptNo,
              ...(frame.automation ? { automation: frame.automation } : {}),
            });
          },
          this.ctx.stepConfig,
        );
      } catch {
        // A review that fails is no intervention: the step's own error (or output) stands.
        await flag("review_failed");
        break;
      }
      // v0.25: its lookups are moves, whatever it decided.
      this.ownerMoves += verdict.lookups ?? 0;
      if (verdict.action === "none") {
        await flag("no_decision");
        break;
      }
      // A conversation is never run again with a new input, changed, called around or redrafted
      // (core `ownerAllowedActions`; invariant 9): any other answer is no decision, and the step
      // fails as it would have.
      if (
        step.kind === "conversation" &&
        !ownerAllowedActions(step, cause).includes(verdict.action)
      ) {
        await flag("no_decision");
        break;
      }
      // Wave 6: recorded before the verdict is applied, so a run waiting on an ask shows it
      // (inside a loop, once the loop ends).
      await this.recordCheck(
        name,
        {
          attempt: attemptNo,
          result: "reviewed",
          attemptOutcome,
          signals: seen,
          cause,
          verdict: verdict.action,
          ...(due ? { reviewDue: due } : {}),
        },
        frame,
      );
      // DECISION: `continue` after a checkpoint changes nothing, so it is not an intervention: it
      // counts toward neither limit (docs/plan.md §1.54).
      if (verdict.action === "continue") break;
      // v0.26 (§10.26): the result corrected for the rest of the run; the step's row shows it.
      if (verdict.action === "correct") {
        this.stepIn(steppedIn, name);
        steppedIn = true;
        diagnosis = verdict.note;
        if (!("thrown" in current) && current.outcome.kind === "done") {
          const corrected = verdict.output;
          const stepRunId = current.stepRunId;
          await this.runner.do(`${name}:oversee:${seq}:corrected`, async () => {
            await log.update(stepRunId, { status: "succeeded", output: corrected });
            return null;
          });
          current = { ...current, outcome: { ...current.outcome, output: corrected } };
        }
        break;
      }
      this.stepIn(steppedIn, name);
      steppedIn = true;
      diagnosis = verdict.note;
      // v0.25 (§10.26): one of the agent's writes, so the step can finish: an external action of
      // its own (`${name}:owner:${seq}:change`, its own row and idempotency key) with approval required,
      // signed by the step's approver (else the client's lead), never made in a test run. What
      // came of it goes back to the owner, who reviews the same attempt again and may retry it.
      if (verdict.action === "change" && step.kind !== "conversation") {
        this.ownerChanges += 1;
        const made = await this.ownerChange(step, name, frame, seq, verdict, reviewed);
        conversation.push(made);
        rereview = true;
        continue;
      }
      // v0.26 (§10.26, build stage 3): a fix to the flow, drafted, checked and test-run on this
      // run's inputs. Passed: this run ends here and goes on on the draft (apps/api starts the
      // continuation, every write signed). Not used: why goes back to the owner, who reviews the
      // same attempt again (it may ask, stop, or let the step fail).
      // v0.25 (§10.26, build stage 4): another of the client's processes, run under its own rules
      // (its own run, approvals and grants; this run lends it no access), waited for; what came
      // of it goes back to the owner, who reviews the same attempt again and may retry it. A test
      // run starts nothing and records what it would have called.
      if (verdict.action === "call") {
        this.ownerCalls += 1;
        const called = await this.ownerCalled(name, seq, verdict);
        conversation.push(called);
        rereview = true;
        continue;
      }
      if (verdict.action === "fix_flow") {
        this.flowFixes += 1;
        const fixed = await this.flowFixed(name, seq, verdict, reviewed, {
          cause,
          error,
          errorKey: failing ? ownerErrorKey(watched, error) : "",
        });
        if (fixed.kind === "continue") {
          throw new RunEnd({
            status: "cancelled",
            reason: CONTINUED_ON_DRAFT,
            nodeId: name,
            diagnosis: verdict.note,
            continueOn: fixed.continueOn,
          });
        }
        conversation.push(fixed.exchange);
        rereview = true;
        continue;
      }
      if (verdict.action === "stop") {
        // v0.13 M32: a stop at a checkpoint cancels the run before the write it feeds.
        if (!failing) return { kind: "cancelled", reason: "oversight_stop", diagnosis };
        break;
      }
      if (verdict.action === "ask") {
        // R6: an ask follows the step's approval (core `ownerStepApproval`): the step's first approver's deadline and its `onReject`. A native check's first approver
        // present (the plan knows who is away) is asked, on their deadline in its own hours.
        const owned = ownerStepApproval(reviewed);
        const fallback = this.ctx.approvalTimeout ?? DEFAULT_APPROVAL_TIMEOUT;
        const askName = `${name}:oversee:${seq}:ask`;
        const present = opts.plan?.approvers.find((a) => !a.away);
        // v0.25 (§10.26): with no deadline of the step's, the person has 2 business days.
        const timeout = present?.deadline
          ? await this.firstTimeout(askName, present, fallback)
          : owned.timeout
            ? owned.timeout
            : await this.firstTimeout(
                askName,
                { who: present?.who ?? owned.approver, deadline: OWNER_ASK_DUE, away: false },
                fallback,
              );
        const answer = await this.awaitResolution(askName, verdict.inboxItemId, timeout);
        // v0.25 (§10.26): an answer in words goes back to the owner, who reviews the same attempt
        // again with the conversation so far (within the step's and the run's limits).
        const words = answer?.approved === true ? answerWords(answer.answer) : null;
        if (words && conversation.length < OWNER_LOOP_ASKS_MAX) {
          conversation.push({ question: verdict.question ?? verdict.note, answer: words });
          rereview = true;
          continue;
        }
        // v0.13 M32: approved at a checkpoint, the run goes on with the output as it is.
        if (answer?.approved === true && !failing) break;
        if (answer?.approved !== true) {
          // DECISION: a person who declines (or doesn't answer) is the step's `onReject`:
          // `continue` skips the step and the run goes on; `stop` fails it with its own error
          // (a failure) or cancels the run (a checkpoint, as a rejected write does).
          if (owned.onReject !== "continue") {
            if (!failing) return { kind: "cancelled", reason: "rejected", diagnosis };
            break;
          }
          await this.runner.do(`${name}:oversee:${seq}:skipped`, async () => {
            const stepRunId =
              "thrown" in failed
                ? await log.start({ runId: run.id, nodeId: name, nodeType })
                : failed.stepRunId;
            await log.update(stepRunId, {
              status: "skipped",
              summary: `${stepStateLabel(step, false)}: ${this.words.notApproved}`,
            });
            return null;
          });
          return { kind: "skipped" };
        }
      }
      if (verdict.action === "retry") {
        await this.runner.sleep(`${name}:retry:${seq}:sleep`, verdict.after);
      }
      if (verdict.action === "retry_with") {
        input = verdict.input;
        // A new input is a new change: its own idempotency keys, so the gate decides it afresh
        // and an approval given for the old input never carries (ARCHITECTURE §10.11).
        keyNode = `${name}:o${seq}`;
      }
      current = await this.tryAttempt(
        step,
        name,
        frame,
        approval,
        { seq, input, keyNode, ...(unmapped ? { map: true } : {}) },
        opts,
      );
      rereview = false;
      // Staging, 2026-11-29 (R-638fc7): the owner told the step what to do, the step ran again and
      // still came back short (it refused an instruction its own rules don't allow). The next
      // review is told so, in the conversation, so it doesn't repeat itself and asks instead.
      const told = instructionOf(verdict);
      if (told !== null && this.stillShort(step, name, current, opts)) {
        conversation.push({
          question: `You told the step: ${told}`,
          answer: `The step ran again with your instruction and still couldn't finish. ${shortOf(current)} Don't give it the same instruction again: if there is more than one reasonable way to handle this, ask the person.`,
        });
      }
    }
    return result();
  }

  /** One move of the owner's in this run; the first on a step also counts toward `maxPerRun`. */
  stepIn(already: boolean, name: string): void {
    const path = stepPathOf(name);
    // A later item of a loop the owner already stepped into on this step: not counted again.
    if (!already && this.steppedPaths.has(path)) return;
    this.ownerMoves += 1;
    if (!already) {
      this.interventions += 1;
      this.steppedPaths.add(path);
    }
  }

  /**
   * v0.25 (§10.26): makes the owner's `change` through the write path every step's write takes:
   * the gate, one external action with its before state, approval required (whatever the step's
   * own approval says, and never by itself), the step's approver asked. Returns what came of it,
   * as an exchange for the owner's next review.
   */
  async ownerChange(
    step: SkillStep | ActionStep,
    name: string,
    frame: Frame,
    seq: number,
    verdict: Extract<OversightVerdict, { action: "change" }>,
    reviewed: OwnerWatchedStep,
  ): Promise<OwnerExchange> {
    // Not `${name}:owner:${seq}`: the owner's checks are recorded under `${name}:owner:<attempt>`
    // (`recordCheck`), and a durable name used twice returns the first step's result.
    const at = `${name}:owner:${seq}:change`;
    const owned = ownerStepApproval(reviewed);
    const input = isPlainObject(verdict.input) ? verdict.input : {};
    // DECISION: a "no" goes back to the owner (it may ask, stop or let the step fail), never
    // stops the run by itself; it waits as long as the step's own approval would.
    const approval: Approval = {
      required: "required",
      ...(owned.approver ? { approver: owned.approver } : {}),
      ...(owned.timeout ? { timeout: owned.timeout } : {}),
      onReject: "continue",
    };
    const change: ActionStep = {
      kind: "action",
      // Its own id: it is no step of the plan, and a port keys nothing of the step's on it.
      id: at,
      name: `${clientLabel(step)}: ${this.words.ownerChange}`,
      tool: verdict.tool,
      input,
      approval,
    };
    const question = `You proposed a change: ${verdict.tool} ${JSON.stringify(input).slice(0, 500)}`;
    let made: Attempt;
    try {
      made = await this.attempt(
        change,
        at,
        frame,
        approval,
        { seq: 0, at, keyNode: at, input },
        { nodeType: "write", watched: reviewed },
      );
    } catch (error) {
      if (error instanceof RunEnd) throw error;
      return { question, answer: `The change failed: ${message(error).slice(0, 500)}` };
    }
    const { outcome } = made;
    if (made.rejected) {
      return {
        question,
        answer: made.unanswered
          ? "Nobody approved the change in time, so it was not made."
          : "The person declined the change, so it was not made.",
      };
    }
    if (outcome.kind === "failed") {
      return { question, answer: `The change failed: ${outcome.error.slice(0, 500)}` };
    }
    if (outcome.kind !== "done") {
      return { question, answer: "The change was not made." };
    }
    const result = JSON.stringify(outcome.output ?? null).slice(0, 1000);
    return {
      question,
      // Staging, 2026-11-29 (R-bc155c): approved and recorded, the owner asked the person again
      // instead of letting the step use it. What it made is there to use: the step runs again.
      answer: `${
        outcome.notWritten
          ? `This is a test run: the change was recorded as it would be made, never made (treat it as made). It would have returned: ${result}`
          : `The person approved it and it was made. It returned: ${result}`
      } ${CHANGE_MADE_NEXT}`,
    };
  }

  /**
   * v0.26 (§10.26, build stage 3): whether this review may draft a fix to the flow. Only with a
   * flow-fix port, while the run's draft is unused, outside an automation (a fix is to this
   * workflow's own steps), and only where nothing smaller can work: a failure the owner already
   * reviewed once (a retry that failed again, an answer that didn't settle it, a change), or a
   * result about to end the run short of its goal.
   */
  // DECISION: never on a failure's first review: the owner tries the smallest fix first (§10.26),
  // and every first review is then asked exactly as before (replay fixtures keep their hashes).
  offersFlowFix(
    frame: Frame,
    failing: boolean,
    signals: readonly AnomalySignal[],
    seq: number,
    conversation: readonly OwnerExchange[],
  ): boolean {
    if (!this.ctx.flowFix || this.flowFixes >= FLOW_FIXES_PER_RUN || frame.automation) {
      return false;
    }
    if (!failing) return signals.some((s) => s.kind === "ends_short");
    return seq > 1 || conversation.length > 0;
  }

  /**
   * v0.26 (§10.26, build stage 3): the owner's `fix_flow`. The port drafts the fix through the
   * Builder, checks it against the agent's charter (code) and with a second model, saves it as a
   * draft version and starts its test run on this run's inputs (`${name}:owner:${seq}:fix`, its
   * own step row); the run waits for the test run's end (an event, looked for between rounds);
   * then reads how it went. Passed: what to continue on. Not used: why, as an exchange for the
   * owner's next review.
   */
  async flowFixed(
    name: string,
    seq: number,
    verdict: Extract<OversightVerdict, { action: "fix_flow" }>,
    reviewed: OwnerWatchedStep,
    review: { cause: "failed" | "checkpoint"; error: string; errorKey: string },
  ): Promise<
    { kind: "continue"; continueOn: ContinueOnDraft } | { kind: "refused"; exchange: OwnerExchange }
  > {
    const { run, log } = this.ctx;
    const at = `${name}:owner:${seq}:fix`;
    const question = `You drafted a fix to the flow: ${verdict.fix.slice(0, 500)}`;
    const refused = (why: string) => ({
      kind: "refused" as const,
      exchange: { question, answer: `The draft wasn't used: ${why.slice(0, 900)}` },
    });
    const port = this.ctx.flowFix;
    if (!port) return refused("drafting a fix isn't available in this run");
    type Drafted = Awaited<ReturnType<FlowFixPort["draft"]>> & { stepRunId: string };
    let drafted: Drafted;
    try {
      drafted = await this.runner.do(
        at,
        async (): Promise<Drafted> => {
          const stepRunId = await log.start({
            runId: run.id,
            nodeId: at,
            nodeType: FLOW_FIX_NODE_TYPE,
          });
          const d = await port.draft({
            run,
            step: reviewed,
            nodeId: name,
            seq,
            stepRunId,
            cause: review.cause,
            error: review.error,
            errorKey: review.errorKey,
            fix: verdict.fix,
            note: verdict.note,
            sources: verdict.sources,
          });
          // The port keeps what it did in the row's output; only its state is set here.
          await log.update(stepRunId, {
            status: d.ok ? "waiting" : "failed",
            summary: d.ok ? this.words.flowFixTesting : this.words.flowFixNotUsed,
          });
          return { ...d, stepRunId };
        },
        this.ctx.stepConfig,
      );
    } catch (error) {
      if (error instanceof RunEnd) throw error;
      return refused(`drafting it failed: ${message(error)}`);
    }
    if (!drafted.ok) return refused(drafted.reason);

    // The test run's end: looked for first (it may be over already), then waited for, a round at
    // a time, looking again after each (an event that went missing costs one round).
    const looked = (n: number) =>
      this.runner.do(`${at}:tested:${n}`, () =>
        port.tested({ run, testRunId: drafted.testRunId, stepRunId: drafted.stepRunId }),
      );
    let tested: FlowFixTested = await looked(0);
    for (let n = 1; tested.status === "running" && n <= FLOW_FIX_TEST_ROUNDS; n++) {
      try {
        await this.runner.waitForEvent(`${at}:wait:${n}`, {
          type: flowFixTestEventType(drafted.testRunId),
          timeout: FLOW_FIX_TEST_ROUND,
        });
      } catch (error) {
        if (!isWaitTimeout(error)) throw error;
      }
      tested = await looked(n);
    }
    const passed = tested.status === "succeeded";
    await this.runner.do(`${at}:done`, async () => {
      await log.update(drafted.stepRunId, {
        status: passed ? "succeeded" : "failed",
        summary: passed ? this.words.flowFixPassed : this.words.flowFixNotUsed,
      });
      return null;
    });
    if (!passed) {
      return refused(
        tested.status === "running"
          ? "its test run on this run's inputs hadn't finished after an hour"
          : `its test run on this run's inputs ${tested.status === "failed" ? "failed" : "was stopped"}${tested.reason ? `: ${tested.reason}` : ""}`,
      );
    }
    return {
      kind: "continue",
      continueOn: {
        versionId: drafted.versionId,
        from: drafted.from,
        testRunId: drafted.testRunId,
        fixStepRunId: drafted.stepRunId,
        nodeId: name,
        seq,
        stepName: reviewed.name,
        fix: verdict.fix,
        tested,
      },
    };
  }

  /**
   * v0.25 (§10.26, build stage 4): whether this review may call another of the client's
   * processes: with a call port, while the loop's calls aren't used up, outside an automation (a
   * process calls for its own steps). Which processes it may call is the port's to find; with
   * none, the review isn't offered `call` and is asked exactly as before.
   */
  offersCall(frame: Frame): boolean {
    return !!this.ctx.ownerCall && this.ownerCalls < OWNER_CALLS_PER_LOOP && !frame.automation;
  }

  /**
   * v0.25 (§10.26, build stage 4): the owner's `call`. The port starts the called run through the
   * hand-off path (`${name}:owner:${seq}:call`, its own step row keeping what was called and what
   * came of it, core `OwnerCallRecord`); the run waits for the called run's end (an event, looked
   * for between rounds, within the owner's deadline); what came of it goes back to the owner as an
   * exchange for its next review. A test run starts nothing: it records what it would have called.
   */
  async ownerCalled(
    name: string,
    seq: number,
    verdict: Extract<OversightVerdict, { action: "call" }>,
  ): Promise<OwnerExchange> {
    const { run, log } = this.ctx;
    // Not `${name}:owner:${seq}`: the owner's checks are recorded under `${name}:owner:<attempt>`.
    const at = `${name}:owner:${seq}:call`;
    const called = this.words.processOn(verdict.workflowName, verdict.agentName);
    const input = isPlainObject(verdict.input) ? verdict.input : {};
    const question = `You called ${called} (${verdict.process}) with ${JSON.stringify(input).slice(0, 500)}`;
    const record: OwnerCallRecord = {
      process: verdict.process,
      agentId: verdict.agentId,
      agentName: verdict.agentName,
      workflowName: verdict.workflowName,
      input,
      test: run.mode === "test",
    };
    const answer = (outcome: OwnerCallOutcome): OwnerExchange => ({
      question,
      answer: ownerCallAnswer(called, outcome),
    });
    const port = this.ctx.ownerCall;
    // A test run never starts a real run: what it would have called is recorded, and the owner
    // reviews again knowing nothing was started.
    if (run.mode === "test" || !port) {
      const outcome: OwnerCallOutcome = port
        ? { status: "test" }
        : { status: "not_started", reason: "calling a process isn't available in this run" };
      await this.runner.do(at, async () => {
        const stepRunId = await log.start({
          runId: run.id,
          nodeId: at,
          nodeType: OWNER_CALL_NODE_TYPE,
        });
        await log.update(stepRunId, {
          status: port ? "succeeded" : "failed",
          output: { ...record, outcome },
          summary: this.words.ownerCall(called, outcome.status),
        });
        return null;
      });
      return answer(outcome);
    }
    type Started = { stepRunId: string } & (
      | { ok: true; runId: string }
      | { ok: false; reason: string }
    );
    let started: Started;
    try {
      started = await this.runner.do(
        at,
        async (): Promise<Started> => {
          const stepRunId = await log.start({
            runId: run.id,
            nodeId: at,
            nodeType: OWNER_CALL_NODE_TYPE,
          });
          const s = await port.start({ run, nodeId: at, process: verdict.process, input });
          await log.update(
            stepRunId,
            s.ok
              ? {
                  status: "waiting",
                  output: { ...record, calledRunId: s.runId },
                  summary: this.words.ownerCall(called, "waiting"),
                }
              : {
                  status: "failed",
                  output: { ...record, outcome: { status: "not_started", reason: s.reason } },
                  summary: this.words.ownerCall(called, "not_started"),
                },
          );
          return { ...s, stepRunId };
        },
        this.ctx.stepConfig,
      );
    } catch (error) {
      if (error instanceof RunEnd) throw error;
      return answer({ status: "not_started", reason: message(error).slice(0, 500) });
    }
    if (!started.ok) return answer({ status: "not_started", reason: started.reason });
    const calledRunId = started.runId;

    // The called run's end: looked for first (it may be over already), then waited for, a round
    // at a time, looking again after each (an event that went missing costs one round).
    const looked = (n: number) =>
      this.runner.do(`${at}:ended:${n}`, () => port.outcome({ run, calledRunId }));
    let outcome = await looked(0);
    for (let n = 1; outcome.status === "running" && n <= OWNER_CALL_ROUNDS; n++) {
      try {
        await this.runner.waitForEvent(`${at}:wait:${n}`, {
          type: ownerCallEventType(calledRunId),
          timeout: OWNER_CALL_ROUND,
        });
      } catch (error) {
        if (!isWaitTimeout(error)) throw error;
      }
      outcome = await looked(n);
    }
    await this.runner.do(`${at}:done`, async () => {
      await log.update(started.stepRunId, {
        status: outcome.status === "succeeded" ? "succeeded" : "failed",
        output: { ...record, calledRunId, outcome },
        summary: this.words.ownerCall(called, outcome.status),
      });
      return null;
    });
    return answer(outcome);
  }

  // ── The step model: Match, End and the workflow's outputs (docs/step-model-plan.md §7, §9) ─────

  /**
   * A Match step (§7): its input matched on its profile through stream D's port, in one durable
   * step with its row (a skill row, as `steps.ENGINE_OUTCOMES.match` says). Each item the engine
   * leaves unsure is a person's call: they are asked which of its shortlist it is (or none), and
   * their answer is saved as a learned name (`MatchPort.learn`, never in a test run), so the same
   * item is an exact hit next time. The step's output carries the records its matches rest on
   * (`sources`, invariant 10). Its outcome is `done`, or `failed` with `onError: continue`; its
   * Tell after checks are sent as any step's.
   */
  // DECISION (wave 1): no confer or owner review on a Match: its second opinion is the profile's
  // own (`secondOpinion`), which the engine asks per item. Stream P: the person a confer names is
  // who that second look's unsure items are asked of (`matchAsk`).
  async match(
    v5: steps.DoStep,
    settings: steps.MatchSettings,
    step: processes.Step,
    name: string,
    frame: Frame,
  ): Promise<void> {
    const port = this.ctx.match;
    if (!port) throw new Error(`refused: "${v5.name}" matches records, which can't run here yet`);
    const { run, log } = this.ctx;
    const input = this.inputOf(v5, frame);
    const label = clientLabel(step);
    const summaryOf = (o: MatchResult) => `${label}: ${o.matched} of ${o.items.length} matched`;
    const ended = await this.runner.do(name, async () => {
      const id = await log.start({
        runId: run.id,
        nodeId: name,
        nodeType: "skill",
        skillRef: MATCH_SKILL,
        input,
      });
      const r = await port.match({ run, nodeId: name, stepRunId: id, match: settings, input });
      if (r.kind === "done") {
        const asking = r.output.items.some((i) => i.unsure);
        await log.update(id, {
          status: asking ? "waiting" : "succeeded",
          output: withSources(r.output, r.notes),
          summary: asking
            ? `${label}: ${this.words.waitingForAnswer}`
            : (r.summary ?? summaryOf(r.output)),
        });
      } else {
        await log.update(id, {
          status: "failed",
          error: r.error,
          summary: `${stepStateLabel(step, false)}: ${this.words.failed}`,
        });
      }
      return { ...r, stepRunId: id };
    });
    if (ended.kind === "failed") {
      if (this.continues(step)) {
        this.record(frame, step, null, {
          outcome: "failed",
          error: processes.plainError(ended.error),
        });
        return;
      }
      throw new RunEnd({
        status: "failed",
        reason: ended.error,
        nodeId: name,
        errorKey: this.errorKeyOf(step, ended.error),
      });
    }
    let output: MatchResult = ended.output;
    if (output.items.some((i) => i.unsure)) {
      output = await this.matchAsk(v5, settings, ended, step, name, frame);
      const final = withSources(output, ended.notes);
      await this.runner.do(`${name}:done`, async () => {
        await log.update(ended.stepRunId, {
          status: "succeeded",
          output: final,
          summary: summaryOf(output),
        });
        return null;
      });
    }
    const recorded = withSources(output, ended.notes);
    if (v5.checks?.notify?.length) {
      const scope = checkScope(frame.scope, { id: step.id, output: recorded }, undefined);
      for (const [i, n] of v5.checks.notify.entries()) {
        await this.notice(n, `${name}:notify:${i}`, scope, label);
      }
    }
    this.record(frame, step, recorded, { outcome: "done" });
  }

  /**
   * The items a Match left unsure, each asked of a person in turn (`${name}:ask:<i>`): which of the
   * shortlist it is, or none of them. An answer naming a record matches the item (`how: person`)
   * and is learned; "none" leaves it unmatched; no answer in time leaves it unsure.
   */
  // DECISION (wave 1): with no one named, the client's admin is asked, with seven days to answer
  // and the item left unsure when nobody does; at most five records are offered, with "None of
  // these", whatever the person shortlist says beyond that.
  // DECISION (stream P): who is asked is the first person the Match step's confer names
  // (`checks.confer.with[].person`, a person or a `seat:<role>`), with that reviewer's deadline: a
  // Match's second look by a person is its unsure question, so the frozen v5 format needs no new
  // field. The seat is validated as one that answers and filled by `fillSeats` (an empty seat falls
  // back to the client admin) before the run, so `step` (the engine's, filled) is read, not `v5`.
  // The confer's and the reviewer's `when` aren't read here: an unsure item is always asked.
  async matchAsk(
    v5: steps.DoStep,
    settings: steps.MatchSettings,
    ended: { output: MatchResult; notes?: MatchNote[] | undefined; profileName?: string },
    step: processes.Step,
    name: string,
    frame: Frame,
  ): Promise<MatchResult> {
    const asker = matchAsker(step);
    const items = ended.output.items.map((i) => ({ ...i }));
    for (const [index, item] of items.entries()) {
      if (!item.unsure) continue;
      const labels = ended.notes?.[index]?.labels ?? {};
      const offered = item.candidates.slice(0, Math.min(settings.shortlist.person, 5));
      const choices = [
        ...offered.map((c) => ({ value: c.record, label: labels[c.record] ?? c.record })),
        { value: NONE_OF_THESE, label: "None of these" },
      ];
      const ask = {
        id: `ask${index}`,
        name: v5.name,
        kind: "person",
        mode: "ask",
        assignee: asker.who,
        title: `${ended.profileName ?? v5.name}: which one is ${itemText(item.item)}?`,
        payload: { item: item.item, candidates: choices.slice(0, -1) },
        deadline: asker.deadline,
        channel: "inbox",
        onReject: "continue",
        choices,
      } as processes.PersonStep;
      // Its own scope: the ask's record is the Match's to read, not a step's for the run.
      const asked: Frame = {
        ...frame,
        prefix: `${name}:ask:`,
        top: false,
        scope: { ...frame.scope, steps: {} },
      };
      await this.person(ask, `${name}:ask:${index}`, asked);
      const answer = asked.scope.steps[ask.id] as
        | { output?: { answer?: unknown; by?: string | null } }
        | undefined;
      const chosen = answer?.output?.answer;
      if (typeof chosen !== "string") continue;
      if (chosen === NONE_OF_THESE) {
        items[index] = { ...item, unsure: false, isNew: settings.noMatch === "new" };
        continue;
      }
      if (!offered.some((c) => c.record === chosen)) continue;
      items[index] = { ...item, matched: chosen, how: "person", confidence: 100, unsure: false };
      const by = answer?.output?.by;
      const learn = this.ctx.match?.learn;
      if (learn && by && !this.testRun) {
        await this.runner.do(`${name}:learn:${index}`, () =>
          learn.call(this.ctx.match, {
            run: this.ctx.run,
            nodeId: `${name}:ask:${index}`,
            profile: settings.to,
            item: item.item,
            recordId: chosen,
            personId: by,
          }),
        );
      }
    }
    const unsure = items.filter((i) => i.unsure).length;
    return {
      items,
      matched: items.filter((i) => i.matched !== null).length,
      unsure,
      anyUnsure: unsure > 0,
    };
  }

  /**
   * An End (§9): each declared output it selects is delivered, in order, then it ends the run as
   * a Stop does, with its status (a failed End ends the run failed, as today's Stop).
   */
  async end(
    v5: steps.EndStep,
    step: processes.StopStep,
    name: string,
    frame: Frame,
  ): Promise<void> {
    for (const id of v5.outputs) {
      const output = this.stepModel?.outputs.get(id);
      if (!output) {
        throw new Error(`"${v5.name}" delivers "${id}", which isn't one of the workflow's outputs`);
      }
      await this.deliver(output, name, frame);
    }
    return this.stop(step, name);
  }

  /**
   * One workflow output, delivered by the End `endName` through the path today's steps take: a
   * report as a notice, a write or a save as a write step through the gate (a write's approval on
   * by default, invariant 8), a hand off as a hand-off step, `pass_on` as what the run passes on.
   * Its durable name is `${endName}:out:${outputId}`; its record (`steps.<outputId>`) has its
   * outcome. An output with `when` is delivered only when its rules hold (else `skipped`).
   */
  /**
   * A step an End builds for an output, with the seats it names (a report's people, a write's
   * approvers) filled as the workflow's own steps were at load (`processes.fillSeats`).
   */
  seated(step: processes.Step): processes.Step {
    const one = { steps: [step] };
    if (!processes.namesSeats(one)) return step;
    return processes.fillSeats(one, this.ctx.seats ?? {}).steps[0] as processes.Step;
  }

  /**
   * The steps an End built for a delivered output, with what the output is: their timeline lines
   * quote the output's name (`this.words.delivered`) instead of reading the name as a sentence.
   */
  readonly delivering = new WeakMap<object, { kind: DeliveredKind; name: string }>();

  async deliver(o: steps.WorkflowOutput, endName: string, frame: Frame): Promise<void> {
    const out: Frame = { ...frame, prefix: `${endName}:out:`, top: false };
    const name = `${out.prefix}${o.id}`;
    const as = { id: o.id, name: o.name } as processes.Step;
    if (o.when) {
      const when = o.when;
      const applies = await this.runner.do(`${name}:when`, async () =>
        evaluateRules(when, checkScope(frame.scope, undefined, undefined)),
      );
      if (!applies) {
        this.record(frame, as, null, { outcome: "skipped" });
        return;
      }
    }
    const base = { id: o.id, name: o.name, ...(o.checks ? { checks: o.checks } : {}) };
    switch (o.kind) {
      case "report": {
        const r = o.report;
        if (!r) throw new Error(`the report "${o.name}" says nothing`);
        const notify = {
          to: r.to,
          channel: r.channel,
          message: r.message,
          ...(r.sources ? { sources: r.sources } : {}),
        };
        const sent = this.seated({ ...base, kind: "notify", notify } as processes.Step);
        this.delivering.set(sent, { kind: "report", name: o.name });
        return this.runStep(sent, out);
      }
      case "write":
      case "save": {
        const a = o.action;
        if (!a) throw new Error(`"${o.name}" names no action`);
        const kind = this.actionKind(a.action) ?? "change";
        if (kind === "get") {
          return this.runStep({ ...base, kind: "read", tool: a.action, input: a.input }, out);
        }
        // Invariant 8: a write to a client's tool asks for approval unless the operator set it off.
        const checks =
          kind !== "save" && !o.checks?.approval
            ? { ...(o.checks ?? {}), approval: processes.ApprovalCheck.parse({}) }
            : o.checks;
        const action = STEP_MODEL_WRITE_ACTIONS[a.action];
        const write = (
          action
            ? { ...base, kind: "write", action, input: a.input }
            : { ...base, kind: "write", tool: a.action, input: a.input }
        ) as processes.Step;
        if (checks) write.checks = checks;
        const seated = this.seated(write);
        if (o.kind === "save") this.delivering.set(seated, { kind: "save", name: o.name });
        if (!action && steps.mergedAction(a.action)) this.stepModel?.merged.add(seated);
        return this.runStep(seated, out);
      }
      case "handoff": {
        const h = o.handoff;
        if (!h) throw new Error(`"${o.name}" hands off to nobody`);
        const to = {
          agent: h.agent,
          step: h.step,
          ...(h.workflow ? { workflow: h.workflow } : {}),
        };
        const handed = { ...base, kind: "handoff", to, input: h.input } as processes.Step;
        this.delivering.set(handed, { kind: "handoff", name: o.name });
        return this.runStep(handed, out);
      }
      case "pass_on": {
        const p = o.passOn;
        if (!p) throw new Error(`"${o.name}" passes nothing on`);
        const { run, log } = this.ctx;
        const got = await this.runner.do(name, async () => {
          const id = await log.start({ runId: run.id, nodeId: name, nodeType: "stop" });
          let output: unknown = null;
          let raw: unknown = [];
          try {
            output = resolveTemplate(p.output, frame.scope) ?? null;
            raw = p.sources === undefined ? [] : resolveTemplate(p.sources, frame.scope);
          } catch {
            // What can't be read passes on as nothing, as a v4 process's hand-off output does.
          }
          const sources = [
            ...new Set(
              (Array.isArray(raw) ? raw : [raw])
                .flat(2)
                .filter((s): s is string => typeof s === "string" && s.length > 0),
            ),
          ];
          await log.update(id, {
            status: "succeeded",
            output: { output, sources },
            summary: this.words.delivered("pass_on", o.name, this.testRun),
          });
          return { output, sources };
        });
        this.passedOn = got;
        this.record(frame, as, got.output, { outcome: "done" });
        return;
      }
      case "nothing":
        this.record(frame, as, null, { outcome: "done" });
        return;
    }
  }

  async stop(step: processes.StopStep, name: string): Promise<void> {
    const { run, log } = this.ctx;
    await this.runner.do(name, async () => {
      const id = await log.start({ runId: run.id, nodeId: name, nodeType: "stop" });
      await log.update(id, {
        status: "succeeded",
        // Wave 5 review: how it ends the run, which a retry reads back as a stopped process's
        // `stopStatus` (core's `recordOfStoredStep`).
        output: { status: step.status },
        summary: `${clientLabel(step)}: ${this.words.stopped[step.status]}`,
      });
      return null;
    });
    throw new RunEnd({
      status: step.status,
      reason: "stop",
      nodeId: name,
      stoppedAt: clientLabel(step),
    });
  }
}

/** What a step's checks read: the run, the step's own output when it has one, the verdicts. */
function checkScope(
  base: RunContext,
  own: { id: string; output: unknown } | undefined,
  confer: ConferEntry[] | undefined,
): RunContext & { confer?: ConferEntry[] } {
  return {
    ...base,
    steps: own ? { ...base.steps, [own.id]: { output: own.output } } : base.steps,
    ...(confer ? { confer } : {}),
  };
}

/**
 * Whether an approval's `when` applies, on the safe side: a rule that reads something the run
 * doesn't have yet (a step that hasn't run, verdicts before the confer, a field the data lacks)
 * can't say the approval is off, so the approval applies. Only a `when` whose every reference
 * resolves is evaluated. An `exists` rule's own field may be absent (that is its answer), so only
 * what it reads from (the trigger, the step, the verdicts) must be there.
 */
// DECISION: an unresolved reference in an approval's `when` means "approval required", never a
// value of null compared (`null < 100` is true), so a missing value can't switch an approval off
// (invariant 8).
function approvalApplies(rules: Rules, scope: unknown): boolean {
  const resolves = (ref: string, leaf: boolean): boolean => {
    const path = singleRef(ref);
    if (!path) return true;
    const source = path[0] === "steps" ? path.slice(0, 2) : path.slice(0, 1);
    const value = resolvePath(scope, leaf ? path : source);
    // DECISION: a compared value that is null or empty counts as unresolved too, so the approval
    // applies: `null < 100` is true in JavaScript and must never switch an approval off.
    return leaf ? value !== undefined && value !== null && value !== "" : value !== undefined;
  };
  for (const rule of rules.rules) {
    if (!resolves(rule.field, rule.op !== "exists")) return true;
    if (typeof rule.value === "string" && rule.value.startsWith("{{")) {
      if (!resolves(rule.value, true)) return true;
    }
  }
  return evaluateRules(rules, scope);
}

/**
 * A native step as the owner reviews it: its approval's approvers who are away left out (when
 * someone is present), so the owner's ask (`ownerStepApproval`, by the first approver) goes to the
 * first approver present.
 */
function presentFirst(step: OwnerWatchedStep, plan: ApprovalPlan): OwnerWatchedStep {
  const check = "checks" in step ? step.checks?.approval : undefined;
  if (!check?.approvers || !("checks" in step)) return step;
  const present = plan.approvers.filter((a) => !a.away).map(({ away: _, ...a }) => a);
  if (present.length === 0 || present.length === check.approvers.length) return step;
  return { ...step, checks: { ...step.checks, approval: { ...check, approvers: present } } };
}

/** A person conferee's answer as a verdict: one of the quick answers, else `unsure`. */
function verdictOf(answer: InboxResolution, by: string): NonNullable<ConferEntry> {
  const a = answer.answer;
  const value = isPlainObject(a) ? a.verdict : a;
  const note = isPlainObject(a) && typeof a.note === "string" ? a.note : "";
  const verdict =
    value === "agree" || value === "disagree" || value === "unsure" ? value : "unsure";
  return { verdict, note, by: answer.by ?? by };
}

/**
 * `any`: the first answer, and a reject among the answers one round reads. `all`: the first
 * reject, or everyone approving. Null: still open.
 */
// DECISION (PLATFORM_QA STATE-2): in `any` mode, answers that arrive together (read in the same
// round) are not ordered by approver position: a reject among them decides, so a later yes read in
// the same round never overrides an earlier no. The safe side of invariant 8, with no clock read.
function decideGroup(
  answers: readonly (InboxResolution | null)[],
  mode: "any" | "all",
): InboxResolution | null {
  const given = answers.filter((a): a is InboxResolution => a !== null && a.withdrawn !== true);
  const reject = given.find((a) => a.approved !== true);
  if (mode === "any") return reject ?? given[0] ?? null;
  if (reject) return reject;
  if (given.length === answers.length && given.length > 0) {
    return { approved: true, answer: null, by: given[given.length - 1]?.by ?? null };
  }
  return null;
}

/**
 * A skill step's output with only the fields of its customized output schema
 * (`processes.customizeSkill`'s definition: the `keep` fields, and an alert skill's `sources`).
 */
function keptFields(output: unknown, schema: Record<string, unknown>): unknown {
  if (!isPlainObject(output) || !isPlainObject(schema.properties)) return output;
  const props = schema.properties;
  return Object.fromEntries(Object.entries(output).filter(([k]) => Object.hasOwn(props, k)));
}

/** A work step's request for help in its output (`needsHelp`), else null. */
function needsHelpOf(output: unknown): NeedsHelp | null {
  if (!isPlainObject(output)) return null;
  const need = NeedsHelp.safeParse(output.needsHelp);
  return need.success ? need.data : null;
}

/**
 * Where a retry of a run that failed at `nodeId` resumes (docs/plan.md §1.40): the top-level step
 * that is, or holds, the failed one. Only top-level steps are resumable, so a failure inside a fork
 * (`if`) path or a loop resumes at that fork or loop. Null when no step matches (it failed before
 * any).
 */
export function resumePoint(
  // The step model: a v5 Fork, For each and Repeat hold their steps as v4's do.
  workflow: Pick<processes.Process, "steps"> | Pick<steps.Workflow, "steps">,
  nodeId: string | null,
): string | null {
  if (!nodeId) return null;
  // A durable name is the step id, `${loop}:${i}:${child}` in a loop, or a suffix after `:`;
  // v0.12 W2-B: inside a use step, `${use}/${inner}` (the use step is what resumes).
  const id = nodeId.split(/[:/]/)[0] ?? nodeId;
  const holds = (step: steps.Step | processes.Step): boolean => {
    if (step.id === id) return true;
    if (step.kind === "fork" || step.kind === "if") {
      const inner: (steps.Step | processes.Step)[] = [
        ...step.paths.flatMap((p: { steps: (steps.Step | processes.Step)[] }) => p.steps),
        ...step.otherwise.steps,
      ];
      return inner.some(holds);
    }
    return (
      (step.kind === "for_each" || step.kind === "repeat") &&
      (step.steps as (steps.Step | processes.Step)[]).some(holds)
    );
  };
  const steps = workflow.steps as (steps.Step | processes.Step)[];
  return steps.find(holds)?.id ?? null;
}

/**
 * A notify step's sources as record ids: each entry resolved, lists flattened, anything that isn't
 * a non-empty string dropped, duplicates removed, in order.
 */
export function noticeSources(entries: readonly string[] | undefined, scope: unknown): string[] {
  const out: string[] = [];
  const add = (v: unknown) => {
    if (Array.isArray(v)) for (const x of v) add(x);
    else if (typeof v === "string" && v.trim() && !out.includes(v.trim())) out.push(v.trim());
  };
  for (const e of entries ?? []) add(resolveTemplate(e, scope));
  return out;
}

/**
 * Runs `fn(0..count-1)` with at most `limit` at once. After the first failure it starts no new
 * items, lets the running ones finish, and rethrows that failure.
 */
export async function pool(
  count: number,
  limit: number,
  fn: (index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  let failure: { error: unknown } | undefined;
  const worker = async () => {
    while (!failure && next < count) {
      const i = next++;
      try {
        await fn(i);
      } catch (error) {
        failure ??= { error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(0, Math.min(limit, count)) }, worker));
  if (failure) throw failure.error;
}

/**
 * M61: what an agent choosing an `if` reads when the step names nothing: the trigger and the
 * outputs in scope (inside a loop, its item). Data, never instructions.
 */
function choiceData(scope: RunContext): unknown {
  const steps: Record<string, unknown> = {};
  for (const [id, entry] of Object.entries(scope.steps)) steps[id] = entry.output;
  return {
    trigger: scope.trigger ?? null,
    ...(scope.input !== undefined ? { input: scope.input } : {}),
    steps,
    ...(scope.item !== undefined ? { item: scope.item } : {}),
  };
}

/** M61: a pass's top-level steps' outputs, by step id: what the agent judging it reads. */
function passData(step: processes.RepeatStep, scope: RunContext): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const inner of step.steps) {
    const entry = scope.steps[inner.id];
    if (entry) out[inner.id] = entry.output;
  }
  return out;
}

/** A hand-off step's output, without the run: the target, and the workflow for a self hand-off. */
function handoffOutput(step: processes.HandoffStep): Record<string, string> {
  return {
    agent: step.to.agent,
    step: step.to.step,
    ...(processes.isSelfHandoff(step) && step.to.workflow !== undefined
      ? { workflow: step.to.workflow }
      : {}),
  };
}

/** A person's "none of these" on a Match item (never a record id). */
const NONE_OF_THESE = "none";

/** A Match result with the records its matches rest on (invariant 10), from the engine's notes. */
function withSources(
  output: MatchResult,
  notes: readonly MatchNote[] | undefined,
): MatchResult & { sources: string[] } {
  const sources = new Set<string>();
  for (const n of notes ?? []) for (const s of n.sources) sources.add(s);
  for (const i of output.items) if (i.matched) sources.add(i.matched);
  return { ...output, sources: [...sources] };
}

/** An item as a person reads it in a question: its values, in quotes, briefly. */
function itemText(item: unknown): string {
  const values =
    item !== null && typeof item === "object"
      ? Object.values(item as Record<string, unknown>).filter(
          (v) => typeof v === "string" || typeof v === "number",
        )
      : [item];
  const text = values.map(String).join(", ").slice(0, 120);
  return text ? `"${text}"` : "this item";
}

/** The instruction a retry carried to the step (`help` beside its input), else null. */
function instructionOf(verdict: OversightVerdict): string | null {
  if (verdict.action !== "retry_with" || !isPlainObject(verdict.input)) return null;
  const help = verdict.input.help;
  return typeof help === "string" && help.trim() !== "" ? help.trim().slice(0, 500) : null;
}

/** How an attempt came back short, in a line for the owner. */
function shortOf(attempt: Attempt | { thrown: unknown }): string {
  if ("thrown" in attempt) return `It failed: ${message(attempt.thrown).slice(0, 300)}`;
  if (attempt.outcome.kind === "failed") return `It failed: ${attempt.outcome.error.slice(0, 300)}`;
  if (attempt.outcome.kind !== "done") return "It didn't finish.";
  return `What it gave: ${JSON.stringify(attempt.outcome.output ?? null).slice(0, 500)}`;
}

/** v0.25 (§10.26): the deadline of the owner's question when the step gives none. */
const OWNER_ASK_DUE = processes.Deadline.parse(OWNER_ASK_DEADLINE);

/** v0.25 (§10.26): the most questions the owner's loop asks about one step. */
const OWNER_LOOP_ASKS_MAX = 3;

/** After the owner's change is made: run the step again on it, as the person decided. */
const CHANGE_MADE_NEXT =
  "Now run the step again so it uses this: retry_with its input plus what the change made (its id as returned), or with an instruction. Where a person answered how to handle this, that is their decision for this client: follow it, don't ask them again.";

/** A person's answer in words (typed, or a choice with a note), else null (a plain approve). */
export function answerWords(answer: unknown): string | null {
  if (typeof answer === "string") return answer.trim() || null;
  if (answer && typeof answer === "object" && !Array.isArray(answer)) {
    const a = answer as Record<string, unknown>;
    const parts = [a.answer, a.choice, a.note, a.text].filter(
      (v): v is string => typeof v === "string" && v.trim() !== "",
    );
    return parts.length > 0 ? parts.join(": ") : null;
  }
  return null;
}

/** Owner, 2026-11-28: the two buttons on a help question whose answer could be kept. */
const HELP_KEEP_CHOICES: NonNullable<processes.PersonStep["choices"]> = [
  { value: "remember", label: "Remember for next time" },
  { value: "once", label: "Just this once" },
];

/** Its fields: the button pressed (`keep`), then the person's answer in words. */
const HELP_KEEP_FIELDS: NonNullable<processes.PersonStep["fields"]> = [
  { name: "keep", type: "text", required: true },
  { name: "answer", type: "text", about: "Your answer", required: true },
];

/**
 * A help question's answer: its words, and whether to remember them. An answer from before the
 * buttons (plain words, or any other shape) is remembered, as it was.
 */
export function helpAnswer(answer: unknown): { text: string; remember: boolean } {
  if (typeof answer === "string") return { text: answer, remember: true };
  if (isPlainObject(answer) && typeof answer.answer === "string") {
    return { text: answer.answer, remember: answer.keep !== "once" };
  }
  return { text: JSON.stringify(answer), remember: true };
}

/** A frame without the step-after it carried (the last step of a list has none). */
function withoutNext(frame: Frame): Frame {
  if (frame.next === undefined) return frame;
  const { next: _next, ...rest } = frame;
  return rest;
}

/**
 * v0.26 (§10.26): the `ends_short` signal for a step's result, when the fork right after it would
 * take a path whose End fails (a "needs a person" ending, nothing booked): the run would end short
 * of its goal. Read with the rules the fork itself uses, on the run's data with this result in
 * the step's place; an agent's own choice isn't foreseen (it is the agent's to make).
 */
/**
 * v0.26 (§10.26): the goal check on what comes right after a step: an End that fails, or a fork
 * (`endsShortOf`) whose path for this result does. Anything else: null.
 */
export function endsShortAfter(
  next: processes.Step,
  stepId: string,
  output: unknown,
  scope: RunContext,
): AnomalySignal | null {
  if (next.kind === "stop")
    return next.status === "failed" ? { kind: "ends_short", end: next.name } : null;
  return next.kind === "if" ? endsShortOf(next, stepId, output, scope) : null;
}

export function endsShortOf(
  fork: processes.IfStep,
  stepId: string,
  output: unknown,
  scope: RunContext,
): AnomalySignal | null {
  if (fork.decide === "agent") return null;
  const seen: RunContext = {
    ...scope,
    steps: { ...scope.steps, [stepId]: { ...(scope.steps[stepId] ?? {}), output } },
  };
  const path = fork.paths.find((p) => evaluateRules(p.when, seen));
  const branch = path ? path.steps : fork.otherwise.steps;
  // A fork that opens the path is read with the same result in place (its own path may end short).
  const first = branch[0];
  if (first?.kind === "if") return endsShortOf(first, stepId, output, scope);
  const end = branch.find((s) => s.kind === "stop" && s.status === "failed");
  if (!end) return null;
  return {
    kind: "ends_short",
    fork: fork.name,
    path: path?.name ?? "Otherwise",
    end: end.name,
  };
}
