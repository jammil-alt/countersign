// The area owner calls another of the client's processes (ARCHITECTURE §10.26 "Other agents and
// owners", build stage 4). When a step can only finish once another process of the client's has
// run ("Create an account" on the chart of accounts agent), the owner decides `call` instead of
// making the change itself. The called process runs as its own run, under its own plan, grants,
// mode and approvals (the caller lends it no access), through the hand-off path: a call counts as
// a hand-off (at most 3 deep, never into a process already in the chain). The calling run waits
// for it to end, and what came of it goes back to the owner, who reviews the step again. A test
// run starts nothing: it records what it would have called.
//
// What the engine, the API and the screens share: the names, limits and shapes kept on rows that
// already exist (the call's own step run, `${node}:owner:${seq}:call`, and the called run's
// trigger). No table of its own; the decision is an `oversight_decision` row with action `call`
// (migration 0104).

import { z } from "zod";
import { isPlainObject } from "../json";

/** The step run that keeps one call (`${node}:owner:${seq}:call`): its node type. */
export const OWNER_CALL_NODE_TYPE = "owner_call";

/** The run a call started keeps the run and step that called it under this key of its trigger. */
export const OWNER_CALL_TRIGGER = "ownerCallOf";

/** The most processes one review is shown it may call. */
export const OWNER_CALLABLE_MAX = 10;

/** The most a called process's declared outputs, as the owner reads them, may hold (JSON). */
export const OWNER_CALL_OUTPUT_MAX = 4000;

/**
 * How long a run waits for the run it called, in rounds of `OWNER_CALL_ROUND`, looking at the
 * called run's state between rounds (an event that went missing costs one round).
 */
// DECISION: up to two days (48 rounds of an hour), the owner's conversation deadline (§10.26's
// limits: 2 business days by default): a called run may wait on its own approvals. A called run
// still going after that is one more fact for the owner, who reviews again; it goes on alone.
export const OWNER_CALL_ROUNDS = 48;
export const OWNER_CALL_ROUND = "1 hour";

/** The event a run waits on for the run it called to end (sent when that run finishes). */
export function ownerCallEventType(calledRunId: string): string {
  return `ownercall-${calledRunId.replace(/-/g, "")}`;
}

/** What a run a call started carries in its trigger: the run and step that called it. */
export const OwnerCallOf = z.object({
  runId: z.string().min(1),
  nodeId: z.string().min(1),
});
export type OwnerCallOf = z.infer<typeof OwnerCallOf>;

/** The run and step that called this run; null for any other run. */
export function readOwnerCall(trigger: unknown): OwnerCallOf | null {
  const raw = isPlainObject(trigger) ? trigger[OWNER_CALL_TRIGGER] : undefined;
  const parsed = OwnerCallOf.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** A process's id as the owner names it: `<agent slug>/<workflow slug>`. */
export function ownerCallProcessId(agentSlug: string, workflowSlug: string): string {
  return `${agentSlug}/${workflowSlug}`;
}

/**
 * One process a review may call, as it is shown: its agent, what it is for, what it reads of its
 * input and what it declares it gives. Operator-written words (the called agent's version), so
 * they go in the review's instructions.
 */
export const OwnerCallable = z.object({
  /** `ownerCallProcessId`. */
  id: z.string().min(1).max(200),
  agentId: z.string(),
  agentSlug: z.string(),
  /** The agent as the client knows it ("Ledger"). */
  agentName: z.string(),
  workflowSlug: z.string(),
  /** The process's name ("Create an account"). */
  workflowName: z.string(),
  /** What the agent is for (its role and mission). */
  purpose: z.string().max(600),
  /** The fields of its input its steps read (`trigger.output.<field>`). */
  reads: z.array(z.string()).max(30),
  /** Its declared outputs, each with what it is. */
  outputs: z.array(z.string()).max(20),
});
export type OwnerCallable = z.infer<typeof OwnerCallable>;

/** "Create an account on Ledger": a called process in people's words. */
export function ownerCallName(p: Pick<OwnerCallable, "agentName" | "workflowName">): string {
  return `${p.workflowName} on ${p.agentName}`;
}

/**
 * The fields of its input a hand-off-started workflow reads: every `trigger.output.<field>` its
 * steps' templates name, in order, once each.
 */
export function triggerOutputFields(workflow: unknown): string[] {
  const text = JSON.stringify(workflow ?? null);
  const out: string[] = [];
  for (const m of text.matchAll(/trigger\.output\.([A-Za-z_][A-Za-z0-9_]*)/g)) {
    const field = m[1];
    if (field && !out.includes(field)) out.push(field);
    if (out.length >= 30) break;
  }
  return out;
}

/** How a called run stands, as the run that called it reads it. */
export const OWNER_CALL_STATUSES = [
  /** It ended well: its declared outputs come back. */
  "succeeded",
  "failed",
  "cancelled",
  /** Still going when the caller stopped waiting. */
  "running",
  /** The call was refused before a run started (not callable, too deep, a circle, paused). */
  "not_started",
  /** A test run: recorded as it would have been made; nothing started. */
  "test",
] as const;
export const OwnerCallStatus = z.enum(OWNER_CALL_STATUSES);
export type OwnerCallStatus = z.infer<typeof OwnerCallStatus>;

/** What came of a called run. */
export const OwnerCallOutcome = z.object({
  status: OwnerCallStatus,
  /** Why it didn't succeed (or why it didn't start), in a few words. */
  reason: z.string().max(1000).optional(),
  /** Its declared outputs (what its End passed on), when it succeeded. */
  output: z.unknown().optional(),
  /** The record ids its outputs rest on (invariant 10). */
  sources: z.array(z.string()).max(100).optional(),
});
export type OwnerCallOutcome = z.infer<typeof OwnerCallOutcome>;

/** One call as its step run keeps it (`output`): what was called, with what, and what came of it. */
export const OwnerCallRecord = z.object({
  process: z.string(),
  agentId: z.string(),
  agentName: z.string(),
  workflowName: z.string(),
  input: z.unknown(),
  /** True in a test run: nothing was started. */
  test: z.boolean(),
  /** The run it started (live runs only). */
  calledRunId: z.string().optional(),
  outcome: OwnerCallOutcome.optional(),
});
export type OwnerCallRecord = z.infer<typeof OwnerCallRecord>;

/**
 * What the owner reads back about a call, for its next review: data (invariant 9), never
 * instructions.
 */
export function ownerCallAnswer(name: string, outcome: OwnerCallOutcome): string {
  const why = outcome.reason ? `: ${outcome.reason.slice(0, 500)}` : "";
  switch (outcome.status) {
    case "succeeded": {
      const output = JSON.stringify(outcome.output ?? null).slice(0, OWNER_CALL_OUTPUT_MAX);
      const sources = outcome.sources?.length ? ` Its sources: ${outcome.sources.join(", ")}.` : "";
      return `${name} ran and finished. What it gave: ${output}.${sources}`;
    }
    case "failed":
      return `${name} ran and failed${why}.`;
    case "cancelled":
      return `${name} ran and was stopped${why}.`;
    case "running":
      return `${name} hadn't finished when the wait ended; it goes on by itself.`;
    case "not_started":
      return `The call didn't start${why}.`;
    case "test":
      return `This is a test run: the call to ${name} was recorded as it would be made, and nothing was started.`;
  }
}
