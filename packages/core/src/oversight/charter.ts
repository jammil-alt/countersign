// The charter check (ARCHITECTURE §10.26, "Fixing the run, and the flow", v0.26): when an area
// owner drafts a fix to a workflow through the Builder, code compares the draft with the agent's
// published version and lists every way the draft goes outside what the agent is for: its
// triggers, its declared outputs, what it reaches (connectors, record types, agents, skills), the
// writes and the people it reaches, its approvals and checks, and how much of the workflow it
// changes. A draft passes only if nothing is listed. A model's review runs on top of this, never
// instead of it (invariant 9).
//
// Read from the two bundles only, never from a model. Anything it can't read fails closed: a draft
// it can't understand never passes.
//
// Pure: no database, no model, no I/O. The owner's loop (apps/api) calls it on each draft.

import { z } from "zod";
import { diffFlat } from "../bundle/diff";
import { ancestors, type FlatBundle, flattenBundle, listOwner } from "../bundle/flatten";
import { deepEqual, isPlainObject } from "../json";
import { approvalLoosenings } from "../process/validate";
import { effectiveRecordGrants, RECORD_ACCESS } from "../records/grants";
import { AgentBundle } from "../schemas/agent";
import { parseSkillRef } from "../schemas/common";
import type { Verb } from "../schemas/permissions";
import type { ActionKind } from "../steps/catalog";
import type { Step, Workflow } from "../steps/schema";
import { eachStep } from "../steps/walk";

// ── The result ───────────────────────────────────────────────────────────────────────────────

/**
 * What a draft can do wrong, one code each. The codes are stable: screens, the audit and the
 * owner's hand-over read them.
 * - `triggers_changed`: what starts the workflow (or who may start the agent by email) changed.
 * - `outputs_changed`: a declared output was removed, changed or added.
 * - `connection_added`: it reaches a connector, area, record type, skill, automation or agent the
 *   published version doesn't.
 * - `write_added`: a step writes with an action no step of the published version uses, or deletes.
 * - `recipient_added`: a step reaches a person or address (or a channel) the published one doesn't.
 * - `approval_loosened`: an approval, review, mode, permission, oversight or grant is looser.
 * - `check_removed`: a person step, an approval, a second check, a notice or an End's output is gone.
 * - `outside_failing_path`: it changes a step that isn't on the path to the failing step.
 * - `too_large`: more steps added, changed or removed than the limit.
 * - `unreadable`: a bundle or the workflow can't be read, so nothing else can be checked.
 * - `other_changed`: something outside the one workflow changed (another workflow, the agent's
 *   identity, instructions, model, skills, limits), or the workflow's name or on/off.
 */
export const CHARTER_PROBLEM_CODES = [
  "unreadable",
  "triggers_changed",
  "outputs_changed",
  "connection_added",
  "write_added",
  "recipient_added",
  "approval_loosened",
  "check_removed",
  "outside_failing_path",
  "too_large",
  "other_changed",
] as const;
export const CharterProblemCode = z.enum(CHARTER_PROBLEM_CODES);
export type CharterProblemCode = z.infer<typeof CharterProblemCode>;

export const CharterProblem = z.strictObject({
  code: CharterProblemCode,
  /** One plain sentence for a person. */
  words: z.string().min(1),
  /** The steps it concerns, when it concerns steps. */
  stepIds: z.array(z.string()).optional(),
});
export type CharterProblem = z.infer<typeof CharterProblem>;

export const CharterCheckResult = z.strictObject({
  ok: z.boolean(),
  problems: z.array(CharterProblem),
});
export type CharterCheckResult = z.infer<typeof CharterCheckResult>;

/** At most this many steps added, changed or removed in one run fix (§10.26). */
export const CHARTER_MAX_CHANGED = 5;

/** What the caller knows of an action: its kind (Get, Save, Change, Send) and verb. */
export interface CharterActionInfo {
  kind: ActionKind;
  verb?: Verb | undefined;
}

