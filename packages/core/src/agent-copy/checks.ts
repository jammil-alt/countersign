// The import's checks (docs/environments-plan.md §4, §6): what the agents need is here; every
// handoff the incoming agents make still lands (downstream); every agent here that hands off to
// them, or picks up their output, still finds the step and fields it expects (upstream); and no
// approval comes in looser than the live version here. Each refusal names what is wrong and the
// agent that breaks. Pure: bundles and what the environment has are passed in.

import { cloneJson, deepEqual, isPlainObject } from "../json";
import { triggerOutputFields } from "../oversight/call";
import { ApprovalCheck, type DeadlineThen } from "../process/schema";
import { type AgentData, effectiveRecordGrants } from "../records/grants";
import type { AgentBundle, BundleWorkflow } from "../schemas/agent";
import { mergedAction } from "../steps/catalog";
import { STEP_KINDS, type Step, type WorkflowOutput } from "../steps/schema";
import { isSourceKey } from "../steps/translate";
import { eachStep } from "../steps/walk";
import { collectRefs } from "../template/template";
import type { CopyNeeds } from "./file";
import { type AgentLink, agentLinks } from "./group";

// ── Refusals ───────────────────────────────────────────────────────────────────────────────────

export type CopyRefusalCode =
  // The file (./file.ts)
  | "unknown_format"
  | "invalid_file"
  | "hash_mismatch"
  | "duplicate_agent"
  | "skill_missing_from_file"
  | "duplicate_skill"
  | "skill_id_mismatch"
  | "duplicate_browser_script"
  | "browser_script_site_mismatch"
  | "automation_not_supported"
  | "foreign_step_skill"
  | "step_skill_collision"
  // What it needs
  | "needs_tool"
  | "needs_skill"
  | "needs_connector"
  | "needs_pack"
  | "needs_model"
  | "needs_step_kind"
  | "needs_release"
  // Handoffs
  | "handoff_incomplete"
  | "handoff_agent_missing"
  | "handoff_workflow_missing"
  | "handoff_step_missing"
  | "handoff_field_missing"
  | "reply_field_missing"
  | "pickup_agent_missing"
  | "pickup_workflow_missing"
  | "pickup_field_missing"
  | "delegate_agent_missing"
  | "command_agent_missing";

export interface CopyRefusal {
  code: CopyRefusalCode;
  /** The agent that breaks (its slug): the one whose step, trigger or output fails. */
  agent?: string | undefined;
  /** Its workflow (slug) and the step, trigger or output id. */
  workflow?: string | undefined;
  at?: string | undefined;
  /** What is missing or wrong: a tool id, a field name, a step id. */
  subject?: string | undefined;
  /** In plain words, for the operator. */
  message: string;
}

// ── Needs ──────────────────────────────────────────────────────────────────────────────────────

/** What this environment has: its registries' ids and, for a client, nothing client-specific. */
export interface EnvironmentHas {
  tools: ReadonlySet<string>;
  /** Built-in skills (code), by id. */
  skills: ReadonlySet<string>;
  connectors: ReadonlySet<string>;
  packs: ReadonlySet<string>;
  models: ReadonlySet<string>;
  /** Default: the step kinds this release's core knows. */
  stepKinds?: ReadonlySet<string> | undefined;
  /**
   * Whether this release includes the source's commit: true, false, or undefined when it can't
   * tell (then nothing is refused on the release alone; the other needs still are).
   */
  hasRelease?: ((commit: string) => boolean | undefined) | undefined;
}

