// E6: "Make a test case from this run" against a real database, with the FakeModel answering from
// a hand-written (fixtures/lookalike). The run's values go to the model as a tool result only; the case
// has the run's structure and none of its values; a lookalike that keeps a real value is refused
// and nothing is saved; operators only; a client in HIPAA mode is refused before the model is
// called; the audit row is written.

import { readFileSync } from "node:fs";
import { AgentBundle, LOOKALIKE_CASE_FEATURE, processorForModel } from "@countersign/core";
import {
  agent,
  agentVersion,
  auditEvent,
  externalAction,
  run,
  stepRun,
  tenant,
  testCase,
  toolCall,
} from "@countersign/db";
import { DEFAULT_MODELS, FakeModel } from "@countersign/llm";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  admin,
  createApiHarness,
  doTell,
  OPERATOR,
  OTHER_OPERATOR,
  testBundle,
  v5Workflow,
} from "./api.test-helper";

for (const level of process.env.SHOW_LOGS ? [] : (["info", "warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

const load = (n: string) => JSON.parse(readFileSync(`../../fixtures/lookalike/${n}.json`, "utf8"));
const source = load("invoice-source");
const recorded = load("invoice-answer");
const answer = (v: unknown) => ({ toolUse: { name: "write_lookalike", input: v } });

const model = new FakeModel();
const h = await createApiHarness({ llm: model });
afterAll(() => h?.close());

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

describe.skipIf(!h)("a test case from a run (E6)", () => {
  const H = h as NonNullable<typeof h>;
  const db = H.t.db;
  let templateId = "";
  let runId = "";
  let runningId = "";

  async function addRun(status: "succeeded" | "running", withData: boolean) {
    const [r] = await db
      .insert(run)
      .values({
        tenantId: H.A.tenantId,
        agentId: clientAgent.id,
        agentVersionId: clientAgent.version,
        workflowSlug: source.workflow,
        mode: "live",
        status,
        trigger: { type: "document", payload: withData ? source.payload : {} },
      })
      .returning();
    if (!r) throw new Error("no run");
    if (!withData) return r.id;
    const ids: Record<string, string> = {};
    for (const [nodeId, output] of Object.entries(source.steps)) {
      const [s] = await db
        .insert(stepRun)
        .values({
          tenantId: H.A.tenantId,
          runId: r.id,
          nodeId,
          nodeType: "tool",
          status: "succeeded" as const,
          output: output as Record<string, unknown>,
        })
        .returning();
      ids[nodeId] = (s as { id: string }).id;
    }
    // A step the workflow doesn't have (an automation's inner one) is left out.
    await db.insert(stepRun).values({
      tenantId: H.A.tenantId,
      runId: r.id,
      nodeId: "ghost/inner",
      nodeType: "tool",
      status: "succeeded",
      output: { secret: "Ghost Industries" },
    });
    // A tool call that is an external action (a write) is not a read: it isn't in the case.
    const [ea] = await db
      .insert(externalAction)
      .values({
        tenantId: H.A.tenantId,
        connectionId: H.A.connectionId,
        tool: "testkit.record.update",
        runId: r.id,
        idempotencyKey: `${r.id}:w`,
        input: { vendor: "Written Co" },
        status: "done",
      })
      .returning();
    await db.insert(toolCall).values({
      tenantId: H.A.tenantId,
      stepRunId: ids.match as string,
      tool: "testkit.record.update",
      input: { vendor: "Written Co" },
      output: { ok: true },
      status: "succeeded",
      externalActionId: (ea as { id: string }).id,
    });
    for (const read of source.reads) {
      await db.insert(toolCall).values({
        tenantId: H.A.tenantId,
        stepRunId: ids.match as string,
        tool: read.tool,
        input: read.input,
        output: read.output,
        status: "succeeded",
      });
    }
    return r.id;
  }

  const clientAgent = { id: "", version: "" };
  const make = (id = runId, who = OPERATOR, body: unknown = {}) =>
    H.call(who, "POST", `/api/ops/runs/${id}/test-case`, body);

  it("runs on the vendor the feature names", () => {
    expect(LOOKALIKE_CASE_FEATURE.processors).toContain(processorForModel(DEFAULT_MODELS.assist));
  });

  it("saves a lookalike as a case of the client agent, in the run's client", async () => {
    // E1's migration allows target_kind 'agent'; until it is merged here, allow it for this test.
    await db.execute(
      sql`alter table test_case drop constraint if exists test_case_target_kind_check`,
    );
    await db.execute(
      sql`alter table test_case add constraint test_case_target_kind_check check (target_kind in ('skill','template','agent'))`,
    );
    const [t] = await db
      .insert(agent)
      .values({ tenantId: null, kind: "template", slug: "book-invoice", name: "Book invoice" })
      .returning();
    templateId = (t as { id: string }).id;
    const [a] = await db
      .insert(agent)
      .values({
        tenantId: H.A.tenantId,
        kind: "client",
        slug: "book-invoice",
        name: "Book invoice",
        templateId,
        runStatus: "active",
        stage: "live",
      })
      .returning();
    clientAgent.id = (a as { id: string }).id;
    const [v] = await db
      .insert(agentVersion)
      .values({
        tenantId: H.A.tenantId,
        agentId: clientAgent.id,
        version: 1,
        bundle: AgentBundle.parse({
          ...testBundle("Book invoice"),
          workflows: [
            {
              slug: source.workflow,
              name: "Book invoice",
              workflow: v5Workflow([
                doTell("read", "Read", "read", { client: { visible: false } }),
                doTell("match", "Match", "match", { client: { visible: false } }),
              ]),
            },
          ],
        }),
        bundleHash: "hash-e6",
        status: "live",
        authorType: "operator",
      })
      .returning();
    clientAgent.version = (v as { id: string }).id;
    runId = await addRun("succeeded", true);
    runningId = await addRun("running", false);

    model.push(answer(recorded));
    const res = await make();
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const c = j(res.json).case;
    expect(c).toMatchObject({
      clientId: H.A.tenantId,
      targetKind: "agent",
      targetId: clientAgent.id,
      source: "run",
      sourceRef: `run:${runId}`,
      required: false,
    });
    // The same structure: two lines, both steps, both reads.
    expect(c.input.workflow).toBe("book-invoice");
    expect(c.input.payload.lines).toHaveLength(2);
    expect(Object.keys(c.expected).sort()).toEqual(["match", "read"]);
    expect(c.fixtures).toHaveLength(2);
    expect(JSON.stringify(c)).not.toMatch(/Written Co|Ghost/);
    // The lookalike's own values match each other: the made-up SKU is the fixture's input.
    expect(c.fixtures[0].input.sku).toBe(c.input.payload.lines[0].sku);
    // None of the run's values are in it.
    expect(JSON.stringify(c)).not.toMatch(/northwind|48213|1843|472\.83|555 0142|harbor/i);
    // The run's values went as a tool result, never in the system prompt.
    const req = model.requests.at(-1);
    expect(JSON.stringify(req?.system)).not.toMatch(/northwind|48213/i);
    expect(JSON.stringify(req?.messages)).toContain("tool_result");
    expect(JSON.stringify(req?.messages)).toMatch(/Northwind/);
    expect(req?.model).toBe(DEFAULT_MODELS.assist);
    // The test bench lists it for the template, in that client.
    const list = await H.call(
      OPERATOR,
      "GET",
      `/api/ops/tests?target=agent:${clientAgent.id}&client=${H.A.tenantId}`,
    );
    expect(j(list.json).cases.map((x: { id: string }) => x.id)).toContain(c.id);
  });

  it("refuses a lookalike that kept a value of the run, and saves nothing", async () => {
    const before = await db.select().from(testCase).where(eq(testCase.targetId, clientAgent.id));
    for (const edit of [
      (a: any) => (a.payload.vendor = "Northwind Steel Supply"),
      (a: any) => (a.payload.documentNumber = "INV-48213"),
      (a: any) => (a.steps.read.total = "1,843.50"),
      (a: any) => (a.payload.from = "billing@northwind-steel.example"),
    ]) {
      const a = JSON.parse(JSON.stringify(recorded));
      edit(a);
      model.push(answer(a));
      const res = await make();
      expect([res.status, j(res.json).error.code]).toEqual([422, "lookalike_leak"]);
      expect(JSON.stringify(res.json)).not.toMatch(/northwind|48213|1843/i);
    }
    const after = await db.select().from(testCase).where(eq(testCase.targetId, clientAgent.id));
    expect(after.length).toBe(before.length);
  });

  it("refuses a lookalike with another structure", async () => {
    const a = JSON.parse(JSON.stringify(recorded));
    a.payload.lines.pop();
    model.push(answer(a));
    const res = await make();
    expect([res.status, j(res.json).error.code]).toEqual([422, "lookalike_shape"]);
  });

  it("is for operators who serve the client, and for finished runs", async () => {
    const calls = model.requests.length;
    expect((await make(runId, admin("a"))).status).toBe(403);
    expect((await make(runId, OTHER_OPERATOR)).status).toBe(404);
    const live = await make(runningId);
    expect([live.status, j(live.json).error.code]).toEqual([409, "run_not_finished"]);
    // A test run is no real run to copy.
    const [t] = await db
      .insert(run)
      .values({
        tenantId: H.A.tenantId,
        agentId: clientAgent.id,
        agentVersionId: clientAgent.version,
        workflowSlug: source.workflow,
        mode: "test",
        status: "succeeded",
        trigger: { type: "manual" },
      })
      .returning();
    const test = await make((t as { id: string }).id);
    expect([test.status, j(test.json).error.code]).toEqual([409, "not_a_live_run"]);
    expect(model.requests.length).toBe(calls);
  });

  it("has no runner for an agent's cases yet", async () => {
    const res = await H.call(OPERATOR, "POST", "/api/ops/tests/run", {
      targetKind: "agent",
      targetId: clientAgent.id,
      versionId: clientAgent.version,
      clientId: H.A.tenantId,
    });
    expect([res.status, j(res.json).error.code]).toEqual([422, "invalid_request"]);
  });

  it("refuses a client in HIPAA mode before anything is sent", async () => {
    await db
      .update(tenant)
      .set({ settings: sql`${tenant.settings} || '{"compliance":{"hipaa":true}}'::jsonb` })
      .where(eq(tenant.id, H.A.tenantId));
    const calls = model.requests.length;
    const res = await make();
    expect([res.status, j(res.json).error.code]).toEqual([409, "hipaa"]);
    expect(model.requests.length).toBe(calls);
    await db
      .update(tenant)
      .set({ settings: sql`${tenant.settings} - 'compliance'` })
      .where(eq(tenant.id, H.A.tenantId));
  });

  it("leaves an audit row for each call, the refusals included", async () => {
    const rows = await db
      .select({ outcome: auditEvent.outcome, target: auditEvent.target })
      .from(auditEvent)
      .where(eq(auditEvent.action, "POST /api/ops/runs/:id/test-case"));
    const outcomes = rows.map((r) => r.outcome);
    expect(outcomes).toContain("ok");
    // The refused ones too: the 422 leaks and the 409 for HIPAA.
    expect(outcomes.filter((o) => o !== "ok").length).toBeGreaterThanOrEqual(5);
    expect(JSON.stringify(rows)).toContain(runId);
    // Never the run's values.
    expect(JSON.stringify(rows)).not.toMatch(/northwind/i);
  });
});
