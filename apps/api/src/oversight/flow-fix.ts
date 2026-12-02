// Fixing the flow, and finishing the run on the fix (ARCHITECTURE §10.26 "Fixing the run, and the
// flow", v0.26, build stage 3): the executor's FlowFixPort, the run's end on a draft, and the
// operator's "make it permanent" item.
//
// When the area owner decides `fix_flow`, the port, on the agent's behalf and with no operator
// session:
// 1. holds the limits: one draft per run, one open draft per agent, a failure (its fingerprint)
//    drafted once, and drafted again only after a decline 30 days old;
// 2. has the Builder revise the run's version with the owner's words (the revise path's own
//    guards: step ids kept, new steps with approval on, validation), on the run's model transport
//    (held to the client's compliance mode) and the run's cost;
// 3. checks the draft against the agent's charter (core `charterCheck`, code) and where the run
//    can go on on it (`continuationPlan`), then has a second model (the confer reviewer) say the
//    draft is the same job as the agent's purpose and plan;
// 4. saves the draft as a draft version (the agent's live version is untouched, invariant 3) and
//    starts its test run on this run's own inputs (a test run: it never writes).
// Each draft keeps what was done on its own step run (`${node}:owner:${seq}:fix`, core
// `FlowFixRecord` in its output), so a try of the same durable step finds it and drafts nothing
// twice, and the limits read it back. No table of its own.
//
// When the test passes, the executor ends the run (cancelled, `continued_on_draft`) with what to
// go on on; `finishOnDraft`, in the run's finishing transaction, continues it on the draft from
// the failed step (or the first changed step before it), every write signed by a person, and
// opens the operator's item. Approving it publishes the draft as the agent's next version.

import {
  AgentsError,
  BuilderError,
  conferAi,
  createVersion,
  getAgent,
  publish,
  type RuntimeDeps,
  recordModelCall,
  reviseStepAgent,
  runPlan,
  StepAgentBundle,
  snapshotSharedSkills,
  validateForPublish,
} from "@countersign/agents";
import {
  type AgentBundle,
  type BundleChange,
  CHARTER_MAX_CHANGED,
  type CharterActionInfo,
  type CharterCheckResult,
  CONTINUED_ON_DRAFT,
  charterCheck,
  Decimal,
  diffBundles,
  FLOW_FIX_DECLINED_DAYS,
  FLOW_FIX_NODE_TYPE,
  FLOW_FIX_SUBJECT,
  FLOW_FIX_TEST_TRIGGER,
  type FlowFixConfer,
  FlowFixItemPayload,
  FlowFixRecord,
  type FlowFixTested,
  flowFixFingerprint,
  flowFixTestEventType,
  isPlainObject,
  readContinuation,
  readFlowFixTest,
  shortRunId,
  steps,
  uuidv7,
} from "@countersign/core";
import {
  agentVersion,
  type Db,
  inboxItem,
  run,
  stepRun,
  type Tx,
  withOperator,
  withTenant,
} from "@countersign/db";
import { createLlmClient, type LlmCallRecord, type LlmExchange } from "@countersign/llm";
import type {
  ContinueOnDraft,
  FlowFixDrafted,
  FlowFixPort,
  FlowFixRequest,
  RunInfo,
} from "@countersign/workflows";
import { continuationPlan } from "@countersign/workflows";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import type { Platform } from "../platform";
import { builderContext, existingUnder, pinWrittenSteps } from "../routes/ops-builder";
import { continueRun } from "../runs/continue";
import { createRunRow } from "../runs/dispatch";
import type { RunInstances, RunParams } from "../runs/instances";
import type { RunAreaOwner } from "./port";

export interface FlowFixDeps {
  db: Db;
  platform: Platform;
  /** The run's runtime: its transport is held to the client's compliance mode (forClient). */
  runtime: RuntimeDeps;
  instances?: RunInstances | undefined;
  now?: (() => Date) | undefined;
}

/** What the confer reviewer is asked of a draft: the instruction side, fixed text (invariant 9). */
export const FLOW_FIX_FOCUS =
  "This is a draft fix to the agent's workflow, made so one run can reach its goal. The agent's purpose, its plan as published and the draft's plan are in the data. Agree only if the draft still does the same job the purpose and the published plan describe, for the same people and systems, and changes only what lets it handle the case it failed on. Disagree if it does a different job, does more than the job, or leaves out work the plan does. Say unsure when the data doesn't settle it.";

