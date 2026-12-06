// What the executor needs from the rest of the platform, as interfaces. apps/api wires the real
// ones (packages/agents for skills and actions, the inbox, notifications, step_run logging); tests
// pass fakes. Keeping them injected is what lets the executor run on a fake StepRunner with no
// database and no model.

import {
  type AnomalySignal,
  type Approval,
  type ConverseLine,
  type Duration,
  type FlowFixTested,
  type Locale,
  type ModelChoice,
  type OversightActionName,
  type OwnerCallOutcome,
  type OwnerCheckEntry,
  type OwnerReviewedStep,
  type OwnerWatchedStep,
  processes,
  type SkillDefinition,
  type steps,
  type ToolSpec,
} from "@countersign/core";
import { z } from "zod";
import type { ActionStep, NotifyStep, PersonStep, SkillStep } from "./process";
import type { StepLoop } from "./step-model";

export type RunMode = "live" | "test";

/** The run being executed: a client agent's pinned version and one of its workflows. */
export interface RunInfo {
  id: string;
  tenantId: string;
  agentId: string;
  agentVersionId: string;
  workflowSlug: string;
  mode: RunMode;
  /**
   * The client's language (docs/plan.md §1.18): summaries and the platform's timeline words are
   * written in it, and skills are asked to write client-facing text in it. Absent: English.
   */
  language?: Locale | undefined;
  // v0.12 W1-E
  /**
   * A retry: the failed run it repeats (ARCHITECTURE §10.10). The agent port carries that run's
   * approved, not-done writes with the same input under their original idempotency keys.
   */
  retryOf?: string | undefined;
  /**
   * §10.26 (v0.26): a continuation on a version that isn't the agent's live one (a draft fix):
   * every write of the run waits for a person, whatever its steps' approval says, and a write
   * nobody signed never goes ahead on `ifNoAnswer: proceed`. Only tightens (invariant 8).
   */
  signAllWrites?: boolean | undefined;
  // R3 (docs/plan.md §1.86, §9)
  /**
   * The client's time zone (IANA), for business-hours deadlines when no hours port is wired (the
   * default week, `processes.defaultBusinessHours`). Absent: UTC.
   */
  timeZone?: string | undefined;
  /**
   * Owner, 2026-11-27: a Sandbox test run with people in it ("Ask me"): the operator who started
   * it stands in for everyone. Its writes' approvals wait for their decision (an approved write is
   * still never made), and its conversations really send, to them only. Test runs only.
   */
  testPeople?: { by: string } | undefined;
}

/** Step-run statuses (packages/db STEP_RUN_STATUSES) the executor writes. */
export type StepRunStatus = "running" | "waiting" | "succeeded" | "failed" | "skipped";

/** A step that is waiting for someone to approve a write it proposed. */
export interface PendingApproval {
  inboxItemId: string;
  /** Whatever the agent port needs to resume (e.g. the external action id). Small JSON. */
  state?: unknown;
  // P-4: conversations (docs/plan.md §1.66)
  /** What the person is asked for: a signature (default), or an answer (a hand-over). */
  waitingFor?: "approval" | "answer";
  // R3 (docs/plan.md §1.86): a write that went ahead on `ifNoAnswer: proceed` names its action.
  /** The proposed external action the item signs, when the port knows it (`external_action.id`). */
  actionId?: string;
}

/** What a skill or action step came to. Small JSON: it is stored as a durable step result. */
export type StepOutcome =
  | {
      kind: "done";
      output: unknown;
      /**
       * A test run's write, recorded as proposed and never made (ARCHITECTURE §10.4): the timeline
       * says what would have been done, not what was. Only honoured in a test run.
       */
      notWritten?: boolean;
      /**
       * With `notWritten`: `output` is the tool's stand-in for what the write would have returned
       * (docs/plan.md §1.94), so later steps run on it; the timeline says so.
       */
      standIn?: boolean;
      /**
       * With `notWritten`: the step read what a write the test never made would have returned,
       * and couldn't be tried on it; the executor recorded what it would have done instead of its
       * failure. Only set by the executor, in a test run.
       */
      afterUnwritten?: boolean;
      costUsd?: string;
      tokensIn?: number;
      tokensOut?: number;
      // P-6: a person ended the step outside an approval (docs/plan.md §1.68)
      /**
       * A person turned the step down while it waited on something other than an approval (they
       * ended a live conversation): the step's `onReject` applies, as for a rejected write.
       */
      declined?: boolean;
    }
  /**
   * A write needs approval: the port has already created the inbox item (and the proposed
   * external action) and the executor waits on the item. `output` is what a test run reports
   * instead ("would have done").
   */
  | { kind: "approval"; pending: PendingApproval; output?: unknown }
  /**
   * The step waits for something outside the run (a reach-out's reply, docs/plan.md §1.25): the
   * executor waits for `eventType` or `timeout`, then asks the port (`afterWait`) what came of it.
   * The port's own record is the truth; the event only wakes the run.
   */
  | { kind: "waiting"; wait: StepWait; output?: unknown }
  /** A budget was hit: the port created an inbox item for the operator. */
  | { kind: "escalated"; reason: string; inboxItemId?: string }
  | { kind: "failed"; error: string };

/** What a waiting step waits for. Small JSON: it is stored as a durable step result. */
export interface StepWait {
  eventType: string;
  timeout: Duration;
  /** Whatever the port needs to look it up again (e.g. the reach-out's id). */
  state?: unknown;
  /**
   * What it waits for, for the timeline: a reply (default), a person's release code, or (follow-up
   * 1) a change an earlier try started, until it may be taken over.
   */
  reason?: "reply" | "release" | "change";
}

export interface WaitRequest {
  run: RunInfo;
  step: SkillStep | ActionStep;
  nodeId: string;
  stepRunId: string;
  wait: StepWait;
  // v0.13 W2-I: as on the step's request, for a step that runs again once its wait is over.
  keyNode?: string;
  /**
   * Skill model (2026-11-10, review): as on the action's request (`ActionStepRequest.binding`), so
   * a message action that runs again after its wait still goes through its resolved channel.
   */
  binding?: { connector: string; connectionId: string };
}

