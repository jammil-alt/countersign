// Continuing a run (ARCHITECTURE §10.26 "Fixing the run, and the flow", v0.26, step 4): a new run,
// linked to the one it continues, that goes on from one of its top-level steps and reuses what it
// did before that step. "Retry from the failed step" (`opsRetryRun`, §10.10) is one: on the run's
// own version, from the failed step. The area owner's loop uses the same to go on after it fixed
// the run, and to go on on a draft fix of the agent, where every write is signed by a person.
//
// The new run is an ordinary run: its row links back by `retry_of` (so the attempts read as one
// line, `attemptsSql`, and a live continuation carries the approved, not-done writes of the run it
// continues under their keys: a write already made is never made again), `resume_from` names the
// step it goes on from, and its trigger carries `continuation` (core `RunContinuation`): why, by
// whom, whether every write is signed, and the help for its first step. No migration: the engine
// reads all of it back from the row after a restart (`paramsOfRow`).

import {
  CONTINUATION_HELP_MAX,
  CONTINUATION_TRIGGER,
  type ContinuationReason,
  type RunContinuation,
  readContinuation,
  readTestPeople,
  shortRunId,
  TEST_PEOPLE_TRIGGER,
  uuidv7,
} from "@countersign/core";
import { agent, agentVersion, run, type Tx } from "@countersign/db";
import { continuationPlan } from "@countersign/workflows";
import { and, eq, inArray } from "drizzle-orm";
import { createRunRow } from "./dispatch";
import type { RunParams } from "./instances";

/** The statuses a run may be continued from. */
// DECISION: a run that has ended without finishing its work: `failed` (a retry, or the owner's
// loop gave up on it to go on in a continuation) or `cancelled` (the owner's loop, or a person,
// stopped it there). An open run is refused, so two instances never do the same work at once,
// and a succeeded one has nothing left to do.
export const CONTINUABLE_STATUSES = ["failed", "cancelled"] as const;

export interface ContinueRunInput {
  /** The run to continue. */
  runId: string;
  /** The clients the caller may reach: the run must be one of theirs (invariant 1). */
  tenantIds: readonly string[];
  /**
   * The version to go on on: absent, the run's own. Another version of the same agent (a draft
   * the area owner made) only: one of another agent or client is refused, and so is a retired one.
   */
  agentVersionId?: string | undefined;
  /**
   * The top-level step to go on from: absent, the step that holds the one the run failed at (as
   * a retry resumes, `resumePoint`), or the top when nothing failed.
   */
  from?: string | undefined;
  /** Words for the first step that runs again, beside its input as `help` (data, invariant 9). */
  help?: string | undefined;
  /**
   * Every write of the continuation waits for a person, whatever its steps' approval says. Always
   * on for another version that isn't the live one (a draft), and kept from the run's own
   * continuation on its own version (only tightens: false never turns it off).
   */
  signAllWrites?: boolean | undefined;
  /** Why: absent, `draft` on another version that isn't the live one, else `retry`. */
  reason?: ContinuationReason | undefined;
  /** Who continued it: a person's user id, or the area owner's name. */
  by?: string | undefined;
}

export interface ContinuedRun {
  runId: string;
  shortId: string;
  /** The top-level step it goes on from; null: from the top. */
  resumeFrom: string | null;
  /** What to start once the caller's transaction commits (`startAfterCommit`). */
  params: RunParams;
}

export type ContinueRunErrorCode =
  | "not_found"
  | "not_continuable"
  | "already_continued"
  | "version_not_found"
  | "version_retired"
  | "workflow_missing"
  | "help_invalid"
  | "from_missing"
  | "reused_missing"
  | "added_before_from"
  | "changed_before_from"
  | "help_not_taken";

/** Why a run can't be continued as asked; `status` is the HTTP status a route answers with. */
export class ContinueRunError extends Error {
  constructor(
    readonly code: ContinueRunErrorCode,
    message: string,
    readonly status: 404 | 409 | 422,
    readonly details: { existing?: string; steps?: string[] } = {},
  ) {
    super(message);
  }
}

/** The run's trigger and payload as they started it, without what only that run had. */
function triggerOf(r: typeof run.$inferSelect) {
  const {
    payload,
    [CONTINUATION_TRIGGER]: _continued,
    [TEST_PEOPLE_TRIGGER]: _people,
    ...trigger
  } = (r.trigger ?? {}) as Record<string, unknown>;
  return { trigger, payload: payload ?? {} };
}

/**
 * Writes the continuation's run row in `tx` and returns it with what to start after commit. The
 * same checks as any run's start hold (a live run needs its agent active: `createRun`), and every
 * write the continuation proposes is decided again by the gate (stage, matrix, grant, release).
 * A test run's continuation is a test run (it never writes), with its Sandbox test person.
 */