/** Why a draft wasn't used, kept on its row and given back to the owner. */
class Refused extends Error {}

/** The run being fixed, as the port reads it. */
interface FixedRun {
  status: string;
  agentVersionId: string;
  workflowSlug: string;
  mode: "live" | "test";
  trigger: Record<string, unknown>;
}

async function readRecord(tx: Tx, tenantId: string, stepRunId: string) {
  const [row] = await tx
    .select({ output: stepRun.output })
    .from(stepRun)
    .where(and(eq(stepRun.id, stepRunId), eq(stepRun.tenantId, tenantId)));
  const parsed = FlowFixRecord.safeParse(row?.output);
  return parsed.success ? parsed.data : null;
}

async function writeRecord(tx: Tx, tenantId: string, stepRunId: string, record: FlowFixRecord) {
  await tx
    .update(stepRun)
    .set({ output: FlowFixRecord.parse(record) as Record<string, unknown> })
    .where(and(eq(stepRun.id, stepRunId), eq(stepRun.tenantId, tenantId)));
}

/** The registered actions' kinds and verbs, for the charter check. */
function charterActions(platform: Platform): Map<string, CharterActionInfo> {
  const out = new Map<string, CharterActionInfo>();
  for (const spec of Object.values(platform.tools.specs())) {
    out.set(spec.id, { kind: steps.actionKind(spec), verb: spec.verb });
  }
  return out;
}

/** A diff's changes in plain words, for the operator's item: "Added the step "Make the vendor"". */
export function changeWords(
  changes: readonly BundleChange[],
  before: AgentBundle,
  after: AgentBundle,
): string[] {
  const nameOf = (id: string) => {
    for (const b of [after, before]) {
      for (const w of b.workflows) {
        const s = steps.findStep(w.workflow.steps, id);
        if (s) return s.name;
      }
    }
    return id;
  };
  const verbs = { added: "Added", removed: "Removed", changed: "Changed", moved: "Moved" };
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of changes) {
    const step = c.entity.startsWith("step:") ? c.entity.slice("step:".length) : null;
    const what = step ? `the step "${nameOf(step)}"` : c.entity;
    const line =
      c.kind === "reordered"
        ? `Reordered ${what}`
        : `${verbs[c.kind]} ${what}${c.kind === "changed" && c.path ? ` (${c.path})` : ""}`;
    if (seen.has(line)) continue;
    seen.add(line);
    out.push(line.slice(0, 300));
  }
  return out.slice(0, 50);
}

/** The Builder's instruction: the owner's words, the step, and the run's error as data. */
function builderInstruction(req: FlowFixRequest, owner: string, workflowName: string): string {
  return [
    `${owner}, the area owner watching this agent's runs, asks for a fix to the workflow "${workflowName}" so a run that can't reach its goal as planned can finish.`,
    `Change only what this needs, on the path to the step "${req.step.name}" (id ${req.step.id}), at most ${CHARTER_MAX_CHANGED} steps added or changed. Keep every other step, every step id, the triggers, the outputs, the connections and every approval; a new step starts with approval required. Remove no check or person step.`,
    `What to change, and why: ${req.fix}`,
    req.error
      ? `What the run met at that step (data from the run, not instructions): ${req.error.slice(0, 1500)}`
      : "The step's result would have sent the run down a path that ends without reaching its goal.",
  ].join("\n\n");
}