/** Everything the file needs that this environment lacks, each named (§6). */
export function checkNeeds(needs: CopyNeeds, has: EnvironmentHas): CopyRefusal[] {
  const out: CopyRefusal[] = [];
  const kinds = has.stepKinds ?? new Set<string>(STEP_KINDS);
  const missing = (
    list: readonly string[],
    present: (x: string) => boolean,
    code: CopyRefusalCode,
    what: string,
  ) => {
    for (const x of list) {
      if (present(x)) continue;
      out.push({ code, subject: x, message: `Needs ${what} ${x}: release it here first.` });
    }
  };
  // A merged action (Email's `email.send`) is this release's core's own.
  missing(
    needs.tools,
    (t) => has.tools.has(t) || mergedAction(t) !== undefined,
    "needs_tool",
    "the tool",
  );
  missing(needs.skills, (s) => has.skills.has(s), "needs_skill", "the skill");
  missing(needs.connectors, (c) => has.connectors.has(c), "needs_connector", "the connector");
  missing(needs.packs, (p) => has.packs.has(p), "needs_pack", "the pack");
  missing(needs.models, (m) => has.models.has(m), "needs_model", "the model");
  missing(needs.stepKinds, (k) => kinds.has(k), "needs_step_kind", "the step kind");
  if (has.hasRelease?.(needs.release) === false) {
    out.push({
      code: "needs_release",
      subject: needs.release,
      message: `Built on release ${needs.release}, which isn't here yet: release it first.`,
    });
  }
  return out;
}

// ── Handoffs ───────────────────────────────────────────────────────────────────────────────────

/** An agent as the handoff checks read it. */
export interface CheckedAgent {
  slug: string;
  /** Its name for the operator; default the slug. */
  name?: string | undefined;
  bundle: AgentBundle | null;
}

export interface HandoffCheckInput {
  /** The agents coming in, as they will be published (after the merge). */
  incoming: readonly (CheckedAgent & { bundle: AgentBundle })[];
  /** The client's agents here now, each at its live version (the incoming ones' too, if any). */
  here: readonly CheckedAgent[];
}

/** What a reply carries besides the End's fields (`HandoffStep` with `wait`). */
const REPLY_META = new Set(["runId", "agent", "step", "status"]);

/** The workflow a hand-off to another agent starts: its first enabled one (`handoffRunRequest`). */
function entryWorkflow(bundle: AgentBundle): BundleWorkflow | undefined {
  return bundle.workflows.find((w) => w.enabled);
}

/** The fields a step takes in by name: a hand-off hands its input over in their place. */
function expectedFields(step: Step): string[] {
  const input = (step as { input?: unknown }).input;
  return isPlainObject(input) ? Object.keys(input).filter((k) => !isSourceKey(k)) : [];
}

/**
 * What a workflow passes on (its `pass_on` outputs: their declared fields and the keys of what
 * they pass), which hand-off triggers and a waiting hand-off read. Null when it can't be known
 * (a pass_on that passes one templated value and declares no fields).
 */
function passedOnFields(workflows: readonly BundleWorkflow[]): Set<string> | null {
  const out = new Set<string>();
  for (const w of workflows) {
    for (const o of w.workflow.outputs) {
      if (o.kind !== "pass_on") continue;
      for (const f of o.fields) out.add(f.name);
      const passed = o.passOn?.output;
      if (isPlainObject(passed)) for (const k of Object.keys(passed)) out.add(k);
      else if (o.fields.length === 0) return null;
    }
  }
  return out;
}

/** The fields of a step's reply a workflow reads: `{{steps.<at>.output.<field>}}`. */
function replyReads(workflow: BundleWorkflow, at: string): string[] {
  const out = new Set<string>();
  for (const r of collectRefs(workflow.workflow).refs) {
    const [head, id, output, field] = r.path;
    if (head === "steps" && id === at && output === "output" && field && !REPLY_META.has(field)) {
      out.add(field);
    }
  }
  return [...out];
}

const nameOf = (a: CheckedAgent) => a.name ?? a.slug;

