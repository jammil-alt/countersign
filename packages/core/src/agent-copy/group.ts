// Handoff groups (docs/environments-plan.md §4): agents move between environments together with
// the agents they hand off to and pick up from, so a run that starts at A and goes through B to C
// finds every step it needs on the other side. Pure: the bundles are passed in.

import { SELF_AGENT } from "../process/schema";
import type { AgentBundle } from "../schemas/agent";
import type { Step } from "../steps/schema";
import { eachStep } from "../steps/walk";

/** One of a client's agents, at the version that is read (its live one, or one chosen). */
export interface CopyAgent {
  id: string;
  slug: string;
  /** Null when the agent has no version to read (never published). */
  bundle: AgentBundle | null;
}

/**
 * How one agent's bundle names another agent of the same client:
 * - `handoff_step`: a Hand off step starts a run of it at `step` (`waits` when it waits for the reply);
 * - `handoff_output`: a workflow output of kind `handoff` does the same when an End delivers it;
 * - `pickup`: a hand-off trigger starts this workflow when that agent's run passes something on;
 * - `delegate`: a Do step is run by that agent (`agent` on the step);
 * - `command`: it may ask that agent (`definition.canCommand`).
 */
export type AgentLinkKind = "handoff_step" | "handoff_output" | "pickup" | "delegate" | "command";

export interface AgentLink {
  kind: AgentLinkKind;
  /** The workflow (its slug) of the bundle that holds the link. */
  workflow: string;
  /** The step, output or trigger id that holds it. */
  at: string;
  /** The other agent's slug. */
  agent: string;
  /** handoff_step / handoff_output: the step it starts at. */
  step?: string | undefined;
  /** handoff_step / handoff_output: the workflow it names; pickup: the workflow it listens to. */
  toWorkflow?: string | undefined;
  /** handoff_step: the step waits for the run it starts to reply. */
  waits?: boolean | undefined;
  /** handoff_step / handoff_output: what it hands over (its input's templated object). */
  input?: unknown;
}

/**
 * Platform agents (the Bill clerk, the Coordinator, the Document clerk, the Builder and Sloan)
 * are seeded from code and exist on both sides, so they never travel. A client's copy of one keeps
 * its template's `definition.kind`, as `isAccountAgent` reads Sloan.
 */
export function isPlatformAgent(bundle: Pick<AgentBundle, "definition"> | null): boolean {
  // A stored bundle that fails the schema (the agent screen still shows it) may lack a definition.
  return bundle?.definition?.kind === "platform";
}

function hasInput(step: Step): step is Step & { input: unknown } {
  return "input" in step;
}

/** Every link from this bundle to another agent of the client, in workflow and run order. */
export function agentLinks(bundle: AgentBundle): AgentLink[] {
  const out: AgentLink[] = [];
  for (const agent of bundle.definition.canCommand) {
    out.push({ kind: "command", workflow: "", at: "canCommand", agent });
  }
  for (const w of bundle.workflows) {
    const wf = w.workflow;
    for (const t of wf.triggers) {
      if (t.on.type === "handoff") {
        out.push({
          kind: "pickup",
          workflow: w.slug,
          at: t.id,
          agent: t.on.from.agent,
          toWorkflow: t.on.from.workflow,
        });
      }
    }
    eachStep(wf.steps, ({ step }) => {
      if (step.kind === "handoff") {
        if (step.to.agent === SELF_AGENT) return;
        out.push({
          kind: "handoff_step",
          workflow: w.slug,
          at: step.id,
          agent: step.to.agent,
          step: step.to.step,
          toWorkflow: step.to.workflow,
          waits: step.wait !== undefined,
          input: hasInput(step) ? step.input : undefined,
        });
      } else if (step.kind === "do" && step.agent !== undefined) {
        out.push({ kind: "delegate", workflow: w.slug, at: step.id, agent: step.agent });
      }
    });
    for (const o of wf.outputs) {
      if (o.kind !== "handoff" || !o.handoff || o.handoff.agent === SELF_AGENT) continue;
      out.push({
        kind: "handoff_output",
        workflow: w.slug,
        at: o.id,
        agent: o.handoff.agent,
        step: o.handoff.step,
        toWorkflow: o.handoff.workflow,
        input: o.handoff.input,
      });
    }
  }
  return out;
}

/**
 * The handoff group of `agentId` (§4): every agent of the client connected to it through
 * handoffs, in both directions and transitively, itself first, then in the order `agents` lists
 * them. Platform agents are left out and are not walked through: a path A → Sloan → B does not
 * join B. Links to a slug no agent has are ignored here (the import's checks name them). Empty
 * when `agentId` isn't among `agents` or is a platform agent.
 */
// DECISION: a Do step run by another agent (`delegate`) and an agent it may ask (`canCommand`)
// join the group too: each names that agent by slug just as a hand-off does, and fails the same
// way if the agent isn't there.
export function handoffGroup(agentId: string, agents: readonly CopyAgent[]): CopyAgent[] {
  const start = agents.find((a) => a.id === agentId);
  if (!start || isPlatformAgent(start.bundle)) return [];
  const walkable = agents.filter((a) => !isPlatformAgent(a.bundle));
  const bySlug = new Map(walkable.map((a) => [a.slug, a]));

  // Undirected adjacency over agent ids.
  const next = new Map<string, Set<string>>(walkable.map((a) => [a.id, new Set<string>()]));
  for (const a of walkable) {
    if (!a.bundle) continue;
    for (const link of agentLinks(a.bundle)) {
      const other = bySlug.get(link.agent);
      if (!other || other.id === a.id) continue;
      next.get(a.id)?.add(other.id);
      next.get(other.id)?.add(a.id);
    }
  }

  const seen = new Set<string>([start.id]);
  const queue = [start.id];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    for (const n of next.get(id) ?? []) {
      if (seen.has(n)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return [start, ...walkable.filter((a) => a.id !== start.id && seen.has(a.id))];
}
