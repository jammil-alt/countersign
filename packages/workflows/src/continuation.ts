// Continuing a run (ARCHITECTURE §10.26 "Fixing the run, and the flow", v0.26, step 4): what a run
// may go on from, on its own version or on another version of the same agent (a draft fix). Pure:
// apps/api reads the versions and calls it before it writes the continuation's row.
//
// A continuation runs from one top-level step (`from`) and reuses, by step id, what the run
// continued did in the steps before it (the Builder keeps step ids: invariant 3). So on another
// version every step before `from` must be the run's own step, unchanged: a step the draft added,
// changed or dropped there is refused, and the continuation goes on from it (or earlier) instead.

import { deepEqual, isPlainObject } from "@countersign/core";
import { resumePoint } from "./executor";

/** A stored workflow's top-level steps, whatever its format (v5, or a v4 process). */
export interface ContinuedWorkflow {
  steps: readonly unknown[];
}

export interface ContinuationInput {
  /** The workflow the run continued ran (its own version's). */
  original: ContinuedWorkflow;
  /** The workflow the continuation runs (the same, or another version's). */
  target: ContinuedWorkflow;
  /**
   * The top-level step to go on from. Absent: the step that holds the failed one in the run
   * continued (`failedAt`, as a retry resumes: `resumePoint`); with nothing failed there, from
   * the top.
   */
  from?: string | null | undefined;
  /** The durable name of the node the run continued failed at (its `error.nodeId`), if any. */
  failedAt?: string | null | undefined;
  /** Whether help is handed to the first step that runs again (it must be an AI step). */
  help?: boolean | undefined;
}

export type ContinuationRefusalCode =
  /** `from` isn't a top-level step of the target workflow. */
  | "from_missing"
  /** A step the run continued had before `from` isn't in the target workflow. */
  | "reused_missing"
  /** The target has a step before `from` that the run continued didn't have. */
  | "added_before_from"
  /** A step before `from` is different in the target workflow. */
  | "changed_before_from"
  /** Help is given, but the step it would go to isn't one an AI does. */
  | "help_not_taken";

export type ContinuationPlan =
  | {
      ok: true;
      /** The top-level step it goes on from; null: from the top (nothing is reused). */
      from: string | null;
      /** The top-level steps before `from`, by id, whose rows in the run continued are reused. */
      reuse: string[];
      /** The step id that gets the help (the step at `from`, or the step inside it that failed). */
      helpAt: string | null;
    }
  | {
      ok: false;
      code: ContinuationRefusalCode;
      /** Plain words, for the operator or the area owner's loop. */
      message: string;
      /** The step ids the refusal is about. */
      steps: string[];
    };

/** A step as stored: an id, a kind, and the steps it holds (a fork's paths, a loop's steps). */
type AnyStep = { id: string; kind: string; [key: string]: unknown };

function asSteps(list: unknown): AnyStep[] {
  if (!Array.isArray(list)) return [];
  return list.filter(
    (s): s is AnyStep => isPlainObject(s) && typeof s.id === "string" && typeof s.kind === "string",
  );
}

/** The steps a step holds: a fork's (`if`'s) paths and otherwise, a loop's or a repeat's steps. */
function innerSteps(step: AnyStep): AnyStep[] {
  const out: AnyStep[] = [];
  if (Array.isArray(step.paths)) {
    for (const p of step.paths) if (isPlainObject(p)) out.push(...asSteps(p.steps));
  }
  if (isPlainObject(step.otherwise)) out.push(...asSteps(step.otherwise.steps));
  if (step.kind === "for_each" || step.kind === "repeat") out.push(...asSteps(step.steps));
  return out;
}

/** The step and every step it holds, depth first. */
function allSteps(step: AnyStep): AnyStep[] {
  return [step, ...innerSteps(step).flatMap(allSteps)];
}

/**
 * Whether an AI does the step, so it can take words of help as data: a v5 Do done by AI or a Loop,
 * or a v4 skill step.
 */
export function takesHelp(step: AnyStep): boolean {
  if (step.kind === "do") return step.doneBy === "ai";
  return step.kind === "loop" || step.kind === "skill";
}

/**
 * The step that gets a continuation's help: the step inside `from` the run failed at when there
 * is one (the last part of the failed node's durable name that names a step `from` holds:
 * `each:3:line` → `line`), else `from` itself.
 */
export function helpTarget(
  workflow: ContinuedWorkflow,
  from: string,
  failedAt: string | null | undefined,
): AnyStep | null {
  const top = asSteps(workflow.steps).find((s) => s.id === from);
  if (!top) return null;
  if (failedAt) {
    const held = new Map(allSteps(top).map((s) => [s.id, s]));
    const parts = failedAt.split(/[:/]/).reverse();
    for (const part of parts) {
      const found = held.get(part);
      if (found) return found;
    }
  }
  return top;
}

