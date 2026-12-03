// E6: "Make a test case from this run" against a real database, with the FakeModel answering as
// recorded (fixtures/lookalike). The run's values go to the model as a tool result only; the case
// has the run's structure and none of its values; a lookalike that keeps a real value is refused
// and nothing is saved; operators only; a client in HIPAA mode is refused before the model is
// called; the audit row is written.

import { readFileSync } from "node:fs";
import { LOOKALIKE_CASE_FEATURE, processorForModel } from "@countersign/core";
import {
  agent,
  agentVersion,
  auditEvent,
  run,
  stepRun,
  tenant,
  testCase,
  toolCall,
} from "@countersign/db";
import { DEFAULT_MODELS, FakeModel } from "@countersign/llm";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { admin, createApiHarness, OPERATOR, OTHER_OPERATOR, testBundle } from "./api.test-helper";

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
          status: "succeeded",
          output,
        })
        .returning();
      ids[nodeId] = (s as { id: string }).id;
    }
    // A write the run made (an external action) is not a read: it isn't in the case.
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

  it("saves a lookalike as a case of the agent's template, in the run's client", async () => {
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
        bundle: testBundle("Book invoice"),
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
      targetKind: "template",
      targetId: templateId,
      source: "run",
      sourceRef: `run:${runId}`,
      required: true,
    });
    // The same structure: two lines, both steps, both reads.
    expect(c.input.workflow).toBe("book-invoice");
    expect(c.input.payload.lines).toHaveLength(2);
    expect(Object.keys(c.expected).sort()).toEqual(["match", "read"]);
    expect(c.fixtures).toHaveLength(2);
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
      `/api/ops/tests?target=template:${templateId}&client=${H.A.tenantId}`,
    );
    expect(j(list.json).cases.map((x: { id: string }) => x.id)).toContain(c.id);
  });

  it("refuses a lookalike that kept a value of the run, and saves nothing", async () => {
    const before = await db.select().from(testCase).where(eq(testCase.targetId, templateId));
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
    const after = await db.select().from(testCase).where(eq(testCase.targetId, templateId));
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
    expect(model.requests.length).toBe(calls);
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
      .select({ outcome: auditEvent.outcome })
      .from(auditEvent)
      .where(eq(auditEvent.action, "POST /api/ops/runs/:id/test-case"));
    expect(rows.map((r) => r.outcome)).toContain("ok");
    expect(rows.length).toBeGreaterThan(1);
    // Never the run's values.
    expect(JSON.stringify(rows)).not.toMatch(/northwind/i);
  });
});
