// ARCHITECTURE §10.26 ("Other agents and owners", build stage 4) against a real database as
// cs_worker. A live run of Receipts clerk can't find the record it needs; its owner calls Ledger's
// "Rename a record", a process whose hand-off trigger accepts Receipts clerk. Ledger's run starts
// through the hand-off path, under its own rules (its own approval, signed by the client), the
// calling run waits and is woken when it ends, and what it passed on reaches the owner's next
// review, which retries the step and the run finishes. Same client only; at most three deep; never
// a process already in the chain; nothing that doesn't accept the call; a test run starts nothing.

import { TESTKIT_QUERY_TOOL, TESTKIT_UPDATE_TOOL } from "@countersign/connectors";
import {
  bundleHash,
  OversightSettings,
  OwnerCallRecord,
  ownerCallEventType,
  readOwnerCall,
} from "@countersign/core";
import {
  agent,
  agentVersion,
  connection,
  inboxItem,
  oversightDecision,
  run,
  stepRun,
  withTenant,
} from "@countersign/db";
import { FakeModel, type LlmRequest } from "@countersign/llm";
import type { RunInfo } from "@countersign/workflows";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  type ApiHarness,
  admin,
  createApiHarness,
  ended,
  FakeWorkflowStep,
  OPERATOR,
  testBundle,
} from "./api.test-helper";
import { ownerCallables, ownerCallPort } from "./oversight/call";
import { executeRun } from "./runs/execute";
import type { RunParams } from "./runs/instances";
import { cloudflareStepRunner } from "./runs/step-runner";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const h = await createApiHarness();
afterAll(() => h?.close());

const MANUAL = { id: "trg-manual", on: { type: "manual", input: {} } };

/** Receipts clerk: find the account a receipt books to (by its id and part of its name). */
const RECEIPTS = {
  schemaVersion: 5,
  triggers: [MANUAL],
  outputs: [{ id: "out-done", name: "Done", kind: "nothing" }],
  steps: [
    {
      id: "find",
      name: "Find the account",
      kind: "do",
      doneBy: "rules",
      uses: { type: "action", action: TESTKIT_QUERY_TOOL },
      input: { ids: ["{{trigger.account}}"], nameContains: "{{trigger.kind}}" },
    },
    { id: "end", kind: "end", name: "Done", outputs: ["out-done"] },
  ],
};

/** A process that accepts calls from `from` (and, when given, only from its workflow `wf`). */
const renaming = (from: string, wf?: string) => ({
  schemaVersion: 5,
  triggers: [
    {
      id: "trg-call",
      on: { type: "handoff", from: { agent: from, ...(wf ? { workflow: wf } : {}) } },
    },
  ],
  outputs: [
    {
      id: "out-renamed",
      name: "The record",
      about: "its id and new name",
      kind: "pass_on",
      passOn: {
        output: {
          id: "{{steps.rename.output.record.id}}",
          name: "{{steps.rename.output.record.name}}",
        },
      },
    },
  ],
  steps: [
    {
      id: "rename",
      name: "Rename the record",
      kind: "do",
      doneBy: "rules",
      uses: { type: "action", action: TESTKIT_UPDATE_TOOL },
      input: { id: "{{trigger.output.id}}", name: "{{trigger.output.name}}" },
      checks: { approval: { required: "required" } },
    },
    { id: "end", kind: "end", name: "Renamed", outputs: ["out-renamed"] },
  ],
});

const finish = (input: Record<string, unknown>) => ({ toolUse: { name: "finish", input } });
const CALL = finish({
  action: "call",
  process: "ledger/rename",
  input: { id: "r1", name: "Employee reimbursements" },
  note: "No account is named for reimbursements yet; Ledger renames records.",
  sources: [],
});
const RETRY = finish({
  action: "retry_with",
  input: { ids: ["r1"], nameContains: "reimbursements" },
  note: "Ledger named the account; look it up by its new name.",
  sources: [],
});
const STOP = finish({ action: "stop", note: "Nothing more to do.", sources: [] });

/** The data a review was given (its `read_step` result). */
function readStep(req: LlmRequest | undefined): Record<string, unknown> {
  const msg = req?.messages[2];
  const block = Array.isArray(msg?.content) ? msg.content[0] : undefined;
  const text = block && "content" in block ? block.content : "{}";
  return JSON.parse(typeof text === "string" ? text : "{}");
}

const finishEnum = (req: LlmRequest | undefined) =>
  (
    req?.tools?.find((t) => "name" in t && t.name === "finish") as
      | { input_schema: { properties: { action: { enum: string[] } } } }
      | undefined
  )?.input_schema.properties.action.enum ?? [];

