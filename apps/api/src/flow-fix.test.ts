// ARCHITECTURE §10.26 (v0.26, "Fixing the run, and the flow", build stage 3) against a real
// database as cs_worker. A live run's write fails, the area owner retries it, then drafts a fix to
// the flow: the Builder revises the run's version (FakeModel), code checks the draft against the
// agent's charter, the confer reviewer agrees, and the draft is saved as a draft version and
// test-run on the run's inputs (never writing). Its test run tells the run it ended; the run ends
// (`continued_on_draft`) and goes on on the draft from the failed step, every write signed by a
// person; the operator's item makes the draft the agent's version. The limits: one draft per run,
// one open draft per agent, a failure drafted once, a declined one not again for 30 days. A draft
// outside the charter, or one the second reviewer doesn't agree with, is never saved.

import { TESTKIT_UPDATE_TOOL } from "@countersign/connectors";
import {
  AgentBundle,
  type AgentBundleInput,
  FLOW_FIX_SUBJECT,
  FlowFixItemPayload,
  FlowFixRecord,
  readContinuation,
  readFlowFixTest,
} from "@countersign/core";
import { agent, agentVersion, externalAction, inboxItem, run, stepRun } from "@countersign/db";
import { FakeModel, type LlmRequest } from "@countersign/llm";
import type { FlowFixRequest } from "@countersign/workflows";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  type ApiHarness,
  admin,
  createApiHarness,
  ended,
  FakeWorkflowStep,
  OPERATOR,
} from "./api.test-helper";
import { flowFixPort } from "./oversight/flow-fix";
import { executeRun, runtimeFor } from "./runs/execute";
import type { RunParams } from "./runs/instances";
import { cloudflareStepRunner } from "./runs/step-runner";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

/** One write from the trigger's input, with failures reviewed by the owner. */
function bundle(): AgentBundle {
  return AgentBundle.parse({
    schemaVersion: 1,
    definition: {
      schemaVersion: 2,
      identity: { name: "Records clerk", role: "keeps records", mission: "keep records right" },
      kind: "functional",
      model: { id: "claude-opus-5-5", maxTokens: 1024 },
      instructions: "Change records only when asked.",
      skills: [],
      extraTools: [TESTKIT_UPDATE_TOOL],
      permissions: { mode: "suggest_only" },
      memory: { enabled: false },
      oversight: { review: "failures" },
    },
    workflows: [
      {
        slug: "fix-record",
        name: "Fix a record",
        workflow: {
          schemaVersion: 5,
          triggers: [
            {
              id: "trg-manual",
              on: {
                type: "manual",
                input: {
                  type: "object",
                  properties: { id: { type: "string" }, amount: { type: "string" } },
                },
              },
            },
          ],
          outputs: [{ id: "out-done", name: "Done", kind: "nothing" }],
          steps: [
            {
              id: "update",
              name: "Update the record",
              checks: { approval: { required: "required" } },
              kind: "do",
              doneBy: "rules",
              uses: { type: "action", action: TESTKIT_UPDATE_TOOL },
              input: { id: "{{trigger.id}}", amount: "{{trigger.amount}}" },
            },
            { id: "end", kind: "end", name: "Done", outputs: ["out-done"] },
          ],
        },
      },
    ],
  } satisfies AgentBundleInput);
}

type Step = Record<string, unknown> & { id: string };

/** The Builder's answer: the bundle it was shown, changed by `edit`. */
function revision(
  edit: (b: { workflows: { workflow: { steps: Step[]; triggers: Step[] } }[] }) => void,
) {
  return (req: LlmRequest) => {
    const content = req.messages[0]?.content as string;
    const start = content.indexOf("<current_bundle>") + "<current_bundle>".length;
    const shown = JSON.parse(content.slice(start, content.indexOf("</current_bundle>")));
    edit(shown);
    return {
      toolUse: {
        name: "submit_revision",
        input: {
          summary: "Reads the amount as the record keeps it.",
          gaps: [],
          changeNote: "Amount fixed",
          bundle: shown,
        },
      },
    };
  };
}