export interface SkillStepRequest {
  run: RunInfo;
  step: SkillStep;
  /** The step's durable name: its id, or `${forEachId}:${index}:${childId}` inside a loop. */
  nodeId: string;
  stepRunId: string;
  /** The step's input with templates resolved. */
  input: unknown;
  /** The step's approval, or the default (required) when it has none. */
  approval: Approval;
  /** Signed record saves: `approval` is the step's own check, not the default. */
  ownApproval?: boolean;
  // v0.12 W2-B
  /**
   * Inside a use step: the automation (`slug@version`). Its skill steps run as the using agent
   * though the agent doesn't list their skills: using an automation brings them in (§10.7).
   */
  automation?: string;
  // v0.13 W2-I
  /**
   * The step part of its external actions' idempotency keys, when not `nodeId`: a retry with a
   * corrected input (run oversight) uses `${nodeId}:o${seq}`, so the gate decides it afresh.
   */
  keyNode?: string;
  /**
   * Follow-up 2: the platform's retry of this durable work (an earlier try stopped), so the
   * agent's budgets go on from what those tries spent. Absent: the work's first try.
   */
  retried?: boolean;
  // R3 (docs/plan.md §1.86): a v4 skill step's customization of its Library skill.
  /**
   * What the step changes about its skill (`processes.customizeSkill`): the runtime applies the
   * added instructions and rule rows. The executor has already checked it against the catalog's
   * definition, layered the step's and the customization's settings into `step.settings`
   * (`processes.stepSkillSettings`; the skill's defaults and the agent's own settings for the skill
   * stay the runtime's, beneath them), put its model in `step.model` when the step names none, and
   * keeps only the customized output's fields. Sent only to a port that `appliesCustomization`.
   */
  customize?: processes.SkillCustomization;
  /**
   * Reshape data (2026-11-11): a `data.reshape` step's mapping (`processes.ReshapeMapping`), which
   * the runtime runs on `input`, deterministically. Sent only for that skill's steps.
   */
  reshape?: processes.ReshapeMapping;
  // The step model (docs/step-model-plan.md §8)
  /**
   * A Loop: the runtime's agent loop toward `goal`, with only the Get actions in `reads` (it never
   * writes: every other tool is refused), at most `maxTurns` model turns, and at the limit either
   * stopping (the step fails) or handing back what it has. `step.skill` is the saved Loop's skill,
   * or `steps.loop` for one written in the step.
   */
  loop?: StepLoop;
}

export interface ActionStepRequest {
  run: RunInfo;
  step: ActionStep;
  nodeId: string;
  stepRunId: string;
  input: unknown;
  approval: Approval;
  /** Signed record saves: `approval` is the step's own check, not the default. */
  ownApproval?: boolean;
  // Skill model (2026-11-10)
  /**
   * An action write step's channel connection (`ResolvedAction.connectionId`): the tool's call
   * goes through it, as the agent's binding for `connector`. Absent: the agent's own bindings.
   */
  binding?: { connector: string; connectionId: string };
  // v0.12 W2-B
  automation?: string;
  // v0.13 W2-I
  keyNode?: string;
  /**
   * A test run only: the input reads what an earlier write the test never made would have
   * returned (a stand-in id). A write proposed on it doesn't read its record's current state from
   * the client's tool, since that record only exists in a live run. Never sent in a live run.
   */
  afterUnwritten?: boolean;
}

// Skill model (2026-11-10): action write steps.
/** An action write step to resolve for the run's agent (`AgentPort.resolveAction`). */
export interface ResolveActionRequest {
  run: RunInfo;
  /** The step's durable name. */
  nodeId: string;
  action: processes.WriteAction;
  /** The connector the step pins (accounting actions only). */
  via?: string;
}

/**
 * The tool an action runs with for this agent: `processes.actionTool(action, connector)`. Small
 * JSON: it is stored as a durable step result. `refused`: it doesn't resolve (nothing written).
 */
export type ResolvedAction =
  | {
      tool: string;
      connector: string;
      /**
       * The connection a message action's channel resolved to (the agent's own, else the
       * account's), which the call goes through even when the agent isn't bound to it.
       */
      connectionId?: string;
    }
  | { refused: string };

export interface ResumeRequest {
  run: RunInfo;
  step: SkillStep | ActionStep;
  nodeId: string;
  stepRunId: string;
  pending: PendingApproval;
  resolution: InboxResolution;
}

/**
 * Runs skill and action steps (packages/agents' runtime behind it). It owns the permission gate,
 * external actions and their idempotency keys (built from `run.id` and `nodeId`). In a test run
 * (`run.mode === 'test'`) it must never execute an external action.
 */