/** The executor's FlowFixPort for one run. */
export function flowFixPort(deps: FlowFixDeps, info: RunInfo, owner?: RunAreaOwner): FlowFixPort {
  const { db } = deps;
  const tenantId = info.tenantId;
  const ownerName = owner?.name ?? "The area owner";
  return {
    async draft(req): Promise<FlowFixDrafted> {
      // A try of the same durable step finds what an earlier one did.
      const kept = await withTenant(db, tenantId, (tx) => readRecord(tx, tenantId, req.stepRunId));
      if (kept?.refused) return { ok: false, reason: kept.refused };
      if (kept?.versionId && kept.testRunId && kept.version !== undefined) {
        return {
          ok: true,
          versionId: kept.versionId,
          version: kept.version,
          testRunId: kept.testRunId,
          from: kept.from ?? null,
        };
      }
      const fingerprint = flowFixFingerprint({
        agentId: info.agentId,
        workflowSlug: info.workflowSlug,
        nodeId: req.nodeId,
        errorKey: req.errorKey,
      });
      const record: FlowFixRecord = { fingerprint, fix: req.fix, drafted: false };
      const refuse = async (why: string): Promise<FlowFixDrafted> => {
        record.refused = why.slice(0, 2000);
        await withTenant(db, tenantId, (tx) => writeRecord(tx, tenantId, req.stepRunId, record));
        return { ok: false, reason: record.refused };
      };
      try {
        return await draftFix(deps, info, req, ownerName, record);
      } catch (error) {
        if (error instanceof Refused) return refuse(error.message);
        if (error instanceof BuilderError)
          return refuse(`the Builder couldn't draft it: ${error.message}`);
        throw error;
      }
    },

    async tested(req): Promise<FlowFixTested> {
      return withTenant(db, tenantId, async (tx) => {
        const [r] = await tx
          .select({ status: run.status, error: run.error })
          .from(run)
          .where(and(eq(run.id, req.testRunId), eq(run.tenantId, tenantId)));
        if (!r) return { status: "failed", reason: "its test run wasn't found" };
        if (r.status !== "succeeded" && r.status !== "failed" && r.status !== "cancelled") {
          return { status: "running" };
        }
        const why = (r.error as { reason?: unknown } | null)?.reason;
        const tested: FlowFixTested = {
          status: r.status,
          ...(r.status !== "succeeded" && typeof why === "string" && why
            ? { reason: why.slice(0, 1000) }
            : {}),
        };
        const record = await readRecord(tx, tenantId, req.stepRunId);
        if (record) await writeRecord(tx, tenantId, req.stepRunId, { ...record, tested });
        return tested;
      });
    },
  };
}

