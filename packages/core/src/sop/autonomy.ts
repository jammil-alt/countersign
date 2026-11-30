// The agent's Autonomy tab (docs/plan.md §1.253): what waits for a person, what it does on its
// own, and what it never does, for the version on the page, from its first draft to live. Made by
// code from the SOP's own step lines (`sopView`), so it says what the gate would decide and what
// the client's SOP says, never something else. Two readings: the agent as it stands now (its
// stage: before live every write is signed) and, when it isn't live yet, once it is.

import { z } from "zod";
import { SOP_NEVER } from "./build";
import { SopApprover, SopLevel, SopMethod, SopParty, type SopStepLine, type SopView } from "./view";

export const AUTONOMY_GROUPS = ["waits", "own", "off"] as const;
export const AutonomyGroup = z.enum(AUTONOMY_GROUPS);
export type AutonomyGroup = z.infer<typeof AutonomyGroup>;

export const AutonomyItem = z.object({
  stepId: z.string(),
  /** The SOP's step number ("5", "5.1"). */
  number: z.string(),
  name: z.string(),
  /** What the step is for, in one sentence (the operator's, else one made by code). */
  purpose: z.string(),
  /** The step's kind in plain words ("Updates your tools, after a person approves"). */
  kindWords: z.string(),
  method: SopMethod.nullable(),
  /** The AI model by name, for an AI step. */
  model: z.string().nullable(),
  group: AutonomyGroup,
  /** Who does it when it isn't this agent: a person, a team, another agent. */
  doneBy: SopParty.nullable(),
  /** Who signs, for a change that waits for approval. */
  approvers: z.array(SopApprover),
  byWhen: z.string().nullable(),
  ifNoAnswer: z.string().nullable(),
  ifRejected: z.string().nullable(),
  systems: z.array(z.object({ name: z.string(), verb: z.string(), level: SopLevel })),
  /** Who is told after it (notices on the step). */
  told: z.array(SopParty),
});
export type AutonomyItem = z.infer<typeof AutonomyItem>;

export const AutonomyReading = z.object({
  items: z.array(AutonomyItem),
  counts: z.object({
    waits: z.number().int(),
    own: z.number().int(),
    off: z.number().int(),
  }),
});
export type AutonomyReading = z.infer<typeof AutonomyReading>;

export const AutonomyView = z
  .object({
    agent: z.object({ id: z.string(), name: z.string() }),
    version: z.object({ id: z.string(), number: z.number().int() }),
    stage: z.object({ id: z.string(), words: z.string() }),
    /** The agent as it stands now. */
    now: AutonomyReading,
    /** Once it is live; null when it already is. */
    live: AutonomyReading.nullable(),
    /** Steps that move between the two readings, by step id. */
    moves: z.array(z.object({ stepId: z.string(), from: AutonomyGroup, to: AutonomyGroup })),
    /** What it never does, whatever a step says. */
    never: z.array(z.string()),
  })
  .meta({ id: "AutonomyView" });
export type AutonomyView = z.infer<typeof AutonomyView>;

/** Where a step sits: a change that is off, one that waits for a person, or the agent's own. */
export function autonomyGroup(line: SopStepLine): AutonomyGroup {
  if (line.approval?.level === "off") return "off";
  if (line.approval?.level === "ask") return "waits";
  // A person step, or one only a person can do (a missing step): it waits on them.
  if (line.method === "person") return "waits";
  if (line.who && (line.who.kind === "person" || line.who.kind === "team")) return "waits";
  return "own";
}

function item(line: SopStepLine): AutonomyItem {
  const group = autonomyGroup(line);
  return {
    stepId: line.id,
    number: line.number,
    name: line.name,
    purpose: line.purpose,
    kindWords: line.kindWords,
    method: line.method,
    model: line.model,
    group,
    doneBy: line.who,
    approvers: group === "waits" ? (line.approval?.approvers ?? []) : [],
    byWhen: group === "waits" ? (line.approval?.byWhen ?? line.byWhen) : null,
    ifNoAnswer: group === "waits" ? (line.approval?.ifNoAnswer ?? null) : null,
    ifRejected: group === "waits" ? (line.approval?.ifRejected ?? null) : null,
    systems: line.systems.map((s) => ({ name: s.name, verb: s.verb, level: s.level })),
    told: line.told,
  };
}

/** The reading of one SOP view: each step in order, with its group. */
export function autonomyReading(view: SopView): AutonomyReading {
  const items = view.procedure
    .filter((l): l is SopStepLine => l.line === "step")
    .map((l) => item(l));
  const count = (g: AutonomyGroup) => items.filter((i) => i.group === g).length;
  return { items, counts: { waits: count("waits"), own: count("own"), off: count("off") } };
}

/**
 * The tab's view, from the SOP read at the agent's stage and, when it isn't live, the same
 * version read as live (the caller makes both with `sopView`).
 */
export function autonomyView(input: {
  now: SopView;
  live: SopView | null;
  version: { id: string; number: number };
}): AutonomyView {
  const now = autonomyReading(input.now);
  const live = input.live ? autonomyReading(input.live) : null;
  const moves: AutonomyView["moves"] = [];
  if (live) {
    const after = new Map(live.items.map((i) => [i.stepId, i.group]));
    for (const i of now.items) {
      const to = after.get(i.stepId);
      if (to && to !== i.group) moves.push({ stepId: i.stepId, from: i.group, to });
    }
  }
  const never = [...SOP_NEVER] as string[];
  for (const s of input.now.systems) {
    for (const verb of ["create", "update"] as const) {
      if (s.connected && s.steps.length > 0 && s[verb] === "off") {
        never.push(
          `${verb === "create" ? "Creates" : "Changes"} anything in ${s.name}: off on its connection`,
        );
      }
    }
  }
  return {
    agent: { id: input.now.agent.id, name: input.now.agent.name },
    version: input.version,
    stage: input.now.stage,
    now,
    live,
    moves,
    never,
  };
}