export interface AgentPort {
  runSkill(request: SkillStepRequest): Promise<StepOutcome>;
  runAction(request: ActionStepRequest): Promise<StepOutcome>;
  /**
   * After the approval for `pending` was resolved: execute the write once (approved) or mark it
   * rejected. May ask for another approval (an agent-mode skill that writes again).
   */
  resume(request: ResumeRequest): Promise<StepOutcome>;
  /**
   * Check-before-wait for a `waiting` outcome: whether what it waits for has already happened (its
   * event may have been sent before the run began waiting). Ports that never wait leave it out.
   */
  waitDone?(request: WaitRequest): Promise<boolean>;
  /** After the wait (its event, or the timeout): what the step came to, or a further wait. */
  afterWait?(request: WaitRequest & { timedOut: boolean }): Promise<StepOutcome>;
  // R3 (docs/plan.md §1.86): approval modes and escalation on a write.
  /**
   * Asks one more person to sign the write `pending` waits on: another approval item for the same
   * proposed external action (the next approver `in_turn`, every approver at once for `any` and
   * `all`, or the person an unanswered approval escalates to). Resolving it signs the action as
   * the gate's own item does. Idempotent per `nodeId`. Ports without it ask only the approver the
   * gate asked: further approvers and escalations are not asked, and the approval's `ifNoAnswer`
   * applies when that one doesn't answer.
   */
  askApprover?(request: AskApproverRequest): Promise<{ inboxItemId: string }>;
  /**
   * Wave 5 review (docs/plan.md §1.86 "Forks (wave 5)"): whether any write the step under
   * `nodeId` proposed in this run was made, or may have been (its `external_action` done,
   * executing, or failed without the runtime's `notWritten`). A step that failed goes on past its
   * failure (`onError: continue`) only when this says none. Ports without it: only a failure whose
   * error says the write may have happened ends the run (`processes.writeMayHaveHappened`).
   */
  stepWrites?(request: { run: RunInfo; nodeId: string }): Promise<boolean>;
  /**
   * The port applies `SkillStepRequest.customize`: the added instructions and rule rows reach the
   * skill's run. Without it, a step that adds either fails before it runs: it would otherwise run
   * without them, silently.
   */
  appliesCustomization?: boolean;
  /**
   * Keeps the lead's answer to a skill's help request that carries `remember` (a browsing skill's,
   * docs/plan.md §1.86) where the next run of that skill gets it back as data: the platform's own
   * note, which the model's memory never reaches. Throws when it wasn't kept. Ports without it:
   * the answer is kept as an ordinary memory note (`memory.write`), never read back as an answer.
   */
  keepHelp?(request: KeepHelpRequest): Promise<void>;
  /**
   * Skill model (2026-11-10): the tool an action write step runs with for the run's agent: its
   * bound accounting connection (or `via`), or its email or text channel (its own, else the
   * account's). Called once per step in a durable step. Ports without it fail action steps.
   */
  resolveAction?(request: ResolveActionRequest): Promise<ResolvedAction>;
  // The step model (docs/step-model-plan.md §10c)
  /**
   * A merged action that isn't one of today's write actions (`spreadsheet.rows.append`,
   * `teamchat.message.post`): the tool it runs on for the run's agent, from the connectors it is
   * bound to (`steps.resolveMerged`). Called once per step in a durable step, before the gate.
   * Ports without it fail such steps (nothing is written).
   */
  resolveMerged?(request: ResolveMergedRequest): Promise<ResolvedAction>;
  /**
   * A merged action's input in the words of the connector's tool it resolved to (the merge's
   * mappings: Google Chat's `space` for Team chat's `channel`). Pure. Absent: passed as it is.
   */
  mergedInput?(action: string, connector: string, input: unknown): unknown;
  /** The tool's output back in the merged action's words. Pure. Absent: as the tool gave it. */
  mergedOutput?(action: string, connector: string, output: unknown): unknown;
}

/** A merged action to resolve for the run's agent (`AgentPort.resolveMerged`). */
export interface ResolveMergedRequest {
  run: RunInfo;
  /** The step's durable name. */
  nodeId: string;
  /** The merged action's id (`spreadsheet.rows.append`). */
  action: string;
}

// ── The step model: Match (docs/step-model-plan.md §7; stream D implements it) ─────────────────

/** A Match step to run (`MatchPort.match`). */
export interface MatchRequest {
  run: RunInfo;
  /** The step's durable name: with the run id it keys anything the match saves (learned names). */
  nodeId: string;
  stepRunId: string;
  /** The step's Match settings: the profile (`to`), match type, keys, thresholds, shortlists. */
  match: steps.MatchSettings;
  /** The step's input, resolved: the profile's input fields, one item or a list of them. */
  input: unknown;
}

/** One item's match (`steps.matchResultFields`). */
export interface MatchItem {
  item: unknown;
  /** The record it matched, by id; null: none. */
  matched: string | null;
  how?: (typeof steps.MATCHED_BY)[number] | null | undefined;
  /** 0 to 100. */
  confidence?: number | null | undefined;
  isNew: boolean;
  unsure: boolean;
  candidates: { record: string; confidence: number }[];
}

/** The Match result every profile gives (`steps.matchResultFields`). */
export interface MatchResult {
  items: MatchItem[];
  matched: number;
  unsure: number;
  anyUnsure: boolean;
}

/** What one item's match rests on (`ProfileMatchNote`): its evidence and the records' names. */
export interface MatchNote {
  /** The records that are the evidence of its match (invariant 10). */
  sources: string[];
  /** What a person reads for each record on its shortlist, by record id. */
  labels: Record<string, string>;
}

export type MatchOutcome =
  | {
      kind: "done";
      output: MatchResult;
      /** One per item, in order. */
      notes?: MatchNote[];
      /** The profile's name ("Vendors"), for what a person is asked. */
      profileName?: string;
      summary?: string;
    }
  | { kind: "failed"; error: string };

/** A person's answer on an unsure item, to save as a learned name (`MatchPort.learn`). */
export interface MatchLearnRequest {
  run: RunInfo;
  /** The durable name of the ask that was answered: with the run it keys what is saved. */
  nodeId: string;
  /** The profile (the Match step's `to`). */
  profile: string;
  item: unknown;
  recordId: string;
  /** Who answered. */
  personId: string;
}

/**
 * Matches the step's input against our records on the step's profile (§7). Deterministic first,
 * model second, person last (invariant 7); it never writes to a client's tool. In a test run it
 * saves nothing it learned.
 */
// DECISION (wave 1, stream A): the profiles and their engine are stream D's; the executor asks a
// person about each item the engine leaves unsure, and hands the answer to `learn`.
export interface MatchPort {
  match(request: MatchRequest): Promise<MatchOutcome>;
  /**
   * Saves a person's answer as a learned name, so the same item is an exact hit next time. False:
   * the profile learns nothing, or the item gives nothing to learn by. Never called in a test run.
   */
  learn?(request: MatchLearnRequest): Promise<boolean>;
}

/** The lead's answer to a help request, to keep (`AgentPort.keepHelp`). */
export interface KeepHelpRequest {
  run: RunInfo;
  /** The step's row, where the write is logged. */
  stepRunId: string;
  /** Durable name of this keep (`${step}:help:memory`). */
  nodeId: string;
  /** `NeedsHelp.remember`: the request's tag. */
  remember: string;
  question: string;
  answer: string;
  /** The step's name (an exception's proposal to the operator names it). */
  stepName?: string;
}