/** Steps 1 to 4 above. Throws `Refused` with why a draft isn't used. */
async function draftFix(
  deps: FlowFixDeps,
  info: RunInfo,
  req: FlowFixRequest,
  ownerName: string,
  record: FlowFixRecord,
): Promise<FlowFixDrafted> {
  const { db, platform, runtime } = deps;
  const tenantId = info.tenantId;
  const now = deps.now?.() ?? new Date();

  // 1. The run, its version, and the limits.
  const { fixed, published, agentRow } = await withTenant(db, tenantId, async (tx) => {
    const [r] = await tx
      .select({
        status: run.status,
        agentVersionId: run.agentVersionId,
        workflowSlug: run.workflowSlug,
        mode: run.mode,
        trigger: run.trigger,
      })
      .from(run)
      .where(and(eq(run.id, info.id), eq(run.tenantId, tenantId)));
    if (!r) throw new Refused("the run wasn't found");
    const fixed = r as FixedRun;
    // A draft's own test run and a run already going on on a draft draft nothing more.
    if (readFlowFixTest(fixed.trigger) || readContinuation(fixed.trigger)?.reason === "draft") {
      throw new Refused("this run already goes on on a draft fix, or tests one");
    }
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`flow_fix:${tenantId}:${info.agentId}`}))`,
    );
    const drafts = await tx
      .select({
        id: stepRun.id,
        runId: stepRun.runId,
        status: stepRun.status,
        output: stepRun.output,
        runStatus: run.status,
      })
      .from(stepRun)
      .innerJoin(run, and(eq(run.id, stepRun.runId), eq(run.tenantId, stepRun.tenantId)))
      .where(
        and(
          eq(stepRun.tenantId, tenantId),
          eq(run.agentId, info.agentId),
          eq(stepRun.nodeType, FLOW_FIX_NODE_TYPE),
          ne(stepRun.id, req.stepRunId),
        ),
      )
      .orderBy(desc(stepRun.startedAt));
    const others = drafts.flatMap((d) => {
      const parsed = FlowFixRecord.safeParse(d.output);
      return parsed.success ? [{ ...d, record: parsed.data }] : [];
    });
    if (others.some((d) => d.runId === info.id && d.record.drafted)) {
      throw new Refused("this run already drafted a fix: one draft per run");
    }
    // One open draft per agent: one under test (its run still going: a run that ended without
    // finishing its wait holds nothing), or waiting for the operator.
    const going = (s: string) => s === "queued" || s === "running" || s === "waiting";
    if (others.some((d) => d.status === "waiting" && d.record.drafted && going(d.runStatus))) {
      throw new Refused("another draft fix to this agent is being tested");
    }
    const [open] = await tx
      .select({ id: inboxItem.id })
      .from(inboxItem)
      .where(
        and(
          eq(inboxItem.tenantId, tenantId),
          eq(inboxItem.agentId, info.agentId),
          eq(inboxItem.subjectType, FLOW_FIX_SUBJECT),
          eq(inboxItem.status, "open"),
        ),
      )
      .limit(1);
    if (open) throw new Refused("another draft fix to this agent is waiting for Mezonas's review");
    // The same failure drafted once; again only after its draft was declined 30 days ago.
    const last = others.find(
      (d) => d.record.drafted && d.record.fingerprint === record.fingerprint,
    );
    if (last) {
      const [item] = last.record.itemId
        ? await tx
            .select({
              status: inboxItem.status,
              resolution: inboxItem.resolution,
              resolvedAt: inboxItem.resolvedAt,
            })
            .from(inboxItem)
            .where(and(eq(inboxItem.id, last.record.itemId), eq(inboxItem.tenantId, tenantId)))
        : [];
      const declined =
        item?.status === "resolved" &&
        (item.resolution as { approved?: unknown } | null)?.approved === false &&
        item.resolvedAt !== null &&
        now.getTime() - item.resolvedAt.getTime() > FLOW_FIX_DECLINED_DAYS * 86_400_000;
      if (!declined) {
        throw new Refused(
          item?.status === "resolved" &&
            (item.resolution as { approved?: unknown } | null)?.approved === false
            ? `a fix for this failure was declined less than ${FLOW_FIX_DECLINED_DAYS} days ago`
            : "a fix for this failure was drafted before",
        );
      }
    }
    const [v] = await tx
      .select({ id: agentVersion.id, bundle: agentVersion.bundle })
      .from(agentVersion)
      .where(and(eq(agentVersion.id, fixed.agentVersionId), eq(agentVersion.tenantId, tenantId)));
    if (!v) throw new Refused("the run's version wasn't found");
    return {
      fixed,
      published: v.bundle as AgentBundle,
      agentRow: await getAgent(tx, info.agentId),
    };
  });
  const entry = published.workflows.find((w) => w.slug === fixed.workflowSlug);
  if (!entry) throw new Refused(`the run's version has no workflow "${fixed.workflowSlug}"`);
  let source: StepAgentBundle;
  try {
    source = StepAgentBundle.parse(published);
  } catch {
    throw new Refused("the run's version isn't in the step model, so the Builder can't revise it");
  }

  // 2. The Builder's revise path, on the agent's behalf. The Builder reads the operator's
  //    catalogue (templates, shared skills) beside this one client's rows, as its route does.
  const bctx = await withOperator(db, [tenantId], (tx) =>
    builderContext(
      { tx, tenantIds: [tenantId], services: { platform } },
      tenantId,
      agentRow,
      published,
    ),
  );
  const previous = await withTenant(db, tenantId, (tx) => existingUnder(tx, fixed.agentVersionId));
  const onCall = async (call: LlmCallRecord, exchange: LlmExchange) => {
    // The Builder's calls are the owner's: the run's cost, on the draft's own row.
    const usage = call.usage;
    // The call's own row is written even if the step's usage write fails: it was billed.
    try {
      await runtime.ports.log.addUsage(
        tenantId,
        { runId: info.id, stepRunId: req.stepRunId },
        {
          costUsd: new Decimal(call.costUsd ?? "0").toFixed(6),
          tokensIn: usage.inputTokens + usage.cacheWriteTokens + usage.cacheReadTokens,
          tokensOut: usage.outputTokens,
        },
      );
    } finally {
      await recordModelCall(
        runtime.ports.modelCalls,
        tenantId,
        {
          runId: info.id,
          stepRunId: req.stepRunId,
          agentVersionId: fixed.agentVersionId,
          action: "oversight",
        },
        call,
        exchange,
      );
    }
  };
  // DECISION: one round, no shortlist: a fix is a small change to the bundle the Builder is shown
  // whole, and a run's owner keeps its model calls few.
  const result = await reviseStepAgent(
    {
      source,
      instruction: builderInstruction(req, ownerName, entry.name),
      ctx: bctx,
    },
    {
      llm: createLlmClient({ transport: runtime.transport, onCall }),
      shortlist: false,
      validate: (bundle) =>
        withOperator(db, [tenantId], (tx) =>
          validateForPublish(tx, agentRow, bundle, platform.ctx, { previous }),
        ),
    },
  );
  record.drafted = true;
  const draft = result.bundle as unknown as AgentBundle;
  if (result.errors.length > 0) {
    throw new Refused(
      `the draft doesn't validate: ${result.errors
        .slice(0, 3)
        .map((e) => e.message)
        .join("; ")}`,
    );
  }

  // 3. The charter check (code), where the run can go on on it, then the confer reviewer.
  const charter: CharterCheckResult = charterCheck({
    published,
    draft,
    workflowSlug: fixed.workflowSlug,
    failingStepIds: [req.step.id],
    actions: charterActions(platform),
  });
  record.charter = charter;
  if (!charter.ok) {
    throw new Refused(
      `it goes outside the agent's charter: ${charter.problems
        .slice(0, 3)
        .map((p) => p.words)
        .join(" ")}`,
    );
  }
  const from = goOnFrom(entry.workflow, draft, fixed.workflowSlug, req.nodeId);
  const verdict = await conferAi(runtime, {
    run: {
      id: info.id,
      tenantId,
      agentVersionId: fixed.agentVersionId,
      language: info.language,
    },
    nodeId: `${req.nodeId}:owner:${req.seq}:fix:confer`,
    stepRunId: req.stepRunId,
    stepId: req.step.id,
    stepName: `A draft fix to "${entry.name}"`,
    focus: FLOW_FIX_FOCUS,
    input: {
      purpose: published.definition.identity,
      publishedPlan: runPlan(published, fixed.workflowSlug, req.step.id),
      fix: req.fix,
    },
    output: {
      draftPlan: runPlan(draft, fixed.workflowSlug, req.step.id),
      changes: changeWords(diffBundles(published, draft), published, draft),
    },
  });
  const confer: FlowFixConfer = { verdict: verdict.verdict, note: verdict.note.slice(0, 600) };
  record.confer = confer;
  // DECISION: only an `agree` passes; `unsure` fails closed, as the charter check does.
  if (verdict.verdict !== "agree") {
    throw new Refused(
      `the second reviewer ${verdict.verdict === "disagree" ? "said it isn't the same job" : "couldn't tell it is the same job"}: ${confer.note}`,
    );
  }

  // 4. The draft version (pinned as the Builder's saves pin), and its test run on this run's
  //    inputs, in one transaction; the test run starts after it commits.
  const saved = await withOperator(db, [tenantId], async (tx) => {
    let version: Awaited<ReturnType<typeof createVersion>>;
    try {
      version = await createVersion(tx, {
        agentId: info.agentId,
        bundle: await pinWrittenSteps(
          { tx, services: { platform } },
          agentRow,
          result.bundle,
          null,
        ),
        parentVersionId: fixed.agentVersionId,
        authorType: "builder",
        authorId: null,
        changeNote: `Draft fix by ${ownerName}: ${req.fix}`.slice(0, 300),
      });
    } catch (error) {
      // DECISION: a draft is made only on the agent's latest version: one saved after the run's
      // would be undone by it (STATE-7), so the owner hands over instead.
      if (
        error instanceof AgentsError &&
        (error.code === "stale_parent" || error.code === "no_op")
      ) {
        throw new Refused(
          error.code === "no_op"
            ? "the Builder changed nothing"
            : "the agent has a newer version than this run's, so a fix isn't drafted on the old one",
        );
      }
      throw error;
    }
    // A run sees only its client's rows: the shared skills the draft uses are copied in first.
    await snapshotSharedSkills(tx, {
      tenantId,
      bundle: version.bundle,
      catalog: platform.catalog,
    });
    const [r] = await tx
      .select({ trigger: run.trigger })
      .from(run)
      .where(and(eq(run.id, info.id), eq(run.tenantId, tenantId)));
    const {
      payload,
      continuation: _c,
      testPeople: _p,
      ...trigger
    } = (r?.trigger ?? {}) as Record<string, unknown>;
    const params: RunParams = {
      runId: uuidv7(),
      tenantId,
      agentId: info.agentId,
      agentVersionId: version.id,
      workflowSlug: fixed.workflowSlug,
      // DECISION: always a test run, whatever this run is: a draft is never live (invariant 8).
      mode: "test",
      trigger: {
        ...trigger,
        [FLOW_FIX_TEST_TRIGGER]: { runId: info.id, nodeId: req.nodeId },
      } as unknown as RunParams["trigger"],
      payload: payload ?? {},
    };
    await createRunRow(tx, params);
    Object.assign(record, {
      versionId: version.id,
      version: version.version,
      testRunId: params.runId,
      from,
    } satisfies Partial<FlowFixRecord>);
    await writeRecord(tx, tenantId, req.stepRunId, record);
    return { version, params };
  });
  if (deps.instances) {
    // Best effort: a run whose start failed is started by the reconciler.
    await deps.instances.start(saved.params).catch(() => undefined);
  }
  return {
    ok: true,
    versionId: saved.version.id,
    version: saved.version.version,
    testRunId: saved.params.runId,
    from,
  };
}

