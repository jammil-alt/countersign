// The sales writes (owner, 2026-11-29) against the fake QuickBooks: a customer and a job under it,
// a product or service with its accounts, and an invoice to a customer. Each reads its before state
// when proposed, is written once (a retry of the same action is reported done), is refused when
// the same record is already there, and an invoice whose lines don't add up is refused.

import { DEFAULT_PERMISSIONS, type JsonObject, LOW_RISK_PERMISSIONS } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ToolContext, WriteContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import { captureBefore, executeWrite, ToolCallError } from "../invoke";
import { memoryLogger } from "../logger";
import { FAKE_QBO_CLIENT, FAKE_QBO_REALM, fakeQbo } from "../testing";
import { createQboConnector, QBO_TOOLS } from "./index";

const NOW = new Date("2026-11-29T18:00:00.000Z");
const tenant = "0190f0c8-0000-7000-8000-000000000001";
const user = "0190f0c8-0000-7000-8000-0000000000a1";
const connectionId = "0190f0c8-0000-7000-8000-0000000000c1";
const REDIRECT = "https://staging.mezonas.com/api/connections/qbo/callback";
/** An income account the fixtures lack, put in as if the company had it. */
const INCOME = "95";

async function setup() {
  const qbo = fakeQbo({ now: () => NOW });
  qbo.put("Account", {
    Id: INCOME,
    SyncToken: "0",
    Name: "Construction income",
    FullyQualifiedName: "Construction income",
    AccountType: "Income",
    AccountSubType: "ServiceFeeIncome",
    Active: true,
  });
  const connector = createQboConnector({
    ...FAKE_QBO_CLIENT,
    environment: "sandbox",
    fetch: qbo.fetch,
    sleep: async () => {},
    now: () => NOW,
  });
  const grant = await connector.handleCallback?.(
    { code: "fixture-code", realmId: FAKE_QBO_REALM, state: "x" },
    { tenantId: tenant, userId: user, redirectUri: REDIRECT },
  );
  if (!grant) throw new Error("no grant");
  const store = memoryCredentials(grant.credentials as JsonObject);
  const ctx = (key = "signed:sales-1", permissions = DEFAULT_PERMISSIONS): WriteContext => ({
    tenantId: tenant,
    connection: {
      id: connectionId,
      tenantId: tenant,
      connector: "qbo",
      status: "connected",
      externalAccountId: FAKE_QBO_REALM,
      config: {},
      permissions,
    },
    credentials: store,
    logger: memoryLogger(),
    now: () => NOW,
    idempotencyKey: key,
  });
  const propose = (): ToolContext => {
    const { idempotencyKey: _key, ...rest } = ctx();
    return rest;
  };
  const write = (tool: string, input: unknown, key?: string) =>
    executeWrite(connector, tool, input, ctx(key));
  const before = (tool: string, input: unknown) => captureBefore(connector, tool, input, propose());
  return { qbo, connector, ctx, propose, write, before };
}