/** One link's problems in one set of agents (by slug). */
function linkProblems(
  holder: CheckedAgent & { bundle: AgentBundle },
  link: AgentLink,
  world: ReadonlyMap<string, CheckedAgent>,
): CopyRefusal[] {
  const who = nameOf(holder);
  const base = { agent: holder.slug, workflow: link.workflow, at: link.at };
  const other = world.get(link.agent);
  const otherName = other ? nameOf(other) : link.agent;
  const out: CopyRefusal[] = [];

  if (link.kind === "delegate" || link.kind === "command") {
    if (!other?.bundle) {
      out.push({
        ...base,
        ...(link.kind === "command" ? { workflow: undefined } : {}),
        code: link.kind === "delegate" ? "delegate_agent_missing" : "command_agent_missing",
        subject: link.agent,
        message:
          link.kind === "delegate"
            ? `${who} has a step done by ${link.agent}, which isn't here.`
            : `${who} may ask ${link.agent}, which isn't here.`,
      });
    }
    return out;
  }

  if (link.kind === "pickup") {
    if (!other?.bundle) {
      return [
        {
          ...base,
          code: "pickup_agent_missing",
          subject: link.agent,
          message: `${who} picks up work from ${link.agent}, which isn't here.`,
        },
      ];
    }
    const from = link.toWorkflow
      ? other.bundle.workflows.filter((w) => w.slug === link.toWorkflow)
      : other.bundle.workflows;
    if (link.toWorkflow && from.length === 0) {
      return [
        {
          ...base,
          code: "pickup_workflow_missing",
          subject: link.toWorkflow,
          message: `${who} picks up work from ${otherName}'s workflow ${link.toWorkflow}, which ${otherName} no longer has.`,
        },
      ];
    }
    const provided = passedOnFields(from);
    const wf = holder.bundle.workflows.find((w) => w.slug === link.workflow);
    if (provided && wf) {
      for (const f of triggerOutputFields(wf.workflow)) {
        if (provided.has(f)) continue;
        out.push({
          ...base,
          code: "pickup_field_missing",
          subject: f,
          message: `${who} reads ${f} from what ${otherName} passes on, and ${otherName} doesn't pass it on.`,
        });
      }
    }
    return out;
  }

  // A hand-off step or a hand-off output.
  if (!link.agent || !link.step) {
    return [
      {
        ...base,
        code: "handoff_incomplete",
        message: `${who} has a hand-off that names no agent or step.`,
      },
    ];
  }
  if (!other?.bundle) {
    return [
      {
        ...base,
        code: "handoff_agent_missing",
        subject: link.agent,
        message: `${who} hands off to ${link.agent}, which isn't here.`,
      },
    ];
  }
  // A hand-off to another agent starts its first workflow switched on, whatever `to.workflow`
  // says (`handoffRunRequest`); a workflow it names must still be there, as the builder shows it.
  if (link.toWorkflow && !other.bundle.workflows.some((w) => w.slug === link.toWorkflow)) {
    return [
      {
        ...base,
        code: "handoff_workflow_missing",
        subject: link.toWorkflow,
        message: `${who} hands off to ${otherName}'s workflow ${link.toWorkflow}, which ${otherName} doesn't have.`,
      },
    ];
  }
  const entry = entryWorkflow(other.bundle);
  if (!entry) {
    return [
      {
        ...base,
        code: "handoff_workflow_missing",
        subject: link.agent,
        message: `${who} hands off to ${otherName}, which has no workflow switched on.`,
      },
    ];
  }
  const target = entry.workflow.steps.find((s) => s.id === link.step);
  if (!target) {
    return [
      {
        ...base,
        code: "handoff_step_missing",
        subject: link.step,
        message: `${who} hands off to ${otherName} at the step ${link.step}, which ${otherName}'s ${entry.name} doesn't have at its top level.`,
      },
    ];
  }
  const sent = isPlainObject(link.input) ? new Set(Object.keys(link.input)) : null;
  if (sent) {
    for (const f of expectedFields(target)) {
      if (sent.has(f)) continue;
      out.push({
        ...base,
        code: "handoff_field_missing",
        subject: f,
        message: `${otherName}'s step ${target.name || target.id} takes ${f}, and ${who}'s hand-off doesn't send it.`,
      });
    }
  }
  if (link.waits) {
    const provided = passedOnFields([entry]);
    const wf = holder.bundle.workflows.find((w) => w.slug === link.workflow);
    if (provided && wf) {
      for (const f of replyReads(wf, link.at)) {
        if (provided.has(f)) continue;
        out.push({
          ...base,
          code: "reply_field_missing",
          subject: f,
          message: `${who} waits for ${otherName}'s reply and reads ${f}, which ${otherName} doesn't pass back.`,
        });
      }
    }
  }
  return out;
}

const keyOf = (holder: string, link: AgentLink, r: CopyRefusal) =>
  [holder, link.kind, link.workflow, link.at, link.agent, r.code, r.subject ?? ""].join("|");

