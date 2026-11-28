// Fixing the flow, and finishing the run on the fix (ARCHITECTURE §10.26 "Fixing the run, and the
// flow", v0.26, build stage 3). When no move inside the plan can reach the run's goal, the area
// owner decides `fix_flow`: the Builder drafts the change on the agent's behalf, code checks the
// draft against the agent's charter (`charterCheck`), a second model reviews it against the
// agent's purpose and SOP, the draft is test-run on this run's own inputs (never writes), and the
// run continues on the draft with every write signed by a person. An operator item then asks to
// make the draft the agent's version, or to decline it.
//
// What the engine, the API and the screens share: the names, limits, and the shapes kept on rows
// that already exist (a step run of its own for each draft, the operator's inbox item, the test
// run's trigger). No table of its own.

import { z } from "zod";
import { CharterCheckResult } from "./charter";
import { FLOW_FIX_MAX, type OversightActionName, stepPathOf } from "./decision";

/** The step run that keeps one draft fix (`${node}:owner:${seq}:fix`): its node type. */
export const FLOW_FIX_NODE_TYPE = "flow_fix";

/** The operator's "make it permanent" item: kind `review`, this subject, assigned to the operator. */
export const FLOW_FIX_SUBJECT = "flow_fix";

/** The test run of a draft fix keeps the run it tests for under this key of its trigger. */
export const FLOW_FIX_TEST_TRIGGER = "flowFixOf";

/** A run that ended because it goes on on a draft fix: its `error.reason`. */
export const CONTINUED_ON_DRAFT = "continued_on_draft";

/** A fix declined by the operator isn't drafted again for this many days (§10.26's limits). */
export const FLOW_FIX_DECLINED_DAYS = 30;

/** How long a run waits for its draft's test run, in rounds of `FLOW_FIX_TEST_ROUND`. */
// DECISION: up to an hour (six rounds of 10 minutes, the run looking at the test run's state
// between rounds, so a lost event costs at most one round). A test run still going after that is
// no pass: the owner reviews again with that, and the test run goes on alone.
export const FLOW_FIX_TEST_ROUNDS = 6;
export const FLOW_FIX_TEST_ROUND = "10 minutes";

/** The event a run waits on for its draft's test run to end (sent when the test run finishes). */
export function flowFixTestEventType(testRunId: string): string {
  return `flowfix-${testRunId.replace(/-/g, "")}`;
}

/** What a draft fix's test run carries in its trigger: the run and step it tests the fix for. */
export const FlowFixTestOf = z.object({
  runId: z.string().min(1),
  nodeId: z.string().min(1),
});
export type FlowFixTestOf = z.infer<typeof FlowFixTestOf>;

