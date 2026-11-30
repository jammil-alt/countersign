// The sample company in the Sandbox's QuickBooks (POST /api/ops/clients/:id/sample-company/quickbooks,
// owner 2026-11-29), against the fake QuickBooks: a preview says what it would make and what is
// already there; Apply, with the preview's token, makes each record once through its write tool as
// an external action the operator signed, in order (accounts before the bills on them); a second
// run makes nothing; Mezonas' sample vendors and bills are tied to their QuickBooks ids; two
// payments go in after the invoices (half of RB-1003; check 4521 for RB-1002, not applied). Refused
// outside the Sandbox, to client roles, without a QuickBooks, and for a real company.

import { createQboConnector, generateEncryptionKey } from "@countersign/connectors";
import { FAKE_QBO_CLIENT, FAKE_QBO_REALM, fakeQbo } from "@countersign/connectors/testing";
import type { SampleQboResult } from "@countersign/core";
import {
  auditEvent,
  connection,
  externalAction,
  membership,
  tenant,
  transaction,
  vendor,
} from "@countersign/db";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type ApiHarness,
  admin,
  createApiHarness,
  OPERATOR,
  OTHER_OPERATOR,
} from "./api.test-helper";
import { MemoryQboSyncInstances } from "./qbo/instances";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const ENCRYPTION_KEY = generateEncryptionKey();
const qbo = fakeQbo();
const syncs = new MemoryQboSyncInstances();

const h = await createApiHarness({
  connectors: () => [
    createQboConnector({
      ...FAKE_QBO_CLIENT,
      environment: "sandbox",
      fetch: qbo.fetch,
      sleep: async () => {},
    }),
  ],
  env: {
    ENCRYPTION_KEY,
    OAUTH_STATE_SECRET: "state-secret-".repeat(4),
    APP_ORIGIN: "https://staging.mezonas.test",
  },
  qboSync: syncs,
  // A Worker's pool of one: no transaction of the request's is held across the signed writes.
  appDbMax: 1,
});
afterAll(() => h?.close());