const EXISTENCE = new Set<CopyRefusalCode>([
  "handoff_incomplete",
  "handoff_agent_missing",
  "handoff_workflow_missing",
  "handoff_step_missing",
  "pickup_agent_missing",
  "pickup_workflow_missing",
  "delegate_agent_missing",
  "command_agent_missing",
]);

/**
 * The links held by `holders`, checked after the import and before it; a refusal is kept when it
 * is new (not already so before), or when `absolute` says it counts whatever was there before.
 */
function check(
  input: HandoffCheckInput,
  holders: (after: ReadonlyMap<string, CheckedAgent>) => CheckedAgent[],
  checked: (link: AgentLink) => boolean,
  absolute: (code: CopyRefusalCode) => boolean,
): CopyRefusal[] {
  const after = new Map<string, CheckedAgent>(input.here.map((a) => [a.slug, a]));
  for (const a of input.incoming) after.set(a.slug, a);
  // DECISION: what was there before is this environment as it is, with each agent that is new
  // here taken as it comes in. So a field a step expects and its sender never sent (an optional
  // one) is refused only when this import breaks it, and two agents built and tested together
  // on the other side aren't refused for how they fit there.
  const before = new Map<string, CheckedAgent>(input.incoming.map((a) => [a.slug, a]));
  for (const a of input.here) if (a.bundle) before.set(a.slug, a);

  const was = new Set<string>();
  for (const holder of before.values()) {
    if (!holder.bundle) continue;
    const h = holder as CheckedAgent & { bundle: AgentBundle };
    for (const link of agentLinks(h.bundle)) {
      for (const r of linkProblems(h, link, before)) was.add(keyOf(h.slug, link, r));
    }
  }

  const out: CopyRefusal[] = [];
  for (const holder of holders(after)) {
    if (!holder.bundle) continue;
    const h = holder as CheckedAgent & { bundle: AgentBundle };
    for (const link of agentLinks(h.bundle)) {
      if (!checked(link)) continue;
      for (const r of linkProblems(h, link, after)) {
        if (absolute(r.code) || !was.has(keyOf(h.slug, link, r))) out.push(r);
      }
    }
  }
  return out;
}

/**
 * Downstream (§4): every agent, workflow and step an incoming agent hands off to, picks up from
 * or has a step done by exists here or comes in the same file; and, where the hand-off is new or
 * changed, the target step takes no field it isn't sent and a waiting hand-off reads no reply
 * field the target doesn't pass back. A missing agent, workflow or step is refused even when it
 * was missing before.
 */
export function checkDownstream(input: HandoffCheckInput): CopyRefusal[] {
  const slugs = new Set(input.incoming.map((a) => a.slug));
  return check(
    input,
    (after) => [...after.values()].filter((a) => slugs.has(a.slug)),
    () => true,
    (code) => EXISTENCE.has(code),
  );
}

/**
 * Upstream (§4): every agent here that is not coming in, and hands off to an incoming agent,
 * picks up its output or has it do a step, still finds the step and the fields it expects. A
 * refusal names that agent; one that was already broken before the import isn't this import's.
 */
export function checkUpstream(input: HandoffCheckInput): CopyRefusal[] {
  const slugs = new Set(input.incoming.map((a) => a.slug));
  return check(
    input,
    (after) => [...after.values()].filter((a) => !slugs.has(a.slug)),
    // Only the links that reach an incoming agent: the holder's others are not this import's.
    (link) => slugs.has(link.agent),
    () => false,
  );
}

// ── Approvals never loosen (§6, invariant 8) ──────────────────────────────────────────────────

/** What was set back to the live version's (or to approval on), shown with the merge. */
export type ApprovalResetWhat =
  | "approval"
  | "contact_first_message"
  | "contact_later_messages"
  | "mode"
  /** The record types it may read, create or update (`definition.data`). */
  | "record_grants"
  /** The other agents it may ask (`definition.canCommand`). */
  | "can_command"
  /** Who may start it by emailing its address (`definition.emailIntake`). */
  | "email_intake"
  /** The agent's default approver (`definition.permissions.approver`). */
  | "approver"
  /** Functional or platform (`definition.kind`). */
  | "kind"
  /** A person's approve step: what a turn-down does (`person.onReject`). */
  | "person_on_reject"
  /** A person's approve step: what happens when nobody answers (`person.deadline.ifNoAnswer`). */
  | "person_if_no_answer";

