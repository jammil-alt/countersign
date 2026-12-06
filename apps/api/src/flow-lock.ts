// The line in production (docs/environments-plan.md §2): where `AGENT_FLOW_LOCK=on`, the flow of an
// agent (steps added, removed or moved, what they use, where a handoff points, workflows, triggers)
// changes on staging only; settings change anywhere. Unset: nothing here does anything.
// DECISION: one flag, read as MOBILE_PUSH and MARKETING_RESEARCH are: `on`, else off.

import { type AgentVersionRow, getVersion } from "@countersign/agents";
import { type AgentBundle, flowChanges } from "@countersign/core";
import type { Tx } from "@countersign/db";
import { HttpError } from "./http";

export const flowLockOn = (env: { AGENT_FLOW_LOCK?: string | undefined } | undefined): boolean =>
  env?.AGENT_FLOW_LOCK?.trim().toLowerCase() === "on";

export const FLOW_LOCKED = "flow_locked";

/** Said when a screen's or tool's route is off here: it is staging's. */
export const flowLockedAway = (): HttpError =>
  new HttpError(
    403,
    FLOW_LOCKED,
    "This is done on staging, not in production. Settings change here; steps and handoffs are built on staging and sent up.",
  );

/**
 * Refuses a version whose flow differs from `before`'s, when the lock is on. The caller's
 * transaction rolls back with the throw, so nothing is saved.
 */
export function assertSameFlow(
  env: { AGENT_FLOW_LOCK?: string | undefined } | undefined,
  before: AgentBundle,
  after: AgentBundle,
): void {
  if (!flowLockOn(env)) return;
  const changes = flowChanges(before, after);
  if (changes.length === 0) return;
  const shown = changes
    .slice(0, 5)
    .map((c) => `${c.workflow}${c.id ? `/${c.id}` : ""}: ${c.detail}`)
    .join(" ");
  throw new HttpError(
    403,
    FLOW_LOCKED,
    `This changes the agent's flow, which is changed on staging and sent up, not in production (${changes.length} ${changes.length === 1 ? "change" : "changes"}). ${shown}${changes.length > 5 ? " ..." : ""}`,
    { changes: changes.slice(0, 20) },
  );
}

/**
 * Routes that are off in production whole: the Builder, the builds board, a Loop's test run, a
 * new template, a draft from the Builder. Matched on method and path, so the MCP server's calls
 * to them are refused with the web app's.
 */
const PREFIXES = ["/api/ops/builder/", "/api/ops/builds"];
const EXACT = new Set([
  "POST /api/ops/templates",
  "POST /api/ops/agents/draft",
  "POST /api/ops/agents/:id/revise",
  "POST /api/ops/skills/:id/try-loop",
  // Saving a step as a shared skill makes and publishes one.
  "POST /api/ops/agents/:id/save-as-skill",
]);

export const flowLockedRoute = (spec: { method: string; path: string }): boolean =>
  EXACT.has(`${spec.method} ${spec.path}`) || PREFIXES.some((p) => spec.path.startsWith(p));

/** A version just saved from a parent (a merge, a promotion): refused when it changed the flow. */
export async function assertSavedKeepsFlow(
  tx: Tx,
  env: { AGENT_FLOW_LOCK?: string | undefined } | undefined,
  saved: Pick<AgentVersionRow, "parentVersionId" | "bundle">,
): Promise<void> {
  if (!flowLockOn(env) || !saved.parentVersionId) return;
  const parent = await getVersion(tx, saved.parentVersionId);
  assertSameFlow(env, parent.bundle, saved.bundle);
}
