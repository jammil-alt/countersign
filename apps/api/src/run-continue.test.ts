// §10.26 (v0.26, "Fixing the run, and the flow", step 4): continuing a run against a real database
// as cs_worker. A failed live run goes on on a draft fix of its agent from the failed step: the row
// links back (`retry_of`, `resume_from`, `trigger.continuation`), the steps before it are reused by
// id, the write a person already signed is made once under its original key, and a write asked
// again is signed whatever the step says (`whyApproval` names the draft). What can't be reused on
// the draft is refused, and so are another agent's version, an open run and a second continuation.
// A test run's continuation stays a test run with its Sandbox test person.

import { AgentBundle, readContinuation, shortRunId } from "@countersign/core";
import { externalAction, inboxItem, run, stepRun, withTenant } from "@countersign/db";
import { FakeModel } from "@countersign/llm";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type ApiHarness,
  admin,
  createApiHarness,
  ended,
  FakeWorkflowStep,
  OPERATOR,
  testBundle,
} from "./api.test-helper";
import { ContinueRunError, type ContinueRunInput, continueRun } from "./runs/continue";
import { executeRun } from "./runs/execute";
import { cloudflareStepRunner } from "./runs/step-runner";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

type Step = Record<string, unknown> & { id: string };

/** testBundle's workflow with a note before the write, so a continuation has a step to reuse. */
function bundle(): AgentBundle {
  const b = testBundle();
  const [wf] = b.workflows;
  if (!wf) throw new Error("no workflow");
  (wf.workflow.steps as unknown as Step[]).unshift({
    id: "hello",
    name: "Say hello",
    client: { visible: false },
    kind: "do",
    doneBy: "rules",
    uses: { type: "tell" },
    tell: { to: ["client_admin"], channel: "inbox", message: "Starting" },
  });
  return AgentBundle.parse(b);
}

/** The bundle with one step's tell message changed: a draft fix the Builder could have made. */
function withMessage(b: AgentBundle, stepId: string, message: string): AgentBundle {
  const copy = structuredClone(b);
  const steps = copy.workflows[0]?.workflow.steps as unknown as Step[];
  const step = steps.find((s) => s.id === stepId);
  if (!step) throw new Error(`no step ${stepId}`);
  step.tell = { ...(step.tell as object), message };
  return copy;
}

const h = await createApiHarness();
afterAll(() => h?.close());