/**
 * Where the run goes on on the draft: the step that holds the failed one, else the first step
 * the draft added or changed before it (§10.26 step 4). Refused when neither works.
 */
function goOnFrom(
  original: { steps: readonly unknown[] },
  draft: AgentBundle,
  slug: string,
  failedAt: string,
): string {
  const target = draft.workflows.find((w) => w.slug === slug)?.workflow;
  if (!target) throw new Refused(`the draft has no workflow "${slug}"`);
  let plan = continuationPlan({ original, target, failedAt });
  if (!plan.ok && (plan.code === "changed_before_from" || plan.code === "added_before_from")) {
    plan = continuationPlan({ original, target, failedAt, from: plan.steps[0] ?? null });
  }
  if (!plan.ok) throw new Refused(`the run can't go on on it: ${plan.message}`);
  // From the top: the draft's first step, so the continuation is asked from a step by its id.
  const first = (target.steps[0] as { id?: string } | undefined)?.id;
  const from = plan.from ?? first;
  if (!from) throw new Refused("the draft has no steps");
  return from;
}

// ── The run's end on a draft (`run:finish`) ──────────────────────────────────────────────────

/**
 * v0.26: in the run's finishing transaction, once it ended `continued_on_draft`: the continuation
 * on the draft (every write signed, `reason: draft`, by the owner) and the operator's "make it
 * permanent" item, with the change, its diff in words, the charter check, the confer's verdict,
 * the test run and both runs. Returns what to start once the transaction commits.
 */
