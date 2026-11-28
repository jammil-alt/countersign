// v0.13 W2-I: run oversight decisions across the clients the operator serves, for the agent lab
// (ARCHITECTURE §10.11; docs/plan.md §1.54). Back office only (invariant 11).

import {
  Decimal,
  FLOW_FIX_PROPOSAL_SUMMARY,
  type OpsOversightList,
  type OpsOversightQuery,
  type OversightActionName,
  oversightActionToStore,
  routes,
} from "@countersign/core";
import { oversightDecision, run, type Tx } from "@countersign/db";
import { and, desc, eq, inArray, not, type SQL, sql } from "drizzle-orm";
import type { Hono } from "hono";
import { type AppEnv, ensureClient, mount } from "../http";
import { decisionView } from "../oversight/views";

/** Oversight decisions over these clients, newest first, with totals over those listed. */
export async function oversightList(
  tx: Tx,
  served: readonly string[],
  query: Pick<OpsOversightQuery, "agent" | "action" | "cause"> & { limit: number },
): Promise<OpsOversightList> {
  if (served.length === 0) {
    return { decisions: [], totals: { count: 0, costUsd: "0.0000", byAction: {} } };
  }
  const where: SQL[] = [inArray(oversightDecision.tenantId, [...served])];
  if (query.agent) where.push(eq(run.agentId, query.agent));
  if (query.action) where.push(actionWhere(query.action));
  if (query.cause) where.push(eq(oversightDecision.cause, query.cause));
  const rows = await tx
    .select({ d: oversightDecision, agentId: run.agentId, workflowSlug: run.workflowSlug })
    .from(oversightDecision)
    .innerJoin(
      run,
      and(eq(run.id, oversightDecision.runId), eq(run.tenantId, oversightDecision.tenantId)),
    )
    .where(and(...where))
    .orderBy(desc(oversightDecision.createdAt), desc(oversightDecision.id))
    .limit(query.limit);
  let cost = new Decimal(0);
  const byAction: Record<string, number> = {};
  for (const r of rows) {
    cost = cost.plus(r.d.costUsd);
    const action = decisionView(r.d).action;
    byAction[action] = (byAction[action] ?? 0) + 1;
  }
  return {
    decisions: rows.map((r) => ({
      ...decisionView(r.d),
      tenantId: r.d.tenantId,
      agentId: r.agentId,
      workflowSlug: r.workflowSlug,
    })),
    // DECISION: the totals are over the decisions listed (the newest `limit`), so the lab's
    // counts match what it shows.
    totals: { count: rows.length, costUsd: cost.toFixed(4), byAction },
  };
}

/**
 * v0.26 (§10.26): the rows of one decision as the owner made it. A draft fix to the flow is kept
 * as a `change` with its words as the proposal (core `storedDecisionAction`), so `fix_flow` and
 * `change` are told apart by the proposal's summary.
 */
function actionWhere(action: OversightActionName): SQL {
  const stored = oversightActionToStore(action);
  const isFix = sql`coalesce(${oversightDecision.proposal}->>'summary', '') = ${FLOW_FIX_PROPOSAL_SUMMARY}`;
  if (action === "fix_flow") return and(eq(oversightDecision.action, stored), isFix) as SQL;
  if (action === "change") return and(eq(oversightDecision.action, stored), not(isFix)) as SQL;
  return eq(oversightDecision.action, stored);
}

export function opsOversightRoutes(app: Hono<AppEnv>): void {
  mount(app, routes.opsOversight, async (ctx) => {
    const { tx, tenantIds, query } = ctx;
    if (query.client) ensureClient(ctx, query.client);
    return oversightList(tx, query.client ? [query.client] : [...tenantIds], query);
  });
}