/** One more approver for a write that waits (`AgentPort.askApprover`). */
export interface AskApproverRequest {
  run: RunInfo;
  step: SkillStep | ActionStep;
  /** Durable name of this ask (`${step}:approval:<n>:a<k>` or `…:esc<d>`): its idempotency key. */
  nodeId: string;
  stepRunId: string;
  /** The write it signs: the gate's pending approval. */
  pending: PendingApproval;
  /** Who is asked: a role, a user id or a contact id. */
  who: string;
  /** When the asking ends (ISO instant). */
  dueAt: string;
  /** When to remind them (ISO instants), from the approver's deadline. */
  remindAt?: string[];
}

/** How an inbox item was resolved: the payload of its event and of `POST /api/inbox/:id/resolve`. */
export const InboxResolution = z.object({
  approved: z.boolean().nullable().default(null),
  answer: z.unknown().optional(),
  /** The user who resolved it. */
  by: z.string().nullable().default(null),
  // P-6: an item withdrawn when a person took a conversation over (docs/plan.md §1.68)
  /**
   * Not a decision: the item was withdrawn (its conversation was taken over), so it is neither an
   * approval nor a rejection. The port says what comes next; nothing is written on it.
   */
  withdrawn: z.boolean().optional(),
  // R3 (docs/plan.md §1.86)
  /**
   * Nobody answered and the approval's `ifNoAnswer` is `proceed`: the executor goes on as if
   * approved. Set only by the executor, never by a person, on a write the validator let proceed
   * (invariant 8); the port signs the action as approved by its deadline.
   */
  proceeded: z.boolean().optional(),
});
export type InboxResolution = z.infer<typeof InboxResolution>;

export interface CreatePersonItem {
  run: RunInfo;
  step: PersonStep;
  nodeId: string;
  stepRunId: string;
  /** `approval` for mode approve, `request` for mode ask. */
  kind: "approval" | "request";
  title: string;
  payload: unknown;
  /** When the step times out (ISO instant). */
  dueAt: string;
  // R3 (docs/plan.md §1.86): the deadline's reminders, on the asked person's clock.
  /** When to remind the person (ISO instants), from the deadline's `remind`. */
  remindAt?: string[];
}

export interface InboxPort {
  /** Creates the item for a person step, with `run_id`; returns its id. Idempotent per nodeId. */
  createForPerson(item: CreatePersonItem): Promise<{ id: string }>;
  /** Null while open. Called before waiting, in case it was resolved before the wait began. */
  resolution(inboxItemId: string): Promise<InboxResolution | null>;
  /** The step gave up waiting: mark the item expired. */
  expire(inboxItemId: string): Promise<void>;
  /**
   * Audit 3.7: for an item that is resolved, the seconds left in its undo window (0 once it has
   * passed, or when it has none); null for an item that isn't resolved. Asked when the wait ran
   * out, so a yes given inside the window is waited out rather than lost. Absent: not asked.
   */
  heldFor?(inboxItemId: string): Promise<number | null>;
  /**
   * The run has taken the item's resolution (from its event or the check before waiting), so
   * nothing needs to re-send it (docs/plan.md §1.5 "Approval resume"). Idempotent.
   */
  received(inboxItemId: string): Promise<void>;
}

export interface NotifyPort {
  /**
   * A notify step (rendered). Never called for a test run: the executor records the text on the
   * step and sends nothing (ARCHITECTURE §10.4).
   */
  send(message: {
    run: RunInfo;
    step: NotifyStep;
    nodeId: string;
    channel: NotifyStep["channel"];
    to: string | null;
    text: string;
    /** The step's `sources`, resolved: record ids, deduplicated (invariant 10). */
    sources: string[];
  }): Promise<void>;
  /** A person step timed out with `onTimeout: 'notify_operator'`. */
  notifyOperator(notice: {
    run: RunInfo;
    nodeId: string;
    inboxItemId: string;
    reason: string;
  }): Promise<void>;
  // R3 (docs/plan.md §1.86): v4 notifications (notify steps and checks) and deadlines' `tell`.
  /**
   * A v4 notification to the client's team or ours (`processes.NotifyCheck`), rendered. Urgent
   * ones go at once whatever the hours (by text too) and return the item a "Seen" resolves.
   * Never called for a test run. Ports without it get each recipient through `send` (an inbox
   * notice as a thread message), and an urgent one is not waited on.
   */
  notify?(message: V4Notice): Promise<{ ackItemId?: string | null }>;
  /**
   * A deadline passed: its `tell` people are told, whatever `ifNoAnswer` does. Ports without it
   * tell only `operator` (through `notifyOperator`).
   */
  tell?(notice: {
    run: RunInfo;
    nodeId: string;
    to: string[];
    inboxItemId: string | null;
    reason: string;
  }): Promise<void>;
}

/** A v4 notification, rendered (`NotifyPort.notify`). */
export interface V4Notice {
  run: RunInfo;
  nodeId: string;
  to: string[];
  channel: "inbox" | "email" | "sms";
  text: string;
  /** Resolved record ids, deduplicated (invariant 10). */
  sources: string[];
  /** Urgent: sent at once, by text too; a "Seen" is due by `dueAt` (ISO instant). */
  urgent?: { dueAt: string };
}

export interface StepRunStart {
  runId: string;
  nodeId: string;
  /**
   * The step's kind, or `confer` for one reviewer's check of a step (`${step}:confer:<n>`), or
   * v0.26 `flow_fix` for a draft fix to the flow (`${step}:owner:<n>:fix`), or `owner_call` for
   * the owner's call of another process (`${step}:owner:<n>:call`).
   */
  nodeType: processes.StepKind | "confer" | "flow_fix" | "owner_call";
  skillRef?: string;
  input?: unknown;
  // v0.13 W2-I
  /**
   * A run oversight retry's attempt (2, 3…): the step keeps its one row, whose `attempts` rises to
   * this and whose `input` becomes the attempt's (ARCHITECTURE §5.6). Absent: the first attempt.
   */
  attempt?: number;
  // v0.14 W4-B
  /**
   * The platform retried the step's work (a durable step's try after the first): the step's row
   * counts one more attempt. Absent: the first try, or a call that only finds the row.
   */
  retried?: boolean;
}