describe.skipIf(!h)("continuing a run", () => {
  const H = h as ApiHarness;
  let agentId = "";
  let otherVersionId = "";
  let liveBundle: AgentBundle;
  const deps = () => ({
    db: H.db,
    platform: H.platform,
    transport: new FakeModel(),
    instances: H.instances,
    modelCallBodies: H.objects,
  });

  const cont = (input: Omit<ContinueRunInput, "tenantIds">) =>
    withTenant(H.db, H.A.tenantId, (tx) =>
      continueRun(tx, { tenantIds: [H.A.tenantId], ...input }),
    );

  const refusal = async (input: Omit<ContinueRunInput, "tenantIds">) => {
    const error = await cont(input).then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ContinueRunError);
    return error as ContinueRunError;
  };

  /** Approves the item a run waits on through the API, and returns the event it sent. */
  const approveAs = (who: string, seen: string[] = [], before?: (kind: string) => void) => {
    return async (_name: string, type: string) => {
      const items = await H.t.db.select().from(inboxItem).where(eq(inboxItem.status, "open"));
      const item = items.find((i) => `inbox-${i.id.replace(/-/g, "")}` === type);
      if (!item) throw new Error(`no open item for ${type}`);
      seen.push(item.kind);
      before?.(item.kind);
      const res = await H.call(who, "POST", `/api/inbox/${item.id}/resolve`, {
        decision: "approve",
      });
      expect(res.status, JSON.stringify(res.json)).toBe(200);
      const sent = H.instances.events.find((e) => e.event.type === type);
      if (!sent) throw new Error(`no event ${type} was sent`);
      return sent.event.payload;
    };
  };

  /** A live run whose approved write fails when it is made (the record is gone by then). */
  const failedAtWrite = async () => {
    H.backend.seed(H.A.connectionId, [{ id: "r1", name: "Oak board", amount: "10.00" }]);
    const res = await H.call(OPERATOR, "POST", `/api/ops/agents/${agentId}/run`, {
      workflow: "fix-record",
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const runId = j(res.json).runId as string;
    const params = H.instances.started.get(runId);
    if (!params) throw new Error("not started");
    const step = new FakeWorkflowStep(
      approveAs(admin("a"), [], () => H.backend.company(H.A.connectionId).delete("r1")),
    );
    const result = await executeRun(deps(), params, cloudflareStepRunner(step));
    expect(result).toMatchObject({ status: "failed", nodeId: "update" });
    H.backend.seed(H.A.connectionId, [{ id: "r1", name: "Oak board", amount: "10.00" }]);
    return runId;
  };

  /** A draft version of the client agent with `b` as its bundle. */
  const draft = async (b: AgentBundle) => {
    const res = await H.call(OPERATOR, "POST", `/api/ops/agents/${agentId}/versions`, {
      bundle: b,
      changeNote: "A draft fix",
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    return j(res.json).version.id as string;
  };

  beforeAll(async () => {
    await H.call(admin("a"), "POST", "/api/connections/testkit/authorize");
    const tpl = await H.call(OPERATOR, "POST", "/api/ops/templates", {
      slug: "records-clerk",
      bundle: bundle(),
    });
    const tid = j(tpl.json).agent.id;
    otherVersionId = j(tpl.json).version.id;
    await H.call(OPERATOR, "POST", `/api/ops/agents/${tid}/versions/${otherVersionId}/publish`);
    const fork = await H.call(OPERATOR, "POST", `/api/ops/templates/${tid}/fork`, {
      clientId: H.A.tenantId,
      serviceName: "Record keeping",
    });
    agentId = j(fork.json).agent.id;
    const v1 = j(fork.json).version.id;
    await H.call(OPERATOR, "PATCH", `/api/ops/agents/${agentId}/operation`, {
      bindings: { testkit: H.A.connectionId },
    });
    await H.call(OPERATOR, "POST", `/api/ops/agents/${agentId}/versions/${v1}/publish`);
    const test = await H.call(
      OPERATOR,
      "POST",
      `/api/ops/agents/${agentId}/versions/${v1}/test-run`,
      { workflow: "fix-record" },
    );
    const testParams = H.instances.started.get(j(test.json).runId);
    if (!testParams) throw new Error("the test run was not started");
    await executeRun(
      deps(),
      testParams,
      cloudflareStepRunner(
        new FakeWorkflowStep(async (_n, type) => {
          const items = await H.t.db.select().from(inboxItem).where(eq(inboxItem.status, "open"));
          const item = items.find((i) => `inbox-${i.id.replace(/-/g, "")}` === type);
          if (!item) throw new Error(`no open item for ${type}`);
          await H.call(OPERATOR, "POST", `/api/ops/inbox/${item.id}/resolve`, {
            decision: "approve",
          });
          return H.instances.events.find((e) => e.event.type === type)?.event.payload;
        }),
      ),
    );
    const act = await H.call(OPERATOR, "POST", `/api/ops/agents/${agentId}/activate`);
    expect(act.status, JSON.stringify(act.json)).toBe(200);
    liveBundle = j((await H.call(OPERATOR, "GET", `/api/ops/agents/${agentId}`)).json).live.bundle;
  });

  it("goes on on a draft from the failed step, reusing what came before and signing the write once", async () => {
    const first = await failedAtWrite();
    const [original] = await H.t.db
      .select()
      .from(externalAction)
      .where(eq(externalAction.runId, first));
    const vid = await draft(withMessage(liveBundle, "internal", "Record fixed on the draft"));
    const writesBefore = H.backend.writes.length;

    const continued = await cont({ runId: first, agentVersionId: vid, reason: "owner", by: "Pia" });
    expect(continued).toMatchObject({ shortId: shortRunId(continued.runId), resumeFrom: "update" });
    const [row] = await H.t.db.select().from(run).where(eq(run.id, continued.runId));
    expect(row).toMatchObject({
      retryOf: first,
      resumeFrom: "update",
      agentVersionId: vid,
      mode: "live",
    });
    expect(readContinuation(row?.trigger)).toEqual({
      of: first,
      reason: "owner",
      by: "Pia",
      signAllWrites: true,
    });

    const seen: string[] = [];
    const result = await executeRun(
      deps(),
      continued.params,
      cloudflareStepRunner(new FakeWorkflowStep(approveAs(admin("a"), seen))),
    );
    expect(result).toEqual(ended());
    // The person's signature on the run continued stands: made once, under its original key.
    expect(seen).toEqual(["approval"]);
    expect(H.backend.writes.slice(writesBefore).map((w) => w.idempotencyKey)).toEqual([
      `${first}:update:0`,
    ]);
    const [after] = await H.t.db
      .select()
      .from(externalAction)
      .where(eq(externalAction.id, original?.id as string));
    expect(after?.status).toBe("done");
    const steps = await H.t.db.select().from(stepRun).where(eq(stepRun.runId, continued.runId));
    expect(steps.find((s) => s.nodeId === "hello")).toMatchObject({
      status: "succeeded",
      summary: `reused from ${shortRunId(first)}`,
    });

    // Once only: a continuation that fails is continued in its turn.
    const again = await refusal({ runId: first, agentVersionId: vid });
    expect([again.code, again.details.existing]).toEqual(["already_continued", continued.runId]);
    // The retry route answers in its own words for it.
    const retried = await H.call(OPERATOR, "POST", `/api/ops/runs/${first}/retry`);
    expect([retried.status, j(retried.json).error.code]).toEqual([409, "already_retried"]);
  });

  it("asks a person for a write on the draft, saying why", async () => {
    const first = await failedAtWrite();
    // The signature is too old to carry: the write is proposed again.
    await H.t.db
      .update(externalAction)
      .set({ approvedAt: new Date(Date.now() - 73 * 3_600_000) })
      .where(eq(externalAction.runId, first));
    const vid = await draft(withMessage(liveBundle, "internal", "Asked again on the draft"));
    const continued = await cont({ runId: first, agentVersionId: vid });
    expect(readContinuation(continued.params.trigger)).toMatchObject({
      reason: "draft",
      signAllWrites: true,
    });
    const seen: string[] = [];
    const result = await executeRun(
      deps(),
      continued.params,
      cloudflareStepRunner(new FakeWorkflowStep(approveAs(admin("a"), seen))),
    );
    expect(result).toEqual(ended());
    expect(seen).toEqual(["external_action", "approval"]);
    const [card] = await H.t.db
      .select()
      .from(inboxItem)
      .where(and(eq(inboxItem.runId, continued.runId), eq(inboxItem.kind, "external_action")));
    const why = (card?.payload as { whyApproval?: { reasons?: string[] } } | undefined)
      ?.whyApproval;
    expect(why?.reasons).toContain("draft");
    expect(H.backend.writes.at(-1)?.idempotencyKey).toBe(`${continued.runId}:update:0`);
  });

  it("refuses what can't be reused on the draft, and versions it can't use", async () => {
    const first = await failedAtWrite();
    // A step before the failed one changed: go on from it instead.
    const changed = await draft(withMessage(liveBundle, "hello", "Hello again"));
    const before = await refusal({ runId: first, agentVersionId: changed });
    expect([before.code, before.status, before.details.steps]).toEqual([
      "changed_before_from",
      422,
      ["hello"],
    ]);
    const fromStep = await refusal({ runId: first, agentVersionId: changed, from: "nowhere" });
    expect(fromStep.code).toBe("from_missing");
    // Help goes only to a step an AI does; the write isn't one.
    const help = await refusal({ runId: first, help: "Use the new id." });
    expect(help.code).toBe("help_not_taken");
    // Another agent's version (the template's) is not this agent's.
    const other = await refusal({ runId: first, agentVersionId: otherVersionId });
    expect([other.code, other.status]).toEqual(["version_not_found", 404]);
    // From the changed step is fine: nothing before it to reuse.
    const ok = await cont({ runId: first, agentVersionId: changed, from: "hello" });
    expect(ok.resumeFrom).toBe("hello");
  });

  it("keeps every write signed when a continuation on a draft is retried", async () => {
    const first = await failedAtWrite();
    const vid = await draft(withMessage(liveBundle, "internal", "Retried on the draft"));
    const continued = await cont({ runId: first, agentVersionId: vid });
    // It failed at the write in its turn.
    await H.t.db
      .update(run)
      .set({ status: "failed", finishedAt: new Date(), error: { nodeId: "update" } })
      .where(eq(run.id, continued.runId));
    const res = await H.call(OPERATOR, "POST", `/api/ops/runs/${continued.runId}/retry`);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const [row] = await H.t.db
      .select()
      .from(run)
      .where(eq(run.id, j(res.json).runId as string));
    expect(row).toMatchObject({ agentVersionId: vid, retryOf: continued.runId });
    expect(readContinuation(row?.trigger)).toMatchObject({
      of: continued.runId,
      reason: "retry",
      signAllWrites: true,
    });
  });

  it("refuses an open run and a run of another client", async () => {
    const res = await H.call(OPERATOR, "POST", `/api/ops/agents/${agentId}/run`, {
      workflow: "fix-record",
    });
    const runId = j(res.json).runId as string;
    const open = await refusal({ runId });
    expect([open.code, open.status]).toEqual(["not_continuable", 409]);
    const elsewhere = await withTenant(H.db, H.B.tenantId, (tx) =>
      continueRun(tx, { runId, tenantIds: [H.B.tenantId] }).then(
        () => null,
        (e: unknown) => e,
      ),
    );
    expect((elsewhere as ContinueRunError).code).toBe("not_found");
  });

  it("keeps a test run's mode and its test person", async () => {
    const first = await failedAtWrite();
    const people = { by: H.operator, email: "op@example.com", phone: null };
    const [r] = await H.t.db.select().from(run).where(eq(run.id, first));
    await H.t.db
      .update(run)
      .set({ mode: "test", trigger: { ...(r?.trigger as object), testPeople: people } })
      .where(eq(run.id, first));
    const continued = await cont({ runId: first });
    expect(continued.params).toMatchObject({ mode: "test", testPeople: people });
    const [row] = await H.t.db.select().from(run).where(eq(run.id, continued.runId));
    expect(row).toMatchObject({ mode: "test", retryOf: first, resumeFrom: "update" });
    expect((row?.trigger as { testPeople?: unknown } | undefined)?.testPeople).toEqual(people);
    // On the run's own live version nothing more is signed than its steps say.
    expect(readContinuation(row?.trigger)).toEqual({ of: first, reason: "retry" });
  });

  it("is what a retry is: the route's answer is unchanged", async () => {
    const first = await failedAtWrite();
    const res = await H.call(OPERATOR, "POST", `/api/ops/runs/${first}/retry`);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const id = j(res.json).runId as string;
    expect(j(res.json)).toEqual({ runId: id, shortId: shortRunId(id), resumeFrom: "update" });
    const [row] = await H.t.db.select().from(run).where(eq(run.id, id));
    expect(readContinuation(row?.trigger)).toMatchObject({ of: first, reason: "retry" });
    expect(H.instances.started.get(id)).toMatchObject({ retryOf: first, resumeFrom: "update" });
  });
});
