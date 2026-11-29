// The documents capability through the agent runtime (plan M3): a client agent's step reads a
// golden invoice with `docs.read` in replay mode, writes the extraction with its agent version, and
// logs the model's cost on the step and the run. `docs.find_support` then links it. The steps are
// test-local tool skills over the tools, so the test can call them as a step would.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ContentStore, ensureUploadConnection, MemoryObjectStore } from "@countersign/connectors";
import type { SkillDefinition } from "@countersign/core";
import {
  agent,
  docExtraction,
  modelCall,
  run,
  stepRun,
  transaction,
  vendor,
} from "@countersign/db";
import { storeDocument } from "@countersign/documents";
import { withRecording } from "@countersign/llm";
import { DEFAULT_FIXTURE_DIR, fileFixtureStore } from "@countersign/llm/node";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTemplate, fork, publish } from "../registry/agents";
import { SkillCatalog } from "../registry/skills";
import { runAgent } from "../runtime/run-agent";
import { docsFindSupport, docsRead } from "../tools/docs";
import type { InternalTool } from "../tools/types";
import {
  createHarness,
  type Harness,
  makeBundle,
  undeclaredModelCall,
} from "./harness.test-helper";
import { dbModelCalls } from "./model-calls";
import { createDbPorts } from "./ports";
import { createRun } from "./run-log";

const harness = await createHarness();
afterAll(() => harness?.close());

const INVOICE = resolve(DEFAULT_FIXTURE_DIR, "../invoices/northline-20418.pdf");

/** A tool-mode skill over one docs tool, so a test can call it as a step would. */
function toolSkill(id: string, tool: InternalTool): SkillDefinition {
  return {
    schemaVersion: 1,
    id,
    name: id,
    description: "A test skill over one docs tool.",
    category: "documents",
    mode: "tool",
    tools: [],
    settings: [],
    requiresConnectors: [],
    requiresPacks: [],
    producesAlerts: false,
    handler: tool.spec.id,
    input: tool.spec.input as Record<string, unknown>,
    output: tool.spec.output as Record<string, unknown>,
    summary: tool.spec.summary ?? "",
  };
}

