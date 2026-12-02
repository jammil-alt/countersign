// v0.25 (ARCHITECTURE §10.26, "Where the conversation happens"): a run's questions from its area
// owner read as one conversation. Each inbox item of it carries the whole thread: the lookups made
// before a question, the question and its answer, the change it proposed and what came of it. The
// portal's holds only the client's own items, in platform words under the owner's name (never a
// note, model or cost: invariant 11); the back office's holds every item of the run.
import { TESTKIT_QUERY_TOOL, TESTKIT_UPDATE_TOOL } from "@countersign/connectors";
import { OwnerThread, ownerThreadText } from "@countersign/core";
import {
  agent,
  agentVersion,
  appUser,
  areaOwner,
  externalAction,
  inboxItem,
  run,
  stepRun,
  withTenant,
} from "@countersign/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, createApiHarness, forbiddenKeys, OPERATOR, testBundle } from "./api.test-helper";
import { clientPeople, tenantRow } from "./notify/people";
import { itemsWaitingCandidates } from "./notify/scan";
import { ensureAreaOwner } from "./owners/store";

const h = await createApiHarness();
afterAll(() => h?.close());

type Listed = { id: string; ownerThread?: unknown };

describe.skipIf(!h)("a run's conversation with its area owner", () => {
  const H = h as NonNullable<typeof h>;
  const db = H.t.db;
  const ids = {} as Record<
    "run" | "other" | "ask1" | "change" | "help" | "ask2" | "plain" | "otherAsk" | "version",
    string
  >;
  const MIN = 60_000;
  const start = Date.now() - 60 * MIN;
  const at = (m: number) => new Date(start + m * MIN);
  let adminName = "";

  beforeAll(async () => {
    const A = H.A.tenantId;
    const [a] = await db
      .insert(agent)
      .values({
        tenantId: A,
        kind: "client",
        slug: "receipts",
        name: "Receipts",
        runStatus: "active",
        stage: "live",
        area: "purchasing",
      })
      .returning();
    if (!a) throw new Error("no agent");
    const [v] = await db
      .insert(agentVersion)
      .values({
        tenantId: A,
        agentId: a.id,
        version: 1,
        bundle: testBundle("Receipts"),
        bundleHash: "hash-receipts",
        status: "live",
        authorType: "operator",
      })
      .returning();
    if (!v) throw new Error("no version");
    ids.version = v.id;
    const owner = await withTenant(db, A, (tx) => ensureAreaOwner(tx, A, "purchasing"));
    // The client renamed the owner after the run: the thread reads its name now.
    await db.update(areaOwner).set({ name: "Pia" }).where(eq(areaOwner.id, owner.ownerId));
    const runOf = async (ownerVersionId: string | null) => {
      const [r] = await db
        .insert(run)
        .values({
          tenantId: A,
          agentId: a.id,
          agentVersionId: v.id,
          workflowSlug: "code-receipts",
          mode: "live",
          status: "waiting",
          trigger: { type: "manual" },
          ownerVersionId,
        })
        .returning();
      if (!r) throw new Error("no run");
      return r.id;
    };
    ids.run = await runOf(owner.versionId);
    ids.other = await runOf(null);
    const [u] = await db
      .select({ name: appUser.name })
      .from(appUser)
      .where(eq(appUser.id, H.A.admin));
    adminName = u?.name ?? "";

    const item = async (values: Partial<typeof inboxItem.$inferInsert>) => {
      const [row] = await db
        .insert(inboxItem)
        .values({
          tenantId: A,
          agentId: a.id,
          kind: "approval",
          title: "t",
          payload: {},
          ...values,
        })
        .returning({ id: inboxItem.id });
      if (!row) throw new Error("no item");
      return row.id;
    };
    // 1. The owner looked up the client's records, then asked; the client admin answered.
    ids.ask1 = await item({
      runId: ids.run,
      subjectType: "oversight_ask",
      subjectId: ids.run,
      assigneeRole: "client_admin",
      title: 'Before we try "Code the receipts" again: Which account?',
      payload: {
        mode: "approve",
        question: "Which account do we book her card to?",
        step: "Code the receipts",
        oversight: { nodeId: "code", seq: 1 },
        ownerLookups: [{ tool: TESTKIT_QUERY_TOOL, count: 3 }],
      },
      status: "resolved",
      resolution: { approved: true, answer: "Use a company liability account", by: H.A.admin },
      resolvedBy: H.A.admin,
      createdAt: at(0),
      resolvedAt: at(5),
    });
    // 2. A step's own question for help, asked of our lead: never in the client's thread.
    ids.help = await item({
      runId: ids.run,
      kind: "request",
      subjectType: "run",
      subjectId: ids.run,
      assigneeRole: "operator",
      title: "Which card is this?",
      payload: { nodeId: "code:help", tried: ["read the receipt"], mode: "ask" },
      createdAt: at(6),
      status: "resolved",
      resolution: { approved: true, answer: "The Amex" },
      resolvedAt: at(7),
    });
    // 3. The owner proposed a change; the client admin approved it, and it was made.
    const [action] = await db
      .insert(externalAction)
      .values({
        tenantId: A,
        connectionId: H.A.connectionId,
        tool: TESTKIT_UPDATE_TOOL,
        runId: ids.run,
        input: { id: "r1", amount: "1.00" },
        idempotencyKey: `${ids.run}:code:owner:2:0`,
        status: "done",
      })
      .returning();
    if (!action) throw new Error("no action");
    ids.change = await item({
      runId: ids.run,
      kind: "external_action",
      subjectType: "external_action",
      subjectId: action.id,
      assigneeRole: "client_admin",
      title: "Update a record",
      payload: {
        tool: TESTKIT_UPDATE_TOOL,
        stepId: "code:owner:2",
        actionId: action.id,
        input: { id: "r1", amount: "1.00" },
      },
      status: "resolved",
      resolution: { approved: true, by: H.A.admin },
      resolvedBy: H.A.admin,
      createdAt: at(10),
      resolvedAt: at(12),
    });
    // 4. Its follow-up, waiting.
    ids.ask2 = await item({
      runId: ids.run,
      subjectType: "oversight_ask",
      subjectId: ids.run,
      assigneeRole: "client_admin",
      title: 'Before we try "Code the receipts" again: What name?',
      payload: {
        mode: "approve",
        question: "What should the new account be called?",
        step: "Code the receipts",
        oversight: { nodeId: "code", seq: 3 },
      },
      createdAt: at(20),
    });
    // Not part of it: a person step of the same run, and another run's question.
    ids.plain = await item({
      runId: ids.run,
      subjectType: "run",
      subjectId: ids.run,
      assigneeRole: "client_admin",
      title: "Check the totals",
      payload: { nodeId: "check", mode: "approve" },
      createdAt: at(21),
    });
    ids.otherAsk = await item({
      runId: ids.other,
      subjectType: "oversight_ask",
      subjectId: ids.other,
      assigneeRole: "client_admin",
      title: "Before we go on: Is this right?",
      payload: { mode: "approve", question: "Is this right?", step: "Read" },
      createdAt: at(22),
    });
  });

  const threadOf = (items: Listed[], id: string) => {
    const found = items.find((i) => i.id === id);
    return found?.ownerThread === undefined ? undefined : OwnerThread.parse(found.ownerThread);
  };

  it("gives the client's open question the run's conversation, its own items only", async () => {
    const res = await H.call(admin("a"), "GET", "/api/inbox");
    expect(res.status).toBe(200);
    const items = (res.json as { items: Listed[] }).items;
    const thread = threadOf(items, ids.ask2);
    expect(thread).toMatchObject({
      runId: ids.run,
      owner: "Pia",
      latestItemId: ids.ask2,
      itemIds: [ids.ask1, ids.change, ids.ask2],
    });
    expect(thread?.lines).toEqual([
      {
        kind: "looked_up",
        at: at(0).toISOString(),
        itemId: ids.ask1,
        entity: "Records",
        source: "Testkit",
        count: 3,
      },
      {
        kind: "asked",
        at: at(0).toISOString(),
        itemId: ids.ask1,
        from: "owner",
        question: "Which account do we book her card to?",
        step: "Code the receipts",
      },
      {
        kind: "answered",
        at: at(5).toISOString(),
        itemId: ids.ask1,
        approved: true,
        answer: "Use a company liability account",
        by: adminName,
      },
      {
        kind: "change",
        at: at(10).toISOString(),
        itemId: ids.change,
        what: expect.any(String),
        status: "made",
        by: adminName,
      },
      {
        kind: "asked",
        at: at(20).toISOString(),
        itemId: ids.ask2,
        from: "owner",
        question: "What should the new account be called?",
        step: "Code the receipts",
      },
    ]);
    // Never the lead's item, a tool's input, a note or a cost.
    const text = JSON.stringify(thread);
    expect(text).not.toContain("Which card is this?");
    expect(text).not.toContain("amount");
    expect(forbiddenKeys(res.json)).toEqual([]);
    // Items of no conversation carry none; another run's question has its own.
    expect(threadOf(items, ids.plain)).toBeUndefined();
    expect(threadOf(items, ids.otherAsk)).toMatchObject({
      owner: null,
      itemIds: [ids.otherAsk],
    });
  });

  it("gives each earlier item of it the same conversation, which says where it went on", async () => {
    const res = await H.call(admin("a"), "GET", "/api/inbox?status=resolved");
    expect(res.status).toBe(200);
    const items = (res.json as { items: Listed[] }).items;
    for (const id of [ids.ask1, ids.change]) {
      expect(threadOf(items, id)).toMatchObject({ latestItemId: ids.ask2 });
    }
  });

  it("gives the back office every item of the run, the lead's question included", async () => {
    const res = await H.call(OPERATOR, "GET", "/api/ops/inbox?assigned=all");
    expect(res.status).toBe(200);
    const items = (res.json as { items: Listed[] }).items;
    const thread = threadOf(items, ids.ask2);
    expect(thread?.itemIds).toEqual([ids.ask1, ids.help, ids.change, ids.ask2]);
    expect(thread?.lines.filter((l) => l.itemId === ids.help)).toEqual([
      {
        kind: "asked",
        at: at(6).toISOString(),
        itemId: ids.help,
        from: "step",
        question: "Which card is this?",
        step: null,
      },
      {
        kind: "answered",
        at: at(7).toISOString(),
        itemId: ids.help,
        approved: true,
        answer: "The Amex",
        by: null,
      },
    ]);
  });

  it("names a follow-up in the client's items-waiting notification", async () => {
    const out = await withTenant(db, H.A.tenantId, async (tx) => {
      const t = await tenantRow(tx, H.A.tenantId);
      if (!t) throw new Error("no tenant");
      const people = (await clientPeople(tx, t)).filter((p) => p.userId === H.A.admin);
      return itemsWaitingCandidates(tx, t, people, new Date());
    });
    const email = out.find((c) => c.channel === "email");
    // The open items: the follow-up, the person step and the other run's first question.
    expect(email?.counts).toMatchObject({ items: 3, followUps: 1 });
  });

  // Build stage 4 (§10.26): a process the owner called is a line of the conversation, from the
  // call's own step run; it is no item of it.
  it("shows a process the owner called as a line, never as one of its items", async () => {
    const [call] = await db
      .insert(stepRun)
      .values({
        tenantId: H.A.tenantId,
        runId: ids.run,
        nodeId: "code:owner:2:call",
        nodeType: "owner_call",
        agentVersionId: ids.version,
        status: "succeeded",
        startedAt: at(15),
        finishedAt: at(16),
        output: {
          process: "ledger/create-account",
          agentId: "a-ledger",
          agentName: "Ledger",
          workflowName: "Create an account",
          input: { name: "Employee reimbursements" },
          test: false,
          calledRunId: "r-called",
          outcome: { status: "succeeded", output: { accountId: "92" } },
        },
      })
      .returning({ id: stepRun.id });
    const res = await H.call(admin("a"), "GET", "/api/inbox");
    expect(res.status).toBe(200);
    const thread = threadOf((res.json as { items: Listed[] }).items, ids.ask2);
    expect(thread).toMatchObject({
      latestItemId: ids.ask2,
      itemIds: [ids.ask1, ids.change, ids.ask2],
    });
    const kinds = thread?.lines.map((l) => l.kind);
    expect(kinds).toEqual(["looked_up", "asked", "answered", "change", "called", "asked"]);
    const line = thread?.lines.find((l) => l.kind === "called");
    expect(line).toEqual({
      kind: "called",
      at: at(15).toISOString(),
      itemId: call?.id,
      process: "Create an account",
      agent: "Ledger",
      status: "succeeded",
    });
    if (line) {
      expect(ownerThreadText(line, "Pia")).toBe("Pia started Create an account on Ledger: done");
    }
    // Only platform facts: never what it was given or what it gave.
    expect(JSON.stringify(thread)).not.toContain("Employee reimbursements");
    expect(JSON.stringify(thread)).not.toContain("accountId");
  });
});