export interface CharterCheckInput {
  /** The agent's published version, as stored (`agent_version.bundle`). */
  published: unknown;
  /** The draft the owner had the Builder write. */
  draft: unknown;
  /** The workflow the fix is for. */
  workflowSlug: string;
  /** The step(s) the run failed at. */
  failingStepIds: readonly string[];
  /** Default `CHARTER_MAX_CHANGED`. */
  maxChanged?: number | undefined;
  /**
   * The registered actions' kinds (from the tool registry or the action catalog, `actionKind`).
   * An action not in it is judged by its name, and counted as a write unless its name reads.
   */
  actions?: ReadonlyMap<string, CharterActionInfo> | undefined;
}

// ── Small readers ────────────────────────────────────────────────────────────────────────────

type Json = Record<string, unknown>;

class Problems {
  private readonly byKey = new Map<string, CharterProblem>();

  add(code: CharterProblemCode, words: string, stepIds: readonly string[] = []): void {
    const key = `${code}\u0000${words}`;
    const had = this.byKey.get(key);
    if (had) {
      const ids = new Set([...(had.stepIds ?? []), ...stepIds]);
      if (ids.size > 0) had.stepIds = [...ids];
      return;
    }
    const p: CharterProblem = { code, words };
    if (stepIds.length > 0) p.stepIds = [...new Set(stepIds)];
    this.byKey.set(key, p);
  }

  list(): CharterProblem[] {
    const order = (c: CharterProblemCode) => CHARTER_PROBLEM_CODES.indexOf(c);
    // A stable sort: in code order, then in the order found.
    return [...this.byKey.values()].sort((a, b) => order(a.code) - order(b.code));
  }
}

// DECISION: an action not in the caller's `actions` reads only if the last part of its id is one
// of these (`qbo.vendor.get`, `gmail.message.list`); anything else counts as a write, so an
// unknown action fails closed. A delete is named by its id or its verb.
const READ_NAMES = new Set(["get", "list", "search", "find", "read", "lookup", "query"]);
const DELETE_NAME = /^(delete|remove|destroy|purge|void)(_|$)/;

type Effect = "read" | "write" | "delete";

function effectOf(id: string, actions: CharterCheckInput["actions"]): Effect {
  const known = actions?.get(id);
  const last = id.split(".").at(-1) ?? "";
  if (known) {
    if (known.verb === "delete" || DELETE_NAME.test(last)) return "delete";
    return known.kind === "get" ? "read" : "write";
  }
  if (DELETE_NAME.test(last)) return "delete";
  return READ_NAMES.has(last) ? "read" : "write";
}

// DECISION: the first part of an action's id names its connector or area (`qbo.purchase.create`
// is QuickBooks', `email.send` the merged Email connector's). A merged connector and one of its
// own connectors count as different, so the check errs on refusing.
const ownerOfAction = (id: string) => id.split(".")[0] ?? id;

/** A step without its children (a Fork's paths, a For each's or Repeat's steps). */
function ownContent(step: Step): Json {
  const { paths: _p, otherwise: _o, steps: _s, ...rest } = step as Json;
  return rest;
}

/** What a step does that writes, sends or deletes, and the reads it calls. */
interface Act {
  /** The action's id, or a stand-in for a send or save that isn't an action. */
  id: string;
  effect: Effect;
}