/** The fix: the update writes the amount the record needs, whatever the trigger's spelling. */
const fixAmount = revision((b) => {
  const step = b.workflows[0]?.workflow.steps.find((s) => s.id === "update");
  if (step) step.input = { id: "{{trigger.id}}", amount: "12.00" };
});

const finish = (input: Record<string, unknown>) => ({ toolUse: { name: "finish", input } });
const RETRY = finish({ action: "retry", after: "1 second", note: "Maybe passing.", sources: [] });
const FIX = finish({
  action: "fix_flow",
  fix: "Write the amount as 12.00: the trigger spells it with a comma, which the record refuses.",
  note: "The trigger's amount uses a comma; no retry changes that.",
  sources: [],
});
const AGREE = finish({ verdict: "agree", note: "Still fixes records the same way." });

const h = await createApiHarness();
afterAll(() => h?.close());

describe.skipIf(!h)("a draft fix to the flow, and the run finished on it", () => {
  const H = h as ApiHarness;
  let agentId = "";
  let liveId = "";
  const deps = (transport: FakeModel) => ({
    db: H.db,
    platform: H.platform,
    transport,
    instances: H.instances,
  });

  /** Approves, as the client admin, each item a run waits on. */
  const approving = (seen: string[]) => async (_name: string, type: string) => {
    const items = await H.t.db.select().from(inboxItem).where(eq(inboxItem.status, "open"));
    const item = items.find((i) => `inbox-${i.id.replace(/-/g, "")}` === type);
    if (!item) throw new Error(`no open item for ${type}`);
    seen.push(item.kind);
    const res = await H.call(admin("a"), "POST", `/api/inbox/${item.id}/resolve`, {
      decision: "approve",
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    return H.instances.events.find((e) => e.event.type === type)?.event.payload;
  };

  const start = async (input: Record<string, unknown>): Promise<RunParams> => {
    const res = await H.call(OPERATOR, "POST", `/api/ops/agents/${agentId}/run`, {
      workflow: "fix-record",
      input,
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    return H.instances.started.get(j(res.json).runId) as RunParams;
  };

  /** A flow-fix row on a run, as the executor's durable step makes it. */
  const fixRow = async (runId: string, seq = 1) => {
    const [row] = await H.t.db
      .insert(stepRun)
      .values({
        tenantId: H.A.tenantId,
        runId,
        nodeId: `update:owner:${seq}:fix`,
        nodeType: "flow_fix",
        agentVersionId: liveId,
        status: "running",
        startedAt: new Date(),
      })
      .returning({ id: stepRun.id });
    return row?.id as string;
  };

  /** The port's request for a run's failed update, with its own error key. */
  const request = (p: RunParams, stepRunId: string, errorKey: string): FlowFixRequest => ({
    run: {
      id: p.runId,
      tenantId: p.tenantId,
      agentId: p.agentId,
      agentVersionId: p.agentVersionId,
      workflowSlug: p.workflowSlug,
      mode: p.mode,
    },
    step: { id: "update", kind: "write", name: "Update the record" } as FlowFixRequest["step"],
    nodeId: "update",
    seq: 1,
    stepRunId,
    cause: "failed",
    error: "amount is not a decimal",
    errorKey,
    fix: "Write the amount as 12.00.",
    note: "The amount uses a comma.",
    sources: [],
  });

  const port = (p: RunParams, model: FakeModel) =>
    flowFixPort(
      {
        db: H.db,
        platform: H.platform,
        runtime: runtimeFor(deps(model)),
        instances: H.instances,
      },
      {
        id: p.runId,
        tenantId: p.tenantId,
        agentId: p.agentId,
        agentVersionId: p.agentVersionId,
        workflowSlug: p.workflowSlug,
        mode: p.mode,
      },
    );

  const record = async (stepRunId: string) => {
    const [row] = await H.t.db.select().from(stepRun).where(eq(stepRun.id, stepRunId));
    return FlowFixRecord.parse(row?.output);
  };

  const versions = async () =>
    H.t.db.select().from(agentVersion).where(eq(agentVersion.agentId, agentId));

  beforeAll(async () => {
    // Migration 0103 (on main, #721) lets `oversight_decision` keep `correct` and `change`, which
    // a draft fix is kept as; this branch's migrations end before it, so the test applies its
    // constraint (the same statements: only widening).
    await H.t.db.execute(
      sql`alter table oversight_decision drop constraint oversight_decision_action_check`,
    );
    await H.t.db.execute(
      sql`alter table oversight_decision add constraint oversight_decision_action_check check (action in ('continue', 'retry', 'retry_with', 'ask', 'stop', 'choose', 'unsure', 'done', 'again', 'correct', 'change'))`,
    );
    await H.call(admin("a"), "POST", "/api/connections/testkit/authorize");
    ({ agentId, versionId: liveId } = await install("fixing-clerk"));
  });

  /** A template forked into client A, bound to its testkit connection, live and active. */
  async function install(slug: string): Promise<{ agentId: string; versionId: string }> {
    const tpl = await H.call(OPERATOR, "POST", "/api/ops/templates", { slug, bundle: bundle() });
    expect(tpl.status, JSON.stringify(tpl.json)).toBe(200);
    const tid = j(tpl.json).agent.id;
    await H.call(
      OPERATOR,
      "POST",
      `/api/ops/agents/${tid}/versions/${j(tpl.json).version.id}/publish`,
    );
    const fork = await H.call(OPERATOR, "POST", `/api/ops/templates/${tid}/fork`, {
      clientId: H.A.tenantId,
      serviceName: slug,
    });
    const id = j(fork.json).agent.id as string;
    const vid = j(fork.json).version.id as string;
    await H.call(OPERATOR, "PATCH", `/api/ops/agents/${id}/operation`, {
      bindings: { testkit: H.A.connectionId },
    });
    const pub = await H.call(OPERATOR, "POST", `/api/ops/agents/${id}/versions/${vid}/publish`);
    expect(pub.status, JSON.stringify(pub.json)).toBe(200);
    await H.t.db.update(agent).set({ runStatus: "active" }).where(eq(agent.id, id));
    return { agentId: id, versionId: vid };
  }

  /** The test run of a run's draft, run to its end as the engine would. */
  const runTest = async (runId: string) => {
    const testParams = [...H.instances.started.values()].find(
      (p) => readFlowFixTest(p.trigger)?.runId === runId,
    );
    if (!testParams) throw new Error("the draft's test run was not started");
    return executeRun(
      deps(new FakeModel()),
      testParams,
      cloudflareStepRunner(new FakeWorkflowStep()),
    );
  };

  let fixed: RunParams;
  let draftId = "";
  let itemId = "";

  it("drafts, checks and tests the fix, then goes on on the draft with every write signed", async () => {
    H.backend.seed(H.A.connectionId, [{ id: "r1", name: "Oak board", amount: "10.00" }]);
    fixed = await start({ id: "r1", amount: "12,00" });
    // The owner retries first (a failure's first review never drafts), then drafts the fix.
    const model = new FakeModel([RETRY, FIX, fixAmount, AGREE]);
    let tested: unknown = null;
    const step = new FakeWorkflowStep(async (_name, type) => {
      if (!type.startsWith("flowfix-")) throw new Error(`unexpected wait ${type}`);
      // The draft's test run: a test run of the draft version, on this run's inputs.
      const testParams = [...H.instances.started.values()].find(
        (p) => readFlowFixTest(p.trigger)?.runId === fixed.runId,
      );
      expect(testParams).toMatchObject({ mode: "test", payload: { id: "r1", amount: "12,00" } });
      const writes = H.backend.writes.length;
      expect(await runTest(fixed.runId)).toEqual(ended());
      // A test run never writes.
      expect(H.backend.writes.length).toBe(writes);
      // It told the run waiting for it that it ended.
      const told = H.instances.events.find((e) => e.event.type === type);
      expect(told?.runId).toBe(fixed.runId);
      tested = told?.event.payload;
      return tested;
    });
    const result = await executeRun(deps(model), fixed, cloudflareStepRunner(step));
    expect(result).toMatchObject({
      status: "cancelled",
      reason: "continued_on_draft",
      nodeId: "update",
    });
    expect(tested).toEqual({ status: "succeeded" });
    // The second review was offered the draft fix; the first wasn't.
    const enums = model.requests
      .filter((r) => r.tools?.some((t) => "name" in t && t.name === "finish"))
      .slice(0, 2)
      .map((r) => {
        const t = r.tools?.find((x) => "name" in x && x.name === "finish") as {
          input_schema: { properties: { action: { enum?: string[] } } };
        };
        return t.input_schema.properties.action.enum ?? [];
      });
    expect(enums[0]).not.toContain("fix_flow");
    expect(enums[1]).toContain("fix_flow");

    // The run ended to go on on the draft.
    const [ran] = await H.t.db.select().from(run).where(eq(run.id, fixed.runId));
    expect(ran).toMatchObject({
      status: "cancelled",
      error: { reason: "continued_on_draft", nodeId: "update" },
    });
    // The draft: a new draft version under the live one; the live version is untouched.
    const all = await versions();
    const draft = all.find((v) => v.parentVersionId === liveId && v.status === "draft");
    expect(draft).toMatchObject({ authorType: "builder", status: "draft" });
    expect(draft?.changeNote).toMatch(/^Draft fix by .+: Write the amount as 12\.00/);
    draftId = draft?.id as string;
    const [live] = await H.t.db.select().from(agent).where(eq(agent.id, agentId));
    expect(live?.liveVersionId).toBe(liveId);

    // What the draft did, kept on its own row.
    const [row] = await H.t.db
      .select()
      .from(stepRun)
      .where(and(eq(stepRun.runId, fixed.runId), eq(stepRun.nodeId, "update:owner:2:fix")));
    expect(row).toMatchObject({ nodeType: "flow_fix", status: "succeeded" });
    const kept = FlowFixRecord.parse(row?.output);
    expect(kept).toMatchObject({
      drafted: true,
      charter: { ok: true, problems: [] },
      confer: { verdict: "agree" },
      versionId: draftId,
      from: "update",
      tested: { status: "succeeded" },
    });

    // The continuation: on the draft, from the failed step, every write signed, by the owner.
    const [cont] = await H.t.db.select().from(run).where(eq(run.retryOf, fixed.runId));
    expect(cont).toMatchObject({ agentVersionId: draftId, resumeFrom: "update", mode: "live" });
    expect(readContinuation(cont?.trigger)).toMatchObject({
      of: fixed.runId,
      reason: "draft",
      signAllWrites: true,
    });
    expect(kept.continuationRunId).toBe(cont?.id);
    const contParams = H.instances.started.get(cont?.id as string);
    expect(contParams).toBeDefined();

    // The operator's item: the change, its diff, the checks, the test and both runs.
    const [item] = await H.t.db
      .select()
      .from(inboxItem)
      .where(and(eq(inboxItem.runId, fixed.runId), eq(inboxItem.subjectType, FLOW_FIX_SUBJECT)));
    expect(item).toMatchObject({ kind: "review", assigneeRole: "operator", status: "open" });
    itemId = item?.id as string;
    const payload = FlowFixItemPayload.parse(item?.payload);
    expect(payload).toMatchObject({
      versionId: draftId,
      fromVersionId: liveId,
      runId: fixed.runId,
      continuationRunId: cont?.id,
      testRunId: kept.testRunId,
      tested: { status: "succeeded" },
      charter: { ok: true },
      confer: { verdict: "agree" },
      stepName: "Update the record",
    });
    expect(payload.changes.join("\n")).toContain('the step "Update the record"');
    expect(readContinuation(cont?.trigger)?.by).toBe(payload.by);
    // The back office reads the decision back as the draft fix it was, with its words.
    const ops = await H.call(OPERATOR, "GET", `/api/ops/runs/${fixed.runId}`);
    expect(ops.status, JSON.stringify(ops.json)).toBe(200);
    expect(
      j(ops.json).oversight.map((d: { action: string; proposal: unknown }) => [
        d.action,
        d.proposal,
      ]),
    ).toEqual([
      ["retry", null],
      [
        "fix_flow",
        {
          summary: "Draft fix to the flow",
          change:
            "Write the amount as 12.00: the trigger spells it with a comma, which the record refuses.",
        },
      ],
    ]);
    // The client sees only the platform's words, never the fix's, its item or the draft's row.
    const portal = await H.call(admin("a"), "GET", `/api/runs/${fixed.runId}`);
    expect(portal.status, JSON.stringify(portal.json)).toBe(200);
    const shown = JSON.stringify(portal.json);
    expect(shown).toContain("rafted a fix so the run can finish; Mezonas will review it");
    expect(shown).not.toContain("Write the amount as 12.00");
    expect(shown).not.toContain(FLOW_FIX_SUBJECT);
    expect(shown).not.toContain("update:owner:2:fix");

    // The continuation finishes the run's work on the draft, its write signed by a person.
    const seen: string[] = [];
    const writes = H.backend.writes.length;
    expect(
      await executeRun(
        deps(new FakeModel()),
        contParams as RunParams,
        cloudflareStepRunner(new FakeWorkflowStep(approving(seen))),
      ),
    ).toEqual(ended());
    expect(seen).toEqual(["external_action"]);
    const [made] = await H.t.db
      .select()
      .from(externalAction)
      .where(eq(externalAction.runId, cont?.id as string));
    expect(made).toMatchObject({ status: "done", input: { id: "r1", amount: "12.00" } });
    expect(H.backend.writes.length).toBe(writes + 1);
  });

  it("holds one open draft per agent, and one draft per run", async () => {
    const other = await start({ id: "r1", amount: "1,00" });
    const model = new FakeModel();
    const refused = await port(other, model).draft(
      request(other, await fixRow(other.runId), "other:open"),
    );
    expect(refused).toEqual({
      ok: false,
      reason: "another draft fix to this agent is waiting for Mezonas's review",
    });
    const again = await port(fixed, model).draft(
      request(fixed, await fixRow(fixed.runId, 9), "other:again"),
    );
    expect(again).toMatchObject({
      ok: false,
      reason: expect.stringContaining("one draft per run"),
    });
    // Nothing asked of a model, nothing saved.
    expect(model.requests).toHaveLength(0);
  });

  it("publishes the draft as the agent's next version when the operator makes it permanent", async () => {
    const res = await H.call(OPERATOR, "POST", `/api/ops/inbox/${itemId}/resolve`, {
      decision: "approve",
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const [a] = await H.t.db.select().from(agent).where(eq(agent.id, agentId));
    expect(a?.liveVersionId).toBe(draftId);
    const all = await versions();
    expect(all.find((v) => v.id === draftId)?.status).toBe("live");
    expect(all.find((v) => v.id === liveId)?.status).toBe("retired");
    liveId = draftId;
  });

  it("drafts the same failure once, and a declined one only after 30 days", async () => {
    const p = await start({ id: "r1", amount: "2,00" });
    // The failure the first test drafted (same step, same error key) isn't drafted again.
    const [first] = await H.t.db
      .select({ output: stepRun.output })
      .from(stepRun)
      .where(and(eq(stepRun.runId, fixed.runId), eq(stepRun.nodeId, "update:owner:2:fix")));
    const { fingerprint } = FlowFixRecord.parse(first?.output);
    const errorKey = fingerprint.split("|").at(-1) as string;
    const model = new FakeModel();
    expect(await port(p, model).draft(request(p, await fixRow(p.runId), errorKey))).toEqual({
      ok: false,
      reason: "a fix for this failure was drafted before",
    });

    // A declined fix: refused within 30 days, drafted again after.
    const declined = async (daysAgo: number, key: string) => {
      const q = await start({ id: "r1", amount: "3,00" });
      const rowId = await fixRow(q.runId);
      const [item] = await H.t.db
        .insert(inboxItem)
        .values({
          tenantId: H.A.tenantId,
          kind: "review",
          agentId,
          subjectType: FLOW_FIX_SUBJECT,
          runId: q.runId,
          assigneeRole: "operator",
          title: "Make it permanent?",
          payload: {},
          status: "resolved",
          resolution: { decision: "reject", approved: false },
          resolvedAt: new Date(Date.now() - daysAgo * 86_400_000),
        })
        .returning({ id: inboxItem.id });
      await H.t.db
        .update(stepRun)
        .set({
          status: "succeeded",
          output: {
            fingerprint: `flow_fix|${agentId}|fix-record|update|${key}`,
            fix: "x",
            drafted: true,
            itemId: item?.id,
          },
        })
        .where(eq(stepRun.id, rowId));
      const r = await start({ id: "r1", amount: "4,00" });
      return port(r, model).draft(request(r, await fixRow(r.runId), key));
    };
    expect(await declined(5, "declined:recent")).toEqual({
      ok: false,
      reason: "a fix for this failure was declined less than 30 days ago",
    });
    // Past the limits, it goes to the Builder (whose answer here doesn't parse).
    model.push({ text: "no tool" });
    model.push({ text: "still no tool" });
    const after = await declined(31, "declined:old");
    expect(after).toMatchObject({ ok: false, reason: expect.stringMatching(/^the Builder/) });
  });

  it("never saves a draft outside the charter, nor one the second reviewer doesn't agree with", async () => {
    const before = (await versions()).length;
    // A new trigger is outside the charter (triggers stay the same).
    const p = await start({ id: "r1", amount: "5,00" });
    const rowId = await fixRow(p.runId);
    const addsTrigger = revision((b) => {
      const wf = b.workflows[0]?.workflow;
      wf?.triggers.push({ id: "trg-more", on: { type: "manual", input: {} } } as unknown as Step);
    });
    const outside = await port(p, new FakeModel([addsTrigger])).draft(
      request(p, rowId, "charter:trigger"),
    );
    expect(outside).toMatchObject({
      ok: false,
      reason: expect.stringContaining("goes outside the agent's charter"),
    });
    expect(await record(rowId)).toMatchObject({
      drafted: true,
      charter: { ok: false, problems: [expect.objectContaining({ code: "triggers_changed" })] },
    });

    // The second reviewer's "no" stops a draft the charter check passed.
    const q = await start({ id: "r1", amount: "6,00" });
    const qRow = await fixRow(q.runId);
    const no = await port(
      q,
      new FakeModel([
        fixAmount,
        finish({ verdict: "disagree", note: "It writes a fixed amount for every record." }),
      ]),
    ).draft(request(q, qRow, "confer:no"));
    expect(no).toEqual({
      ok: false,
      reason:
        "the second reviewer said it isn't the same job: It writes a fixed amount for every record.",
    });
    expect(await record(qRow)).toMatchObject({
      charter: { ok: true },
      confer: { verdict: "disagree" },
    });
    expect((await record(qRow)).versionId).toBeUndefined();
    // Neither was saved as a version.
    expect((await versions()).length).toBe(before);
  });

  it("fails the run at its step, saying why, when it can't go on on the draft", async () => {
    const other = await install("paused-clerk");
    const res = await H.call(OPERATOR, "POST", `/api/ops/agents/${other.agentId}/run`, {
      workflow: "fix-record",
      input: { id: "r1", amount: "7,00" },
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const p = H.instances.started.get(j(res.json).runId) as RunParams;
    const model = new FakeModel([RETRY, FIX, fixAmount, AGREE]);
    const step = new FakeWorkflowStep(async (_name, type) => {
      expect(await runTest(p.runId)).toEqual(ended());
      // The agent is paused while its draft was tested: no live run starts on it.
      await H.t.db.update(agent).set({ runStatus: "paused" }).where(eq(agent.id, other.agentId));
      return H.instances.events.find((e) => e.event.type === type)?.event.payload;
    });
    await executeRun(deps(model), p, cloudflareStepRunner(step));
    const [ran] = await H.t.db.select().from(run).where(eq(run.id, p.runId));
    expect(ran).toMatchObject({
      status: "failed",
      error: {
        nodeId: "update",
        reason: expect.stringMatching(/^it couldn't go on on the draft fix: .*paused/),
      },
    });
    // No continuation, no item; the draft stays a draft.
    expect(await H.t.db.select().from(run).where(eq(run.retryOf, p.runId))).toHaveLength(0);
    const items = await H.t.db
      .select()
      .from(inboxItem)
      .where(and(eq(inboxItem.runId, p.runId), eq(inboxItem.subjectType, FLOW_FIX_SUBJECT)));
    expect(items).toHaveLength(0);
    const [a] = await H.t.db.select().from(agent).where(eq(agent.id, other.agentId));
    expect(a?.liveVersionId).toBe(other.versionId);
  });
});
