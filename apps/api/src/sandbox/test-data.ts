// Make up data for a test in the client's sandbox (owner, 2026-12-04: "make sure that run a test
// allows the user to … make up data like we do in the lab; that process should be the same"). The
// same model calls as the lab's Try it (`opsAssistTestData`, ../routes/assist.ts), from the agent's
// shapes alone: its workflow's name, its steps' names and its trigger's or form's shape, never the
// client's records. Two kinds:
// - a hand-started workflow's form: its input, checked against the form's schema (invariant 5);
// - an agent that starts on a document: a made-up document (an invoice, a receipt) drawn as a PDF
//   and kept in the client's own documents quietly (`announce: false`, so no agent starts on it),
//   marked `madeUp` and `via: "try"`, read in the background as a test upload is.
// DECISION: a made-up document is kept in the client's own store, not the Sandbox's: the client's
// test runs read their own client's data only (invariant 1). It is marked so lists can leave it
// out. A made-up inbound message (an email with files) stays the lab's, in the Sandbox only.

import { checkAgainst } from "@countersign/agents";
import { ContentStore, ensureUploadConnection } from "@countersign/connectors";
import type { sandboxRoutes } from "@countersign/core";
import {
  type AgentBundle,
  ComplianceRefusal,
  complianceOf,
  DRAFT_ASSIST_FEATURE,
  parseCoveredProcessors,
  processingRefusal,
  readTestData,
  type SandboxTestData,
  type SandboxTestDataBody,
  steps as stepModel,
  TEST_DATA_SYSTEM,
  TEST_DATA_TOOL,
  TEST_DOCUMENT_SYSTEM,
  TEST_DOCUMENT_TOOL,
  TestDataAnswer,
  TestDocument,
  testDataUserMessage,
  testDocumentFilename,
  triggerOnSchema,
  triggerReads,
  variationNotes,
} from "@countersign/core";
import { tenant } from "@countersign/db";
import { storeDocument } from "@countersign/documents";
import { DEFAULT_MODELS } from "@countersign/llm";
import { eq } from "drizzle-orm";
import { clientModels } from "../compliance/models";
import { HttpError, type LongHandlerCtx, notFound } from "../http";
import { clientRunnable } from "../lifecycle/runs";
import { claimMetered } from "../metered";
import { meterDepsOf, meteredLlm } from "../metering";
import { reportHandled } from "../observability/report";
import { extractInBackground } from "../routes/documents";
import { documentStarts } from "../setup/try";
import { renderTestDocument } from "../try/test-document";
import { oneAgent, sandboxVersion } from "./sandbox";

type Ctx = LongHandlerCtx<typeof sandboxRoutes.portalSandboxTestData>;

/** The step names of a workflow, for the model (at most 60). */
function stepNames(workflow: unknown): string[] {
  const out: string[] = [];
  const wf = stepModel.Workflow.safeParse(workflow);
  if (!wf.success) return out;
  stepModel.eachStep(wf.data.steps, ({ step }) => {
    if (step.name?.trim()) out.push(step.name.trim());
  });
  return out.slice(0, 60);
}

