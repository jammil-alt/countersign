// Supervisor audit (owner, 2026-12-06; docs/plan.md §1.261): the run's conclusion, as it ends.
// Every run gets the outcome check, in code: a failure says where and why; a success says whether
// every change it made to the client's tools landed. While it is due (an agent's first live runs,
// "hyper care", or the operator's `always`), the supervisor also reads the result itself: does it
// make sense for the run's goal. A flagged result opens an item for us; nothing is undone.

import { dbOversightStore, overseeStep, type RuntimeDeps } from "@countersign/agents";
import {
  AREA_OWNER_WORDS,
  CONCLUSION_NODE,
  conclusionReviewDue,
  type OversightSettings,
  OWNER_MEMORY_IN_REVIEW,
  type processes,
} from "@countersign/core";
import { type Db, externalAction, run as runTable, stepRun, withTenant } from "@countersign/db";
import type {
  ConclusionPort,
  ConclusionRequest,
  ConclusionVerdict,
  RunInfo,
} from "@countersign/workflows";
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { ownerMemory } from "../owners/store";
import type { RunAreaOwner } from "./port";

/** A change that didn't land: it failed, or the run ended before it was made or decided. */
const NOT_LANDED = ["failed", "executing", "approved", "proposed"] as const;

/** The run's End, as the content review is shown it. */
const RESULT_STEP = {
  id: CONCLUSION_NODE,
  kind: "stop",
  name: "The run's result",
  status: "succeeded",
} as unknown as processes.Step;

interface RunFacts {
  /** The run's last step row: where its conclusion is kept. */
  lastStepRunId: string | null;
  writes: { id: string; tool: string; status: string; result: unknown; error: unknown }[];
  /** The agent's live runs that ended before this one. */
  liveRunsBefore: number;
}

async function factsOf(db: Db, run: RunInfo): Promise<RunFacts> {
  return withTenant(db, run.tenantId, async (tx) => {
    const [last] = await tx
      .select({ id: stepRun.id })
      .from(stepRun)
      .where(and(eq(stepRun.tenantId, run.tenantId), eq(stepRun.runId, run.id)))
      .orderBy(desc(stepRun.startedAt), desc(stepRun.id))
      .limit(1);
    const writes = await tx
      .select({
        id: externalAction.id,
        tool: externalAction.tool,
        status: externalAction.status,
        result: externalAction.result,
        error: externalAction.error,
      })
      .from(externalAction)
      .where(and(eq(externalAction.tenantId, run.tenantId), eq(externalAction.runId, run.id)));
    const [before] = await tx
      .select({ n: count() })
      .from(runTable)
      .where(
        and(
          eq(runTable.tenantId, run.tenantId),
          eq(runTable.agentId, run.agentId),
          eq(runTable.mode, "live"),
          ne(runTable.id, run.id),
          inArray(runTable.status, ["succeeded", "failed", "cancelled"]),
        ),
      );
    return { lastStepRunId: last?.id ?? null, writes, liveRunsBefore: before?.n ?? 0 };
  });
}

/** The outcome check: code only, over how the run ended and the changes it made. */
export function outcomeOf(
  req: Pick<ConclusionRequest, "status" | "reason" | "nodeId" | "diagnosis">,
  writes: RunFacts["writes"],
  test = false,
): ConclusionVerdict {
  if (req.status !== "succeeded") {
    const where = req.nodeId ? ` at ${req.nodeId}` : "";
    const why = req.reason ? `: ${req.reason}` : "";
    const diagnosis = req.diagnosis ? `\n\nThe supervisor: ${req.diagnosis}` : "";
    return {
      verdict: "failed",
      reviewed: false,
      note: `${req.status === "cancelled" ? "Stopped" : "Failed"}${where}${why}${diagnosis}`.slice(
        0,
        4000,
      ),
    };
  }
  // A test run never writes (invariant 8): its changes stay proposed, as they should.
  if (test) {
    const proposed = writes.filter((w) => w.status === "proposed").length;
    return {
      verdict: "passed",
      reviewed: false,
      note:
        proposed > 0
          ? `The test run succeeded; it would have made ${proposed} change${proposed === 1 ? "" : "s"} to the client's tools.`
          : "The test run succeeded with no changes to the client's tools.",
    };
  }
  const missed = writes.filter((w) => (NOT_LANDED as readonly string[]).includes(w.status));
  const landed = writes.filter((w) => w.status === "done");
  if (missed.length > 0) {
    const list = missed.map((w) => `${w.tool} (${w.status})`).join(", ");
    return {
      verdict: "flagged",
      reviewed: false,
      note: `The run succeeded, but ${missed.length} of its changes to the client's tools didn't land: ${list}.`,
    };
  }
  return {
    verdict: "passed",
    reviewed: false,
    note:
      landed.length > 0
        ? `The run succeeded and its ${landed.length} change${landed.length === 1 ? "" : "s"} to the client's tools landed.`
        : "The run succeeded with no changes to the client's tools.",
  };
}

