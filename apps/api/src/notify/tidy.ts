// The Inbox keeps itself current (owner, 2026-12-02: "most of these items are already done… how
// can we auto update so that this does not become an unmanageable laundry list"). Before the
// notification pass counts what waits on people, it closes the client's open items that nobody
// can act on any more, as `expired` (as a run's own deadline closes one, `ports.expire`):
//
// - an approval (or a proposed change) whose run has ended: the run can't take the answer;
// - "<agent> could not finish its work" (a supervisor's run_failed finding for the client, which
//   asks nothing of them) once that agent has finished a run since;
// - a go-live sign-off for an agent no longer waiting for one (live, moved back, or retired).
//
// The operator's items are left alone: a failed run's "Before we try again" is theirs to decide.

import { FINDING_SUBJECT, GO_LIVE_SUBJECT, isPlainObject } from "@countersign/core";
import { agent, inboxItem, run, type Tx } from "@countersign/db";
import { and, eq, gt, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";

const ENDED = ["succeeded", "failed", "cancelled"] as const;

/** Why an item closed by itself (what the pass returns, for its log and tests). */
export type TidyReason = "run_ended" | "agent_ran_since" | "no_signoff_waiting";

export async function tidyInbox(tx: Tx, tenantId: string): Promise<Map<string, TidyReason>> {
  const open = await tx
    .select({
      id: inboxItem.id,
      kind: inboxItem.kind,
      runId: inboxItem.runId,
      subjectType: inboxItem.subjectType,
      subjectId: inboxItem.subjectId,
      payload: inboxItem.payload,
      createdAt: inboxItem.createdAt,
    })
    .from(inboxItem)
    .where(
      and(
        eq(inboxItem.tenantId, tenantId),
        eq(inboxItem.status, "open"),
        or(isNull(inboxItem.assigneeRole), ne(inboxItem.assigneeRole, "operator")),
      ),
    );
  if (open.length === 0) return new Map();
  const close = new Map<string, TidyReason>();

  // Approvals whose run has ended.
  const approvals = open.filter(
    (i) => i.runId && (i.kind === "approval" || i.kind === "external_action"),
  );
  const runIds = [...new Set(approvals.map((i) => i.runId as string))];
  if (runIds.length > 0) {
    const ended = await tx
      .select({ id: run.id })
      .from(run)
      .where(
        and(eq(run.tenantId, tenantId), inArray(run.id, runIds), inArray(run.status, [...ENDED])),
      );
    const done = new Set(ended.map((r) => r.id));
    for (const i of approvals) if (done.has(i.runId as string)) close.set(i.id, "run_ended");
  }

  // "Could not finish its work", once the agent has finished a run since.
  const failed = open.filter(
    (i) =>
      i.subjectType === FINDING_SUBJECT &&
      i.subjectId &&
      isPlainObject(i.payload) &&
      isPlainObject(i.payload.finding) &&
      i.payload.finding.kind === "run_failed",
  );
  for (const i of failed) {
    const [later] = await tx
      .select({ id: run.id })
      .from(run)
      .where(
        and(
          eq(run.tenantId, tenantId),
          eq(run.agentId, i.subjectId as string),
          eq(run.status, "succeeded"),
          isNotNull(run.finishedAt),
          gt(run.finishedAt, i.createdAt),
        ),
      )
      .limit(1);
    if (later) close.set(i.id, "agent_ran_since");
  }

  // Go-live sign-offs for agents no longer waiting for one.
  const signoffs = open.filter((i) => i.subjectType === GO_LIVE_SUBJECT && i.subjectId);
  const agentIds = [...new Set(signoffs.map((i) => i.subjectId as string))];
  if (agentIds.length > 0) {
    const rows = await tx
      .select({
        id: agent.id,
        stage: agent.stage,
        status: agent.status,
        runStatus: agent.runStatus,
      })
      .from(agent)
      .where(and(eq(agent.tenantId, tenantId), inArray(agent.id, agentIds)));
    const waiting = new Set(
      rows
        .filter((a) => a.stage === "signoff" && a.status === "active" && a.runStatus !== "retired")
        .map((a) => a.id),
    );
    for (const i of signoffs) {
      if (!waiting.has(i.subjectId as string)) close.set(i.id, "no_signoff_waiting");
    }
  }

  for (const id of close.keys()) {
    await tx
      .update(inboxItem)
      .set({ status: "expired" })
      .where(
        and(eq(inboxItem.id, id), eq(inboxItem.tenantId, tenantId), eq(inboxItem.status, "open")),
      );
  }
  return close;
}