/** What was set back, and why: shown with the merge so the operator sees it. */
export interface ApprovalReset {
  /** The workflow (slug); absent for the agent's own settings. */
  workflow?: string | undefined;
  /** The step or output id; absent for the agent's own settings. */
  at?: string | undefined;
  what: ApprovalResetWhat;
  from: unknown;
  to: unknown;
  /** Looser than the live version here, or a step new here (which starts with approval on). */
  reason: "looser_than_live" | "new_step";
}

const DEFAULT_APPROVAL = ApprovalCheck.parse({});

function hasProceed(then: DeadlineThen | undefined): boolean {
  if (then === undefined) return false;
  if (then === "proceed") return true;
  if (typeof then === "object") return hasProceed(then.escalate.deadline.ifNoAnswer);
  return false;
}

const approverProceeds = (c: ApprovalCheck) =>
  (c.approvers ?? []).some((a) => hasProceed(a.deadline?.ifNoAnswer));

/**
 * Whether approval `n` lets more through than `l`. Absent reads as the default (required, every
 * time, stop when nobody answers, the default approver): what a write gets with none set
 * (invariant 8). Who approves counts: while `l` asks, a change to its approvers or its mode is
 * looser unless the new list adds no one, drops no one and the mode isn't `any`. Naming approvers
 * where `l` left the default approver is looser too.
 */
// DECISION: an absent approval is read as a write's default, since core can't tell a write from a
// read without the tool registry. For a step that doesn't write, prod's "none" may then replace
// an approval staging added with conditions: never looser than production, which is the rule.
export function approvalLooser(
  n: ApprovalCheck | undefined,
  l: ApprovalCheck | undefined,
): boolean {
  const N = n ?? DEFAULT_APPROVAL;
  const L = l ?? DEFAULT_APPROVAL;
  if (L.required === "not_required") return false;
  if (N.required === "not_required") return true;
  if (N.when !== undefined && !deepEqual(N.when, L.when)) return true;
  if (hasProceed(N.ifNoAnswer) && !hasProceed(L.ifNoAnswer)) return true;
  if (approverProceeds(N) && !approverProceeds(L)) return true;
  const who = (c: ApprovalCheck) => c.approvers?.map((a) => a.who ?? "");
  const lWho = who(L);
  const nWho = who(N);
  if (!deepEqual(lWho, nWho) || N.mode !== L.mode) {
    const lSet = new Set(lWho ?? []);
    const nSet = new Set(nWho ?? []);
    const adds = nWho !== undefined && (lWho === undefined || nWho.some((w) => !lSet.has(w)));
    const drops = (lWho ?? []).some((w) => !nSet.has(w));
    if (adds || drops || N.mode === "any") return true;
  }
  return false;
}

/** Whether a new step's approval loosens the default: switched off, with conditions, or `proceed`. */
function newStepLoose(n: ApprovalCheck): boolean {
  return (
    n.required === "not_required" ||
    n.when !== undefined ||
    hasProceed(n.ifNoAnswer) ||
    approverProceeds(n)
  );
}

/** A new step's approval with what loosens it taken out: no conditions, never `proceed`. */
function tightened(n: ApprovalCheck): ApprovalCheck | undefined {
  if (n.required === "not_required") return undefined;
  const stop = (t: DeadlineThen | undefined) => (hasProceed(t) ? "stop" : t);
  const { when: _when, ...rest } = n;
  const out: ApprovalCheck = { ...rest, ifNoAnswer: stop(n.ifNoAnswer) ?? "stop" };
  if (n.approvers) {
    out.approvers = n.approvers.map((a) =>
      a.deadline && hasProceed(a.deadline.ifNoAnswer)
        ? { ...a, deadline: { ...a.deadline, ifNoAnswer: "stop" } }
        : a,
    );
  }
  return out;
}

type Checked = { checks?: { approval?: ApprovalCheck | undefined } | undefined };

