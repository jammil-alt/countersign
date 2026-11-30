// QuickBooks Online through the API (plan M9), against the fake QuickBooks (no live Intuit): the
// client admin signs in through Intuit's registered callback path; sync stores raw records once,
// maps bills, purchases and vendor credits with their lines and vendors in decimal, stores
// attachments once and links them; CDC brings new, changed and deleted records; the signed webhook
// starts a sync; agents itemize a bill (total unchanged), update a memo and attach the invoice,
// each only after approval, once, with the before state; a stale SyncToken or a changed total is
// refused; grants and human release hold; disconnect revokes at Intuit; no token in any response.

import {
  ContentStore,
  createQboConnector,
  generateEncryptionKey,
  QBO_TOOLS,
  qboWebhookSignature,
  TokenRefreshError,
} from "@countersign/connectors";
import {
  FAKE_QBO_CLIENT,
  FAKE_QBO_REALM,
  fakeQbo,
  QBO_FIXTURES,
} from "@countersign/connectors/testing";
import {
  AgentBundle,
  type AgentBundleInput,
  FINDING_SUBJECT,
  FINGERPRINT_KEY,
  findingFingerprint,
} from "@countersign/core";
import {
  agent,
  agentVersion,
  connection,
  connectionChange,
  document,
  event,
  externalAction,
  inboxItem,
  ledgerAccount,
  ledgerDimension,
  qboWebhookEvent,
  rawRecord,
  run,
  transaction,
  transactionLine,
  vendor,
  withTenant,
} from "@countersign/db";
import { storeDocument } from "@countersign/documents";
import { FakeModel } from "@countersign/llm";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import cdcFixture from "../../../fixtures/qbo/webhook-notification.json";
import {
  type ApiHarness,
  admin,
  allowForAgent,
  createApiHarness,
  ended,
  FakeWorkflowStep,
  OPERATOR,
  user,
  v5Workflow,
} from "./api.test-helper";
import { MemoryQboSyncInstances, type QboSyncParams } from "./qbo/instances";
import { dispatchByIds, runQboSync } from "./qbo/sync";
import { credentialsFor, executeRun } from "./runs/execute";
import { cloudflareStepRunner } from "./runs/step-runner";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const ENCRYPTION_KEY = generateEncryptionKey();
const ORIGIN = "https://staging.mezonas.test";
const VERIFIER = "qbo-verifier-token";
const qbo = fakeQbo();
const syncs = new MemoryQboSyncInstances();
/** Every response body the tests saw, checked for tokens at the end. */
const seen: string[] = [];

const h = await createApiHarness({
  connectors: () => [
    createQboConnector({
      ...FAKE_QBO_CLIENT,
      environment: "sandbox",
      webhookVerifier: VERIFIER,
      fetch: qbo.fetch,
      sleep: async () => {},
    }),
  ],
  env: {
    ENCRYPTION_KEY,
    OAUTH_STATE_SECRET: "state-secret-".repeat(4),
    APP_ORIGIN: ORIGIN,
    QBO_WEBHOOK_VERIFIER: VERIFIER,
  },
  qboSync: syncs,
  // A Worker's pool of one: the ledger's signed change and the sign-in's exchange hold no
  // transaction of the request's while they open their own.
  appDbMax: 1,
});
afterAll(() => h?.close());

