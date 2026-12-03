// What may change in production (docs/environments-plan.md §2): the flow of an agent, which is
// changed on staging only, against its settings, which are changed anywhere. `flowChanges` is the
// one classifier: an empty list means two bundles differ in settings alone. Pure.
//
// Flow: steps added, removed or moved; a step's kind, who does it, or what it uses (an action, a
// skill, an automation, a Match profile); where a handoff points (agent, workflow, step); workflows
// added or removed; triggers added, removed or of another kind; outputs added, removed or of
// another kind, with the action or handoff they name. Everything else is settings: each step's
// input, model, review, name, purpose, checks, rules and fork paths' rules, the agent's own
// settings (its mode), a workflow on or off, a trigger's timing.

import { lcs } from "../bundle/diff";
import type { AgentBundle, BundleWorkflow } from "../schemas/agent";
import type { Step, Workflow } from "../steps/schema";

export type FlowChangeKind =
  | "workflow_added"
  | "workflow_removed"
  | "trigger_added"
  | "trigger_removed"
  | "trigger_kind"
  | "trigger_source"
  | "output_added"
  | "output_removed"
  | "output_kind"
  | "output_target"
  | "step_added"
  | "step_removed"
  | "step_moved"
  | "step_kind"
  | "step_uses"
  | "step_target"
  | "path_added"
  | "path_removed"
  | "path_moved";

export interface FlowChange {
  kind: FlowChangeKind;
  /** The workflow's slug. */
  workflow: string;
  /** The step, trigger or output id; absent for a whole workflow. */
  id?: string;
  /** One plain line saying what changed. */
  detail: string;
}

/** A step as the flow sees it: where it sits, its kind and what it uses or points at. */
interface Placed {
  step: Step;
  /** The list it is in: the workflow's top, or a container's body, path or otherwise. */
  list: string;
}

const TOP = "steps";

function place(steps: readonly Step[], list: string, out: Placed[], lists: Map<string, string[]>) {
  lists.set(
    list,
    steps.map((s) => s.id),
  );
  for (const step of steps) {
    out.push({ step, list });
    if (step.kind === "fork") {
      for (const p of step.paths) place(p.steps, `${step.id}/path:${p.id}`, out, lists);
      place(step.otherwise.steps, `${step.id}/otherwise:${step.otherwise.id}`, out, lists);
    } else if (step.kind === "for_each" || step.kind === "repeat") {
      place(step.steps, `${step.id}/body`, out, lists);
    }
  }
}

const skillId = (ref: string): string => {
  const at = ref.lastIndexOf("@");
  return at === -1 ? ref : ref.slice(0, at);
};

// DECISION: who does a Do step (`doneBy`) and a Loop's `reads` count as what a step uses, so
// changing them is flow, not settings.
/** What the step uses, as a comparable string. A skill's pinned version is not a different skill. */
function usesOf(step: Step): string {
  if (step.kind === "do") {
    const u = step.uses;
    const by = step.doneBy ?? "";
    if (!u) return `by:${by}`;
    switch (u.type) {
      case "action":
        return `by:${by}|action:${u.action}`;
      case "skill":
        return `by:${by}|skill:${skillId(u.skill)}`;
      case "automation":
        return `by:${by}|automation:${u.automation}`;
      case "match":
        return `by:${by}|match:${u.match.to}`;
      default:
        return `by:${by}|${u.type}`;
    }
  }
  if (step.kind === "loop") {
    return `skill:${step.skill ? skillId(step.skill) : ""}|reads:${[...step.reads].sort().join(",")}`;
  }
  return "";
}

/** Where the step points: a handoff's agent, workflow and step; a Do step another agent runs. */
function targetOf(step: Step): string {
  // An End's outputs are what the path delivers: a different set is a different flow.
  if (step.kind === "end") return `end:${[...step.outputs].sort().join(",")}`;
  if (step.kind === "handoff") return `${step.to.agent}/${step.to.workflow ?? ""}/${step.to.step}`;
  if (step.kind === "do") return step.agent ?? "";
  return "";
}