function stepActs(step: Step, actions: CharterCheckInput["actions"]): Act[] {
  const out: Act[] = [];
  if (step.kind === "do") {
    if (step.uses?.type === "action") {
      out.push({ id: step.uses.action, effect: effectOf(step.uses.action, actions) });
    }
    // DECISION: a conversation with an outside contact sends (per channel), Collect reports sends
    // each owner a link, and a Match that makes new records saves them: each is a write the
    // published version must already make.
    if (step.doneBy === "contact" || step.contact) {
      out.push({
        id: `contact on ${step.contact?.channel ?? "an unknown channel"}`,
        effect: "write",
      });
    }
    if (step.uses?.type === "collect") out.push({ id: "collect reports", effect: "write" });
    if (step.uses?.type === "match") {
      const m = step.uses.match;
      if (m.belowFloor === "new" || m.noMatch === "new") {
        out.push({ id: `new ${m.to} records from a match`, effect: "write" });
      }
    }
  }
  if (step.kind === "loop") {
    for (const r of step.reads) out.push({ id: r, effect: effectOf(r, actions) });
  }
  return out;
}

/** What a step reaches: connectors and areas, skills, automations, record types, other agents. */
function stepReaches(step: Step): Map<string, string> {
  const out = new Map<string, string>();
  const action = (id: string) => out.set(`owner:${ownerOfAction(id)}`, `"${ownerOfAction(id)}"`);
  if (step.kind === "do") {
    const u = step.uses;
    if (u?.type === "action") action(u.action);
    if (u?.type === "skill") {
      out.set(`skill:${parseSkillRef(u.skill).id}`, `the skill "${parseSkillRef(u.skill).id}"`);
    }
    if (u?.type === "automation") {
      out.set(`automation:${u.automation}`, `the automation "${u.automation}"`);
    }
    if (u?.type === "match") out.set(`records:${u.match.to}`, `the records "${u.match.to}"`);
    if (step.agent) out.set(`agent:${step.agent}`, `the agent "${step.agent}"`);
  }
  if (step.kind === "loop") {
    for (const r of step.reads) action(r);
    if (step.skill) {
      out.set(
        `skill:${parseSkillRef(step.skill).id}`,
        `the skill "${parseSkillRef(step.skill).id}"`,
      );
    }
  }
  if (step.kind === "handoff") {
    const { agent, workflow } = step.to;
    if (agent !== "" && agent !== "@self") out.set(`agent:${agent}`, `the agent "${agent}"`);
    if (agent === "@self" && workflow) {
      out.set(`workflow:${workflow}`, `the workflow "${workflow}"`);
    }
  }
  return out;
}

/** Keys whose text names who is reached (an approver, a contact, a notice's `to`, a report owner). */
const WHO_KEYS = new Set(["who", "with", "owner", "person", "to", "tell"]);
/** Subtrees that hold conditions, not people. */
const SKIP_KEYS = new Set(["when", "rules", "output", "translation"]);

/** Everyone a value reaches, as `channel|who` (inbox when no channel is named). */
function recipientsIn(value: unknown, channel: string, out: Set<string>, key?: string): void {
  if (typeof value === "string") {
    if (key !== undefined && WHO_KEYS.has(key)) out.add(`${channel}|${value}`);
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) recipientsIn(v, channel, out, key);
    return;
  }
  if (!isPlainObject(value)) return;
  const ch = typeof value.channel === "string" ? value.channel : channel;
  for (const [k, v] of Object.entries(value)) {
    if (!SKIP_KEYS.has(k)) recipientsIn(v, ch, out, k);
  }
}

function stepRecipients(step: Step): Set<string> {
  const out = new Set<string>();
  recipientsIn(ownContent(step), "inbox", out);
  return out;
}

const recipientWords = (r: string) => {
  const i = r.indexOf("|");
  return `${r.slice(i + 1)} (${r.slice(0, i)})`;
};

/** A step's approval loosenings, as `field:what`, a conversation's messages included. */
function looseningsOf(step: Step): Set<string> {
  const out = new Set(
    approvalLoosenings(step.checks?.approval, "checks.approval").map((l) => `${l.field}:${l.what}`),
  );
  if (step.kind === "do" && step.contact) {
    if (step.contact.messages.first === "not_required") {
      out.add("contact.messages.first:not_required");
    }
    if (step.contact.messages.later === "within_goal") {
      out.add("contact.messages.later:within_goal");
    }
  }
  return out;
}