function setApproval(holder: Checked, value: ApprovalCheck | undefined): void {
  if (value === undefined) {
    if (holder.checks) {
      delete holder.checks.approval;
      if (Object.keys(holder.checks).length === 0) delete holder.checks;
    }
    return;
  }
  holder.checks = { ...(holder.checks ?? {}), approval: cloneJson(value) };
}

const MESSAGE_STRICT = { first: "required", later: "required" } as const;

/**
 * Whether a step is still the same piece of work as live's of the same id: the same kind, done
 * by the same, using the same, run by the same agent, and for an outside contact, the same
 * contact on the same channel. One that isn't is new, so its approval starts on.
 */
// DECISION: any change to `uses`, a skill's version bump included, makes the step new, so an
// approval switched off here comes back on: the safe side; the operator switches it off again.
function sameWork(n: Step, l: Step): boolean {
  if (n.kind !== l.kind) return false;
  if (n.kind !== "do" || l.kind !== "do") return true;
  return (
    n.doneBy === l.doneBy &&
    n.agent === l.agent &&
    deepEqual(n.uses, l.uses) &&
    n.contact?.with === l.contact?.with &&
    n.contact?.channel === l.contact?.channel
  );
}

/** Whether an output still delivers the same way as live's of the same id. */
const sameDelivery = (n: WorkflowOutput, l: WorkflowOutput) =>
  n.kind === l.kind && n.action?.action === l.action?.action;

/** Whether every access `n` grants, `l` grants too (own grants and data sets that are on). */
function grantsWithin(n: AgentData | undefined, l: AgentData | undefined): boolean {
  const lg = effectiveRecordGrants(l);
  for (const [type, g] of effectiveRecordGrants(n)) {
    const has = lg.get(type);
    if ((g.read && !has?.read) || (g.create && !has?.create) || (g.update && !has?.update)) {
      return false;
    }
  }
  return true;
}

/**
 * Approvals and access never loosen on the way in (§6). Against `live` (this environment's live
 * version of the agent):
 * - each step's or output's approval looser than live's is set back to live's; a step or output
 *   live doesn't have, or whose work changed (`sameWork`), starts with approval on (conditions
 *   and `proceed` taken out; `not_required` gone, so the write's default applies);
 * - an outside contact's first and later messages, likewise;
 * - a person's approve step: carrying on after a turn-down, or `proceed` when nobody answers;
 * - the agent's mode never goes to `act` here;
 * - its record grants and the agents it may ask may only narrow; its email intake, default
 *   approver and kind stay as live has them.
 * `live` null: a new agent, every step new, mode `suggest_only`. Loosening is a setting, made here.
 */