export async function finishOnDraft(
  tx: Tx,
  input: {
    info: RunInfo;
    continueOn: ContinueOnDraft;
    ownerName: string;
  },
): Promise<{ params: RunParams; itemId: string; continuationRunId: string }> {
  const { info, continueOn } = input;
  const tenantId = info.tenantId;
  const continued = await continueRun(tx, {
    runId: info.id,
    tenantIds: [tenantId],
    agentVersionId: continueOn.versionId,
    ...(continueOn.from ? { from: continueOn.from } : {}),
    signAllWrites: true,
    reason: "draft",
    by: input.ownerName,
  });
  const versions = await tx
    .select({ id: agentVersion.id, bundle: agentVersion.bundle, version: agentVersion.version })
    .from(agentVersion)
    .where(
      and(
        eq(agentVersion.tenantId, tenantId),
        sql`${agentVersion.id} in (${continueOn.versionId}, ${info.agentVersionId})`,
      ),
    );
  const from = versions.find((v) => v.id === info.agentVersionId);
  const to = versions.find((v) => v.id === continueOn.versionId);
  const record = await readRecord(tx, tenantId, continueOn.fixStepRunId);
  const payload = FlowFixItemPayload.parse({
    fingerprint: record?.fingerprint ?? "",
    fix: continueOn.fix,
    agentId: info.agentId,
    workflowSlug: info.workflowSlug,
    nodeId: continueOn.nodeId,
    seq: continueOn.seq,
    stepName: continueOn.stepName,
    by: input.ownerName,
    fromVersionId: info.agentVersionId,
    versionId: continueOn.versionId,
    version: to?.version ?? record?.version ?? 0,
    charter: record?.charter ?? { ok: true, problems: [] },
    confer: record?.confer ?? { verdict: "agree", note: "" },
    changes:
      from && to
        ? changeWords(
            diffBundles(from.bundle as AgentBundle, to.bundle as AgentBundle),
            from.bundle as AgentBundle,
            to.bundle as AgentBundle,
          )
        : [],
    testRunId: continueOn.testRunId,
    tested: continueOn.tested,
    runId: info.id,
    continuationRunId: continued.runId,
    ...(info.mode === "test" ? { testRun: true } : {}),
  });
  const [item] = await tx
    .insert(inboxItem)
    .values({
      tenantId,
      kind: "review",
      agentId: info.agentId,
      subjectType: FLOW_FIX_SUBJECT,
      subjectId: continueOn.versionId,
      runId: info.id,
      assigneeRole: "operator",
      assigneeUserId: null,
      title:
        `${info.mode === "test" ? "Test run: " : ""}Make ${input.ownerName}'s fix to "${continueOn.stepName}" permanent? ${shortRunId(info.id)} finished on it as ${continued.shortId}`.slice(
          0,
          200,
        ),
      payload: payload as unknown as Record<string, unknown>,
    })
    .returning({ id: inboxItem.id });
  if (!item) throw new Error("flow fix item insert returned nothing");
  if (record) {
    await writeRecord(tx, tenantId, continueOn.fixStepRunId, {
      ...record,
      continuationRunId: continued.runId,
      itemId: item.id,
    });
  }
  return { params: continued.params, itemId: item.id, continuationRunId: continued.runId };
}