/** The run a test run tests a draft fix for; null for any other run. */
export function readFlowFixTest(trigger: unknown): FlowFixTestOf | null {
  const raw =
    trigger && typeof trigger === "object"
      ? (trigger as Record<string, unknown>)[FLOW_FIX_TEST_TRIGGER]
      : undefined;
  const parsed = FlowFixTestOf.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * The failure a draft fix is for, so the same one is drafted at most once: the agent, the
 * workflow, the step's path (loop places dropped, `stepPathOf`) and the failure's error key (a
 * result about to end the run short: `ends_short`).
 */
export function flowFixFingerprint(input: {
  agentId: string;
  workflowSlug: string;
  nodeId: string;
  errorKey: string;
}): string {
  return [
    "flow_fix",
    input.agentId,
    input.workflowSlug,
    stepPathOf(input.nodeId),
    input.errorKey.trim() || "ends_short",
  ].join("|");
}

/** The confer reviewer's verdict on a draft: the same job as the agent's purpose and SOP? */
export const FlowFixConfer = z.object({
  verdict: z.enum(["agree", "disagree", "unsure"]),
  note: z.string(),
});
export type FlowFixConfer = z.infer<typeof FlowFixConfer>;

/** How a draft's test run ended, as the run waiting for it reads it. */
export const FlowFixTested = z.object({
  /** The test run's status; `running` when it hadn't ended by the time the run stopped waiting. */
  status: z.enum(["succeeded", "failed", "cancelled", "running"]),
  /** Why it didn't succeed, in a few words. */
  reason: z.string().max(1000).optional(),
});
export type FlowFixTested = z.infer<typeof FlowFixTested>;

/**
 * One draft fix as its step run keeps it (`output`): what the owner asked for and what came of
 * each check. `drafted` once the Builder wrote a draft (whatever its checks said): the
 * fingerprint is then used, and drafted again only after a decline 30 days old.
 */
export const FlowFixRecord = z.object({
  fingerprint: z.string(),
  fix: z.string().max(FLOW_FIX_MAX),
  drafted: z.boolean(),
  /** Why it wasn't used, when it wasn't. */
  refused: z.string().max(2000).optional(),
  charter: CharterCheckResult.optional(),
  confer: FlowFixConfer.optional(),
  /** The draft version, once saved (after the charter check and the review pass). */
  versionId: z.string().optional(),
  version: z.number().int().optional(),
  testRunId: z.string().optional(),
  /** The top-level step the run goes on from on the draft; null: from the top. */
  from: z.string().nullable().optional(),
  tested: FlowFixTested.optional(),
  /** The run that continues on the draft, and the operator's item. */
  continuationRunId: z.string().optional(),
  itemId: z.string().optional(),
});
export type FlowFixRecord = z.infer<typeof FlowFixRecord>;

/** The operator's "make it permanent" item's payload. */
export const FlowFixItemPayload = z.object({
  fingerprint: z.string(),
  fix: z.string(),
  agentId: z.string(),
  workflowSlug: z.string(),
  /** The node the run failed at (or was about to end short at) and the review's place. */
  nodeId: z.string(),
  seq: z.number().int(),
  stepName: z.string(),
  /** The owner who drafted it, by name. */
  by: z.string(),
  /** The version the run was on, and the draft. */
  fromVersionId: z.string(),
  versionId: z.string(),
  version: z.number().int(),
  charter: CharterCheckResult,
  confer: FlowFixConfer,
  /** Each change the draft makes, in plain words (from the bundle diff). */
  changes: z.array(z.string()).max(50),
  testRunId: z.string(),
  tested: FlowFixTested,
  /** The run fixed, and the run that finished on the draft. */
  runId: z.string(),
  continuationRunId: z.string(),
  testRun: z.boolean().optional(),
});
export type FlowFixItemPayload = z.infer<typeof FlowFixItemPayload>;

// ── How a draft fix is kept among the owner's decisions ──────────────────────────────────────

/**
 * The summary a `fix_flow` decision's proposal carries: how its row is told from a `change`'s.
 */
// DECISION (no migration): `oversight_decision.action` takes the actions its check constraint
// lists (migration 0103: through `change`), and `fix_flow` is not one of them. A draft fix is
// kept as a `change` (a change outside the plan, approved by people: every write signed, and the
// operator makes it permanent) with its words as the row's `proposal` under this summary, and
// read back as `fix_flow` by `storedDecisionAction`. A later migration that lists `fix_flow`
// lets `oversightActionToStore` keep it under its own name, and old rows still read the same.
export const FLOW_FIX_PROPOSAL_SUMMARY = "Draft fix to the flow";

/** The actions an `oversight_decision` row is written with (migration 0103's list). */
export type StoredOversightAction = Exclude<OversightActionName, "fix_flow">;

/** The action an `oversight_decision` row is written with. */
export function oversightActionToStore(action: OversightActionName): StoredOversightAction {
  return action === "fix_flow" ? "change" : action;
}

/** A row's action as the owner decided it: `fix_flow` for a draft fix kept as a `change`. */
export function storedDecisionAction(
  action: string,
  proposal: unknown,
): OversightActionName | string {
  if (
    action === "change" &&
    proposal &&
    typeof proposal === "object" &&
    (proposal as { summary?: unknown }).summary === FLOW_FIX_PROPOSAL_SUMMARY
  ) {
    return "fix_flow";
  }
  return action;
}