export function conclusionPort(
  runtime: RuntimeDeps,
  db: Db,
  run: RunInfo,
  settings: OversightSettings | undefined,
  owner?: RunAreaOwner,
): ConclusionPort {
  const store = dbOversightStore(db);
  return {
    async conclude(req) {
      const facts = await factsOf(db, run);
      const outcome = outcomeOf(req, facts.writes, run.mode !== "live");
      // A run with no step row has nothing to keep its conclusion on (it failed before any ran).
      const at = facts.lastStepRunId;
      if (!at) return outcome;
      const key = { runId: run.id, nodeId: CONCLUSION_NODE, seq: 1 };
      const found = await store.existing(run.tenantId, key);
      // Concluded already (a replay after it was kept): the same verdict.
      if (found) {
        return {
          verdict:
            found.action === "continue"
              ? "passed"
              : req.status === "succeeded"
                ? "flagged"
                : "failed",
          reviewed: false,
          note: found.note,
        };
      }
      const base = {
        ...key,
        stepRunId: at,
        agentId: run.agentId,
        agentVersionId: run.agentVersionId,
      };
      // The content review: only on a live run's result that passed the outcome check.
      // DECISION: a test run is never content-reviewed: hyper care is about live runs.
      if (
        outcome.verdict === "passed" &&
        run.mode === "live" &&
        conclusionReviewDue(settings, facts.liveRunsBefore)
      ) {
        const verdict = await overseeStep(runtime, store, {
          ...(owner
            ? {
                owner: {
                  ownerId: owner.ownerId,
                  name: owner.name,
                  area: AREA_OWNER_WORDS.en.functionOf[owner.area],
                  notes: owner.notes,
                  memory: await withTenant(db, run.tenantId, (tx) =>
                    ownerMemory(tx, run.tenantId, owner.ownerId, OWNER_MEMORY_IN_REVIEW),
                  ),
                },
              }
            : {}),
          tenantId: run.tenantId,
          runId: run.id,
          agentId: run.agentId,
          agentVersionId: run.agentVersionId,
          workflowSlug: run.workflowSlug,
          mode: run.mode,
          language: run.language,
          step: RESULT_STEP,
          nodeId: CONCLUSION_NODE,
          stepRunId: at,
          seq: 1,
          cause: "checkpoint",
          input: null,
          output: {
            ...(req.delivered === undefined ? {} : { delivered: req.delivered }),
            steps: req.outputs,
            writes: facts.writes,
            outcome: outcome.note,
          },
          error: "",
          errorKey: "",
          attempts: 1,
          conclusion: true,
          // DECISION: one review per run, outside the run's step limits: its own cost is the
          // hyper-care price (about $0.05 to $0.40 a run on Sonnet), not the steps' budget.
          ...(settings
            ? { settings: { ...settings, maxPerRun: Number.MAX_SAFE_INTEGER, maxCostUsd: "1000" } }
            : {}),
        });
        if (verdict.action === "continue") {
          return { verdict: "passed", reviewed: true, note: verdict.note };
        }
        if (verdict.action === "stop") {
          return { verdict: "flagged", reviewed: true, note: verdict.note };
        }
        // No usable decision: the outcome check stands, unrecorded twice.
        return outcome;
      }
      // DECISION: only a flagged outcome is kept as a decision (with its item for us). A pass or
      // a failure says nothing the run doesn't already show, and would fill the oversight list
      // with a row for every run.
      if (outcome.verdict !== "flagged") return outcome;
      await store.record(run.tenantId, {
        ...base,
        cause: "checkpoint",
        action: "stop",
        inputBefore: null,
        inputAfter: null,
        note: outcome.note,
        sources: facts.writes.map((w) => w.id),
        proposal: null,
        // DECISION: the outcome check is code: no model, no cost, like the write check's stop.
        model: "none",
        costUsd: "0",
        tokensIn: 0,
        tokensOut: 0,
        operatorItem: {
          title: `Check this run's result: ${outcome.note}`.slice(0, 200),
          payload: {
            runId: run.id,
            nodeId: CONCLUSION_NODE,
            conclusion: true,
            ...(run.mode === "test" ? { testRun: true } : {}),
          },
        },
      });
      return outcome;
    },
  };
}
