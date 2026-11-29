// A run that continues another (ARCHITECTURE §10.26 "Fixing the run, and the flow", v0.26, step 4):
// a retry from the failed step, the area owner going on after a fix, or the run going on on a draft
// fix. The new run's row links back with `retry_of` (as a retry always has) and carries this small
// record in its trigger (`trigger.continuation`), so the back office can read the two as one run and
// the run's engine reads what the continuation was started with again after a restart.

import { z } from "zod";

/** The run trigger's key for what a continuation was started with. */
export const CONTINUATION_TRIGGER = "continuation";

/** The most words of help a continuation hands its first step. */
export const CONTINUATION_HELP_MAX = 4000;

/**
 * Why the run was continued: `retry` (a person retried it from the failed step), `owner` (the
 * area owner went on after fixing the run, on the same version), `draft` (it goes on on a draft
 * fix of the agent, not yet its version).
 */
export const ContinuationReason = z.enum(["retry", "owner", "draft"]);
export type ContinuationReason = z.infer<typeof ContinuationReason>;

export const RunContinuation = z.object({
  /** The run continued (its id). */
  of: z.string().min(1),
  reason: ContinuationReason,
  /** Who continued it: a person's user id, or the area owner's name. */
  by: z.string().min(1).max(200).optional(),
  /**
   * Every write of the run waits for a person, whatever its steps' approval says (invariant 8):
   * set for a continuation on a version that isn't the agent's live one.
   */
  signAllWrites: z.literal(true).optional(),
  /**
   * Words for the first step that runs again (`at`, a step id), handed to it beside its input
   * as `help`, as data (invariant 9).
   */
  help: z
    .object({
      at: z.string().min(1),
      words: z.string().min(1).max(CONTINUATION_HELP_MAX),
    })
    .optional(),
});
export type RunContinuation = z.infer<typeof RunContinuation>;

/** What a run's trigger says it continues; null for a run that continues nothing. */
export function readContinuation(trigger: unknown): RunContinuation | null {
  const raw =
    trigger && typeof trigger === "object"
      ? (trigger as Record<string, unknown>)[CONTINUATION_TRIGGER]
      : undefined;
  const parsed = RunContinuation.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