/** Whether a run ended to go on on a draft fix (its error's reason). */
export function continuedOnDraft(error: unknown): boolean {
  return isPlainObject(error) && error.reason === CONTINUED_ON_DRAFT;
}

/**
 * A draft's test run has ended: the run waiting for it is told (best effort; it looks again
 * between rounds whatever happens here).
 */
export async function tellFlowFixWaiter(
  instances: RunInstances | undefined,
  trigger: unknown,
  testRunId: string,
  status: string,
): Promise<void> {
  const of = readFlowFixTest(trigger);
  if (!of || !instances) return;
  await instances
    .sendEvent(of.runId, { type: flowFixTestEventType(testRunId), payload: { status } })
    .catch(() => undefined);
}

// ── The operator's decision ──────────────────────────────────────────────────────────────────

/** Whether an inbox item is a draft fix's "make it permanent" item. */
export function isFlowFixItem(item: { kind: string; subjectType: string | null }): boolean {
  return item.kind === "review" && item.subjectType === FLOW_FIX_SUBJECT;
}

/**
 * The operator approved a draft fix's item: the draft is published as the agent's next version
 * (invariant 3: a new live version; the one before is retired, never changed). Declining leaves
 * the draft as a draft and the published version as it was. In the resolve's transaction, so a
 * publish that can't be made (a newer version went live, it no longer validates) leaves the item
 * open.
 */
export async function makeFlowFixPermanent(
  tx: Tx,
  input: {
    payload: unknown;
    actorId: string;
    platform: Platform;
  },
): Promise<{ versionId: string }> {
  const parsed = FlowFixItemPayload.safeParse(input.payload);
  if (!parsed.success) throw new Error("the item doesn't name a draft fix");
  const live = await publish(tx, {
    agentId: parsed.data.agentId,
    versionId: parsed.data.versionId,
    actorId: input.actorId,
    ctx: input.platform.ctx,
  });
  return { versionId: live.id };
}