describe.skipIf(!h)("the sample company in the Sandbox's QuickBooks", () => {
  const H = h as ApiHarness;
  let sandbox = "";
  let connectionId = "";
  const path = (id: string) => `/api/ops/clients/${id}/sample-company/quickbooks`;
  const call = async (body: unknown, who = OPERATOR, id = sandbox) => {
    const res = await H.call(who, "POST", path(id), body);
    return { status: res.status, json: j(res.json) };
  };
  const preview = async () => {
    const res = await call({});
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    return res.json as SampleQboResult;
  };
  const apply = async (token: string, requestId = crypto.randomUUID()) => {
    const res = await call({ apply: true, confirm: token, requestId });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    return res.json as SampleQboResult;
  };
  const rowOf = (r: SampleQboResult, key: string) => r.rows.find((x) => x.key === key);

  beforeAll(async () => {
    const [row] = await H.t.db
      .insert(tenant)
      .values({ name: "Sandbox", settings: { sandbox: true, connectors_offered: ["qbo"] } })
      .returning();
    sandbox = row?.id as string;
    await H.t.db
      .insert(membership)
      .values({ tenantId: sandbox, userId: H.operator, role: "operator" });
    // Mezonas' side of the sample company, to be tied to QuickBooks.
    const seeded = await H.call(OPERATOR, "POST", `/api/ops/clients/${sandbox}/sample-company`, {});
    expect(seeded.status, JSON.stringify(seeded.json)).toBe(200);
  });

  it("is refused without a QuickBooks, outside the Sandbox, and to anyone but its operators", async () => {
    const none = await call({});
    expect(none.status).toBe(409);
    expect(none.json.error.code).toBe("no_quickbooks");
    const real = await call({}, OPERATOR, H.A.tenantId);
    expect(real.status).toBe(403);
    expect(real.json.error.code).toBe("not_sandbox");
    expect((await call({}, admin("a"))).status).toBe(403);
    expect((await call({}, OTHER_OPERATOR)).status).toBe(404);
    // Apply needs the preview's token and a request id.
    expect((await call({ apply: true })).status).toBe(400);
  });

  it("connects the Sandbox's QuickBooks (the operator's own sign-in)", async () => {
    const start = await H.call(
      OPERATOR,
      "POST",
      `/api/ops/clients/${sandbox}/connections/qbo/authorize`,
    );
    expect(start.status, JSON.stringify(start.json)).toBe(200);
    const state = new URL(j(start.json).redirectUrl).searchParams.get("state") ?? "";
    const done = await H.call(OPERATOR, "POST", "/api/ops/connections/qbo/callback", {
      params: { code: "fixture-code", state, realmId: FAKE_QBO_REALM },
    });
    expect(done.status, JSON.stringify(done.json)).toBe(200);
    connectionId = j(done.json).connection.id;
    await H.settle();
    syncs.started.clear();
  });

  it("is refused for a QuickBooks that isn't an Intuit sandbox company", async () => {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, connectionId));
    const config = row?.config as Record<string, unknown>;
    await H.t.db
      .update(connection)
      .set({ config: { ...config, environment: "production" } })
      .where(eq(connection.id, connectionId));
    try {
      const res = await call({});
      expect(res.status).toBe(409);
      expect(res.json.error.code).toBe("not_intuit_sandbox");
      expect(qbo.apiCalls("POST")).toHaveLength(0);
    } finally {
      await H.t.db.update(connection).set({ config }).where(eq(connection.id, connectionId));
    }
  });

  it("previews: what it would make, what is QuickBooks' own, and what the matrix has off", async () => {
    const before = qbo.apiCalls("POST").length;
    const p = await preview();
    expect(p.applied).toBe(false);
    expect(qbo.apiCalls("POST")).toHaveLength(before);
    expect(p.counts).toMatchObject({ there: 0, created: 0, failed: 0 });
    expect(p.counts.create).toBe(18 + 8 + 3 + 3 + 17 + 10 + 6 + 2);
    expect(rowOf(p, "account:9205")).toMatchObject({
      status: "skip",
      name: "2000 Accounts payable",
    });
    // Two payments after the invoices: half of RB-1003, and check 4521 for RB-1002 not applied.
    expect(rowOf(p, "payment:RB-1003")).toMatchObject({ kind: "payment", status: "create" });
    expect(rowOf(p, "payment:RB-1002")).toMatchObject({
      status: "create",
      name: "Check 4521 for 25000.00, not applied (RB-1002 stays open)",
    });
    const order = p.rows.map((r) => r.key);
    expect(order.indexOf("payment:RB-1003")).toBeGreaterThan(order.indexOf("invoice:RB-1006"));
    expect(rowOf(p, "job:hollis")).toMatchObject({
      kind: "job",
      name: "Hollis kitchen remodel, 418 Birch Lane",
      status: "create",
    });
    expect(rowOf(p, "bill:9301")?.note).toBeNull();
    expect(p.notes.join(" ")).not.toContain("can't record a payment");
    expect(p.notes.join(" ")).toContain("check 4521 for all of it sits unapplied");

    // The connection's matrix with creating vendors and bills off: said before anything is tried.
    await H.t.db
      .update(connection)
      .set({
        permissions: {
          read: "auto",
          create: "approval",
          update: "approval",
          delete: "off",
          entities: { vendor: { create: "off" }, bill: { create: "off" } },
        },
      })
      .where(eq(connection.id, connectionId));
    const off = await preview();
    expect(off.token).toBe(p.token);
    expect(rowOf(off, "bill:9301")?.note).toContain("has creating bills off");
    expect(off.notes.join(" ")).toContain("has creating vendors off");

    // Applying with them off writes none of them, and names why; nothing depending on them is tried.
    const blocked = await apply(off.token);
    expect(rowOf(blocked, "vendor:northfork")).toMatchObject({ outcome: "failed" });
    expect(rowOf(blocked, "vendor:northfork")?.error).toContain("has creating vendors off");
    expect(rowOf(blocked, "bill:9301")?.error).toContain("has creating bills off");
    expect(rowOf(blocked, "purchase:9304")?.error).toContain(
      "Needs Westgate Fuel & Fleet in QuickBooks first",
    );
    expect(blocked.counts.failed).toBe(8 + 7 + 3);
    // The rest went in: accounts, customers and their jobs, items, invoices.
    expect(blocked.counts.created).toBe(18 + 3 + 3 + 17 + 6 + 2);
    expect(qbo.apiCalls("POST", "vendor")).toHaveLength(0);
    expect(qbo.apiCalls("POST", "bill")).toHaveLength(0);
    // The customers made are tied to theirs in Mezonas' directory already.
    expect(blocked.linked).toEqual({ vendors: 0, organizations: 3, transactions: 0 });
  });

  it("applies once, in order, each record an external action the operator signed", async () => {
    // The operator opens the writes on the Sandbox's connection (its access page).
    await H.t.db
      .update(connection)
      .set({ permissions: { read: "auto", create: "approval", update: "approval", delete: "off" } })
      .where(eq(connection.id, connectionId));
    // The first sync's claim, never run here, let go: a sync can start again.
    await H.settle();
    await H.t.db.execute(
      sql`update connection set sync_cursor = sync_cursor - 'running' - 'pending' where id = ${connectionId}`,
    );
    syncs.started.clear();
    const p = await preview();
    expect(p.counts).toMatchObject({ create: 8 + 7 + 3, there: 18 + 3 + 3 + 17 + 6 + 2 });
    // A stale token is refused: Apply signs exactly the preview the operator saw.
    expect(
      (await call({ apply: true, confirm: "0".repeat(32), requestId: crypto.randomUUID() })).json
        .error.code,
    ).toBe("preview_changed");
    const requestId = crypto.randomUUID();
    const done = await apply(p.token, requestId);
    expect(done.applied).toBe(true);
    const failed = done.rows.filter((r) => r.outcome === "failed");
    expect(failed, JSON.stringify(failed)).toEqual([]);
    expect(done.counts.created).toBe(p.counts.create);

    // Each record once, signed by the operator: no run, no agent.
    const actions = await H.t.db
      .select()
      .from(externalAction)
      .where(and(eq(externalAction.tenantId, sandbox), eq(externalAction.status, "done")));
    expect(actions).toHaveLength(18 + 8 + 3 + 3 + 17 + 10 + 6 + 2);
    for (const a of actions) {
      expect(a).toMatchObject({ runId: null, agentVersionId: null, approvedBy: H.operator });
      expect(a.idempotencyKey).toMatch(/^signed:sample-qbo:/);
    }
    expect(actions.filter((a) => a.idempotencyKey.includes(requestId))).toHaveLength(
      done.counts.created,
    );

    // A bill on the accounts and vendor just made, its lines adding up in decimal.
    const bill = rowOf(done, "bill:9301");
    const raw = qbo.get("Bill", bill?.qboId as string);
    expect(raw).toMatchObject({
      DocNumber: "NF-44817",
      VendorRef: { value: rowOf(done, "vendor:northfork")?.qboId },
      TotalAmt: 2038.5,
    });
    const lumber = rowOf(done, "account:9212")?.qboId;
    expect((raw?.Line as unknown[] | undefined)?.[0]).toMatchObject({
      AccountBasedExpenseLineDetail: { AccountRef: { value: lumber } },
    });
    // A job under its customer, and an invoice to it more than 30 days overdue, not sent.
    const job = qbo.get("Customer", rowOf(done, "job:hollis")?.qboId as string);
    expect(job).toMatchObject({
      Job: true,
      ParentRef: { value: rowOf(done, "customer:hollis")?.qboId },
    });
    expect(job?.PrimaryEmailAddr).toEqual({ Address: "evan.hollis@mail.example.com" });
    const inv = qbo.get("Invoice", rowOf(done, "invoice:RB-1001")?.qboId as string);
    expect(inv).toMatchObject({ TotalAmt: 8400, Balance: 8400, EmailStatus: "NotSet" });
    const today = new Date().toISOString().slice(0, 10);
    const overdue = done.rows
      .filter((r) => r.kind === "invoice")
      .map((r) => qbo.get("Invoice", r.qboId as string))
      .filter((i) => Date.parse(today) - Date.parse(String(i?.DueDate)) > 30 * 86_400_000);
    expect(overdue.map((i) => i?.DocNumber).sort()).toEqual(["RB-1001", "RB-1002", "RB-1003"]);
    // RB-1003 half paid: still open and overdue, with a smaller balance.
    const rb1003 = qbo.get("Invoice", rowOf(done, "invoice:RB-1003")?.qboId as string);
    expect(rb1003).toMatchObject({ TotalAmt: 5450, Balance: 2725 });
    const part = qbo.get("Payment", rowOf(done, "payment:RB-1003")?.qboId as string);
    expect(part).toMatchObject({
      CustomerRef: { value: rowOf(done, "job:lakeview")?.qboId },
      TotalAmt: 2725,
      UnappliedAmt: 0,
      PaymentRefNum: "2207",
      Line: [{ Amount: 2725, LinkedTxn: [{ TxnId: rb1003?.Id, TxnType: "Invoice" }] }],
    });
    // RB-1002 open in full while check 4521 for all of it sits unapplied on the customer's
    // account, received a week ago: "we paid last week".
    const rb1002 = qbo.get("Invoice", rowOf(done, "invoice:RB-1002")?.qboId as string);
    expect(rb1002).toMatchObject({ TotalAmt: 25000, Balance: 25000 });
    const check = qbo.get("Payment", rowOf(done, "payment:RB-1002")?.qboId as string);
    expect(check).toMatchObject({
      CustomerRef: { value: rowOf(done, "job:maplecourt")?.qboId },
      TotalAmt: 25000,
      UnappliedAmt: 25000,
      PaymentRefNum: "4521",
      Line: [],
      TxnDate: new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10),
    });
    expect(String(check?.PrivateNote)).toContain("[Mezonas ridgeline-payment-4521]");
    // A card purchase on the fuel card, marked so a second run finds it.
    const fuel = qbo.get("Purchase", rowOf(done, "purchase:9304")?.qboId as string);
    expect(fuel).toMatchObject({
      PaymentType: "CreditCard",
      AccountRef: { value: rowOf(done, "account:9207")?.qboId },
    });
    expect(String(fuel?.PrivateNote)).toContain("[Mezonas ridgeline-9304]");
    // A product with its purchase cost.
    expect(qbo.get("Item", rowOf(done, "item:bb34")?.qboId as string)).toMatchObject({
      Name: "Baltic birch 3/4 BB/BB 5x5",
      Type: "NonInventory",
      Sku: "RB-BB34",
      PurchaseCost: 64.8,
    });

    // Mezonas' sample tied to QuickBooks: a sync matches them rather than adding them again.
    expect(done.linked).toEqual({ vendors: 8, organizations: 8, transactions: 10 });
    const [northfork] = await H.t.db
      .select()
      .from(vendor)
      .where(and(eq(vendor.tenantId, sandbox), eq(vendor.name, "Northfork Lumber Co.")));
    expect(northfork?.externalRefs.qbo).toBe(rowOf(done, "vendor:northfork")?.qboId);
    const [nf] = await H.t.db
      .select()
      .from(transaction)
      .where(
        and(
          eq(transaction.tenantId, sandbox),
          eq(transaction.memo, "Hollis kitchen: boxes and face frames"),
        ),
      );
    expect(nf?.externalId).toBe(`Bill:${bill?.qboId}`);
    // The connection syncs, so Mezonas' records catch up.
    await H.settle();
    expect([...syncs.started.values()]).toContainEqual({
      tenantId: sandbox,
      connectionId,
      reason: "operator",
    });

    // The same Apply again (a double click): nothing new, nothing sent.
    const posts = qbo.apiCalls("POST").length;
    const again = await call({ apply: true, confirm: p.token, requestId });
    expect(again.status).toBe(409);
    expect(qbo.apiCalls("POST")).toHaveLength(posts);

    // A second run finds everything there and makes nothing.
    const second = await preview();
    expect(second.counts.create).toBe(0);
    expect(second.counts.there).toBe(18 + 8 + 3 + 3 + 17 + 10 + 6 + 2);
    expect(rowOf(second, "payment:RB-1002")).toMatchObject({
      status: "there",
      qboId: rowOf(done, "payment:RB-1002")?.qboId,
    });
    expect(rowOf(second, "bill:9301")).toMatchObject({ status: "there", qboId: bill?.qboId });
    const twice = await apply(second.token);
    expect(twice.counts.created).toBe(0);
    expect(twice.linked).toEqual({ vendors: 0, organizations: 0, transactions: 0 });
    expect(qbo.apiCalls("POST")).toHaveLength(posts);

    const audits = await H.t.db.select().from(auditEvent).where(eq(auditEvent.tenantId, sandbox));
    expect(audits.some((a) => JSON.stringify(a).includes("sample-company/quickbooks"))).toBe(true);
  });
});