describe.skipIf(!harness)("docs tools in the runtime", () => {
  const h = harness as Harness;
  const content = new ContentStore(new MemoryObjectStore());
  const catalog = new SkillCatalog(
    [toolSkill("test.docs-read", docsRead), toolSkill("test.docs-find-support", docsFindSupport)],
    h.tools,
  );
  const transport = withRecording(null, { mode: "replay", store: fileFixtureStore() });
  const bodies = new MemoryObjectStore();
  const ports = createDbPorts(h.db, {
    documents: { content, transport },
    // v0.12 W1-E: a document read in a step is a model call of that step.
    modelCalls: dbModelCalls(h.db, { bodies }),
  });
  const deps = () => ({
    ports,
    tools: h.tools,
    catalog,
    transport,
    onUndeclaredModelCall: undeclaredModelCall,
  });
  let agentId = "";
  let versionId = "";
  let documentId = "";

  beforeAll(async () => {
    const bundle = makeBundle({
      skills: [
        { skill: "test.docs-read", settings: {} },
        { skill: "test.docs-find-support", settings: {} },
      ],
      workflows: [],
    });
    const ctx = { tools: h.tools, catalog };
    const tv = await h.ops(async (tx) => {
      const t = await createTemplate(tx, { slug: "clerk", bundle });
      return publish(tx, { agentId: t.agent.id, versionId: t.version.id, ctx });
    });
    const forked = await h.ops(async (tx) => {
      const f = await fork(tx, { tenantId: h.A.tenantId, slug: "clerk", templateVersionId: tv.id });
      await publish(tx, { agentId: f.agent.id, versionId: f.version.id, ctx });
      await tx.update(agent).set({ runStatus: "active" }).where(eq(agent.id, f.agent.id));
      return f;
    });
    agentId = forked.agent.id;
    versionId = forked.version.id;
    documentId = await h.client(h.A, async (tx) => {
      const conn = await ensureUploadConnection(tx, h.A.tenantId);
      const stored = await storeDocument(tx, content, {
        tenantId: h.A.tenantId,
        source: "upload",
        connectionId: conn.id,
        bytes: new Uint8Array(readFileSync(INVOICE)),
        filename: "northline-20418.pdf",
        mimeType: "application/pdf",
      });
      return stored.document.id;
    });
  });

  it("docs.read reads the invoice, records the agent version, and logs cost on the step", async () => {
    const r = await h.client(h.A, (tx) =>
      createRun(tx, { tenantId: h.A.tenantId, agentId, workflowSlug: "manual", mode: "live" }),
    );
    const result = await runAgent(deps(), {
      tenantId: h.A.tenantId,
      agentVersionId: versionId,
      skill: "test.docs-read",
      input: { documentId, as: "invoice" },
      runId: r.id,
      stepId: "step-extract",
    });
    expect(result.status).toBe("succeeded");
    if (result.status !== "succeeded") return;
    expect(result.output).toMatchObject({
      readNow: true,
      status: "extracted",
      extraction: { header: { vendorName: "Northline Panel Supply" } },
    });
    expect((result.output as { extraction: { lines: unknown[] } }).extraction.lines).toHaveLength(
      6,
    );
    expect(result.summary).toBe("Read northline-20418.pdf");
    expect(result.sources).toContain(documentId);
    const [x] = await h.client(h.A, (tx) =>
      tx.select().from(docExtraction).where(eq(docExtraction.documentId, documentId)),
    );
    expect(x?.agentVersionId).toBe(versionId);
    const [sr] = await h.client(h.A, (tx) =>
      tx.select().from(stepRun).where(eq(stepRun.id, result.stepRunId)),
    );
    expect(Number(sr?.costUsd)).toBeGreaterThan(0);
    const [runRow] = await h.client(h.A, (tx) => tx.select().from(run).where(eq(run.id, r.id)));
    expect(runRow?.costUsd).toBe(sr?.costUsd);
    // v0.12 W1-E: the read is the step's model call, its body under the client's prefix with the
    // document's bytes left out (the document is stored once already).
    const calls = await h.client(h.A, (tx) =>
      tx.select().from(modelCall).where(eq(modelCall.stepRunId, result.stepRunId)),
    );
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call).toMatchObject({
      tenantId: h.A.tenantId,
      runId: r.id,
      agentVersionId: versionId,
      model: x?.model,
      provider: "anthropic",
      // §1.115: a tool's own call.
      action: "tool_call",
    });
    expect(Number(call?.costUsd)).toBeGreaterThan(0);
    expect(call?.bodyKey).toBe(`tenants/${h.A.tenantId}/model-calls/${call?.id}.json`);
    const stored = await bodies.get(call?.bodyKey ?? "");
    const body = new TextDecoder().decode(stored?.bytes);
    expect(body).toContain("bytes not kept");
    expect(body).toContain("Northline");
  });

  it("docs.find_support links the extracted invoice to its transaction", async () => {
    const txn = await h.client(h.A, async (tx) => {
      const [v] = await tx
        .insert(vendor)
        .values({
          tenantId: h.A.tenantId,
          name: "Northline Panel Supply",
          normalizedName: "northline panel supply",
        })
        .returning();
      const [t] = await tx
        .insert(transaction)
        .values({
          tenantId: h.A.tenantId,
          kind: "purchase",
          connector: "upload",
          vendorId: v?.id ?? null,
          txnDate: "2026-10-29",
          total: "9742.35",
          externalId: "card-1",
        })
        .returning();
      return t;
    });
    const r = await h.client(h.A, (tx) =>
      createRun(tx, { tenantId: h.A.tenantId, agentId, workflowSlug: "manual", mode: "live" }),
    );
    const result = await runAgent(deps(), {
      tenantId: h.A.tenantId,
      agentVersionId: versionId,
      skill: "test.docs-find-support",
      input: { transactionId: txn?.id },
      runId: r.id,
      stepId: "step-support",
    });
    expect(result.status).toBe("succeeded");
    if (result.status !== "succeeded") return;
    expect(result.output).toMatchObject({
      status: "found",
      documentIds: [documentId],
      linkedNow: true,
    });
  });

  it("another client can't reach the document through the tool", async () => {
    const r = await h.client(h.B, async (tx) => {
      const [a] = await tx.select().from(agent).limit(1);
      return a;
    });
    expect(r).toBeUndefined();
    const doc = await ports.documents?.get(h.B.tenantId, documentId);
    expect(doc).toBeNull();
  });
});