export async function makeSandboxTestData(ctx: Ctx): Promise<SandboxTestData> {
  const { services } = ctx;
  const body: SandboxTestDataBody = ctx.body;
  const tenantId = ctx.tenantIds[0] as string;
  if (ctx.agents !== null && !ctx.agents.includes(ctx.params.id)) throw notFound("agent");
  const found = await ctx.inTx(async ({ tx }) => {
    const row = await oneAgent(tx, tenantId, ctx.params.id);
    const v = await sandboxVersion(tx, row);
    const [t] = await tx
      .select({ settings: tenant.settings })
      .from(tenant)
      .where(eq(tenant.id, tenantId));
    return { row, bundle: (v?.bundle ?? null) as AgentBundle | null, settings: t?.settings ?? {} };
  });
  if (!found.bundle) throw new HttpError(409, "not_ready", "This agent isn't ready to try yet.");
  const bundle = found.bundle;
  const refusal = processingRefusal(
    complianceOf(found.settings as Record<string, unknown>),
    parseCoveredProcessors(services.env.BAA_PROCESSORS),
    DRAFT_ASSIST_FEATURE.processors,
    DRAFT_ASSIST_FEATURE.what,
  );
  if (refusal) throw new HttpError(409, "hipaa", refusal);

  const form = body.workflow
    ? clientRunnable(bundle).find((f) => f.workflow === body.workflow)
    : null;
  if (body.workflow && !form) throw notFound("workflow");
  const start = form ? null : documentStarts(bundle)[0];
  if (!form && !start) {
    throw new HttpError(422, "cannot_make_up", "This agent doesn't start on a form or a document.");
  }
  const wf = bundle.workflows.find((w) => w.slug === (form?.workflow ?? start?.slug));
  const events = Object.fromEntries(services.platform.events.list().map((e) => [e.type, e]));
  const parsed = stepModel.Workflow.safeParse(wf?.workflow);
  const on = parsed.success ? parsed.data.triggers[0]?.on : undefined;
  const schema = form ? form.input : on ? triggerOnSchema(on as never, { events }) : undefined;

  await ctx.inTx((scoped) =>
    claimMetered(scoped.tx, ctx.c, {
      kind: "assist.draft",
      tenantId,
      session: ctx.session,
      role: ctx.role,
    }),
  );
  // §1.210: our own cost, as the lab's made-up data is.
  const { llm } = meteredLlm(meterDepsOf(ctx), {
    transport: clientModels(services, { clients: [tenantId], read: services.db }),
    tenantId,
    source: "assist",
  });
  const ask = {
    workflow: wf?.name ?? found.row.name,
    steps: stepNames(wf?.workflow),
    ...(form ? { schema, reads: parsed.success ? triggerReads(parsed.data.steps) : [] } : {}),
    notes: variationNotes(body.notes, body.variations),
  };
  try {
    if (form) {
      const out = await llm.callTool({
        model: DEFAULT_MODELS.assist,
        system: TEST_DATA_SYSTEM,
        messages: [{ role: "user", content: testDataUserMessage(ask) }],
        tool: { ...TEST_DATA_TOOL, schema: TestDataAnswer },
        maxTokens: 6000,
        label: "assist.test_data",
      });
      const made = readTestData(form.input, out.value).trigger;
      const checked = checkAgainst(form.input, made ?? {});
      const input = checked.ok ? checked.value : {};
      return {
        kind: "form",
        workflow: form.workflow,
        input: (input && typeof input === "object" ? input : {}) as Record<string, unknown>,
      };
    }
    const out = await llm.callTool({
      model: DEFAULT_MODELS.assist,
      system: TEST_DOCUMENT_SYSTEM,
      messages: [{ role: "user", content: testDataUserMessage(ask) }],
      tool: { ...TEST_DOCUMENT_TOOL, schema: TestDocument },
      maxTokens: 4000,
      label: "assist.test_document",
    });
    const bytes = await renderTestDocument(out.value);
    const filename = testDocumentFilename(out.value);
    const content = new ContentStore(services.deps.objects(services.env));
    const stored = await ctx.inTx(async ({ tx }) => {
      const conn = await ensureUploadConnection(tx, tenantId);
      return storeDocument(tx, content, {
        tenantId,
        source: "upload",
        connectionId: conn.id,
        bytes,
        filename,
        mimeType: "application/pdf",
        meta: { uploadedBy: ctx.session.user.id, via: "try", madeUp: true },
        announce: false,
      });
    });
    if (stored.created) {
      ctx.defer(() =>
        extractInBackground(services, tenantId, [stored.document.id], { test: true }),
      );
    }
    return { kind: "document", documentId: stored.document.id, filename: stored.document.filename };
  } catch (error) {
    if (error instanceof ComplianceRefusal || error instanceof HttpError) throw error;
    reportHandled("making up sandbox test data failed", error, { kind: "assist.test_data" });
    throw new HttpError(502, "draft_failed", "We couldn't make up the data. Try again.");
  }
}