export async function continueRun(tx: Tx, input: ContinueRunInput): Promise<ContinuedRun> {
  const [r] = await tx
    .select()
    .from(run)
    .where(and(eq(run.id, input.runId), inArray(run.tenantId, [...input.tenantIds])));
  if (!r) throw new ContinueRunError("not_found", "run not found", 404);
  if (!(CONTINUABLE_STATUSES as readonly string[]).includes(r.status)) {
    throw new ContinueRunError(
      "not_continuable",
      `this run is ${r.status}: only a failed or cancelled run is continued`,
      409,
    );
  }
  const [already] = await tx
    .select({ id: run.id })
    .from(run)
    .where(and(eq(run.retryOf, r.id), eq(run.tenantId, r.tenantId)))
    .limit(1);
  // DECISION: a run is continued once (as a retry always was); a continuation that fails is
  // continued in its turn, so the attempts form one line and each one's carried writes are clear.
  if (already) {
    throw new ContinueRunError(
      "already_continued",
      `this run was continued as ${shortRunId(already.id)}; continue that one`,
      409,
      { existing: already.id },
    );
  }
  const help = input.help?.trim();
  if (input.help !== undefined && (!help || help.length > CONTINUATION_HELP_MAX)) {
    throw new ContinueRunError(
      "help_invalid",
      `the help for the step must be 1 to ${CONTINUATION_HELP_MAX} characters`,
      422,
    );
  }

  const versionOf = async (id: string) => {
    const [v] = await tx
      .select({ id: agentVersion.id, bundle: agentVersion.bundle, status: agentVersion.status })
      .from(agentVersion)
      // The run's own client and agent only (invariant 1): another's version is not found.
      .where(
        and(
          eq(agentVersion.id, id),
          eq(agentVersion.tenantId, r.tenantId),
          eq(agentVersion.agentId, r.agentId),
        ),
      );
    return v ?? null;
  };
  const own = await versionOf(r.agentVersionId);
  const targetId = input.agentVersionId ?? r.agentVersionId;
  const other = targetId !== r.agentVersionId;
  const target = other ? await versionOf(targetId) : own;
  if (!target) {
    throw new ContinueRunError("version_not_found", "that version of this agent wasn't found", 404);
  }
  // DECISION: another version is a draft (the owner's fix) or the live one; an old, retired one is
  // refused. The run's own version is used whatever its status, as a retry always did.
  if (other && target.status === "retired") {
    throw new ContinueRunError(
      "version_retired",
      "that version is retired: continue on the live version or a draft",
      409,
    );
  }
  const [a] = await tx
    .select({ liveVersionId: agent.liveVersionId })
    .from(agent)
    .where(and(eq(agent.id, r.agentId), eq(agent.tenantId, r.tenantId)));
  const ownWorkflow = own?.bundle.workflows.find((w) => w.slug === r.workflowSlug)?.workflow;
  const workflow = target.bundle.workflows.find((w) => w.slug === r.workflowSlug)?.workflow;
  const asked = other || input.from !== undefined || help !== undefined;
  if (asked && (!workflow || !ownWorkflow)) {
    throw new ContinueRunError(
      "workflow_missing",
      `that version has no ${r.workflowSlug} workflow to continue the run on`,
      422,
    );
  }
  const failedAt = (r.error as { nodeId?: unknown } | null)?.nodeId;
  let resumeFrom: string | null = null;
  let helpAt: string | null = null;
  // The run's own version without its workflow (it can't run), with nothing asked of it: a retry
  // starts it as it always did, from the top, and the run fails saying so.
  if (workflow && ownWorkflow) {
    const plan = continuationPlan({
      original: ownWorkflow,
      target: workflow,
      from: input.from,
      failedAt: typeof failedAt === "string" ? failedAt : null,
      help: help !== undefined,
    });
    if (!plan.ok) {
      throw new ContinueRunError(plan.code, plan.message, 422, { steps: plan.steps });
    }
    resumeFrom = plan.from;
    helpAt = plan.helpAt;
  }

  // Invariant 8: a draft isn't the agent's version yet, so every write on it is signed by a
  // person, as in a trial: on for any other version that isn't the live one (a retired one was
  // refused above, so a draft).
  // DECISION: on the run's own version the run keeps what it had, so a retry is what it always
  // was (a run whose version has since been replaced, or a test's run on a draft, signs no more
  // than its steps say), and a continuation on a draft continued again stays signed (its own
  // `continuation` said so). The caller may only turn it on.
  const draft = other && target.id !== a?.liveVersionId;
  const inherited = !other && readContinuation(r.trigger)?.signAllWrites === true;
  const signAllWrites = draft || inherited || input.signAllWrites === true;
  const continuation: RunContinuation = {
    of: r.id,
    reason: input.reason ?? (draft ? "draft" : "retry"),
    ...(input.by ? { by: input.by.slice(0, 200) } : {}),
    ...(signAllWrites ? { signAllWrites: true as const } : {}),
    ...(help && helpAt ? { help: { at: helpAt, words: help } } : {}),
  };
  const { trigger, payload } = triggerOf(r);
  // A test run's continuation keeps its Sandbox test person (as a replay does) and its mode: it
  // never writes (test runs never write).
  const testPeople = r.mode === "test" ? readTestPeople(r.trigger) : null;
  const params: RunParams = {
    runId: uuidv7(),
    tenantId: r.tenantId,
    agentId: r.agentId,
    agentVersionId: target.id,
    workflowSlug: r.workflowSlug,
    mode: r.mode,
    trigger: {
      ...trigger,
      [CONTINUATION_TRIGGER]: continuation,
    } as unknown as RunParams["trigger"],
    payload,
    retryOf: r.id,
    resumeFrom,
    ...(testPeople ? { testPeople } : {}),
  };
  await createRunRow(tx, params);
  await tx
    .update(run)
    .set({ retryOf: r.id, resumeFrom })
    .where(and(eq(run.id, params.runId), eq(run.tenantId, r.tenantId)));
  return { runId: params.runId, shortId: shortRunId(params.runId), resumeFrom, params };
}