export function clampApprovals(
  bundle: AgentBundle,
  live: AgentBundle | null,
): { bundle: AgentBundle; resets: ApprovalReset[] } {
  const out = cloneJson(bundle);
  const resets: ApprovalReset[] = [];

  // Step and output ids are unique within a workflow only.
  const liveSteps = new Map<string, Step>();
  const liveOutputs = new Map<string, WorkflowOutput>();
  for (const w of live?.workflows ?? []) {
    eachStep(w.workflow.steps, ({ step }) => {
      liveSteps.set(`${w.slug}/${step.id}`, step);
    });
    for (const o of w.workflow.outputs) liveOutputs.set(`${w.slug}/${o.id}`, o);
  }

  const clamp = (workflow: string, at: string, holder: Checked, was: Checked | undefined) => {
    const n = holder.checks?.approval;
    if (was) {
      const l = was.checks?.approval;
      if (!approvalLooser(n, l)) return;
      setApproval(holder, l);
      resets.push({ workflow, at, what: "approval", from: n, to: l, reason: "looser_than_live" });
      return;
    }
    if (n === undefined || !newStepLoose(n)) return;
    const t = tightened(n);
    setApproval(holder, t);
    resets.push({ workflow, at, what: "approval", from: n, to: t, reason: "new_step" });
  };

  for (const w of out.workflows) {
    eachStep(w.workflow.steps, ({ step }) => {
      const live = liveSteps.get(`${w.slug}/${step.id}`);
      const was = live && sameWork(step, live) ? live : undefined;
      clamp(w.slug, step.id, step, was);
      if (step.kind === "do" && step.person?.mode === "approve") {
        // A person's approval: a turn-down that carries on, or `proceed` when nobody answers,
        // lets work through without the yes; never looser than live's (or than `stop`, if new).
        const p = step.person;
        const lp = was?.kind === "do" && was.person?.mode === "approve" ? was.person : undefined;
        const reason = lp ? "looser_than_live" : "new_step";
        const floorReject = lp?.onReject ?? "stop";
        if (p.onReject === "continue" && floorReject === "stop") {
          resets.push({
            workflow: w.slug,
            at: step.id,
            what: "person_on_reject",
            from: p.onReject,
            to: "stop",
            reason,
          });
          p.onReject = "stop";
        }
        const lThen = lp?.deadline.ifNoAnswer ?? "stop";
        if (hasProceed(p.deadline.ifNoAnswer) && !hasProceed(lThen)) {
          resets.push({
            workflow: w.slug,
            at: step.id,
            what: "person_if_no_answer",
            from: p.deadline.ifNoAnswer,
            to: cloneJson(lThen),
            reason,
          });
          p.deadline = { ...p.deadline, ifNoAnswer: cloneJson(lThen) };
        }
      }
      if (step.kind !== "do" || !step.contact) return;
      const m = step.contact.messages;
      const lm = was?.kind === "do" ? was.contact?.messages : undefined;
      const reason = lm ? "looser_than_live" : "new_step";
      const floor = lm ?? MESSAGE_STRICT;
      if (m.first === "not_required" && floor.first === "required") {
        resets.push({
          workflow: w.slug,
          at: step.id,
          what: "contact_first_message",
          from: m.first,
          to: "required",
          reason,
        });
        m.first = "required";
      }
      if (m.later === "within_goal" && floor.later === "required") {
        resets.push({
          workflow: w.slug,
          at: step.id,
          what: "contact_later_messages",
          from: m.later,
          to: "required",
          reason,
        });
        m.later = "required";
      }
    });
    for (const o of w.workflow.outputs) {
      const live = liveOutputs.get(`${w.slug}/${o.id}`);
      clamp(w.slug, o.id, o, live && sameDelivery(o, live) ? live : undefined);
    }
  }

  const def = out.definition;
  const liveMode = live?.definition.permissions.mode ?? "suggest_only";
  if (def.permissions.mode === "act" && liveMode !== "act") {
    resets.push({
      what: "mode",
      from: "act",
      to: liveMode,
      reason: live ? "looser_than_live" : "new_step",
    });
    def.permissions.mode = liveMode;
  }
  if (!live) return { bundle: out, resets };

  const was = live.definition;
  const hold = (what: ApprovalResetWhat, from: unknown, to: unknown, set: () => void) => {
    resets.push({ what, from, to, reason: "looser_than_live" });
    set();
  };
  if (!grantsWithin(def.data, was.data)) {
    hold("record_grants", def.data, was.data, () => {
      if (was.data === undefined) delete def.data;
      else def.data = cloneJson(was.data);
    });
  }
  const asks = new Set(was.canCommand);
  if (def.canCommand.some((slug) => !asks.has(slug))) {
    const kept = def.canCommand.filter((slug) => asks.has(slug));
    hold("can_command", def.canCommand, kept, () => {
      def.canCommand = kept;
    });
  }
  if (!deepEqual(def.emailIntake, was.emailIntake)) {
    hold("email_intake", def.emailIntake, was.emailIntake, () => {
      if (was.emailIntake === undefined) delete def.emailIntake;
      else def.emailIntake = cloneJson(was.emailIntake);
    });
  }
  if (def.permissions.approver !== was.permissions.approver) {
    hold("approver", def.permissions.approver, was.permissions.approver, () => {
      if (was.permissions.approver === undefined) delete def.permissions.approver;
      else def.permissions.approver = was.permissions.approver;
    });
  }
  if (def.kind !== was.kind) {
    hold("kind", def.kind, was.kind, () => {
      def.kind = was.kind;
    });
  }
  return { bundle: out, resets };
}