async function refusal(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (error) {
    if (error instanceof ToolCallError && error.code === "invalid_input") {
      return (error.issues ?? []).map((i) => i.message).join("; ");
    }
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("it was not refused");
}

describe("the sales writes", () => {
  it("are external creates, approval first, with no undo", async () => {
    const { connector } = await setup();
    for (const [id, entity] of [
      [QBO_TOOLS.customerCreate, "customer"],
      [QBO_TOOLS.itemCreate, "item"],
      [QBO_TOOLS.invoiceCreate, "invoice"],
    ] as const) {
      const spec = connector.manifest.tools.find((t) => t.id === id);
      expect(spec, id).toMatchObject({ sideEffect: "external", verb: "create", entity });
      expect(spec?.undo).toEqual({ kind: "none" });
      expect(spec?.display).toBeDefined();
    }
    // A new connection starts with each of them off (Connectors C2).
    const declared = connector.manifest.permissionEntities ?? [];
    for (const e of ["customer", "item", "invoice"]) {
      expect(declared.find((d) => d.id === e)?.verbs).toContain("create");
    }
    expect(LOW_RISK_PERMISSIONS.create).toBe("off");
  });

  it("are refused on a connection whose matrix has creating off", async () => {
    const s = await setup();
    const off = { ...DEFAULT_PERMISSIONS, entities: { customer: { create: "off" as const } } };
    expect(
      await refusal(
        executeWrite(
          s.connector,
          QBO_TOOLS.customerCreate,
          { displayName: "Hollis Family" },
          s.ctx("signed:off", off),
        ),
      ),
    ).toContain("create is off on this connection");
    expect(s.qbo.apiCalls("POST", "customer")).toHaveLength(0);
  });
});

describe("qbo.customer.create", () => {
  it("adds a customer and a job under it, once; a retry is reported done", async () => {
    const s = await setup();
    const input = {
      displayName: "Hollis Family",
      email: "evan.hollis@mail.example.com",
      phone: "+15125550201",
      billingAddress: { line1: "418 Birch Lane", city: "Austin", region: "TX" },
    };
    const proposed = await s.before(QBO_TOOLS.customerCreate, input);
    expect(proposed.before).toEqual({
      existing: null,
      parent: null,
      billingAddress: "418 Birch Lane, Austin, TX",
    });
    const out = await s.write(QBO_TOOLS.customerCreate, input, "signed:hollis");
    const id = (out.output as { id: string }).id;
    expect(out.output).toMatchObject({ displayName: "Hollis Family", alreadyDone: false });
    expect(s.qbo.get("Customer", id)).toMatchObject({
      DisplayName: "Hollis Family",
      PrimaryEmailAddr: { Address: "evan.hollis@mail.example.com" },
      BillAddr: { Line1: "418 Birch Lane", City: "Austin", CountrySubDivisionCode: "TX" },
      Active: true,
    });
    // The same action again (its answer lost): found, reported done, nothing sent.
    const posts = s.qbo.apiCalls("POST", "customer").length;
    const again = await s.write(QBO_TOOLS.customerCreate, input, "signed:hollis");
    expect(again.output).toMatchObject({ id, alreadyDone: true });
    expect(s.qbo.apiCalls("POST", "customer")).toHaveLength(posts);
    // Proposed again as a new change: refused, the name is taken.
    expect(await refusal(s.before(QBO_TOOLS.customerCreate, input))).toContain(
      'already has a customer named "Hollis Family"',
    );

    // A job under it: the parent named on the card.
    const job = {
      displayName: "Hollis kitchen remodel, 418 Birch Lane",
      email: "evan.hollis@mail.example.com",
      parentId: id,
    };
    expect((await s.before(QBO_TOOLS.customerCreate, job)).before).toMatchObject({
      parent: { id, name: "Hollis Family" },
    });
    const made = await s.write(QBO_TOOLS.customerCreate, job, "signed:hollis-job");
    expect(s.qbo.get("Customer", (made.output as { id: string }).id)).toMatchObject({
      Job: true,
      ParentRef: { value: id },
      FullyQualifiedName: "Hollis Family:Hollis kitchen remodel, 418 Birch Lane",
    });
    // A parent that isn't the company's is refused before anything is written.
    expect(
      await refusal(
        s.before(QBO_TOOLS.customerCreate, { displayName: "Other job", parentId: "9999" }),
      ),
    ).toContain("isn't one of this company's active customers");
  });

  it("is refused when a vendor already has the name (names are unique across the lists)", async () => {
    const s = await setup();
    expect(
      await refusal(s.write(QBO_TOOLS.customerCreate, { displayName: "Cascade Hardwoods" })),
    ).toContain('a customer, vendor or employee named "Cascade Hardwoods"');
  });
});

describe("qbo.item.create", () => {
  const item = {
    name: "Baltic birch 3/4 BB/BB 5x5",
    type: "NonInventory",
    sku: "RB-BB34",
    description: '3/4" Baltic birch BB/BB 5x5',
    incomeAccountId: INCOME,
    purchaseDescription: "Per sheet",
    purchaseCost: "64.80",
    expenseAccountId: "80",
  };

  it("adds a product with its accounts and purchase cost, once", async () => {
    const s = await setup();
    const proposed = await s.before(QBO_TOOLS.itemCreate, item);
    expect(proposed.before).toEqual({
      existing: null,
      incomeAccount: { id: INCOME, name: "Construction income" },
      expenseAccount: { id: "80", name: "Job Materials" },
    });
    const out = await s.write(QBO_TOOLS.itemCreate, item, "signed:bb34");
    const id = (out.output as { id: string }).id;
    expect(s.qbo.get("Item", id)).toMatchObject({
      Name: "Baltic birch 3/4 BB/BB 5x5",
      Type: "NonInventory",
      Sku: "RB-BB34",
      PurchaseCost: 64.8,
      IncomeAccountRef: { value: INCOME },
      ExpenseAccountRef: { value: "80" },
    });
    // The amount went out as written, never through a float's text.
    expect(s.qbo.apiCalls("POST", "item").at(-1)?.body).toContain('"PurchaseCost":64.8');
    expect((await s.write(QBO_TOOLS.itemCreate, item, "signed:bb34")).output).toMatchObject({
      id,
      alreadyDone: true,
    });
    expect(await refusal(s.before(QBO_TOOLS.itemCreate, item))).toContain(
      'already has a product or service named "Baltic birch 3/4 BB/BB 5x5"',
    );
    // An item the fixtures have, in another case: a duplicate too.
    expect(
      await refusal(s.before(QBO_TOOLS.itemCreate, { ...item, name: "EURO HINGE 110 DEGREE" })),
    ).toContain("Euro hinge 110 degree");
  });

  it("refuses accounts of the wrong type and a purchase cost without an expense account", async () => {
    const s = await setup();
    expect(
      await refusal(s.before(QBO_TOOLS.itemCreate, { ...item, incomeAccountId: "84" })),
    ).toContain("Shop Supplies isn't an income account");
    expect(
      await refusal(s.before(QBO_TOOLS.itemCreate, { ...item, expenseAccountId: INCOME })),
    ).toContain("isn't an expense account");
    const { expenseAccountId: _e, ...noExpense } = item;
    expect(await refusal(s.before(QBO_TOOLS.itemCreate, noExpense))).toContain(
      "a purchase cost needs an expenseAccountId",
    );
    expect(s.qbo.apiCalls("POST", "item")).toHaveLength(0);
  });

  it("adds a service with a sales price and no purchase side", async () => {
    const s = await setup();
    const out = await s.write(
      QBO_TOOLS.itemCreate,
      { name: "Construction", type: "Service", unitPrice: "0", incomeAccountId: INCOME },
      "signed:service",
    );
    expect(s.qbo.get("Item", (out.output as { id: string }).id)).toMatchObject({
      Type: "Service",
      IncomeAccountRef: { value: INCOME },
    });
  });
});

describe("qbo.invoice.create", () => {
  const invoice = (customerId: string) => ({
    customerId,
    docNumber: "RB-1001",
    txnDate: "2026-09-15",
    dueDate: "2026-10-15",
    currency: "USD",
    expectedTotal: "8650.00",
    customerMemo: "Thank you for your business.",
    privateNote: "Sample company",
    reference: "ridgeline-inv-1001",
    lines: [
      { itemId: "21", description: "Kitchen remodel: deposit", amount: "8400.00" },
      { itemId: "23", description: "Hinges", qty: "50", unitPrice: "5.00", amount: "250.00" },
    ],
  });

  it("creates an invoice with its mark, not sent, once; a retry is reported done", async () => {
    const s = await setup();
    const input = invoice("7");
    const proposed = await s.before(QBO_TOOLS.invoiceCreate, input);
    expect(proposed.before).toEqual({
      customer: { id: "7", name: "Henderson kitchen" },
      names: { items: { "21": "Baltic birch 3/4in 5x5", "23": "Euro hinge 110 degree" } },
    });
    const out = await s.write(QBO_TOOLS.invoiceCreate, input, "signed:inv-1001");
    expect(out.output).toMatchObject({
      docNumber: "RB-1001",
      total: "8650.0000",
      balance: "8650.0000",
      alreadyDone: false,
    });
    const id = (out.output as { id: string }).id;
    expect(s.qbo.get("Invoice", id)).toMatchObject({
      CustomerRef: { value: "7" },
      DueDate: "2026-10-15",
      EmailStatus: "NotSet",
      CustomerMemo: { value: "Thank you for your business." },
      PrivateNote: "Sample company [Mezonas ridgeline-inv-1001]",
      TotalAmt: 8650,
    });
    const posts = s.qbo.apiCalls("POST", "invoice").length;
    const again = await s.write(QBO_TOOLS.invoiceCreate, input, "signed:inv-1001");
    expect(again.output).toMatchObject({ id, alreadyDone: true });
    expect(s.qbo.apiCalls("POST", "invoice")).toHaveLength(posts);
    // Proposed again, or written by another change with the same number: a duplicate.
    expect(await refusal(s.before(QBO_TOOLS.invoiceCreate, input))).toContain(
      `an invoice RB-1001 is already in QuickBooks (${id})`,
    );
    expect(
      await refusal(
        s.write(
          QBO_TOOLS.invoiceCreate,
          { ...input, reference: "ridgeline-other" },
          "signed:other",
        ),
      ),
    ).toContain("is already in QuickBooks");
  });

  it("refuses lines that don't add up, an unknown item, and a number already used", async () => {
    const s = await setup();
    const input = invoice("7");
    expect(
      await refusal(s.before(QBO_TOOLS.invoiceCreate, { ...input, expectedTotal: "8600.00" })),
    ).toContain("the lines add up to 8650.0000, not the 8600.00 expected");
    expect(
      await refusal(
        s.before(QBO_TOOLS.invoiceCreate, {
          ...input,
          lines: [{ itemId: "21", qty: "2", unitPrice: "10.00", amount: "25.00" }],
          expectedTotal: "25.00",
        }),
      ),
    ).toContain("is not qty × unitPrice");
    expect(
      await refusal(
        s.before(QBO_TOOLS.invoiceCreate, {
          ...input,
          lines: [{ itemId: "9999", amount: "8650.00" }],
        }),
      ),
    ).toContain("isn't one of this company's products or services");
    // The fixtures' invoice 1041 is someone else's: refused, never matched.
    expect(
      await refusal(s.write(QBO_TOOLS.invoiceCreate, { ...input, docNumber: "1041" })),
    ).toContain("an invoice 1041 is already in QuickBooks");
    expect(s.qbo.apiCalls("POST", "invoice")).toHaveLength(0);
  });
});