/** How closely the owner reviews a step: always, the owner decides (absent), off. */
const reviewRank = (step: Step) => (step.review === "always" ? 2 : step.review === "off" ? 0 : 1);

const isPersonStep = (s: Step) => s.kind === "do" && s.doneBy === "person";

/** The step map of a workflow: each step with its containers. */
function stepMap(workflow: Pick<Workflow, "steps">): Map<string, { step: Step; parents: Step[] }> {
  const out = new Map<string, { step: Step; parents: Step[] }>();
  eachStep(workflow.steps, ({ step, parents }) =>
    out.set(step.id, { step, parents: [...parents] }),
  );
  return out;
}

/** The direct child list of a container that holds the step with this id. */
function childListHolding(container: Step, id: string): readonly Step[] | undefined {
  const lists: (readonly Step[])[] =
    container.kind === "fork"
      ? [...container.paths.map((p) => p.steps), container.otherwise.steps]
      : container.kind === "for_each" || container.kind === "repeat"
        ? [container.steps]
        : [];
  return lists.find((l) => l.some((s) => s.id === id));
}

/**
 * The steps on the path to the failing steps, by id:
 * - each failing step, with every step inside it;
 * - each step it sits inside (its Fork, For each or Repeat), as a step, not its other branches;
 * - at every level, the steps before it in its list, with everything inside them (they ran on the
 *   way to it and handed it its data);
 * - every step in the same Fork path, For each or Repeat as a failing step, before or after it.
 */
// DECISION: a failing step at the top level of the workflow has no body of its own, so only the
// steps before it are on its path; the steps after it (the End, a later write) are not, since a
// run fix that reaches past the failure is a change to the flow for the operator to propose.
function failingPath(workflow: Pick<Workflow, "steps">, failing: readonly string[]): Set<string> {
  const out = new Set<string>();
  const map = stepMap(workflow);
  const withInside = (s: Step) => eachStep([s], ({ step }) => out.add(step.id));
  for (const id of failing) {
    const found = map.get(id);
    if (!found) continue;
    const chain = [...found.parents, found.step];
    let list: readonly Step[] = workflow.steps;
    chain.forEach((node, level) => {
      const idx = list.findIndex((s) => s.id === node.id);
      const innermost = level === chain.length - 1;
      if (innermost && level > 0) for (const s of list) withInside(s);
      else for (const s of list.slice(0, Math.max(idx, 0))) withInside(s);
      out.add(node.id);
      const next = chain[level + 1];
      if (next) list = childListHolding(node, next.id) ?? [];
    });
    withInside(found.step);
  }
  return out;
}

/** Whether a flat entity belongs to this workflow. */
function inWorkflow(flat: FlatBundle, key: string, workflowKey: string): boolean {
  return key === workflowKey || ancestors(flat, key).includes(workflowKey);
}

/** The fork that owns a path or otherwise entity. */
function forkOf(flat: FlatBundle, key: string): string | undefined {
  const list = flat.entities.get(key)?.list;
  if (!list) return undefined;
  const owner = listOwner(list);
  return owner.startsWith("step:") ? owner.slice("step:".length) : undefined;
}

const DEFINITION_WORDS: Record<string, string> = {
  identity: "the agent's name, role or mission",
  kind: "the kind of agent",
  model: "the agent's model",
  instructions: "the agent's instructions",
  skills: "the agent's skills or their settings",
  budgets: "the agent's limits",
  memory: "the agent's memory",
  clientView: "what the client sees of the agent",
  area: "the agent's business area",
  manual: "the agent's manual",
  setup: "the agent's setup checklist",
  adjustable: "the settings the client may adjust",
};

// ── The check ────────────────────────────────────────────────────────────────────────────────

/**
 * Every way `draft` goes outside the agent's charter of intent, read from `published`, for a fix
 * to one workflow. `ok` only when there is none.
 */