export interface StepRunUpdate {
  status: StepRunStatus;
  output?: unknown;
  /** The client timeline line (ARCHITECTURE §10.6). */
  summary?: string | null;
  error?: string;
  costUsd?: string;
  tokensIn?: number;
  tokensOut?: number;
  // R3 (docs/plan.md §1.86): the late-answer path (R5) reads these.
  /** The write went ahead on its approval's `ifNoAnswer: proceed`, nobody having answered. */
  proceededWithoutAnswer?: boolean;
  /** That write's external action, when the port named it (`PendingApproval.actionId`). */
  externalActionId?: string;
}

/** Writes `step_run` rows. Both calls may repeat on a retry, so they must be idempotent. */
export interface StepLog {
  /** Creates the row (or returns the existing one for this run and nodeId); returns its id. */
  start(entry: StepRunStart): Promise<string>;
  update(stepRunId: string, update: StepRunUpdate): Promise<void>;
}

/** Skill and tool definitions, for the summary templates (ARCHITECTURE §10.6). */
export interface StepCatalog {
  skills?: Record<string, SkillDefinition>;
  tools?: Record<string, ToolSpec>;
}

// ── v0.13 W2-I: run oversight (ARCHITECTURE §10.11; docs/plan.md §1.54) ─────────────────────────

/** A step for the run's own agent (its owner, R6) to review. */
export interface OversightRequest {
  run: RunInfo;
  /**
   * The step as the owner watches it: a read, skill, write or conversation step; or (supervisor
   * audit, 2026-12-06) any other step that failed, reviewed only to `stop` with why.
   */
  step: OwnerReviewedStep;
  /** The step's durable name. */
  nodeId: string;
  stepRunId: string;
  /** 1.. per node: the review's place in the step's interventions. */
  seq: number;
  /** A failed step, or (M32) one that succeeded and is reviewed before the run goes on. */
  cause: "failed" | "checkpoint";
  /** The input the attempt ran with (resolved, or the corrected one). */
  input: unknown;
  /**
   * Supervisor audit (2026-12-06): `input` is a write step's action input, which its tool refused
   * before anything was sent; a corrected one is the action's too.
   */
  actionInput?: boolean;
  /** A failure: the step's error, as it would fail the run. A checkpoint: "". */
  error: string;
  /** A failure: `<tool id or step kind>:<code>` (ARCHITECTURE §10.10). A checkpoint: "". */
  errorKey: string;
  /** M32: a checkpoint's output, as the steps after it would see it. */
  output?: unknown;
  /** Attempts so far, the last one included. */
  attempts: number;
  /** Inside a use step: the automation (`slug@version`) the step comes from. */
  automation?: string;
  // R6: the owner's cheap watch (core `anomalySignals`), v4 processes only.
  /** A checkpoint review the watch asked for: why (an empty result, an outlier total, a "no"). */
  signals?: readonly AnomalySignal[];
  /**
   * v0.25 (§10.26): the owner's conversation about this step so far in this run: what it asked
   * and what the person answered, oldest first. A review after an answer reads it and decides
   * again (look things up, ask a follow-up, retry with an instruction, stop).
   */
  conversation?: readonly OwnerExchange[];
  /**
   * v0.26: the decisions this review may make, narrower than its cause allows (a step's question:
   * answer it with `retry_with`, pass it to the person with `continue`, or `stop`).
   */
  allowed?: readonly OversightActionName[];
  /**
   * v0.25 (§10.26): the owner may propose one of the agent's writes (`change`): how many it may
   * still propose in this run. Absent: none (a step's question, or the run's changes used up).
   */
  changes?: { left: number };
  /**
   * v0.26 (§10.26, build stage 3): the owner may draft a fix to the flow (`fix_flow`): how many it
   * may still draft in this run (at most one). Offered after a failure, or on a result about to
   * end the run short of its goal. Absent: none (no flow-fix port, a step's question, a step
   * inside an automation, or the run's draft used).
   */
  flowFix?: { left: number };
  /**
   * v0.25 (§10.26, build stage 4): the owner may call another of the client's processes that
   * accepts the call (`call`): how many it may still call in this run. The port finds which
   * processes it may call; with none, `call` isn't offered. Absent: none (no call port, a step's
   * question, a step inside an automation, or the run's calls used up).
   */
  calls?: { left: number };
  /**
   * A conversation that stopped part-way: what was said so far, oldest first. Data in the review,
   * never instructions: the person's words stay theirs (invariant 9).
   */
  transcript?: readonly ConverseLine[];
}

/** One question the owner asked about a step and the person's answer, in words. */
export interface OwnerExchange {
  question: string;
  answer: string;
}

/**
 * What the executor does with a review. `none`: no intervention (review off for this run, a limit
 * reached, an answer that failed validation, a review that failed): the step fails exactly as it
 * would without oversight. Every other verdict is a recorded decision; `note` is its diagnosis,
 * operator only (it rides on `run.failed`, never the portal).
 */
export type OversightVerdict = (
  | { action: "none"; reason: string }
  | { action: "retry"; after: Duration; note: string }
  | { action: "retry_with"; input: unknown; note: string }
  /** The port created the inbox item; the run waits on it. `question`: what it asked. */
  | { action: "ask"; inboxItemId: string; note: string; question?: string }
  | { action: "stop"; note: string }
  /** After a checkpoint (M32). */
  | { action: "continue"; note: string }
  /**
   * v0.26 (§10.26): after a checkpoint, the step's result corrected for the rest of the run: the
   * steps after it read `output`; the step doesn't run again.
   */
  | { action: "correct"; output: unknown; note: string }
  /**
   * v0.25 (§10.26): one of the agent's writes, checked against its tool, so the step can finish.
   * The executor makes it as an external action with approval required (`${nodeId}:owner:${seq}`)
   * and reviews the step again with what came of it.
   */
  | { action: "change"; tool: string; input: unknown; note: string }
  /**
   * v0.26 (§10.26, build stage 3): a fix to the flow in words. The executor has the flow-fix port
   * draft it (`${nodeId}:owner:${seq}:fix`), waits for its test run, and either ends this run to go
   * on on the draft or reviews the step again with why the draft wasn't used.
   */
  | { action: "fix_flow"; fix: string; note: string; sources: string[] }
  /**
   * v0.25 (§10.26, build stage 4): another of the client's processes, one of those the review was
   * shown (`process`, named `name` for people), with what it is given. The executor starts it
   * through the call port (`${nodeId}:owner:${seq}:call`), waits for that run to end and reviews
   * the step again with what came of it; a test run starts nothing.
   */
  | {
      action: "call";
      process: string;
      /** The process's agent, its process's and its own names (core `ownerCallName`). */
      agentId: string;
      agentName: string;
      workflowName: string;
      input: unknown;
      note: string;
    }
) & {
  /** v0.25 (§10.26): the lookups the review made first, each one of the run's moves. */
  lookups?: number;
};