describe.skipIf(!h)("QuickBooks Online through the API", () => {
  const H = h as ApiHarness;
  let connectionId = "";
  let bundleCount = 0;

  async function call(
    who: string | null,
    method: string,
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ) {
    const res = await H.call(who, method, path, body, headers);
    seen.push(JSON.stringify(res.json));
    return res;
  }

  const syncDeps = () => ({
    db: H.db,
    platform: H.platform,
    content: new ContentStore(H.objects),
    credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY }),
  });
  const inline = { do: <T>(_name: string, fn: () => Promise<T>) => fn() };
  /**
   * Lets go of the connection's sync claim (v0.12 W1-H): the syncs these tests start are run
   * inline with runQboSync, not as instances that end and let go.
   */
  const forgetClaims = () =>
    H.t.db.execute(
      sql`update connection set sync_cursor = sync_cursor - 'running' - 'pending' where id = ${connectionId}`,
    );
  const sync = (dispatch?: (ids: string[]) => Promise<unknown>) =>
    runQboSync(
      syncDeps(),
      { tenantId: H.A.tenantId, connectionId, reason: "operator" },
      inline,
      dispatch,
    );

  const runDeps = () => ({
    db: H.db,
    platform: H.platform,
    transport: new FakeModel(),
    instances: H.instances,
    credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY }),
    documents: { content: new ContentStore(H.objects) },
  });

  /** Approves every item the run waits on, as client A's admin; `before` runs first. */
  function approver(before: () => Promise<void> | void = () => {}) {
    return new FakeWorkflowStep(async (_name, type) => {
      await before();
      const res = await call(admin("a"), "GET", "/api/inbox");
      const item = j(res.json).items.find(
        (i: { id: string }) => `inbox-${i.id.replace(/-/g, "")}` === type,
      );
      if (!item) throw new Error(`no open item for ${type}`);
      const done = await call(admin("a"), "POST", `/api/inbox/${item.id}/resolve`, {
        decision: "approve",
      });
      expect(done.status, JSON.stringify(done.json)).toBe(200);
      return H.instances.events.find((e) => e.event.type === type)?.event.payload;
    });
  }

  function bundle(
    steps: unknown[],
    extraTools: string[],
    skills: string[] = [],
    on: unknown = { type: "manual", input: {} },
  ): AgentBundle {
    return AgentBundle.parse({
      schemaVersion: 1,
      definition: {
        schemaVersion: 2,
        identity: {
          name: "Books clerk",
          role: "keeps the books",
          mission: "match bills to invoices",
        },
        kind: "functional",
        model: { id: "claude-opus-5-5", maxTokens: 1024 },
        instructions: "Only do what the workflow says.",
        skills: skills.map((skill) => ({ skill, settings: {} })),
        extraTools,
        canCommand: [],
        permissions: { mode: "suggest_only" },
        budgets: { maxSteps: 6, maxCostUsd: "0.10" },
        memory: { enabled: false },
      },
      workflows: [
        {
          slug: "main",
          name: "Main",
          workflow: v5Workflow(steps, { triggers: [{ id: "trg", on }] }),
        },
      ],
    } as AgentBundleInput);
  }

  async function makeAgent(b: AgentBundle): Promise<string> {
    bundleCount += 1;
    const created = await call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/agents`, {
      slug: `books-${bundleCount}`,
      bundle: b,
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    const id = j(created.json).agent.id as string;
    expect(
      (
        await call(OPERATOR, "PATCH", `/api/ops/agents/${id}/operation`, {
          bindings: { qbo: connectionId },
        })
      ).status,
    ).toBe(200);
    // Connectors C4: the client admin allows what this agent needs on QuickBooks.
    await allowForAgent(H, admin("a"), connectionId, id);
    const pub = await call(
      OPERATOR,
      "POST",
      `/api/ops/agents/${id}/versions/${j(created.json).version.id}/publish`,
    );
    expect(pub.status, JSON.stringify(pub.json)).toBe(200);
    await H.t.db.update(agent).set({ runStatus: "active" }).where(eq(agent.id, id));
    return id;
  }

  async function start(agentId: string) {
    const res = await call(OPERATOR, "POST", `/api/ops/agents/${agentId}/run`, {
      workflow: "main",
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const params = H.instances.started.get(j(res.json).runId);
    if (!params) throw new Error("not started");
    return params;
  }

  async function actionsOf(runId: string) {
    return H.t.db.select().from(externalAction).where(eq(externalAction.runId, runId));
  }

  const findBill = (id: string) => ({
    id: "find",
    name: "Find the bill",
    client: { visible: true, label: "Found the bill" },
    kind: "do",
    doneBy: "rules",
    uses: { type: "action", action: "qbo.bill.query" },
    input: { ids: [id] },
  });
  const _B = "{{steps.find.output.bills.0";

  beforeAll(async () => {
    const offer = await call(OPERATOR, "PUT", `/api/ops/clients/${H.A.tenantId}/connectors`, {
      offered: ["testkit", "qbo"],
    });
    expect(offer.status, JSON.stringify(offer.json)).toBe(200);
  });

  it("signs in through Intuit's registered callback path; tokens go to the vault only", async () => {
    const list = await call(admin("a"), "GET", "/api/connections");
    expect(
      j(list.json).connections.find((c: { connector: string }) => c.connector === "qbo"),
    ).toMatchObject({ name: "QuickBooks Online", available: true, connection: null });
    // The operator can't sign a client in.
    expect((await call(OPERATOR, "POST", "/api/connections/qbo/authorize")).status).toBe(403);
    expect((await call(user("a"), "POST", "/api/connections/qbo/authorize")).status).toBe(403);

    const start = await call(admin("a"), "POST", "/api/connections/qbo/authorize");
    expect(start.status, JSON.stringify(start.json)).toBe(200);
    const redirect = new URL(j(start.json).redirectUrl);
    expect(redirect.origin + redirect.pathname).toBe("https://appcenter.intuit.com/connect/oauth2");
    expect(redirect.searchParams.get("redirect_uri")).toBe(
      `${ORIGIN}/api/connections/qbo/callback`,
    );
    expect(redirect.searchParams.get("scope")).toBe("com.intuit.quickbooks.accounting");
    const state = redirect.searchParams.get("state") ?? "";

    // Intuit sends the browser to the registered API path, which hands on to the portal page.
    const query = `code=fixture-code&state=${encodeURIComponent(state)}&realmId=${FAKE_QBO_REALM}`;
    const bounce = await H.call(null, "GET", `/api/connections/qbo/callback?${query}`);
    expect(bounce.status).toBe(302);
    expect(bounce.headers.get("location")).toBe(`/connections/qbo/callback?${query}`);

    // The portal page posts the parameters in the admin's session; another client can't land them.
    // Connectors C4: QuickBooks is live, so every client may connect it; the state, bound to
    // client A and its admin, is what refuses client B's session, and nothing is stored for B.
    const params = { code: "fixture-code", state, realmId: FAKE_QBO_REALM };
    expect(
      (await call(admin("b"), "POST", "/api/connections/qbo/callback", { params })).status,
    ).toBe(400);
    expect(
      await H.t.db
        .select()
        .from(connection)
        .where(and(eq(connection.tenantId, H.B.tenantId), eq(connection.connector, "qbo"))),
    ).toEqual([]);
    const done = await call(admin("a"), "POST", "/api/connections/qbo/callback", { params });
    expect(done.status, JSON.stringify(done.json)).toBe(200);
    expect(j(done.json).connection.connection).toMatchObject({
      status: "connected",
      externalAccountId: FAKE_QBO_REALM,
      accountName: "Harbor Millwork (sandbox)",
    });
    connectionId = j(done.json).connection.connection.id;
    const exchange = qbo.requests.find((r) => r.url.includes("tokens/bearer"));
    expect(exchange?.body).toContain(
      `redirect_uri=${encodeURIComponent(`${ORIGIN}/api/connections/qbo/callback`)}`,
    );

    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, connectionId));
    expect(row).toMatchObject({ connectedBy: H.A.admin, externalAccountId: FAKE_QBO_REALM });
    // Connectors C2 (docs/connectors-plan.md §5.1): it starts low risk: reads on, only attaching a
    // document and a note on an invoice ask first, every other write off, delete off.
    expect(row?.permissions).toMatchObject({
      read: "auto",
      create: "approval",
      update: "approval",
      delete: "off",
      entities: expect.objectContaining({
        bill: expect.objectContaining({ create: "off", update: "off" }),
        vendor: expect.objectContaining({ create: "off" }),
        // Owner, 2026-11-29: invoices, customers and items gain create, off at the start.
        invoice: { create: "off", scope: { update: "notes_only" } },
        customer: { create: "off" },
        item: expect.objectContaining({ create: "off" }),
        // And payments (qbo.payment.create).
        payment: { create: "off" },
      }),
    });
    expect(row?.permissions.entities?.attachment?.create).not.toBe("off");
    expect(row?.config).toMatchObject({
      accountName: "Harbor Millwork (sandbox)",
      environment: "sandbox",
    });
    const sealed = JSON.stringify(row?.credentialsEncrypted);
    expect(sealed).not.toContain(QBO_FIXTURES.tokenCode.access_token);
    expect(sealed).not.toContain(QBO_FIXTURES.tokenCode.refresh_token);

    // The first sync starts once the client is connected.
    await H.settle();
    expect([...syncs.started.values()]).toContainEqual({
      tenantId: H.A.tenantId,
      connectionId,
      reason: "connected",
    });
  });

  it("syncs: raw records once, transactions with lines and vendors in decimal, attachments linked", async () => {
    const first = await sync();
    expect(first.skipped).toBeUndefined();
    expect(first.stored).toBeGreaterThanOrEqual(13);
    expect(first.documents).toBe(1);

    const txns = await H.t.db
      .select()
      .from(transaction)
      .where(eq(transaction.tenantId, H.A.tenantId))
      .orderBy(asc(transaction.externalId));
    expect(txns.map((t) => [t.externalId, t.kind, t.total, t.status])).toEqual([
      ["Bill:145", "bill", "1352.7500", "needs_doc"],
      ["Bill:146", "bill", "961.2500", "doc_found"],
      ["Purchase:201", "purchase", "214.6000", "needs_doc"],
      ["Purchase:202", "purchase", "48.1000", "needs_doc"],
      ["Purchase:203", "vendor_credit", "32.0000", "needs_doc"],
      ["VendorCredit:301", "vendor_credit", "45.0000", "needs_doc"],
    ]);
    const bill146 = txns.find((t) => t.externalId === "Bill:146");
    const lines = await H.t.db
      .select()
      .from(transactionLine)
      .where(eq(transactionLine.transactionId, bill146?.id ?? ""))
      .orderBy(asc(transactionLine.lineNo));
    expect(
      lines.map((l) => [l.detailType, l.itemRef ?? l.accountRef, l.qty, l.unitPrice, l.amount]),
    ).toEqual([
      ["item", "White oak 4/4 FAS", "95.0000", "8.7500", "831.2500"],
      ["account", "Freight In", null, null, "130.0000"],
    ]);
    const vendors = await H.t.db.select().from(vendor).where(eq(vendor.tenantId, H.A.tenantId));
    const nwp = vendors.find((v) => v.name === "Northwest Plywood Supply");
    expect(nwp?.externalRefs).toEqual({ qbo: "56" });
    // "Northwest Plywood Supply, Inc." is the same name once normalized: no alias needed.
    expect(nwp?.aliases).toEqual([]);
    expect(txns.find((t) => t.externalId === "Bill:145")?.vendorId).toBe(nwp?.id);

    // The attachment of bill 146 is a document from the connector, linked to its transaction.
    const docs = await H.t.db.select().from(document).where(eq(document.tenantId, H.A.tenantId));
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({
      source: "connector",
      connectionId,
      filename: "cascade-77812.pdf",
      transactionId: bill146?.id,
      meta: { via: "qbo", attachableId: "5000000000000401" },
    });
    // History raises nothing: no transaction or document event waits to start runs.
    const pending = await H.t.db.select().from(event).where(eq(event.tenantId, H.A.tenantId));
    expect(pending.filter((e) => e.dispatchedAt === null)).toEqual([]);

    // Again: nothing new is stored (raw records once per entity, id and SyncToken).
    const rawCount = (
      await H.t.db.select().from(rawRecord).where(eq(rawRecord.connectionId, connectionId))
    ).length;
    const again = await sync();
    expect(again.stored).toBe(0);
    expect(
      (await H.t.db.select().from(rawRecord).where(eq(rawRecord.connectionId, connectionId)))
        .length,
    ).toBe(rawCount);
    expect(
      (await H.t.db.select().from(transaction).where(eq(transaction.tenantId, H.A.tenantId)))
        .length,
    ).toBe(6);
    const [conn] = await H.t.db.select().from(connection).where(eq(connection.id, connectionId));
    expect(conn?.syncCursor).toMatchObject({ v: 1, phase: "cdc" });
    expect(conn?.lastSyncAt).not.toBeNull();
    // B-2 (docs/plan.md §1.79): the chart of accounts, each with its type and classification.
    const accounts = await H.t.db
      .select()
      .from(ledgerAccount)
      .where(eq(ledgerAccount.tenantId, H.A.tenantId))
      .orderBy(asc(ledgerAccount.externalId));
    expect(
      accounts.map((a) => [a.externalId, a.name, a.accountType, a.classification, a.active]),
    ).toEqual([
      ["33", "Accounts Payable (A/P)", "Accounts Payable", "liability", true],
      ["80", "Job Materials", "Cost of Goods Sold", "expense", true],
      ["81", "Freight In", "Cost of Goods Sold", "expense", true],
      ["84", "Shop Supplies", "Expense", "expense", true],
      ["85", "Old Freight", "Expense", "expense", false],
      ["90", "Sales Tax Payable", "Other Current Liability", "liability", true],
    ]);
    expect(accounts.every((a) => a.connectionId === connectionId && a.rawRecordId)).toBe(true);
    // In the platform's words too, whatever the tool calls them.
    expect(accounts.map((a) => a.kind)).toEqual([
      "payable",
      "cost_of_goods",
      "cost_of_goods",
      "expense",
      "expense",
      "other_current_liability",
    ]);
    // Its classes, per connection like the accounts.
    const classes = await H.t.db
      .select()
      .from(ledgerDimension)
      .where(eq(ledgerDimension.tenantId, H.A.tenantId))
      .orderBy(asc(ledgerDimension.externalId));
    // An inactive class is kept, marked inactive.
    expect(classes.map((d) => [d.kind, d.name, d.active, d.connectionId])).toEqual([
      ["class", "Shop", true, connectionId],
      ["class", "Install", true, connectionId],
      ["class", "Portland", true, connectionId],
      ["class", "Old shop", false, connectionId],
    ]);
    // Client B sees none of it.
    await withTenant(H.db, H.B.tenantId, async (tx) => {
      expect(await tx.select().from(ledgerAccount)).toEqual([]);
      expect(await tx.select().from(transaction)).toEqual([]);
      expect(await tx.select().from(rawRecord).where(eq(rawRecord.connector, "qbo"))).toEqual([]);
    });
  });

  it("CDC brings a new bill with its invoice, a change and a deletion, and raises events", async () => {
    qbo.put("Bill", {
      Id: "147",
      SyncToken: "0",
      DocNumber: "INV-21007",
      TxnDate: "2026-11-04",
      CurrencyRef: { value: "USD" },
      VendorRef: { value: "56", name: "Northwest Plywood Supply" },
      Line: [
        {
          Id: "1",
          Amount: 704,
          DetailType: "AccountBasedExpenseLineDetail",
          AccountBasedExpenseLineDetail: { AccountRef: { value: "80", name: "Job Materials" } },
        },
      ],
      TotalAmt: 704,
    });
    qbo.attachFile("Bill", "147", {
      fileName: "nwp-INV-21007.pdf",
      contentType: "application/pdf",
      bytes: new TextEncoder().encode("%PDF-1.4\n% NWP INV-21007\n%%EOF\n"),
    });
    const vc = qbo.get("VendorCredit", "301") as Record<string, unknown> & { Id: string };
    qbo.put("VendorCredit", { ...vc, SyncToken: "1", PrivateNote: "Credit applied to 146" });
    qbo.remove("Purchase", "202");
    // An intake agent that starts on every new QuickBooks transaction.
    const intake = await makeAgent(
      bundle(
        [
          {
            id: "note",
            name: "Note it",
            client: { visible: false },
            kind: "do",
            doneBy: "rules",
            uses: { type: "tell" },
            tell: { to: ["client_admin"], channel: "inbox", message: "A new bill came in" },
          },
        ],
        [],
        [],
        {
          type: "event",
          event: "transaction.created",
          filter: { match: "all", rules: [{ field: "{{trigger.source}}", op: "=", value: "qbo" }] },
        },
      ),
    );
    const runsBefore = H.instances.started.size;
    const eventsBefore = new Set(
      (await H.t.db.select({ id: event.id }).from(event)).map((e) => e.id),
    );

    const r = await sync((ids) =>
      dispatchByIds({ db: H.db, instances: H.instances }, H.A.tenantId, ids),
    );
    // The new bill starts the intake agent's run, once.
    const started = [...H.instances.started.values()].slice(runsBefore);
    expect(started.map((p) => p.agentId)).toEqual([intake]);
    expect(r.stored).toBe(4);
    expect(r.documents).toBe(1);
    const [bill147] = await H.t.db
      .select()
      .from(transaction)
      .where(and(eq(transaction.tenantId, H.A.tenantId), eq(transaction.externalId, "Bill:147")));
    expect(bill147).toMatchObject({ total: "704.0000", status: "doc_found" });
    const [credit] = await H.t.db
      .select()
      .from(transaction)
      .where(eq(transaction.externalId, "VendorCredit:301"));
    expect(credit?.memo).toBe("Credit applied to 146");
    const [gone] = await H.t.db
      .select()
      .from(transaction)
      .where(eq(transaction.externalId, "Purchase:202"));
    expect(gone?.ext).toMatchObject({ qbo: { deleted: true } });
    const flagged = await H.t.db
      .select()
      .from(rawRecord)
      .where(and(eq(rawRecord.connectionId, connectionId), eq(rawRecord.externalId, "202")));
    expect(flagged.every((x) => x.isDeleted)).toBe(true);

    const events = await H.t.db.select().from(event).where(eq(event.tenantId, H.A.tenantId));
    const types = events
      .filter((e) => !eventsBefore.has(e.id))
      .map((e) => e.type)
      .sort();
    expect(types).toEqual([
      "document.received",
      "transaction.created",
      "transaction.updated",
      "transaction.updated",
      "transaction.updated",
    ]);
    const created = events.find((e) => e.type === "transaction.created");
    expect(created?.payload).toMatchObject({
      source: "qbo",
      total: { amount: "704.0000", currency: "USD" },
    });
  });

  // Overnight S3.3 (CL3, WR5): the invoice a run made a bill from is linked to the bill when sync
  // brings it in; it arrived, and was linked, before the bill existed.
  it("links a bill a run created to the document that run started on, when sync brings it", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.4\n% Northwest Plywood INV-21044\n%%EOF\n");
    const doc = await withTenant(H.db, H.A.tenantId, (tx) =>
      storeDocument(tx, new ContentStore(H.objects), {
        tenantId: H.A.tenantId,
        source: "upload",
        connectionId: null,
        bytes: pdf,
        filename: "nwp-INV-21044.pdf",
        mimeType: "application/pdf",
      }),
    );
    const other = await withTenant(H.db, H.A.tenantId, (tx) =>
      storeDocument(tx, new ContentStore(H.objects), {
        tenantId: H.A.tenantId,
        source: "upload",
        connectionId: null,
        bytes: new TextEncoder().encode("%PDF-1.4\n% another invoice\n%%EOF\n"),
        filename: "other.pdf",
        mimeType: "application/pdf",
      }),
    );
    const agentId = await makeAgent(bundle([], []));
    const [version] = await H.t.db
      .select()
      .from(agentVersion)
      .where(eq(agentVersion.agentId, agentId));
    if (!version) throw new Error("no version");
    /** A run started on `documentId` whose bill create was `status`, answered with `billId`. */
    const created = async (documentId: string, billId: string, status: "done" | "failed") => {
      const [r] = await H.t.db
        .insert(run)
        .values({
          tenantId: H.A.tenantId,
          agentId,
          agentVersionId: version.id,
          workflowSlug: "main",
          mode: "live",
          status: "succeeded",
          trigger: { type: "event", payload: { documentId } },
        })
        .returning();
      if (!r) throw new Error("no run");
      await H.t.db.insert(externalAction).values({
        tenantId: H.A.tenantId,
        connectionId,
        tool: "qbo.bill.create",
        runId: r.id,
        idempotencyKey: `${r.id}:create:0`,
        status,
        input: {},
        result: status === "done" ? { id: billId, syncToken: "0" } : null,
      });
    };
    await created(doc.document.id, "149", "done");
    // A create that failed names no bill, though its answer would match one.
    await created(other.document.id, "150", "failed");
    const newBill = (id: string, number: string) =>
      qbo.put("Bill", {
        Id: id,
        SyncToken: "0",
        DocNumber: number,
        TxnDate: "2026-11-06",
        CurrencyRef: { value: "USD" },
        VendorRef: { value: "56", name: "Northwest Plywood Supply" },
        Line: [
          {
            Id: "1",
            Amount: 310,
            DetailType: "AccountBasedExpenseLineDetail",
            AccountBasedExpenseLineDetail: { AccountRef: { value: "80", name: "Job Materials" } },
          },
        ],
        TotalAmt: 310,
      });
    newBill("149", "INV-21044");
    newBill("150", "INV-21045");
    await forgetClaims();
    await sync();
    const billOf = async (externalId: string) =>
      (
        await H.t.db
          .select()
          .from(transaction)
          .where(
            and(eq(transaction.tenantId, H.A.tenantId), eq(transaction.externalId, externalId)),
          )
      )[0];
    const bill149 = await billOf("Bill:149");
    const bill150 = await billOf("Bill:150");
    expect(bill149).toBeDefined();
    expect(bill150).toBeDefined();
    const docs = await H.t.db
      .select({ id: document.id, transactionId: document.transactionId })
      .from(document)
      .where(inArray(document.id, [doc.document.id, other.document.id]));
    expect(Object.fromEntries(docs.map((d) => [d.id, d.transactionId]))).toEqual({
      [doc.document.id]: bill149?.id,
      [other.document.id]: null,
    });
    expect(bill149?.status).toBe("doc_found");
  });

  it("B-2: CDC brings an account's change in place, and a deleted account stays, inactive", async () => {
    qbo.put("Account", {
      Id: "84",
      SyncToken: "2",
      Name: "Shop Supplies",
      FullyQualifiedName: "Shop Supplies",
      AccountType: "Expense",
      AccountSubType: "SuppliesMaterials",
      Classification: "Expense",
      Description: "Glue, sandpaper, blades",
      Active: true,
      MetaData: { LastUpdatedTime: "2026-11-05T18:30:00Z" },
    });
    qbo.remove("Account", "81");
    await sync();
    const accounts = await H.t.db
      .select()
      .from(ledgerAccount)
      .where(eq(ledgerAccount.tenantId, H.A.tenantId));
    const byId = new Map(accounts.map((a) => [a.externalId, a]));
    expect(accounts).toHaveLength(6);
    expect(byId.get("84")).toMatchObject({
      description: "Glue, sandpaper, blades",
      accountSubType: "SuppliesMaterials",
      active: true,
    });
    expect(byId.get("81")?.active).toBe(false);
  });

  it("starts a sync from a signed webhook, and refuses a bad signature", async () => {
    const body = JSON.stringify(cdcFixture);
    const sig = await qboWebhookSignature(VERIFIER, new TextEncoder().encode(body));
    // Syncs share one-minute slots: forget the sign-in's, so this minute's slot is free.
    syncs.started.clear();
    await forgetClaims();
    const before = syncs.started.size;
    const ok = await H.app.request(
      "/api/connections/qbo/webhook",
      {
        method: "POST",
        headers: { "content-type": "application/json", "intuit-signature": sig },
        body,
      },
      H.env,
    );
    expect(ok.status).toBe(200);
    // Both record changes are kept (docs/plan.md §1.81), and one sync is started.
    expect(await ok.json()).toEqual({ syncs: 1, stored: 2 });
    const started = [...syncs.started.entries()].slice(before);
    expect(started).toHaveLength(1);
    expect(started[0]?.[1]).toEqual({
      tenantId: H.A.tenantId,
      connectionId,
      reason: "webhook",
    } satisfies QboSyncParams);
    // A burst of notifications while it runs starts no second sync: one more is queued.
    const burst = await H.app.request(
      "/api/connections/qbo/webhook",
      { method: "POST", headers: { "intuit-signature": sig }, body },
      H.env,
    );
    // Intuit resent the same notification: nothing new is kept.
    expect(await burst.json()).toEqual({ syncs: 0, stored: 0 });
    expect(syncs.started.size).toBe(before + 1);
    await forgetClaims();

    for (const headers of [
      { "intuit-signature": `${sig.slice(0, -4)}AAA=` },
      {} as Record<string, string>,
    ]) {
      const bad = await H.app.request(
        "/api/connections/qbo/webhook",
        { method: "POST", headers, body },
        H.env,
      );
      expect(bad.status).toBe(401);
    }
    // Another company: signed, acknowledged, nothing started.
    const other = JSON.stringify({
      eventNotifications: [{ realmId: "4620816365211111", dataChangeEvent: { entities: [] } }],
    });
    const otherSig = await qboWebhookSignature(VERIFIER, new TextEncoder().encode(other));
    const res = await H.app.request(
      "/api/connections/qbo/webhook",
      { method: "POST", headers: { "intuit-signature": otherSig }, body: other },
      H.env,
    );
    expect(await res.json()).toEqual({ syncs: 0, stored: 0 });
    expect(syncs.started.size).toBe(before + 1);
  });

  it("keeps each change Intuit names once, acts only on what it syncs, and logs no payload", async () => {
    await forgetClaims();
    syncs.started.clear();
    const send = async (raw: string, sign = true) =>
      H.app.request(
        "/api/connections/qbo/webhook",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(sign
              ? {
                  "intuit-signature": await qboWebhookSignature(
                    VERIFIER,
                    new TextEncoder().encode(raw),
                  ),
                }
              : {}),
          },
          body: raw,
        },
        H.env,
      );
    const logs: string[] = [];
    const capture = (...args: unknown[]) => void logs.push(JSON.stringify(args));
    const spies = [
      vi.spyOn(console, "log").mockImplementation(capture),
      vi.spyOn(console, "warn").mockImplementation(capture),
    ];
    try {
      // An estimate isn't something we sync: kept, not acted on.
      const estimate = JSON.stringify({
        eventNotifications: [
          {
            realmId: FAKE_QBO_REALM,
            dataChangeEvent: {
              entities: [
                {
                  name: "Estimate",
                  id: "88",
                  operation: "Create",
                  lastUpdated: "2026-11-09T10:00:00.000Z",
                },
              ],
            },
          },
        ],
      });
      const r1 = await send(estimate);
      expect(r1.status).toBe(200);
      expect(await r1.json()).toEqual({ syncs: 0, stored: 1 });
      expect(syncs.started.size).toBe(0);
      // Resent: stored once.
      expect(await (await send(estimate)).json()).toEqual({ syncs: 0, stored: 0 });
      const kept = await withTenant(H.db, H.A.tenantId, (tx) =>
        tx.select().from(qboWebhookEvent).where(eq(qboWebhookEvent.entity, "Estimate")),
      );
      expect(kept).toHaveLength(1);
      expect(kept[0]).toMatchObject({
        connectionId,
        realmId: FAKE_QBO_REALM,
        entityId: "88",
        operation: "Create",
        lastUpdated: new Date("2026-11-09T10:00:00.000Z"),
        acted: false,
      });
      // The same record changed again later is a new change.
      const later = estimate.replace("2026-11-09T10:00:00.000Z", "2026-11-09T11:00:00.000Z");
      expect(await (await send(later)).json()).toEqual({ syncs: 0, stored: 1 });

      // Signed but not JSON, or not a notification: acknowledged, logged, nothing kept.
      for (const raw of ["{not json", JSON.stringify({ hello: "world" })]) {
        const r = await send(raw);
        expect(r.status, raw).toBe(200);
        expect(await r.json()).toEqual({ syncs: 0, stored: 0 });
      }
      // Unsigned: refused, and nothing kept.
      expect((await send(later, false)).status).toBe(401);

      const all = logs.join("\n");
      expect(all).toContain("qbo webhook received");
      expect(all).toContain('"verified":true');
      expect(all).toContain('"Estimate":1');
      expect(all).toContain("qbo webhook unreadable");
      expect(all).toContain("missing_signature");
      // No payload and no secret in the logs: no entity id, no body, no verifier.
      expect(all).not.toContain('"88"');
      expect(all).not.toContain("hello");
      expect(all).not.toContain(VERIFIER);
    } finally {
      for (const s of spies) s.mockRestore();
    }
    // Another client sees none of it.
    const others = await withTenant(H.db, H.B.tenantId, (tx) => tx.select().from(qboWebhookEvent));
    expect(others).toEqual([]);
  });

  it("lets the operator start a sync, and only for QuickBooks connections it serves", async () => {
    await forgetClaims();
    const res = await call(OPERATOR, "POST", `/api/ops/connections/${connectionId}/sync`);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(j(res.json)).toMatchObject({ started: true, queued: false });
    expect(j(res.json).instanceId.startsWith(`qbo-${connectionId}-now-`)).toBe(true);
    // Asked again while it runs: queued, not lost (202).
    const again = await call(OPERATOR, "POST", `/api/ops/connections/${connectionId}/sync`);
    expect(again.status).toBe(202);
    expect(j(again.json)).toEqual({
      started: false,
      queued: true,
      instanceId: j(res.json).instanceId,
    });
    await forgetClaims();
    expect(
      (await call(admin("a"), "POST", `/api/ops/connections/${connectionId}/sync`)).status,
    ).toBe(403);
    expect((await call(OTHER_OP, "POST", `/api/ops/connections/${connectionId}/sync`)).status).toBe(
      404,
    );
    expect(
      (await call(OPERATOR, "POST", `/api/ops/connections/${H.A.connectionId}/sync`)).status,
    ).toBe(409);
  });

  it("itemizes a bill and attaches the invoice only after approval, once, with the before state", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.4\n% Northwest Plywood INV-20931\n%%EOF\n");
    const doc = await withTenant(H.db, H.A.tenantId, (tx) =>
      storeDocument(tx, new ContentStore(H.objects), {
        tenantId: H.A.tenantId,
        source: "upload",
        connectionId: null,
        bytes: pdf,
        filename: "nwp-INV-20931.pdf",
        mimeType: "application/pdf",
      }),
    );
    const agentId = await makeAgent(
      bundle(
        [
          findBill("145"),
          {
            id: "itemize",
            name: "Itemize the bill",
            client: { visible: true, label: "Itemized the bill" },
            checks: { approval: { required: "required" } },
            kind: "do",
            doneBy: "rules",
            uses: { type: "action", action: QBO_TOOLS.billUpdateLines },
            input: {
              id: "{{steps.find.output.bills.0.id}}",
              syncToken: "{{steps.find.output.bills.0.syncToken}}",
              expectedTotal: "{{steps.find.output.bills.0.total}}",
              replaceLineIds: ["{{steps.find.output.bills.0.lines.0.id}}"],
              lines: [
                {
                  itemId: "21",
                  description: "Baltic birch 18mm 5x5 B/BB",
                  qty: "18",
                  unitPrice: "64.00",
                  amount: "1152.00",
                },
                { itemId: "23", qty: "50", unitPrice: "3.20", amount: "160.00" },
                { accountId: "81", description: "Fuel surcharge", amount: "40.75" },
              ],
            },
          },
          {
            id: "attach",
            name: "Attach the invoice",
            client: { visible: true, label: "Attached the invoice" },
            checks: { approval: { required: "required" } },
            kind: "do",
            doneBy: "rules",
            uses: { type: "action", action: QBO_TOOLS.attachableUpload },
            input: { documentId: doc.document.id, entity: "Bill", entityId: "145" },
          },
        ],
        [QBO_TOOLS.billUpdateLines, QBO_TOOLS.attachableUpload, QBO_TOOLS.billQuery],
      ),
    );
    const params = await start(agentId);
    // Nothing is written before a person approves it: at the first wait nothing, at the second
    // only the itemizing approved before it.
    const atWaits: number[] = [];
    const step = approver(async () => {
      atWaits.push(qbo.apiCalls("POST").length);
    });
    const result = await executeRun(runDeps(), params, cloudflareStepRunner(step));
    expect(result).toEqual(ended());
    expect(atWaits).toEqual([0, 1]);
    expect(qbo.apiCalls("POST", "bill")).toHaveLength(1);
    expect(qbo.apiCalls("POST", "upload")).toHaveLength(1);
    const bill = qbo.get("Bill", "145");
    expect(bill?.TotalAmt).toBe(1352.75);
    expect(bill?.Line).toHaveLength(3);

    const actions = await actionsOf(params.runId);
    const itemized = actions.find((a) => a.tool === QBO_TOOLS.billUpdateLines);
    expect(itemized).toMatchObject({ status: "done", approvedBy: H.A.admin });
    expect(itemized?.before).toMatchObject({
      id: "145",
      syncToken: "0",
      total: "1352.7500",
      lines: [{ id: "1", amount: "1352.7500", account: { id: "80", name: "Job Materials" } }],
    });
    expect(itemized?.result).toMatchObject({
      total: "1352.7500",
      lineCount: 3,
      alreadyDone: false,
    });
    const attached = actions.find((a) => a.tool === QBO_TOOLS.attachableUpload);
    expect(attached).toMatchObject({ status: "done", approvedBy: H.A.admin });
    // The bill by its number and vendor, and the file being attached, name it on the card.
    expect(attached?.before).toEqual({
      entity: "Bill",
      entityId: "145",
      docNumber: "INV-20931",
      vendor: { id: "56", name: "Northwest Plywood Supply" },
      attachments: [],
      adding: { fileName: "nwp-INV-20931.pdf", size: pdf.length, contentType: "application/pdf" },
    });
    const attachableId = j(attached?.result).attachableId;
    expect(qbo.fileOf(attachableId)).toEqual(pdf);

    // The run replayed (a retried Workflow): nothing is written twice.
    await executeRun(runDeps(), params, cloudflareStepRunner(step));
    expect(qbo.apiCalls("POST", "bill")).toHaveLength(1);
    expect(qbo.apiCalls("POST", "upload")).toHaveLength(1);

    // What the client sees of the run carries no token.
    seen.push(JSON.stringify((await call(admin("a"), "GET", `/api/runs/${params.runId}`)).json));
    seen.push(JSON.stringify((await call(OPERATOR, "GET", `/api/ops/runs/${params.runId}`)).json));
  });

  it("refuses a change proposed on a stale SyncToken, and leaves QuickBooks as it was", async () => {
    const agentId = await makeAgent(
      bundle(
        [
          findBill("146"),
          {
            id: "memo",
            name: "Note the invoice",
            client: { visible: true, label: "Noted the invoice" },
            checks: { approval: { required: "required" } },
            kind: "do",
            doneBy: "rules",
            uses: { type: "action", action: QBO_TOOLS.billUpdateMemo },
            input: {
              id: "{{steps.find.output.bills.0.id}}",
              syncToken: "{{steps.find.output.bills.0.syncToken}}",
              memo: "Matched to invoice 77812",
            },
          },
        ],
        [QBO_TOOLS.billUpdateMemo, QBO_TOOLS.billQuery],
      ),
    );
    const params = await start(agentId);
    // While the approval waits, someone edits the bill in QuickBooks.
    const step = approver(() => {
      const b = qbo.get("Bill", "146") as Record<string, unknown> & { Id: string };
      qbo.put("Bill", { ...b, SyncToken: String(Number(b.SyncToken) + 1), DueDate: "2026-12-15" });
    });
    await executeRun(runDeps(), params, cloudflareStepRunner(step));
    const [action] = await actionsOf(params.runId);
    expect(action?.status).toBe("failed");
    expect(j(action?.error).message).toMatch(/changed in QuickBooks since it was read/);
    expect(qbo.apiCalls("POST", "bill")).toHaveLength(1); // only the earlier itemize
    expect(qbo.get("Bill", "146")?.PrivateNote).toBeUndefined();
  });

  it("refuses an itemization that would change the total before anyone is asked", async () => {
    const agentId = await makeAgent(
      bundle(
        [
          findBill("147"),
          {
            id: "itemize",
            name: "Itemize",
            client: { visible: true, label: "Itemized the bill" },
            checks: { approval: { required: "required" } },
            kind: "do",
            doneBy: "rules",
            uses: { type: "action", action: QBO_TOOLS.billUpdateLines },
            input: {
              id: "{{steps.find.output.bills.0.id}}",
              syncToken: "{{steps.find.output.bills.0.syncToken}}",
              expectedTotal: "{{steps.find.output.bills.0.total}}",
              replaceLineIds: ["1"],
              lines: [
                { itemId: "21", qty: "11", unitPrice: "64.00", amount: "704.00" },
                { accountId: "81", amount: "12.00" },
              ],
            },
          },
        ],
        [QBO_TOOLS.billUpdateLines, QBO_TOOLS.billQuery],
      ),
    );
    const params = await start(agentId);
    const step = approver();
    const result = await executeRun(runDeps(), params, cloudflareStepRunner(step));
    expect(result.status).toBe("failed");
    expect(step.waits).toHaveLength(0);
    const items = await H.t.db.select().from(inboxItem).where(eq(inboxItem.runId, params.runId));
    expect(items.filter((i) => i.kind === "external_action")).toEqual([]);
    expect(qbo.apiCalls("POST", "bill")).toHaveLength(1);
    expect(qbo.get("Bill", "147")?.TotalAmt).toBe(704);
  });

  it("honors grants: an agent whose grant has update off can't propose the change", async () => {
    const agentId = await makeAgent(
      bundle(
        [
          findBill("146"),
          {
            id: "memo",
            name: "Note the invoice",
            client: { visible: true, label: "Noted the invoice" },
            checks: { approval: { required: "required" } },
            kind: "do",
            doneBy: "rules",
            uses: { type: "action", action: QBO_TOOLS.billUpdateMemo },
            input: {
              id: "{{steps.find.output.bills.0.id}}",
              syncToken: "{{steps.find.output.bills.0.syncToken}}",
              memo: "Granted?",
            },
          },
        ],
        [QBO_TOOLS.billUpdateMemo, QBO_TOOLS.billQuery],
      ),
    );
    const grant = await call(OPERATOR, "PUT", `/api/ops/agents/${agentId}/grants/${connectionId}`, {
      limits: { verbs: { update: "off" } },
    });
    expect(grant.status, JSON.stringify(grant.json)).toBe(200);
    const params = await start(agentId);
    const step = approver();
    const result = await executeRun(runDeps(), params, cloudflareStepRunner(step));
    expect(result.status).toBe("failed");
    expect(step.waits).toHaveLength(0);
    expect(await actionsOf(params.runId)).toEqual([]);
    expect(qbo.get("Bill", "146")?.PrivateNote).toBeUndefined();
  });

  it("honors human release: an approved write without a live release never runs", async () => {
    const agentId = await makeAgent(
      bundle(
        [
          {
            id: "memo",
            name: "Note the invoice",
            client: { visible: true, label: "Noted the invoice" },
            checks: { approval: { required: "required" } },
            kind: "do",
            doneBy: "rules",
            uses: { type: "action", action: QBO_TOOLS.billUpdateMemo },
            input: { id: "146", syncToken: "3", memo: "Released?" },
          },
        ],
        [QBO_TOOLS.billUpdateMemo],
      ),
    );
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, connectionId));
    await H.t.db
      .update(connection)
      .set({
        config: {
          ...(row?.config ?? {}),
          release: { mode: "code", personId: H.A.admin, channel: "email", window: "run" },
        },
      })
      .where(eq(connection.id, connectionId));
    try {
      const params = await start(agentId);
      // No release service here (fails closed): approving is not releasing.
      await executeRun(runDeps(), params, cloudflareStepRunner(approver()));
      const actions = await actionsOf(params.runId);
      for (const a of actions) expect(a.status).not.toBe("done");
      expect(qbo.get("Bill", "146")?.PrivateNote).toBeUndefined();
    } finally {
      await H.t.db
        .update(connection)
        .set({ config: row?.config ?? {} })
        .where(eq(connection.id, connectionId));
    }
  });

  it("refreshes an expired token during a run and stores the new refresh token encrypted", async () => {
    qbo.expireAccessTokens();
    const r = await sync();
    expect(r.skipped).toBeUndefined();
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, connectionId));
    const sealed = JSON.stringify(row?.credentialsEncrypted);
    expect(sealed).not.toContain(QBO_FIXTURES.tokenRefresh.refresh_token);
    const opened = await credentialsFor(H.db, { current: ENCRYPTION_KEY })({
      id: connectionId,
      tenantId: H.A.tenantId,
    } as never).get();
    expect(opened).toMatchObject({ refreshToken: qbo.refreshToken });
  });

  it("keeps the connection connected through a day of failed renewals, raises it once, and closes it when access works", async () => {
    // In the past, so the sync's cursor never runs ahead of the tests after this one.
    const t0 = new Date(Date.now() - 30 * 3600_000);
    const syncAt = async (hours: number) => {
      await forgetClaims();
      return runQboSync(
        { ...syncDeps(), now: () => new Date(t0.getTime() + hours * 3600_000) },
        { tenantId: H.A.tenantId, connectionId, reason: "operator" },
        inline,
      );
    };
    const statusOf = async () =>
      (await H.t.db.select().from(connection).where(eq(connection.id, connectionId)))[0]?.status;
    const attention = () =>
      H.t.db
        .select()
        .from(connectionChange)
        .where(
          and(
            eq(connectionChange.connectionId, connectionId),
            sql`${connectionChange.change}->>'kind' in ('needs_attention', 'access_restored')`,
          ),
        )
        .orderBy(asc(connectionChange.createdAt));
    qbo.expireAccessTokens();
    qbo.failRefreshes({ status: 503, body: { error: "temporarily_unavailable" } });
    // Under a day of failures (every few hours): the step fails as a retryable error, and the
    // connection is left as it is.
    for (const hours of [0, 5, 10, 15, 20]) {
      await expect(syncAt(hours)).rejects.toBeInstanceOf(TokenRefreshError);
    }
    expect(await statusOf()).toBe("connected");
    expect(await attention()).toEqual([]);
    // A day without a break: raised for a person, with its own reason; still connected, so the
    // next sync tries again and nobody is asked to sign in again.
    const raised = await syncAt(24);
    expect(raised.skipped).toBe("we can't reach QuickBooks right now and are looking into it");
    expect(await statusOf()).toBe("connected");
    expect((await attention()).map((c) => c.change)).toEqual([
      expect.objectContaining({
        kind: "needs_attention",
        reason: "refresh_failing",
        before: "connected",
        after: "connected",
      }),
    ]);
    expect(JSON.stringify(await attention())).not.toContain("temporarily_unavailable");
    // Raised once while open.
    await syncAt(25);
    expect(await attention()).toHaveLength(1);
    // The finding the supervisor opens for it, as the client admin's item.
    const fingerprint = findingFingerprint({ kind: "connection_access", connectionId });
    await H.t.db.insert(inboxItem).values({
      tenantId: H.A.tenantId,
      kind: "review",
      subjectType: FINDING_SUBJECT,
      subjectId: connectionId,
      assigneeRole: "client_admin",
      title: "We can't reach QuickBooks",
      payload: { [FINGERPRINT_KEY]: fingerprint },
    });
    // Intuit answers again: the sync works, the issue closes and its finding is resolved.
    qbo.failRefreshes(null);
    const back = await syncAt(26);
    expect(back.skipped).toBeUndefined();
    expect(await statusOf()).toBe("connected");
    expect((await attention()).map((c) => c.change.kind)).toEqual([
      "needs_attention",
      "access_restored",
    ]);
    const [item] = await H.t.db
      .select()
      .from(inboxItem)
      .where(sql`${inboxItem.payload}->>'fingerprint' = ${fingerprint}`);
    expect(item?.status).toBe("resolved");
    const opened = await credentialsFor(H.db, { current: ENCRYPTION_KEY })({
      id: connectionId,
      tenantId: H.A.tenantId,
    } as never).get();
    expect(opened).not.toHaveProperty("accessFailingSince");
    expect(opened).toMatchObject({ refreshToken: qbo.refreshToken });
  });

  it("raises a connection whose stored sign-in can't be opened as needing a new sign-in", async () => {
    await forgetClaims();
    const before = await H.t.db
      .select({ id: connectionChange.id })
      .from(connectionChange)
      .where(eq(connectionChange.connectionId, connectionId));
    const [stored] = await H.t.db.select().from(connection).where(eq(connection.id, connectionId));
    const sealed = stored?.credentialsEncrypted as { ct: string } & Record<string, unknown>;
    // One byte of the ciphertext changed: the stored sign-in no longer opens (decrypt_failed).
    const flipped = `${sealed.ct.startsWith("A") ? "B" : "A"}${sealed.ct.slice(1)}`;
    await H.t.db
      .update(connection)
      .set({ credentialsEncrypted: { ...sealed, ct: flipped } })
      .where(eq(connection.id, connectionId));
    try {
      const r = await sync();
      expect(r.skipped).toBe("the client needs to sign in to QuickBooks again");
      const [row] = await H.t.db.select().from(connection).where(eq(connection.id, connectionId));
      expect(row?.status).toBe("error");
      const changes = await H.t.db
        .select()
        .from(connectionChange)
        .where(
          and(
            eq(connectionChange.connectionId, connectionId),
            sql`${connectionChange.change}->>'kind' = 'needs_attention'`,
          ),
        );
      const added = changes.filter((c) => !before.some((b) => b.id === c.id));
      expect(added.map((c) => c.change)).toEqual([
        expect.objectContaining({ reason: "signin_expired", before: "connected", after: "error" }),
      ]);
    } finally {
      await H.t.db
        .update(connection)
        .set({ status: "connected", credentialsEncrypted: sealed })
        .where(eq(connection.id, connectionId));
      await forgetClaims();
    }
  });

  it("lets the operator add and change accounts and classes in the chart, each signed, written once", async () => {
    const ledger = j((await call(OPERATOR, "GET", `/api/ops/clients/${H.A.tenantId}/ledger`)).json);
    const mine = ledger.ledgers.find(
      (l: { connectionId: string }) => l.connectionId === connectionId,
    );
    const supplies = mine.accounts.find((a: { externalId: string }) => a.externalId === "84");
    expect(supplies).toMatchObject({ name: "Shop Supplies", kind: "expense", syncToken: "2" });
    expect(mine.dimensions.length).toBeGreaterThan(0);
    // A client's people never reach it.
    expect((await call(admin("a"), "GET", `/api/ops/clients/${H.A.tenantId}/ledger`)).status).toBe(
      403,
    );

    // Connectors C4: QuickBooks started with the chart's writes off; the client admin turns
    // creating and updating accounts and classes on, asking first (their own change).
    const [current] = await H.t.db.select().from(connection).where(eq(connection.id, connectionId));
    const { account: _a, class: _c, ...entities } = current?.permissions.entities ?? {};
    const allowed = await call(
      admin("a"),
      "PUT",
      `/api/portal/connections/${connectionId}/access`,
      {
        permissions: { entities },
      },
    );
    expect(allowed.status, JSON.stringify(allowed.json)).toBe(200);

    const change = (
      tool: string,
      input: Record<string, unknown>,
      requestId = crypto.randomUUID(),
    ) =>
      call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/ledger/changes`, {
        connectionId,
        tool,
        input,
        requestId,
      });
    const requestId = crypto.randomUUID();
    const added = await change(
      "qbo.account.create",
      { name: "Fuel", accountType: "Expense", number: "6120", description: "Gas for the vans" },
      requestId,
    );
    expect(added.status, JSON.stringify(added.json)).toBe(200);
    expect(j(added.json)).toMatchObject({ status: "done", output: { name: "Fuel" } });
    const fuelId = j(added.json).output.id;
    expect(qbo.get("Account", fuelId)).toMatchObject({ AccountType: "Expense", AcctNum: "6120" });
    // A double click: the same request writes once.
    expect(
      j(
        (await change("qbo.account.create", { name: "Fuel", accountType: "Expense" }, requestId))
          .json,
      ).status,
    ).toBe("done");
    const actions = await H.t.db
      .select()
      .from(externalAction)
      .where(
        and(
          eq(externalAction.tenantId, H.A.tenantId),
          eq(externalAction.tool, "qbo.account.create"),
        ),
      );
    expect(actions).toHaveLength(1);
    // Signed by the person who made it: approved by them, no run, no agent.
    expect(actions[0]).toMatchObject({ status: "done", runId: null, agentVersionId: null });
    expect(actions[0]?.approvedBy).toBeTruthy();

    // A change on the version last synced; then the same version again is stale.
    const renamed = await change("qbo.account.update", {
      id: "84",
      syncToken: "2",
      name: "Shop supplies",
    });
    expect(j(renamed.json)).toMatchObject({ status: "done", output: { name: "Shop supplies" } });
    const stale = await change("qbo.account.update", {
      id: "84",
      syncToken: "2",
      description: "Glue",
    });
    expect(j(stale.json).status).toBe("failed");
    expect(j(stale.json).error).toContain("changed in QuickBooks since it was read");
    // A class, then its name taken again: refused before anything is written.
    expect(j((await change("qbo.class.create", { name: "Remodels" })).json).status).toBe("done");
    const dup = j((await change("qbo.class.create", { name: "Remodels" })).json);
    expect(dup.status).toBe("failed");
    expect(dup.error).toContain("already a class named Remodels");
    // Only the ledger's writes: another tool is refused by the contract.
    expect(
      (
        await call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/ledger/changes`, {
          connectionId,
          tool: "qbo.bill.create",
          input: {},
          requestId: crypto.randomUUID(),
        })
      ).status,
    ).toBe(400);
    // The ledger catches up on the next sync.
    await forgetClaims();
    await sync();
    const after = await H.t.db
      .select()
      .from(ledgerAccount)
      .where(
        and(
          eq(ledgerAccount.tenantId, H.A.tenantId),
          inArray(ledgerAccount.externalId, ["84", fuelId]),
        ),
      );
    expect(after.map((a) => a.name).sort()).toEqual(["Fuel", "Shop supplies"]);
  });

  it("revokes the grant at Intuit when the client disconnects; syncs then stop", async () => {
    const res = await call(admin("a"), "DELETE", `/api/connections/${connectionId}`);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(qbo.requests.some((r) => r.url.endsWith("/oauth2/tokens/revoke"))).toBe(true);
    expect(qbo.refreshToken).toBeNull();
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, connectionId));
    expect(row).toMatchObject({ status: "disconnected", credentialsEncrypted: null });
    expect((await sync()).skipped).toMatch(/disconnected/);
    expect((await call(OPERATOR, "POST", `/api/ops/connections/${connectionId}/sync`)).status).toBe(
      409,
    );
  });

  it("never put a token in any response", async () => {
    const operator = await call(OPERATOR, "GET", `/api/ops/clients/${H.A.tenantId}/connections`);
    const portal = await call(admin("a"), "GET", "/api/connections");
    expect(operator.status).toBe(200);
    expect(portal.status).toBe(200);
    const text = seen.join("\n");
    for (const token of [
      QBO_FIXTURES.tokenCode.access_token,
      QBO_FIXTURES.tokenCode.refresh_token,
      QBO_FIXTURES.tokenRefresh.access_token,
      QBO_FIXTURES.tokenRefresh.refresh_token,
      FAKE_QBO_CLIENT.clientSecret,
    ]) {
      expect(text).not.toContain(token);
    }
  });
});

const OTHER_OP = "other-operator@example.com";