const named = (ids: readonly string[]) => ids.map((id) => `"${id}"`).join(", ");

/**
 * Where a run may continue on `target`, and what it reuses, or why it can't. On its own version
 * (`target` the same as `original`) only `from` is checked. On another version, by step id: every
 * top-level step before `from` in the target must be one the run continued had, unchanged, and
 * every step the run had before `from` must still be there (a step the draft dropped there leaves
 * later steps reading an output nobody makes). Help, when given, must go to a step an AI does.
 */
// DECISION: a step before `from` that a draft changed is refused rather than run again in place: the
// continuation reuses every step before `from`, so the area owner continues from the first changed
// step (§10.26 step 4: "from the failed step, or from the first changed step before it").
// DECISION: the steps after `from` may be anything the draft made of them (added, changed, moved,
// dropped): they run on the draft. A step moved from before `from` to after it runs again there.
export function continuationPlan(input: ContinuationInput): ContinuationPlan {
  const original = asSteps(input.original.steps);
  const target = asSteps(input.target.steps);
  const from =
    input.from ??
    resumePoint(input.original as Parameters<typeof resumePoint>[0], input.failedAt ?? null) ??
    null;
  if (from === null) {
    // From the top: nothing is reused, so nothing before it to check. Help goes to the first
    // step, which is then where it goes on from (the executor hands help on a resume only).
    const first = target[0] ?? null;
    return helpCheck(input, first?.id ?? null, first, [], input.help && first ? first.id : null);
  }
  const at = target.findIndex((s) => s.id === from);
  if (at < 0) {
    return refuse(
      "from_missing",
      `"${from}" isn't a top-level step of the version to continue on`,
      [from],
    );
  }
  const before = target.slice(0, at);
  const own = new Map(original.map((s) => [s.id, s]));
  const added = before.filter((s) => !own.has(s.id)).map((s) => s.id);
  if (added.length > 0) {
    return refuse(
      "added_before_from",
      `the version to continue on has new steps before "${from}" (${named(added)}): continue from the first of them`,
      added,
    );
  }
  const changed = before.filter((s) => !deepEqual(s, own.get(s.id))).map((s) => s.id);
  if (changed.length > 0) {
    return refuse(
      "changed_before_from",
      `steps before "${from}" changed in the version to continue on (${named(changed)}): continue from the first of them`,
      changed,
    );
  }
  const kept = new Set(target.map((s) => s.id));
  const dropped = originalBefore(original, from, before)
    .filter((s) => !kept.has(s.id))
    .map((s) => s.id);
  if (dropped.length > 0) {
    return refuse(
      "reused_missing",
      `the version to continue on has no step ${named(dropped)}, which the run had before "${from}"`,
      dropped,
    );
  }
  const reuse = before.map((s) => s.id);
  const taker = helpTarget(input.target, from, input.failedAt);
  return helpCheck(input, taker?.id ?? from, taker, reuse, from);
}

/**
 * The run continued's top-level steps that came before `from`: those before it in its own
 * workflow, or, when `from` is a step the target added, those up to the last step the target
 * keeps before it (the steps after that were replaced from `from` on).
 */
// DECISION: for a new `from`, a step of the run's between the last reused step and the new one is
// taken as replaced by the draft from there on, not as one dropped before `from`.
function originalBefore(
  original: readonly AnyStep[],
  from: string,
  before: readonly AnyStep[],
): AnyStep[] {
  const own = original.findIndex((s) => s.id === from);
  if (own >= 0) return original.slice(0, own);
  const last = before.at(-1);
  if (!last) return [];
  return original.slice(0, original.findIndex((s) => s.id === last.id) + 1);
}

function helpCheck(
  input: ContinuationInput,
  helpAt: string | null,
  step: AnyStep | null,
  reuse: string[],
  from: string | null = null,
): ContinuationPlan {
  if (!input.help) return { ok: true, from, reuse, helpAt: null };
  if (!step || !takesHelp(step)) {
    return refuse(
      "help_not_taken",
      `help goes to the first step that runs again${helpAt ? ` ("${helpAt}")` : ""}, and an AI doesn't do that step`,
      helpAt ? [helpAt] : [],
    );
  }
  return { ok: true, from, reuse, helpAt: step.id };
}

function refuse(code: ContinuationRefusalCode, message: string, steps: string[]): ContinuationPlan {
  return { ok: false, code, message, steps };
}