/**
 * v0.26 (§10.26, build stage 3): drafting a fix to the flow on the agent's behalf (apps/api:
 * the Builder's revise path, the charter check, the confer reviewer, and the draft's test run on
 * this run's inputs). Called inside durable steps; each call finds what an earlier try of the same
 * step already did (the step run keeps it) and returns it, so nothing is drafted or started twice.
 */
export interface FlowFixPort {
  draft(request: FlowFixRequest): Promise<FlowFixDrafted>;
  /**
   * How the draft's test run stands now: `running` while it hasn't ended. Once it has, the port
   * keeps it on the draft's step run (`stepRunId`) too.
   */
  tested(request: { run: RunInfo; testRunId: string; stepRunId: string }): Promise<FlowFixTested>;
}

export interface FlowFixRequest {
  run: RunInfo;
  /** The step the run failed at (or was about to end short at), as the owner reviewed it. */
  step: OwnerWatchedStep;
  /** Its durable name, and the review's place. */
  nodeId: string;
  seq: number;
  /**
   * The draft's own step run (`${nodeId}:owner:${seq}:fix`): where the port keeps what it did
   * (its output, core `FlowFixRecord`), and what its model calls' cost is counted on.
   */
  stepRunId: string;
  cause: "failed" | "checkpoint";
  /** The failure's error and key ("" at a checkpoint), the evidence the Builder is given. */
  error: string;
  errorKey: string;
  /** The owner's words: what to change and why. */
  fix: string;
  note: string;
  sources: readonly string[];
}

/** What came of drafting: refused (with why), or a draft whose test run has started. */
export type FlowFixDrafted =
  | { ok: false; reason: string }
  | {
      ok: true;
      versionId: string;
      version: number;
      testRunId: string;
      /** The top-level step the run goes on from on the draft; null: from the top. */
      from: string | null;
    };

/**
 * What a run that goes on on a draft fix ends with (`RunResult.continueOn`): apps/api finishes
 * this run as cancelled (`continued_on_draft`) and, in the same transaction, starts the
 * continuation on the draft (every write signed) and opens the operator's "make it permanent" item.
 */
export interface ContinueOnDraft {
  versionId: string;
  from: string | null;
  testRunId: string;
  /** The draft's step run, which keeps the fix's record. */
  fixStepRunId: string;
  nodeId: string;
  seq: number;
  stepName: string;
  fix: string;
  tested: FlowFixTested;
}

/**
 * The run's own agent, overseeing it (packages/agents' `overseeStep` behind it, one model call). The
 * port records the decision (`oversight_decision`), creates any ask or proposal item, enforces the
 * cost limit and the write check (a write that reached the client's tool is never retried). The
 * executor applies the verdict; it never calls a model. Called inside a durable step, so a
 * replayed run reuses the verdict; the port also finds a decision already recorded for (run, node,
 * seq) and returns it without a second model call.
 */
export interface OversightPort {
  review(request: OversightRequest): Promise<OversightVerdict>;
}

/**
 * Supervisor audit (owner, 2026-12-06): the run's conclusion, as it ends. apps/api checks the
 * outcome in code on every run (a failure: where and why; a success: that every change it made
 * to the client's tools landed) and, when it is due (an agent's first live runs, "hyper care"),
 * has the supervisor read the result itself. Called once, inside a durable step.
 */
export interface ConclusionPort {
  conclude(request: ConclusionRequest): Promise<ConclusionVerdict>;
}

export interface ConclusionRequest {
  run: RunInfo;
  /** How the run ended. */
  status: "succeeded" | "failed" | "cancelled";
  reason?: string;
  /** The step that ended it, and the owner's diagnosis of a failure. */
  nodeId?: string;
  diagnosis?: string;
  /** What the run hands on (its End's output), and every top-level step's output by id. */
  delivered?: unknown;
  outputs: Record<string, unknown>;
}

export interface ConclusionVerdict {
  /** `passed`: nothing off; `flagged`: something is (a write that didn't land, or the review's no). */
  verdict: "passed" | "flagged" | "failed";
  /** Whether the supervisor read the result (the content review), not only code. */
  reviewed: boolean;
  note: string;
}

/**
 * v0.25 (§10.26, build stage 4): starting another of the client's processes for the owner's
 * `call` (apps/api, through the hand-off path: same client, a workflow whose hand-off trigger
 * accepts the run's agent, at most 3 deep, never a process already in the chain), and reading how
 * that run stands. Called inside durable steps; `start` is idempotent per (run, nodeId). A test
 * run never calls it: it starts nothing.
 */
export interface OwnerCallPort {
  start(
    request: OwnerCallRequest,
  ): Promise<{ ok: true; runId: string } | { ok: false; reason: string }>;
  /** How the called run stands now: `running` while it hasn't ended. */
  outcome(request: { run: RunInfo; calledRunId: string }): Promise<OwnerCallOutcome>;
}

export interface OwnerCallRequest {
  run: RunInfo;
  /** The call's durable name (`${nodeId}:owner:${seq}:call`): the called run's id derives from it. */
  nodeId: string;
  /** `<agent slug>/<workflow slug>`, one of the processes the review was shown. */
  process: string;
  input: unknown;
}

// ── M61: the agent chooses (ARCHITECTURE v0.17 §10.14; docs/plan.md §1.99) ────────────────────

/** One path an agent may choose: its id, its name and when to take it (the operator's words). */
export interface ChoicePath {
  id: string;
  name: string;
  describe: string;
}