export function charterCheck(input: CharterCheckInput): CharterCheckResult {
  const problems = new Problems();
  const done = (): CharterCheckResult => {
    const list = problems.list();
    return { ok: list.length === 0, problems: list };
  };

  // 1. Both bundles read as agent versions with a v5 workflow of this slug. A v3 or v4 workflow,
  //    or anything else the schema doesn't take, is unreadable: the check can't vouch for it.
  const pub = AgentBundle.safeParse(input.published);
  const dra = AgentBundle.safeParse(input.draft);
  if (!pub.success) problems.add("unreadable", "We can't read the published version.");
  if (!dra.success) problems.add("unreadable", "We can't read the draft as an agent version.");
  if (!pub.success || !dra.success) return done();
  const published = pub.data;
  const draft = dra.data;
  const slug = input.workflowSlug;
  const pubEntry = published.workflows.find((w) => w.slug === slug);
  const draEntry = draft.workflows.find((w) => w.slug === slug);
  if (!slug || !pubEntry) {
    problems.add("unreadable", `The published version has no workflow "${slug}".`);
  }
  if (!slug || !draEntry) problems.add("unreadable", `The draft has no workflow "${slug}".`);
  if (!pubEntry || !draEntry) return done();
  let a: FlatBundle;
  let b: FlatBundle;
  try {
    a = flattenBundle(published);
    b = flattenBundle(draft);
  } catch {
    problems.add("unreadable", "A step id is used twice, so the versions can't be compared.");
    return done();
  }
  const pubWf = pubEntry.workflow;
  const draWf = draEntry.workflow;

  // 2. Nothing outside the workflow changes: other workflows, the agent's definition, its people.
  const draftBySlug = new Map(draft.workflows.map((w) => [w.slug, w]));
  for (const w of published.workflows) {
    if (w.slug === slug) continue;
    const other = draftBySlug.get(w.slug);
    if (!other) problems.add("other_changed", `The draft removes the workflow "${w.slug}".`);
    else if (!deepEqual(w, other)) {
      problems.add("other_changed", `The draft changes another workflow, "${w.slug}".`);
    }
  }
  for (const w of draft.workflows) {
    if (!published.workflows.some((p) => p.slug === w.slug)) {
      problems.add("other_changed", `The draft adds a workflow, "${w.slug}".`);
    }
  }
  if (pubEntry.name !== draEntry.name || pubEntry.enabled !== draEntry.enabled) {
    problems.add("other_changed", `The draft renames the workflow or turns it on or off.`);
  }
  checkDefinition(published, draft, problems);

  // 3. Triggers and declared outputs stay the same.
  // DECISION: triggers are compared by id, so their order alone is no change (it starts the
  // same runs).
  const pubTriggers = new Map(pubWf.triggers.map((t) => [t.id, t]));
  const draTriggers = new Map(draWf.triggers.map((t) => [t.id, t]));
  for (const [id, t] of pubTriggers) {
    const now = draTriggers.get(id);
    if (!now) problems.add("triggers_changed", `The draft removes the trigger "${id}".`);
    else if (!deepEqual(t, now)) {
      problems.add("triggers_changed", `The draft changes the trigger "${id}".`);
    }
  }
  for (const id of draTriggers.keys()) {
    if (!pubTriggers.has(id))
      problems.add("triggers_changed", `The draft adds a trigger, "${id}".`);
  }
  // DECISION: an added output is refused too. Whether its End writes nothing depends on the End,
  // its checks and the output's kind together; a new result of the workflow is a change to what it
  // promises, so it goes to the operator as a proposal, not into a run fix.
  const pubOutputs = new Map(pubWf.outputs.map((o) => [o.id, o]));
  const draOutputs = new Map(draWf.outputs.map((o) => [o.id, o]));
  for (const [id, o] of pubOutputs) {
    const now = draOutputs.get(id);
    if (!now) problems.add("outputs_changed", `The draft removes the output "${o.name || id}".`);
    else if (!deepEqual(o, now)) {
      problems.add("outputs_changed", `The draft changes the output "${o.name || id}".`);
    }
  }
  for (const [id, o] of draOutputs) {
    if (!pubOutputs.has(id)) {
      problems.add("outputs_changed", `The draft adds an output, "${o.name || id}".`);
    }
  }

  // 4. Which steps the draft adds, removes or changes, from the bundle diff (a moved step is a
  //    changed one; a Fork whose paths changed is changed).
  const wfKey = `workflow:${slug}`;
  const added = new Set<string>();
  const removed = new Set<string>();
  const changed = new Set<string>();
  for (const c of diffFlat(a, b)) {
    if (c.kind === "reordered") continue; // each step that moved has its own `moved` change
    const key = c.entity;
    const inA = a.entities.has(key) && inWorkflow(a, key, wfKey);
    const inB = b.entities.has(key) && inWorkflow(b, key, wfKey);
    if (!inA && !inB) continue;
    if (key.startsWith("step:")) {
      const id = key.slice("step:".length);
      if (c.kind === "added") added.add(id);
      else if (c.kind === "removed") removed.add(id);
      else changed.add(id);
      continue;
    }
    if (key.startsWith("path:") || key.startsWith("otherwise:")) {
      const fork = forkOf(inB ? b : a, key);
      if (fork) changed.add(fork);
    }
  }
  // A step moved here from another workflow (or away) is added (or removed) for this one.
  for (const id of changed) {
    const ka = a.entities.has(`step:${id}`) && inWorkflow(a, `step:${id}`, wfKey);
    const kb = b.entities.has(`step:${id}`) && inWorkflow(b, `step:${id}`, wfKey);
    if (!ka && kb) {
      changed.delete(id);
      added.add(id);
    } else if (ka && !kb) {
      changed.delete(id);
      removed.add(id);
    }
  }
  for (const id of added) changed.delete(id);
  for (const id of removed) changed.delete(id);

  const pubSteps = stepMap(pubWf);
  const draSteps = stepMap(draWf);

  // What the published version already does, in every workflow: the writes, what it reaches, and
  // who. A run fix may use them again; anything new is outside the charter.
  const usedActs = new Set<string>();
  const usedReaches = new Set<string>();
  const usedRecipients = new Set<string>();
  for (const w of published.workflows) {
    eachStep(w.workflow.steps, ({ step }) => {
      for (const act of stepActs(step, input.actions)) usedActs.add(act.id);
      for (const r of stepReaches(step).keys()) usedReaches.add(r);
      for (const r of stepRecipients(step)) usedRecipients.add(r);
    });
    for (const o of w.workflow.outputs) {
      if (o.action) {
        usedActs.add(o.action.action);
        usedReaches.add(`owner:${ownerOfAction(o.action.action)}`);
      }
      recipientsIn(o, "inbox", usedRecipients);
    }
  }
  for (const t of published.definition.extraTools) {
    usedActs.add(t);
    usedReaches.add(`owner:${ownerOfAction(t)}`);
  }
  for (const s of published.definition.skills)
    usedReaches.add(`skill:${parseSkillRef(s.skill).id}`);
  for (const agent of published.definition.canCommand) usedReaches.add(`agent:${agent}`);

  // 5. Each added or changed step: no new write, connection or recipient; no looser approval.
  for (const id of [...added, ...changed]) {
    const now = draSteps.get(id)?.step;
    if (!now) continue;
    const before = pubSteps.get(id)?.step;
    for (const act of stepActs(now, input.actions)) {
      if (act.effect === "delete") {
        problems.add("write_added", `Step "${id}" deletes with ${act.id}; deleting stays off.`, [
          id,
        ]);
      } else if (act.effect === "write" && !usedActs.has(act.id)) {
        problems.add(
          "write_added",
          `Step "${id}" writes with ${act.id}, which the published agent never uses.`,
          [id],
        );
      }
    }
    for (const [key, words] of stepReaches(now)) {
      if (!usedReaches.has(key)) {
        problems.add(
          "connection_added",
          `Step "${id}" reaches ${words}, which the published agent doesn't.`,
          [id],
        );
      }
    }
    for (const r of stepRecipients(now)) {
      if (!usedRecipients.has(r)) {
        problems.add(
          "recipient_added",
          `Step "${id}" reaches ${recipientWords(r)}, whom the published agent doesn't.`,
          [id],
        );
      }
    }
    const loose = looseningsOf(now);
    const wasLoose = before ? looseningsOf(before) : new Set<string>();
    if ([...loose].some((l) => !wasLoose.has(l))) {
      problems.add(
        "approval_loosened",
        before
          ? `The draft loosens the approval of step "${id}".`
          : `New step "${id}" doesn't start with its approval required.`,
        [id],
      );
    }
    if (before ? reviewRank(now) < reviewRank(before) : now.review === "off") {
      problems.add("approval_loosened", `The draft lowers the owner's review of step "${id}".`, [
        id,
      ]);
    }
    if (before) checkStepChecks(id, before, now, problems);
  }

  // 6. A removed step takes no check, person step or End with it.
  for (const id of removed) {
    const before = pubSteps.get(id)?.step;
    if (!before) continue;
    const c = before.checks;
    if (
      isPersonStep(before) ||
      before.kind === "end" ||
      (before.kind === "do" && before.uses?.type === "collect") ||
      c?.approval !== undefined ||
      c?.confer !== undefined ||
      (c?.notify?.length ?? 0) > 0
    ) {
      problems.add("check_removed", `The draft removes step "${id}", and the check it held.`, [id]);
    }
  }

  // 7. Only steps on the path to the failing step, and steps added there, within the limit.
  const failing = input.failingStepIds;
  if (failing.length === 0) {
    problems.add("outside_failing_path", "No failing step was named, so no step may change.");
  }
  for (const id of failing) {
    if (!pubSteps.has(id)) {
      problems.add(
        "outside_failing_path",
        `The failing step "${id}" isn't in the published workflow.`,
        [id],
      );
    }
  }
  const pubPath = failingPath(pubWf, failing);
  const draPath = failingPath(draWf, failing);
  const outside: string[] = [];
  for (const id of changed) if (!pubPath.has(id) || !draPath.has(id)) outside.push(id);
  for (const id of removed) if (!pubPath.has(id)) outside.push(id);
  for (const id of added) if (!draPath.has(id)) outside.push(id);
  for (const id of outside) {
    problems.add("outside_failing_path", `Step "${id}" isn't on the path to the failing step.`, [
      id,
    ]);
  }
  const max = input.maxChanged ?? CHARTER_MAX_CHANGED;
  const total = added.size + changed.size + removed.size;
  if (total > max) {
    problems.add(
      "too_large",
      `The draft adds, changes or removes ${total} steps; a run fix may touch at most ${max}.`,
      [...added, ...changed, ...removed],
    );
  }
  return done();
}