describe.skipIf(!h)("the owner calls another of the client's processes", () => {
  const H = h as ApiHarness;
  const deps = (transport: FakeModel) => ({
    db: H.db,
    platform: H.platform,
    transport,
    instances: H.instances,
  });
  const ids = { clerk: "", clerkVersion: "", ledger: "", ledgerVersion: "" };

  /** A live client agent of `tenantId` whose one workflow is `process`. */
  async function clientAgent(
    tenantId: string,
    slug: string,
    serviceName: string,
    workflow: { slug: string; name: string; process: unknown },
    connectionId: string,
  ) {
    const [a] = await H.t.db
      .insert(agent)
      .values({
        tenantId,
        kind: "client",
        slug,
        name: serviceName,
        serviceName,
        status: "active",
        runStatus: "active",
        stage: "live",
        bindings: { testkit: connectionId },
      })
      .returning({ id: agent.id });
    if (!a) throw new Error("no agent");
    const bundle = testBundle(serviceName);
    bundle.definition.extraTools = [TESTKIT_QUERY_TOOL, TESTKIT_UPDATE_TOOL];
    bundle.definition.oversight = OversightSettings.parse({ review: "failures" });
    const stored = {
      ...bundle,
      workflows: [
        { slug: workflow.slug, name: workflow.name, enabled: true, workflow: workflow.process },
      ],
    };
    const [v] = await H.t.db
      .insert(agentVersion)
      .values({
        tenantId,
        agentId: a.id,
        version: 1,
        // biome-ignore lint/suspicious/noExplicitAny: a workflow is stored as written.
        bundle: stored as any,
        bundleHash: await bundleHash(stored),
        authorType: "operator",
        status: "live",
      })
      .returning({ id: agentVersion.id });
    if (!v) throw new Error("no version");
    await H.t.db.update(agent).set({ liveVersionId: v.id }).where(eq(agent.id, a.id));
    return { id: a.id, version: v.id };
  }

  const params = (over: Partial<RunParams> = {}): RunParams => ({
    runId: crypto.randomUUID(),
    tenantId: H.A.tenantId,
    agentId: ids.clerk,
    agentVersionId: ids.clerkVersion,
    workflowSlug: "book",
    mode: "live",
    trigger: { triggerId: "trg-manual", type: "manual" },
    payload: { account: "r1", kind: "" },
    ...over,
  });
  const info = (p: RunParams): RunInfo => ({
    id: p.runId,
    tenantId: p.tenantId,
    agentId: p.agentId,
    agentVersionId: p.agentVersionId,
    workflowSlug: p.workflowSlug,
    mode: p.mode,
  });
  /** A run row, as a dispatched run has one. */
  const runRow = async (p: RunParams) => {
    await H.t.db.insert(run).values({
      id: p.runId,
      tenantId: p.tenantId,
      agentId: p.agentId,
      agentVersionId: p.agentVersionId,
      workflowSlug: p.workflowSlug,
      mode: p.mode,
      trigger: { ...p.trigger, payload: p.payload },
      status: "running",
    });
  };
  const calledBy = (runId: string) =>
    [...H.instances.started.values()].filter((p) => readOwnerCall(p.trigger)?.runId === runId);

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

  beforeAll(async () => {
    await H.t.db
      .update(connection)
      .set({
        status: "connected",
        permissions: { read: "auto", create: "approval", update: "approval", delete: "off" },
      })
      .where(eq(connection.id, H.A.connectionId));
    const clerk = await clientAgent(
      H.A.tenantId,
      "receipts-clerk",
      "Receipts clerk",
      { slug: "book", name: "Book receipts", process: RECEIPTS },
      H.A.connectionId,
    );
    const ledger = await clientAgent(
      H.A.tenantId,
      "ledger",
      "Ledger",
      { slug: "rename", name: "Rename a record", process: renaming("receipts-clerk") },
      H.A.connectionId,
    );
    // Another process of client A that doesn't accept calls from Receipts clerk.
    await clientAgent(
      H.A.tenantId,
      "sales",
      "Sales",
      { slug: "rename", name: "Rename a record", process: renaming("someone-else") },
      H.A.connectionId,
    );
    // One that accepts them in client B: never callable from client A.
    await clientAgent(
      H.B.tenantId,
      "b-ledger",
      "B's ledger",
      { slug: "rename", name: "Rename a record", process: renaming("receipts-clerk") },
      H.B.connectionId,
    );
    Object.assign(ids, {
      clerk: clerk.id,
      clerkVersion: clerk.version,
      ledger: ledger.id,
      ledgerVersion: ledger.version,
    });
  });

  it("starts Ledger's run through the hand-off path, waits for it, and retries with what it gave", async () => {
    H.backend.seed(H.A.connectionId, [{ id: "r1", name: "Oak board", amount: "10.00" }]);
    const p = params();
    const model = new FakeModel([CALL, RETRY]);
    const seen: string[] = [];
    let calledRun: RunParams | undefined;
    const step = new FakeWorkflowStep(async (_name, type) => {
      if (!type.startsWith("ownercall-")) throw new Error(`unexpected wait ${type}`);
      // Ledger's run: its own agent, version and workflow, a live run started as a hand-off.
      [calledRun] = calledBy(p.runId);
      if (!calledRun) throw new Error("nothing was called");
      expect(type).toBe(ownerCallEventType(calledRun.runId));
      // Under its own rules: its own write waits for the client's approval.
      expect(
        await executeRun(
          deps(new FakeModel()),
          calledRun,
          cloudflareStepRunner(new FakeWorkflowStep(approving(seen))),
        ),
      ).toMatchObject({
        ...ended(),
        passedOn: { output: { id: "r1", name: "Employee reimbursements" } },
      });
      // It told the run that called it that it ended.
      const told = H.instances.events.find((e) => e.event.type === type);
      expect(told?.runId).toBe(p.runId);
      return told?.event.payload;
    });
    expect(await executeRun(deps(model), p, cloudflareStepRunner(step))).toEqual(ended());

    // The first review was offered the call, with Ledger's process only.
    expect(finishEnum(model.requests[0])).toContain("call");
    const system = String(model.requests[0]?.system);
    expect(system).toContain('- ledger/rename: "Rename a record" on Ledger.');
    expect(system).toContain("It reads from its input: id, name.");
    expect(system).toContain("It gives: The record: its id and new name.");
    expect(system).not.toContain("sales/rename");
    expect(system).not.toContain("b-ledger");

    expect(calledRun).toMatchObject({
      agentId: ids.ledger,
      agentVersionId: ids.ledgerVersion,
      workflowSlug: "rename",
      mode: "live",
      trigger: {
        type: "handoff",
        triggerId: "trg-call",
        fromRunId: p.runId,
        depth: 1,
        fromAgentId: ids.clerk,
        fromStep: "find:owner:1:call",
        ownerCallOf: { runId: p.runId, nodeId: "find:owner:1:call" },
      },
      payload: {
        from: { agentId: ids.clerk, agentSlug: "receipts-clerk", runId: p.runId },
        output: { id: "r1", name: "Employee reimbursements" },
        depth: 1,
      },
    });
    // Ledger's write was its own, signed by the client.
    expect(seen).toEqual(["external_action"]);
    expect(H.backend.get(H.A.connectionId, "r1")?.name).toBe("Employee reimbursements");

    // What came of it reached the next review, as data, and the retry found the account.
    const talk = readStep(model.requests[1]).conversation as { question: string; answer: string }[];
    expect(talk[0]?.question).toContain("You called Rename a record on Ledger (ledger/rename)");
    expect(talk[0]?.answer).toBe(
      'Rename a record on Ledger ran and finished. What it gave: {"id":"r1","name":"Employee reimbursements"}.',
    );
    const rows = await H.t.db.select().from(stepRun).where(eq(stepRun.runId, p.runId));
    expect(rows.find((r) => r.nodeId === "find")).toMatchObject({ status: "succeeded" });
    const call = rows.find((r) => r.nodeId === "find:owner:1:call");
    expect(call).toMatchObject({ nodeType: "owner_call", status: "succeeded" });
    expect(call?.summary).toBe("Started Rename a record on Ledger: done");
    expect(OwnerCallRecord.parse(call?.output)).toMatchObject({
      process: "ledger/rename",
      agentId: ids.ledger,
      test: false,
      calledRunId: calledRun?.runId,
      outcome: { status: "succeeded", output: { id: "r1", name: "Employee reimbursements" } },
    });

    // Kept as a call (migration 0104), read back as one in the back office.
    const decisions = await H.t.db
      .select({ action: oversightDecision.action })
      .from(oversightDecision)
      .where(eq(oversightDecision.runId, p.runId))
      .orderBy(oversightDecision.seq);
    expect(decisions.map((d) => d.action)).toEqual(["call", "retry_with"]);
    const ops = await H.call(OPERATOR, "GET", `/api/ops/runs/${p.runId}`);
    expect(ops.status, JSON.stringify(ops.json)).toBe(200);
    expect((j(ops.json).oversight as { action: string }[]).map((d) => d.action)).toEqual([
      "call",
      "retry_with",
    ]);
    // The client sees the platform's words, never the owner's note or the call's row.
    const portal = await H.call(admin("a"), "GET", `/api/runs/${p.runId}`);
    expect(portal.status, JSON.stringify(portal.json)).toBe(200);
    const shown = JSON.stringify(portal.json);
    expect(shown).toContain("started another of your processes so the step could finish");
    expect(shown).not.toContain("Ledger renames records");
    expect(shown).not.toContain("find:owner:1:call");
  });

  it("calls only the client's own processes that accept the call, never one in the chain", async () => {
    const p = params();
    await runRow(p);
    const listed = await withTenant(H.db, H.A.tenantId, (tx) =>
      ownerCallables(tx, info(p), p.trigger),
    );
    expect(listed.map((c) => c.id)).toEqual(["ledger/rename"]);
    const port = ownerCallPort({ db: H.db, instances: H.instances }, p);
    const start = (process: string, nodeId = "find:owner:1:call") =>
      port.start({ run: info(p), nodeId, process, input: { id: "r1", name: "x" } });
    // Another client's process is no agent of this client's.
    expect(await start("b-ledger/rename")).toEqual({
      ok: false,
      reason: 'no agent "b-ledger" in this client',
    });
    // A process that doesn't accept calls from this agent.
    expect(await start("sales/rename")).toEqual({
      ok: false,
      reason: "that process of Sales's doesn't accept calls from this agent",
    });
    expect(calledBy(p.runId)).toEqual([]);

    // A run Ledger's process started can't call back into it.
    const first = params({
      agentId: ids.ledger,
      agentVersionId: ids.ledgerVersion,
      workflowSlug: "rename",
    });
    await runRow(first);
    const back = params({
      trigger: { triggerId: "trg-manual", type: "handoff", fromRunId: first.runId, depth: 1 },
    });
    await runRow(back);
    const backPort = ownerCallPort({ db: H.db, instances: H.instances }, back);
    expect(
      await backPort.start({
        run: info(back),
        nodeId: "find:owner:1:call",
        process: "ledger/rename",
        input: {},
      }),
    ).toEqual({
      ok: false,
      reason:
        "that process is already in the chain that led to this run, so it can't be called again",
    });
  });

  it("goes at most three deep, as hand-offs do", async () => {
    const deep = params({
      trigger: {
        triggerId: "trg-manual",
        type: "handoff",
        fromRunId: crypto.randomUUID(),
        depth: 3,
      },
    });
    await runRow(deep);
    const port = ownerCallPort({ db: H.db, instances: H.instances }, deep);
    expect(
      await port.start({
        run: info(deep),
        nodeId: "find:owner:1:call",
        process: "ledger/rename",
        input: {},
      }),
    ).toEqual({
      ok: false,
      reason: "calls and hand-offs go at most 3 deep, so this one didn't start",
    });
    // And a review there is offered no call at all: it is asked as before.
    const model = new FakeModel([STOP]);
    expect(
      await executeRun(deps(model), deep, cloudflareStepRunner(new FakeWorkflowStep())),
    ).toMatchObject({ status: "failed" });
    expect(finishEnum(model.requests[0])).not.toContain("call");
    expect(String(model.requests[0]?.system)).not.toContain("Processes you may call");
    expect(calledBy(deep.runId)).toEqual([]);
  });

  it("a test run starts nothing and records what it would have called", async () => {
    const p = params({ mode: "test" });
    const model = new FakeModel([CALL, STOP]);
    expect(
      await executeRun(deps(model), p, cloudflareStepRunner(new FakeWorkflowStep())),
    ).toMatchObject({ status: "failed" });
    expect(calledBy(p.runId)).toEqual([]);
    const [row] = await H.t.db
      .select()
      .from(stepRun)
      .where(and(eq(stepRun.runId, p.runId), eq(stepRun.nodeId, "find:owner:1:call")));
    expect(row?.summary).toBe("Would start Rename a record on Ledger (test run, nothing started)");
    expect(OwnerCallRecord.parse(row?.output)).toMatchObject({
      test: true,
      outcome: { status: "test" },
    });
    expect(String(JSON.stringify(readStep(model.requests[1]).conversation))).toContain(
      "nothing was started",
    );
  });
});
