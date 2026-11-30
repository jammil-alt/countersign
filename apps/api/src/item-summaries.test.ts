// Item summaries (owner, 2026-11-30): each change and question a run makes gets a sentence or two
// from a small model in the background, shown on the run page and the Desk above the item's
// details. Against a real database as cs_worker: one summary per item (a change's card reads its
// action's), only what the portal may show goes to the model, a failure is tried again later, a
// client in HIPAA mode is never sent, the cost is ours, and one client's items never reach
// another's summaries.

import { ComplianceRefusal } from "@countersign/core";
import {
  agent,
  agentVersion,
  externalAction,
  inboxItem,
  itemSummary,
  meteredUsage,
  run,
} from "@countersign/db";
import { FakeModel, type LlmTransport } from "@countersign/llm";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type ApiHarness, admin, createApiHarness, OPERATOR, testBundle } from "./api.test-helper";
import {
  ITEM_SUMMARY_MAX_TRIES,
  ITEM_SUMMARY_RETRY_MS,
  itemSummaryPass,
  summarizeItems,
} from "./runs/item-summaries";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

const h = await createApiHarness();
afterAll(() => h?.close());

const answer = (summary: string) => ({ toolUse: { name: "write_summary", input: { summary } } });

describe.skipIf(!h)("item summaries", () => {
  const H = h as ApiHarness;
  const owner = H.t.db;
  const ids = {} as Record<"runA" | "runB" | "question" | "action" | "card" | "questionB", string>;

  async function addRun(tenantId: string, slug: string) {
    const [a] = await owner
      .insert(agent)
      .values({ tenantId, kind: "client", slug, name: "Receipt clerk", stage: "live" })
      .returning();
    if (!a) throw new Error("no agent");
    const [v] = await owner
      .insert(agentVersion)
      .values({
        tenantId,
        agentId: a.id,
        version: 1,
        bundle: testBundle("Receipt clerk"),
        bundleHash: `hash-${slug}`,
        status: "live",
        authorType: "operator",
      })
      .returning();
    if (!v) throw new Error("no version");
    const [r] = await owner
      .insert(run)
      .values({
        tenantId,
        agentId: a.id,
        agentVersionId: v.id,
        workflowSlug: "fix-record",
        mode: "live",
        status: "waiting",
        trigger: { type: "manual" },
        startedAt: new Date(),
      })
      .returning();
    if (!r) throw new Error("no run");
    return { runId: r.id, agentId: a.id };
  }

  beforeAll(async () => {
    const A = await addRun(H.A.tenantId, "summary-clerk");
    const B = await addRun(H.B.tenantId, "summary-clerk");
    ids.runA = A.runId;
    ids.runB = B.runId;
    const [q] = await owner
      .insert(inboxItem)
      .values({
        tenantId: H.A.tenantId,
        kind: "request",
        agentId: A.agentId,
        runId: A.runId,
        assigneeRole: "client_admin",
        title: "None of the receipts could be coded. Book them by hand, or say what is missing.",
        payload: {
          from: "Dana Whitfield",
          whyNotCoded: "Paid with her own card or the company Visa: the two disagree.",
          // Never shown in the portal, so never sent for a summary.
          costUsd: "0.6700",
        },
      })
      .returning();
    const [action] = await owner
      .insert(externalAction)
      .values({
        tenantId: H.A.tenantId,
        connectionId: H.A.connectionId,
        tool: "testkit.write",
        runId: A.runId,
        input: { to: "dana@example.com", text: "Which job was the Hicks Hardware receipt for?" },
        idempotencyKey: `${A.runId}:email:0`,
        status: "proposed",
      })
      .returning();
    if (!q || !action) throw new Error("no items");
    const [card] = await owner
      .insert(inboxItem)
      .values({
        tenantId: H.A.tenantId,
        kind: "external_action",
        agentId: A.agentId,
        runId: A.runId,
        subjectType: "external_action",
        subjectId: action.id,
        assigneeRole: "client_admin",
        title: "Send an email",
        payload: { tool: "testkit.write", input: action.input, actionId: action.id },
      })
      .returning();
    const [qB] = await owner
      .insert(inboxItem)
      .values({
        tenantId: H.B.tenantId,
        kind: "request",
        agentId: B.agentId,
        runId: B.runId,
        assigneeRole: "client_admin",
        title: "Client B's question",
        payload: {},
      })
      .returning();
    if (!card || !qB) throw new Error("no card");
    ids.question = q.id;
    ids.action = action.id;
    ids.card = card.id;
    ids.questionB = qB.id;
  });

  const rows = () =>
    owner
      .select()
      .from(itemSummary)
      .where(eq(itemSummary.tenantId, H.A.tenantId))
      .orderBy(itemSummary.subjectType);

  it("summarizes a client's new change and question once, the change card through its action", async () => {
    const model = new FakeModel([
      answer("We emailed Dana to ask which job the Hicks Hardware receipt ($69.28) was for."),
      answer(
        "The Hicks Hardware receipt couldn't be booked.\n* Paid with the company Visa or Dana's own card?",
      ),
    ]);
    const at = new Date();
    const made = await summarizeItems(
      { db: H.db, transport: model, platform: H.platform },
      H.A.tenantId,
      at,
    );
    expect(made).toBe(2);
    expect(model.requests).toHaveLength(2);
    const sent = JSON.stringify(model.requests);
    // The item goes to the model fenced, as data, and without what the portal never shows.
    expect(sent).toContain("untrusted-data");
    expect(sent).toContain("Dana Whitfield");
    expect(sent).not.toContain("0.6700");
    expect(sent).not.toContain("Client B");
    const stored = await rows();
    expect(stored.map((r) => [r.subjectType, r.subjectId, r.status])).toEqual([
      ["external_action", ids.action, "done"],
      ["inbox_item", ids.question, "done"],
    ]);
    // Bullets come back as "- " lines.
    expect(stored[1]?.summary).toBe(
      "The Hicks Hardware receipt couldn't be booked.\n- Paid with the company Visa or Dana's own card?",
    );
    // Nothing left: a second pass sends nothing.
    const again = new FakeModel([]);
    expect(
      await summarizeItems(
        { db: H.db, transport: again, platform: H.platform },
        H.A.tenantId,
        new Date(),
      ),
    ).toBe(0);
    expect(again.requests).toHaveLength(0);
  });

  it("records the calls as ours, on the client", async () => {
    const metered = await owner
      .select()
      .from(meteredUsage)
      .where(
        and(eq(meteredUsage.tenantId, H.A.tenantId), eq(meteredUsage.source, "item_summaries")),
      );
    expect(metered.length).toBeGreaterThanOrEqual(2);
  });

  it("shows the summaries on the run page and the Desk, the change card with its action's", async () => {
    const page = await H.call(OPERATOR, "GET", `/api/ops/runs/${ids.runA}?client=${H.A.tenantId}`);
    expect(page.status, JSON.stringify(page.json)).toBe(200);
    const body = j(page.json);
    const action = body.actions.find((a: { id: string }) => a.id === ids.action);
    expect(action.summary).toContain("emailed Dana");
    const card = body.inbox.find((i: { id: string }) => i.id === ids.card);
    expect(card.summary).toBe(action.summary);
    const question = body.inbox.find((i: { id: string }) => i.id === ids.question);
    expect(question.summary).toContain("couldn't be booked");

    const desk = await H.call(admin("a"), "GET", "/api/inbox?status=open");
    expect(desk.status, JSON.stringify(desk.json)).toBe(200);
    const items = j(desk.json).items as { id: string; summary?: string | null }[];
    expect(items.find((i) => i.id === ids.question)?.summary).toContain("couldn't be booked");
    expect(items.find((i) => i.id === ids.card)?.summary).toBe(action.summary);
  });

  it("tries a failure again later, up to its limit, and never sends a HIPAA client's item", async () => {
    const [later] = await owner
      .insert(inboxItem)
      .values({
        tenantId: H.A.tenantId,
        kind: "approval",
        runId: ids.runA,
        assigneeRole: "client_admin",
        title: "Approve the Ferguson bill",
        payload: {},
      })
      .returning();
    if (!later) throw new Error("no item");
    const failing: LlmTransport = new FakeModel([{ error: new Error("overloaded") }]);
    const at = new Date();
    expect(
      await summarizeItems(
        { db: H.db, transport: failing, platform: H.platform },
        H.A.tenantId,
        at,
      ),
    ).toBe(0);
    const of = async () =>
      (await rows()).find((r) => r.subjectId === later.id) as typeof itemSummary.$inferSelect;
    expect(await of()).toMatchObject({ status: "failed", summary: null, tries: 1 });
    // Not again before its time.
    const early = new FakeModel([]);
    await summarizeItems({ db: H.db, transport: early, platform: H.platform }, H.A.tenantId, at);
    expect(early.requests).toHaveLength(0);
    // After it, once more, and it is done.
    const next = new FakeModel([answer("Approve the Ferguson bill for $1,240.")]);
    await summarizeItems(
      { db: H.db, transport: next, platform: H.platform },
      H.A.tenantId,
      new Date(at.getTime() + ITEM_SUMMARY_RETRY_MS + 1000),
    );
    expect(await of()).toMatchObject({ status: "done", tries: 2 });
    expect(ITEM_SUMMARY_MAX_TRIES).toBeGreaterThan(1);

    // HIPAA mode: the client's transport refuses before anything is sent; never tried again.
    const [held] = await owner
      .insert(inboxItem)
      .values({
        tenantId: H.A.tenantId,
        kind: "request",
        runId: ids.runA,
        assigneeRole: "client_admin",
        title: "A patient's bill",
        payload: {},
      })
      .returning();
    if (!held) throw new Error("no item");
    const refusing = new FakeModel([{ error: new ComplianceRefusal("no BAA") }]);
    await summarizeItems({ db: H.db, transport: refusing, platform: H.platform }, H.A.tenantId, at);
    const skipped = (await rows()).find((r) => r.subjectId === held.id);
    expect(skipped).toMatchObject({ status: "skipped", summary: null });
    const later2 = new FakeModel([]);
    await summarizeItems(
      { db: H.db, transport: later2, platform: H.platform },
      H.A.tenantId,
      new Date(at.getTime() + 2 * ITEM_SUMMARY_RETRY_MS),
    );
    expect(later2.requests).toHaveLength(0);
  });

  it("goes client by client, each on its own transport, within the budget", async () => {
    const transports = new Map<string, FakeModel>();
    const made = await itemSummaryPass(
      {
        db: H.db,
        platform: H.platform,
        clients: [H.A.tenantId, H.B.tenantId],
        transportFor: (tenantId) => {
          const m = new FakeModel([answer("Client B's agent asks a question.")]);
          transports.set(tenantId, m);
          return m;
        },
        report: (_tenantId, error) => {
          throw error;
        },
      },
      new Date(),
    );
    expect(made).toBe(1);
    expect(transports.get(H.A.tenantId)?.requests).toHaveLength(0);
    expect(JSON.stringify(transports.get(H.B.tenantId)?.requests)).toContain("Client B's question");
    const [b] = await owner
      .select()
      .from(itemSummary)
      .where(eq(itemSummary.subjectId, ids.questionB));
    expect(b).toMatchObject({ tenantId: H.B.tenantId, status: "done" });
  });
});