/** An `if` the agent decides, among the paths its rules allow (two or more). */
export interface ChoiceRequest {
  run: RunInfo;
  /** The if's durable name: the call's label and the decision's node. */
  nodeId: string;
  stepRunId: string;
  stepId: string;
  stepName: string;
  paths: ChoicePath[];
  /** What the agent reads (the step's `show`, else the trigger and the outputs in scope): data. */
  data: unknown;
}

/** A repeat's check after a pass, when the agent says whether it is done. */
export interface JudgeRequest {
  run: RunInfo;
  /** The repeat's durable name; the decision's `seq` is the pass. */
  nodeId: string;
  stepRunId: string;
  stepId: string;
  stepName: string;
  pass: number;
  maxTimes: number;
  /** The operator's goal, fixed text: the instruction side (invariant 9). */
  goal: string;
  /** The pass's outputs (or the step's `show`): data. */
  data: unknown;
}

/**
 * Where the agent chooses. Each answer is recorded by the port (an `oversight_decision` row) and
 * returned once; the executor calls it inside a durable step, so a replay never asks again.
 */
// DECISION: a choice the agent couldn't make (its model call failed, or its answer was cut off at
// max_tokens) comes back as `failed` with the reason, not as a throw: the answer is stored by the
// durable step like any other, so the engine never retries the same paid call, a replay asks
// nothing again, and the executor fails the step with that reason (never "unsure").
export interface ChoicePort {
  /**
   * A path id the request allowed, or null when unsure (or no answer held). `failed`: the agent
   * couldn't be asked, and why; the step fails.
   */
  choose(request: ChoiceRequest): Promise<{ path: string | null; by: string; failed?: string }>;
  /**
   * Done or not, or null when no answer held (the repeat ends at its limit). `failed`: the agent
   * couldn't be asked, and why; the step fails.
   */
  judge(
    request: JudgeRequest,
  ): Promise<{ done: boolean | null; feedback?: string; by: string; failed?: string }>;
}

// Wave 6 (docs/plan.md §1.86 "Run audit (wave 6)"): the owner's check on every step, recorded.
/**
 * Where the owner's check on each attempt at a v4 read, skill or write step is kept (`owner_check`,
 * with the decision a review led to). Called inside a durable step of its own after the attempt
 * (and its review), so a replay reuses it; inside a for each, once for the whole loop's checks
 * (`recordMany`, else `record` for each). The store keeps one row per run, node and attempt, so a
 * repeat is a no-op. Absent: nothing is recorded and the run has exactly the durable steps it had.
 */
export interface OwnerCheckLog {
  record(entry: OwnerCheckEntry): Promise<void>;
  /** A loop's checks at once (one transaction); absent: `record` for each. */
  recordMany?(entries: readonly OwnerCheckEntry[]): Promise<void>;
}

// ── R3: the process model's ports (ARCHITECTURE §10.14; docs/plan.md §1.86, §9) ─────────────────

/** What a conversation step came to (`ConversationPort.conversation`). */
export interface ConversationResult {
  /**
   * `pending`: the conversation is under way; the executor waits for `waitFor` (or the step's
   * deadline, or `wakeAt`), then asks the port again with what woke it. The rest are final:
   * `no_answer` takes the step's `deadline.ifNoAnswer`, `declined` its `checks.approval.onReject`.
   */
  status: "done" | "not_found" | "no_answer" | "failed" | "pending";
  /** What it found out, by the step's `find` fields: the person's words, data only. */
  found: Record<string, unknown>;
  conversationId: string | null;
  /** One plain line for the client's timeline. */
  summary: string;
  /** `pending`: the event that wakes the step, `processes.conversationEventType(id)`. */
  waitFor?: string;
  /** `pending`: wake the step by then even with no event (a reply's own wait), ISO; null: none. */
  wakeAt?: string | null;
  /** `pending`: what it waits for, for the timeline. */
  waitingOn?: "reply" | "signature" | "answer";
  /** A message wasn't approved, or a person ended it: `checks.approval.onReject` applies. */
  declined?: true;
  /** The records it rests on: its messages and replies (invariant 10). */
  sources?: string[];
  /** Owner, 2026-12-01: the documents the person sent during it (a quote's PDF), ids only. */
  documents?: string[];
  /**
   * `failed`: the conversation stopped part-way (a turn that failed, a step it couldn't take) and
   * can be taken up again where it stopped: asked again with a `wake`, its next turn is tried and
   * nothing already sent is sent again. Absent on a failure: it ended (nothing could be sent, a
   * refusal), and asking again changes nothing.
   */
  resumable?: true;
  /** A `resumable` failure: what was said so far, oldest first. Their words are data (invariant 9). */
  transcript?: ConverseLine[];
}

export interface ConversationRequest {
  runId: string;
  /** The step's durable name: its id, or the loop's node name inside a `for_each`. */
  stepId: string;
  /** The step with `with` resolved (its goal is fixed text, invariant 9). */
  step: processes.ConversationStep;
  tenantId: string;
  agentVersionId: string;
  mode: RunMode;
  /** A test run with people in it (`RunInfo.testPeople`): the conversation really happens. */
  testPeople?: boolean;
  /** The step's row, so the engine logs its turns on it. */
  stepRunId?: string;
  /**
   * What woke a waiting step: its event's payload (an inbox resolution, a reply), `wakeAt`
   * passing (`timedOut`), or the step's deadline (`deadlinePassed`: the port ends the
   * conversation and answers `no_answer` unless it had already ended). Absent: the first call,
   * or a check before waiting.
   */
  wake?: { payload?: unknown; timedOut?: boolean; deadlinePassed?: boolean };
}

/**
 * Conversation steps (packages/agents `conversationRunner`; R7). Idempotent per (runId, stepId):
 * a second call returns the conversation's current state, so the executor calls it again after
 * each wake to learn what came of it (the port's record is the truth).
 */
export interface ConversationPort {
  conversation(input: ConversationRequest): Promise<ConversationResult>;
}

// DECISION (R3): a conversation that is under way returns `pending` with its id and the executor
// waits durably on its event (as person steps wait on their inbox item), rather than the port
// blocking: a conversation can take days.
/**
 * The event type a run waits on for one conversation; the service sends it when it moves on.
 * Core's (`processes.conversationEventType`): letters, digits, `-` and `_` only.
 */