function diffWorkflow(slug: string, a: Workflow, b: Workflow, out: FlowChange[]): void {
  const say = (c: FlowChange) => out.push(c);

  // Triggers, by id.
  const ta = new Map(a.triggers.map((t) => [t.id, t]));
  const tb = new Map(b.triggers.map((t) => [t.id, t]));
  for (const [id, t] of tb) {
    const was = ta.get(id);
    if (!was) {
      say({
        kind: "trigger_added",
        workflow: slug,
        id,
        detail: `A trigger was added (${t.on.type}).`,
      });
    } else if (was.on.type !== t.on.type) {
      say({
        kind: "trigger_kind",
        workflow: slug,
        id,
        detail: `A trigger changed from ${was.on.type} to ${t.on.type}.`,
      });
    } else if (
      t.on.type === "handoff" &&
      was.on.type === "handoff" &&
      `${was.on.from.agent}/${was.on.from.workflow ?? ""}` !==
        `${t.on.from.agent}/${t.on.from.workflow ?? ""}`
    ) {
      say({
        kind: "trigger_source",
        workflow: slug,
        id,
        detail: "A handoff trigger now listens to another agent or workflow.",
      });
    }
  }
  for (const [id, t] of ta) {
    if (!tb.has(id)) {
      say({
        kind: "trigger_removed",
        workflow: slug,
        id,
        detail: `A trigger was removed (${t.on.type}).`,
      });
    }
  }

  // Outputs, by id.
  const oa = new Map(a.outputs.map((o) => [o.id, o]));
  const ob = new Map(b.outputs.map((o) => [o.id, o]));
  for (const [id, o] of ob) {
    const was = oa.get(id);
    if (!was) {
      say({ kind: "output_added", workflow: slug, id, detail: `An output was added (${o.kind}).` });
    } else if (was.kind !== o.kind) {
      say({
        kind: "output_kind",
        workflow: slug,
        id,
        detail: `An output changed from ${was.kind} to ${o.kind}.`,
      });
    } else {
      const point = (x: typeof o) =>
        `${x.action?.action ?? ""}|${x.handoff ? `${x.handoff.agent}/${x.handoff.workflow ?? ""}/${x.handoff.step}` : ""}`;
      if (point(was) !== point(o)) {
        say({
          kind: "output_target",
          workflow: slug,
          id,
          detail: "An output now writes with another action or hands off somewhere else.",
        });
      }
    }
  }
  for (const [id, o] of oa) {
    if (!ob.has(id)) {
      say({
        kind: "output_removed",
        workflow: slug,
        id,
        detail: `An output was removed (${o.kind}).`,
      });
    }
  }

  // Steps, by id (ids are unique in a workflow and never regenerated).
  const pa: Placed[] = [];
  const pb: Placed[] = [];
  const la = new Map<string, string[]>();
  const lb = new Map<string, string[]>();
  place(a.steps, TOP, pa, la);
  place(b.steps, TOP, pb, lb);
  const sa = new Map(pa.map((p) => [p.step.id, p]));
  const sb = new Map(pb.map((p) => [p.step.id, p]));

  for (const [id, p] of sb) {
    const was = sa.get(id);
    if (!was) {
      say({ kind: "step_added", workflow: slug, id, detail: `A ${p.step.kind} step was added.` });
      continue;
    }
    if (was.step.kind !== p.step.kind) {
      say({
        kind: "step_kind",
        workflow: slug,
        id,
        detail: `A step changed from ${was.step.kind} to ${p.step.kind}.`,
      });
      continue;
    }
    if (usesOf(was.step) !== usesOf(p.step)) {
      say({ kind: "step_uses", workflow: slug, id, detail: "A step uses something else." });
    }
    if (targetOf(was.step) !== targetOf(p.step)) {
      say({ kind: "step_target", workflow: slug, id, detail: "A step points somewhere else." });
    }
    if (was.list !== p.list) {
      say({ kind: "step_moved", workflow: slug, id, detail: "A step moved to another place." });
    }
  }
  for (const [id, p] of sa) {
    if (!sb.has(id)) {
      say({
        kind: "step_removed",
        workflow: slug,
        id,
        detail: `A ${p.step.kind} step was removed.`,
      });
    }
  }

  // A fork's paths, by id: added, removed, or in another order (the first that matches wins).
  const paths = (steps: Placed[]) =>
    new Map(
      steps.flatMap(({ step }) =>
        step.kind === "fork" ? [[step.id, step.paths.map((p) => p.id)] as const] : [],
      ),
    );
  const fa = paths(pa);
  const fb = paths(pb);
  for (const [forkId, after] of fb) {
    const before = fa.get(forkId);
    if (!before) continue;
    for (const id of after) {
      if (!before.includes(id)) {
        say({ kind: "path_added", workflow: slug, id, detail: "A path was added to a fork." });
      }
    }
    for (const id of before) {
      if (!after.includes(id)) {
        say({
          kind: "path_removed",
          workflow: slug,
          id,
          detail: "A path was removed from a fork.",
        });
      }
    }
    const ca = before.filter((id) => after.includes(id));
    const cb = after.filter((id) => before.includes(id));
    if (ca.join("\u0000") !== cb.join("\u0000")) {
      const kept = new Set(lcs(ca, cb));
      for (const id of cb) {
        if (!kept.has(id)) {
          say({
            kind: "path_moved",
            workflow: slug,
            id,
            detail: "A fork's paths are in another order.",
          });
        }
      }
    }
  }

  // Order within a list, over the steps both versions hold there (an added step shifts nothing).
  for (const [list, after] of lb) {
    const before = la.get(list);
    if (!before) continue;
    const ca = before.filter((id) => after.includes(id));
    const cb = after.filter((id) => before.includes(id));
    if (ca.join("\u0000") === cb.join("\u0000")) continue;
    const kept = new Set(lcs(ca, cb));
    for (const id of cb) {
      if (!kept.has(id)) {
        say({ kind: "step_moved", workflow: slug, id, detail: "A step moved to another place." });
      }
    }
  }
}

/**
 * What changed in the flow from `before` to `after`. Empty: only settings changed, so production
 * may take it.
 */
export function flowChanges(before: AgentBundle, after: AgentBundle): FlowChange[] {
  const out: FlowChange[] = [];
  const wa = new Map<string, BundleWorkflow>(before.workflows.map((w) => [w.slug, w]));
  const wb = new Map<string, BundleWorkflow>(after.workflows.map((w) => [w.slug, w]));
  for (const [slug, w] of wb) {
    const was = wa.get(slug);
    if (!was) out.push({ kind: "workflow_added", workflow: slug, detail: "A workflow was added." });
    else diffWorkflow(slug, was.workflow, w.workflow, out);
  }
  for (const slug of wa.keys()) {
    if (!wb.has(slug)) {
      out.push({ kind: "workflow_removed", workflow: slug, detail: "A workflow was removed." });
    }
  }
  return out;
}