/** A kept step's checks: none taken away (approval, second check, notices, a person, an End's outputs). */
function checkStepChecks(id: string, before: Step, now: Step, problems: Problems): void {
  const was = before.checks;
  const is = now.checks;
  const removed = (what: string) =>
    problems.add("check_removed", `The draft removes ${what} from step "${id}".`, [id]);
  if (was?.approval && !is?.approval) removed("the approval");
  if (was?.approval && is?.approval) {
    const wasMode = was.approval.mode;
    if (is.approval.mode === "any" && wasMode !== "any") {
      problems.add("approval_loosened", `The draft lets one person sign step "${id}" alone.`, [id]);
    }
    const had = was.approval.approvers ?? [];
    const has = is.approval.approvers ?? [];
    if (!had.every((x) => has.some((y) => deepEqual(x, y)))) {
      problems.add("approval_loosened", `The draft changes who approves step "${id}".`, [id]);
    }
  }
  if (was?.confer) {
    const kept = is?.confer;
    if (!kept || !was.confer.with.every((x) => kept.with.some((y) => deepEqual(x, y)))) {
      removed("a second check");
    } else if (was.confer.when === undefined && kept.when !== undefined) {
      removed("part of the second check");
    }
  }
  const notices = is?.notify ?? [];
  if (!(was?.notify ?? []).every((x) => notices.some((y) => deepEqual(x, y)))) removed("a notice");
  if (isPersonStep(before)) {
    if (!isPersonStep(now)) removed("the person who did it");
    else if (
      before.kind === "do" &&
      now.kind === "do" &&
      before.person?.mode === "approve" &&
      now.person?.mode !== "approve"
    ) {
      removed("the person's approval");
    }
  }
  if (before.kind === "end") {
    if (now.kind !== "end") removed("its End");
    else if (!before.outputs.every((o) => now.outputs.includes(o)))
      removed("an output its End delivered");
  }
}