export const conversationEventType = processes.conversationEventType;

// Collect reports (owner, 2026-11-24): checks on the files a report's owner sent.
/** One report's files to check, by its item's rules and the period it covers. */
export interface CollectCheckRequest {
  tenantId: string;
  runId: string;
  /** The pass's durable name, for the record. */
  nodeId: string;
  item: processes.CollectItem;
  period: processes.ReportPeriod | null;
  documentIds: string[];
}

/**
 * Reads what a report's owner sent (apps/api: the documents, each spreadsheet by the item's
 * columns) and checks it in code (`processes.checkReport`). Called inside a durable step.
 */
export interface CollectPort {
  check(request: CollectCheckRequest): Promise<processes.ReportCheck>;
  /**
   * The step's own address (the agent's with `+<step id>`), shown to owners so they may email the
   * file too; null when the agent has none. Absent: owners only upload through the link.
   */
  address?(request: { tenantId: string; agentId: string; stepId: string }): Promise<string | null>;
}

/** Whose hours a deadline runs on (`HoursPort.hoursFor`). */
export interface HoursAnswer {
  client: processes.BusinessHours;
  /** The person asked, when `who` is one person. */
  person?: processes.PersonHours;
  /** The people of a role, when `who` is a role: the clock runs while any one is working. */
  people?: processes.Schedule[];
}

/** Stored business hours and away dates (apps/api implements it from settings; R4). */
export interface HoursPort {
  hoursFor(input: { tenantId: string; who: string }): Promise<HoursAnswer>;
}

/** One AI reviewer's check of a step (`ConferPort.ai`). */
export interface ConferAiRequest {
  run: RunInfo;
  /** The reviewer's durable name, `${step}:confer:<n>`. */
  nodeId: string;
  stepRunId: string;
  /** The step's own id and name, for the record. */
  stepId: string;
  stepName: string;
  /**
   * The reviewer's fixed focus, as written in the step ("do these lines add up to the bill's
   * total"): the instruction side. Never rendered with run data (invariant 9).
   */
  focus: string;
  /**
   * The values the focus's `{{…}}` references stand for, by reference (`steps.get.output.total`),
   * resolved in the run: data, never instructions. The port puts them in the data part of its
   * request, with `input` and `output`. Absent when the focus references nothing (the validator
   * holds it to fixed text, so a stored one normally doesn't).
   */
  references?: Record<string, unknown>;
  /** The reviewer's model; absent: a model other than the step's (`stepModel`). */
  model?: ModelChoice;
  stepModel?: ModelChoice;
  /** The step's input and, for a read or a skill, its output: data, never instructions. */
  input: unknown;
  output?: unknown;
}

export interface ConferAiAnswer {
  verdict: "agree" | "disagree" | "unsure";
  /** Its reasons, in a sentence or two. */
  note: string;
}

/** AI reviewers (packages/agents: one model call with the focus fixed and the step as data). */
export interface ConferPort {
  ai(request: ConferAiRequest): Promise<ConferAiAnswer>;
}

/**
 * A skill that couldn't do its work (a browsing skill that didn't find it within its limits) says
 * so in its output, and the executor asks the lead (docs/plan.md §1.86).
 */
export const NeedsHelp = z.object({
  question: z.string().min(1),
  tried: z.array(z.string()).default([]),
  /** Evidence screenshots: storage keys on the connection's log (the browse stream's scope). */
  screenshots: z.array(z.string()).optional(),
  /**
   * The tag the lead's answer is kept under (`[browse-help skill=… sites=…]`, or an exception's
   * `[exception skill=…]`: packages/agents' exceptions).
   */
  remember: z.string().min(1).max(500).optional(),
  /**
   * Who is asked: the lead (absent), or the operator for work only we can do (a recorded script
   * to record again). Read only from a tool step's output, which our code writes, never a skill's.
   */
  to: z.enum(["lead", "operator"]).optional(),
  /** False when the answer isn't kept as a note (it changes nothing about how to do the work). */
  keep: z.boolean().optional(),
});
export type NeedsHelp = z.infer<typeof NeedsHelp>;

// ── Hand off (owner, 2026-11-11; docs/plan.md §1.96) ─────────────────────────────────────────

/**
 * A hand-off step's ask: start `to.agent`'s live version at `to.step` with `input`; or, with
 * `to.agent: "@self"`, this run's own version in workflow `to.workflow` (2026-11-23).
 */
export interface HandoffRequest {
  run: RunInfo;
  /** The hand-off step's durable name. */
  nodeId: string;
  to: { agent: string; step: string; workflow?: string | undefined };
  input: unknown;
  /** Hand off and wait (2026-12-01): the step waits for the started run's reply. */
  reply?: boolean | undefined;
}

/**
 * Hand off and wait: how the run a waiting hand-off started stands. `running` until it ends; then
 * its status and, when it succeeded, what its End passed on (an object's fields; anything else
 * under `output`) with the records it rests on.
 */
export type HandoffReply =
  | { status: "running" }
  | {
      status: "succeeded" | "failed" | "cancelled";
      fields: Record<string, unknown>;
      sources: string[];
      reason?: string | undefined;
    };

/** What people call the target and its entry step ("Price checker", "5 · Itemize the invoice"). */
export interface HandoffNames {
  name: string;
  at: string;
}

/**
 * Starts the run a hand-off step asks for (apps/api, with the router's `handoffRunRequest`), or in
 * a test run only names the target: a test run starts nothing. Starting another agent's run is
 * internal, never a write to a client's tool; the run started applies its own approvals.
 */
export interface HandoffPort {
  /** Names the target for a test run's "would hand off" line; starts nothing. */
  names(request: HandoffRequest): Promise<HandoffNames>;
  /** Starts the run; idempotent per (run, nodeId). A refusal says why in plain words. */
  start(
    request: HandoffRequest,
  ): Promise<
    | (HandoffNames & { runId: string })
    | (Partial<HandoffNames> & { refused: string; notStarted?: boolean })
  >;
  /** Hand off and wait: the reply of a run this run's hand-off step started (only such a run). */
  reply?(request: { run: RunInfo; runId: string }): Promise<HandoffReply>;
}