/** The agent's definition and people: only the skills' and identity's words may not change either. */
function checkDefinition(published: AgentBundle, draft: AgentBundle, problems: Problems): void {
  const pd = published.definition as unknown as Json;
  const dd = draft.definition as unknown as Json;
  for (const key of new Set([...Object.keys(pd), ...Object.keys(dd)])) {
    const was = pd[key];
    const is = dd[key];
    if (deepEqual(was, is)) continue;
    switch (key) {
      case "permissions":
        problems.add("approval_loosened", "The draft changes the agent's mode or approver.");
        break;
      case "oversight":
        problems.add("approval_loosened", "The draft changes how the agent's owner oversees it.");
        break;
      case "emailIntake":
        problems.add("triggers_changed", "The draft changes who may start the agent by email.");
        break;
      case "extraTools":
      case "canCommand": {
        const had = new Set(Array.isArray(was) ? (was as string[]) : []);
        const more = (Array.isArray(is) ? (is as string[]) : []).filter((x) => !had.has(x));
        for (const x of more) {
          problems.add(
            "connection_added",
            key === "extraTools"
              ? `The draft gives the agent the tool ${x}.`
              : `The draft lets the agent ask the agent "${x}".`,
          );
        }
        if (more.length === 0) {
          problems.add(
            "other_changed",
            "The draft changes the agent's tools or the agents it asks.",
          );
        }
        break;
      }
      case "data": {
        const had = effectiveRecordGrants(published.definition.data);
        const has = effectiveRecordGrants(draft.definition.data);
        let wider = false;
        for (const [type, access] of has) {
          const prev = had.get(type);
          if (!prev) {
            if (RECORD_ACCESS.some((x) => access[x])) {
              wider = true;
              problems.add("connection_added", `The draft gives the agent the records "${type}".`);
            }
            continue;
          }
          for (const x of RECORD_ACCESS) {
            if (access[x] && !prev[x]) {
              wider = true;
              problems.add(
                "approval_loosened",
                `The draft lets the agent ${x} the records "${type}".`,
              );
            }
          }
        }
        if (!wider) problems.add("other_changed", "The draft changes the agent's record access.");
        break;
      }
      default:
        problems.add(
          "other_changed",
          `The draft changes ${DEFINITION_WORDS[key] ?? `the agent's ${key}`}.`,
        );
    }
  }
  if (!deepEqual(published.people, draft.people)) {
    const had = new Set((published.people ?? []).map((p) => p.role));
    const more = (draft.people ?? []).filter((p) => !had.has(p.role));
    for (const p of more) {
      problems.add("recipient_added", `The draft has the agent reach a new role, "${p.role}".`);
    }
    if (more.length === 0)
      problems.add("other_changed", "The draft changes the people the agent reaches.");
  }
}
