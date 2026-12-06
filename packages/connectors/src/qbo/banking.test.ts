// B-4 (docs/plan.md §1.79): booking bank transactions in QuickBooks, against the fake.

import { DEFAULT_PERMISSIONS, type JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ToolContext, WriteContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import { captureBefore, executeWrite, runReadTool } from "../invoke";
import { memoryLogger } from "../logger";
import { FAKE_QBO_CLIENT, FAKE_QBO_REALM, fakeQbo } from "../testing";
import { BANKING_FIND_TOOL, BANKING_TOOLS, createQboConnector, referenceMark } from "./index";

const NOW = new Date("2026-11-05T18:00:00.000Z");
const tenant = "0190f0c8-0000-7000-8000-000000000001";
const user = "0190f0c8-0000-7000-8000-0000000000a1";
const connectionId = "0190f0c8-0000-7000-8000-0000000000c1";
const REDIRECT = "https://staging.mezonas.com/api/connections/qbo/callback";
const CHECKING = "35";
const CARD = "41";
const SAVINGS = "36";

async function setup() {
  const qbo = fakeQbo({ now: () => NOW });
  for (const [Id, Name, AccountType] of [
    [CHECKING, "Checking", "Bank"],
    [SAVINGS, "Savings", "Bank"],
    [CARD, "Amex", "Credit Card"],
    ["400", "Sales", "Income"],
  ] as const) {
    qbo.put("Account", {
      Id,
      SyncToken: "0",
      Name,
      FullyQualifiedName: Name,
      AccountType,
      Active: true,
    });
  }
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
  const ctx = (key = "run-1:step-1:0"): WriteContext => ({
    tenantId: tenant,
    connection: {
      id: connectionId,
      tenantId: tenant,
      connector: "qbo",
      status: "connected",
      externalAccountId: FAKE_QBO_REALM,
      config: {},
      permissions: DEFAULT_PERMISSIONS,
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
  return { qbo, connector, ctx, propose };
}

async function refusal(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("it was not refused");
}

const charge = {
  accountId: CARD,
  paymentType: "CreditCard" as const,
  vendorId: "56",
  txnDate: "2026-11-03",
  expectedTotal: "48.10",
  privateNote: "Glue and blades",
  reference: "bk-0190f0c8",
  lines: [{ accountId: "84", amount: "48.10", description: "Shop supplies" }],
};

describe("qbo.purchase.create", () => {
  it("books a card charge once after approval, its card named on the card; a retry writes nothing again", async () => {
    const s = await setup();
    const proposed = await captureBefore(
      s.connector,
      BANKING_TOOLS.purchaseCreate,
      charge,
      s.propose(),
    );
    expect(proposed.before).toEqual({
      account: { id: CARD, name: "Amex" },
      names: { accounts: { "84": "Shop Supplies" } },
      payee: "Northwest Plywood Supply",
    });
    const first = await executeWrite(s.connector, BANKING_TOOLS.purchaseCreate, charge, s.ctx());
    expect(first.output).toMatchObject({ total: "48.1000", alreadyDone: false });
    const id = (first.output as { id: string }).id;
    const stored = s.qbo.get("Purchase", id);
    expect(stored).toMatchObject({
      AccountRef: { value: CARD },
      PaymentType: "CreditCard",
      EntityRef: { value: "56", type: "Vendor" },
      TxnDate: "2026-11-03",
      PrivateNote: `Glue and blades ${referenceMark("bk-0190f0c8")}`,
    });
    // The same action again (a lost answer): found by its reference, reported done.
    const again = await executeWrite(s.connector, BANKING_TOOLS.purchaseCreate, charge, s.ctx());
    expect(again.output).toMatchObject({ id, alreadyDone: true });
    // Proposed again after it was written: refused, it is already there.
    expect(
      await refusal(captureBefore(s.connector, BANKING_TOOLS.purchaseCreate, charge, s.propose())),
    ).toContain("already in QuickBooks");
  });

  it("finds a write made for an earlier booking of the same bank transaction (one reference for all)", async () => {
    const s = await setup();
    const first = await executeWrite(s.connector, BANKING_TOOLS.purchaseCreate, charge, s.ctx());
    const id = (first.output as { id: string }).id;
    // Booked again with other lines after a write nobody recorded: the same reference.
    const again = {
      ...charge,
      lines: [{ accountId: "84", amount: "48.10", description: "Glue" }],
    };
    expect(
      await refusal(captureBefore(s.connector, BANKING_TOOLS.purchaseCreate, again, s.propose())),
    ).toContain("already in QuickBooks");
    const out = await executeWrite(
      s.connector,
      BANKING_TOOLS.purchaseCreate,
      again,
      s.ctx("run-2:step-1:0"),
    );
    expect(out.output).toMatchObject({ id, alreadyDone: true });
  });

  it("refuses a purchase someone already entered for the same card, day and amount", async () => {
    const s = await setup();
    s.qbo.put("Purchase", {
      Id: "77",
      SyncToken: "0",
      AccountRef: { value: CARD },
      PaymentType: "CreditCard",
      TxnDate: "2026-11-03",
      TotalAmt: 48.1,
      Line: [],
    });
    expect(
      await refusal(captureBefore(s.connector, BANKING_TOOLS.purchaseCreate, charge, s.propose())),
    ).toContain("match it instead");
    expect(
      await refusal(executeWrite(s.connector, BANKING_TOOLS.purchaseCreate, charge, s.ctx())),
    ).toContain("(77)");
  });

  it("refuses a purchase already entered on another account for the same day and amount (staging, R-a21c0d)", async () => {
    const s = await setup();
    s.qbo.put("Purchase", {
      Id: "79",
      SyncToken: "0",
      AccountRef: { value: CHECKING, name: "Checking" },
      PaymentType: "Check",
      TxnDate: "2026-11-03",
      TotalAmt: 48.1,
      Line: [],
    });
    const why = await refusal(
      captureBefore(s.connector, BANKING_TOOLS.purchaseCreate, charge, s.propose()),
    );
    expect(why).toContain("(79, Checking)");
    expect(why).toContain("match it instead");
  });

  it("books a second charge of the same card, day and amount when the first is another booking's", async () => {
    const s = await setup();
    s.qbo.put("Purchase", {
      Id: "78",
      SyncToken: "0",
      AccountRef: { value: CARD },
      PaymentType: "CreditCard",
      TxnDate: "2026-11-03",
      TotalAmt: 48.1,
      PrivateNote: `Glue and blades ${referenceMark("bk-0190f0c7")}`,
      Line: [],
    });
    await captureBefore(s.connector, BANKING_TOOLS.purchaseCreate, charge, s.propose());
    const out = await executeWrite(s.connector, BANKING_TOOLS.purchaseCreate, charge, s.ctx());
    expect(out.output).toMatchObject({ alreadyDone: false });
    expect((out.output as { id: string }).id).not.toBe("78");
  });

  it("refuses lines that don't add up, item lines, an account that isn't a card, and an unknown account", async () => {
    const s = await setup();
    const try_ = (over: object) =>
      refusal(
        captureBefore(
          s.connector,
          BANKING_TOOLS.purchaseCreate,
          { ...charge, ...over },
          s.propose(),
        ),
      );
    expect(await try_({ expectedTotal: "50.00" })).toContain("add up to 48.10");
    expect(await try_({ accountId: CHECKING })).toContain("isn't a card account");
    expect(await try_({ accountId: "84" })).toContain("isn't a bank or card account");
    expect(await try_({ lines: [{ accountId: "9999", amount: "48.10" }] })).toContain(
      "isn't one of this company's active accounts",
    );
    expect(
      await try_({ lines: [{ itemId: "21", qty: "1", unitPrice: "48.10", amount: "48.10" }] }),
    ).toContain("account lines only");
  });

  it("books a card refund as a credit", async () => {
    const s = await setup();
    const refund = { ...charge, credit: true, reference: "bk-refund-1" };
    const out = await executeWrite(s.connector, BANKING_TOOLS.purchaseCreate, refund, s.ctx());
    expect(s.qbo.get("Purchase", (out.output as { id: string }).id)?.Credit).toBe(true);
  });

  it("books by category: the approval card holds the grouped lines, tax folded in, and the receipt number as its Num (owner, 2026-11-30)", async () => {
    const s = await setup();
    const receipt = {
      ...charge,
      reference: "HLH-230917",
      docNumber: "HLH-230917",
      detail: "by_category" as const,
      expectedTotal: "227.00",
      lines: [
        { accountId: "84", customerId: "8", amount: "98.88", description: "Studs (24)" },
        { accountId: "84", customerId: "8", amount: "65.94", description: "Deck screws (2)" },
        { accountId: "84", customerId: "8", amount: "44.88", description: "Adhesive (6)" },
        { accountId: "84", customerId: "8", amount: "17.30", description: "Sales tax", tax: true },
      ],
    };
    const proposed = await captureBefore(
      s.connector,
      BANKING_TOOLS.purchaseCreate,
      receipt,
      s.propose(),
    );
    expect((proposed.input as { lines: unknown[] }).lines).toEqual([
      {
        accountId: "84",
        customerId: "8",
        amount: "227.00",
        description: "3 items: Studs (24); Deck screws (2); Adhesive (6)",
      },
    ]);
    const out = await executeWrite(
      s.connector,
      BANKING_TOOLS.purchaseCreate,
      proposed.input,
      s.ctx(),
    );
    const stored = s.qbo.get("Purchase", (out.output as { id: string }).id);
    expect(stored).toMatchObject({ DocNumber: "HLH-230917" });
    expect(stored?.Line).toHaveLength(1);
  });
});

describe("payees and the read-back (owner, 2026-12-06)", () => {
  const byName = (payeeName: string, reference: string) => {
    const { vendorId: _v, ...rest } = charge;
    return { ...rest, payeeName, reference };
  };

  it('names the vendor that is the receipt\'s payee, "the" and Inc. aside, and books none when there is none', async () => {
    const s = await setup();
    const named = byName("The Northwest Plywood Supply, Inc.", "bt-payee-1");
    const proposed = await captureBefore(
      s.connector,
      BANKING_TOOLS.purchaseCreate,
      named,
      s.propose(),
    );
    expect(proposed.before).toMatchObject({ payee: "Northwest Plywood Supply" });
    const out = await executeWrite(s.connector, BANKING_TOOLS.purchaseCreate, named, s.ctx());
    const id = (out.output as { id: string }).id;
    expect(s.qbo.get("Purchase", id)).toMatchObject({ EntityRef: { value: "56" } });

    const unknown = { ...byName("Northwest", "bt-payee-2"), txnDate: "2026-11-04" };
    const out2 = await executeWrite(
      s.connector,
      BANKING_TOOLS.purchaseCreate,
      unknown,
      s.ctx("k2"),
    );
    expect(s.qbo.get("Purchase", (out2.output as { id: string }).id)?.EntityRef).toBeUndefined();

    const query = await runReadTool(
      s.connector,
      "qbo.vendor.query",
      { payee: "the CASCADE hardwoods llc" },
      s.propose(),
    );
    expect((query.output as { vendors: { id: string }[] }).vendors.map((v) => v.id)).toEqual([
      "57",
    ]);
    const none = await runReadTool(
      s.connector,
      "qbo.vendor.query",
      { payee: "Cascade" },
      s.propose(),
    );
    expect((none.output as { vendors: unknown[] }).vendors).toEqual([]);
  });

  it("reads a booked purchase back: nothing differs, then each difference in words", async () => {
    const s = await setup();
    const out = await executeWrite(s.connector, BANKING_TOOLS.purchaseCreate, charge, s.ctx());
    const id = (out.output as { id: string }).id;
    const verify = (input: Record<string, unknown>) =>
      runReadTool(s.connector, BANKING_TOOLS.purchaseVerify, input, s.propose()).then(
        (r) => r.output as { ok: boolean; problems: string[]; attachments: number },
      );
    expect(await verify({ id, expected: charge })).toMatchObject({
      ok: false,
      problems: ["no receipt attached"],
    });
    s.qbo.attachFile("Purchase", id, {
      fileName: "r.pdf",
      bytes: new Uint8Array([1]),
      contentType: "application/pdf",
    });
    expect(await verify({ id, expected: charge })).toEqual({
      id,
      ok: true,
      problems: [],
      payee: "56",
      attachments: 1,
    });
    const wrong = {
      ...charge,
      accountId: CHECKING,
      txnDate: "2026-11-02",
      expectedTotal: "50.00",
      vendorId: "57",
      lines: [{ accountId: "85", amount: "50.00" }],
    };
    expect((await verify({ id, expected: wrong, receipt: false })).problems).toEqual([
      "total is 48.10, not 50.00",
      "dated 2026-11-03, not 2026-11-02",
      "paid from Amex, not account 35",
      "account 84 has 48.10, not 0.00",
      "account 85 has 0.00, not 50.00",
      "payee is 56, not vendor 57",
    ]);
    expect((await verify({ id: "99999", expected: charge })).problems).toEqual([
      "purchase 99999 isn't in QuickBooks",
    ]);
  });
});

describe("qbo.deposit.create", () => {
  const deposit = {
    accountId: CHECKING,
    txnDate: "2026-11-04",
    expectedTotal: "1200.00",
    reference: "bk-dep-1",
    lines: [{ accountId: "400", amount: "1200.00", description: "Kitchen job, final payment" }],
  };

  it("books money in to the bank from income, once", async () => {
    const s = await setup();
    const proposed = await captureBefore(
      s.connector,
      BANKING_TOOLS.depositCreate,
      deposit,
      s.propose(),
    );
    expect(proposed.before).toMatchObject({ account: { id: CHECKING, name: "Checking" } });
    const out = await executeWrite(s.connector, BANKING_TOOLS.depositCreate, deposit, s.ctx());
    const row = s.qbo.get("Deposit", (out.output as { id: string }).id);
    expect(row).toMatchObject({
      DepositToAccountRef: { value: CHECKING },
      TotalAmt: 1200,
      Line: [
        {
          Amount: 1200,
          DetailType: "DepositLineDetail",
          DepositLineDetail: { AccountRef: { value: "400" } },
        },
      ],
    });
    const again = await executeWrite(s.connector, BANKING_TOOLS.depositCreate, deposit, s.ctx());
    expect(again.output).toMatchObject({ alreadyDone: true });
  });
});

describe("qbo.transfer.create", () => {
  const payment = {
    fromAccountId: CHECKING,
    toAccountId: CARD,
    amount: "500.00",
    txnDate: "2026-11-02",
    reference: "bk-xfer-1",
  };

  it("books a card payment from the bank as a transfer, once", async () => {
    const s = await setup();
    const proposed = await captureBefore(
      s.connector,
      BANKING_TOOLS.transferCreate,
      payment,
      s.propose(),
    );
    expect(proposed.before).toEqual({
      from: { id: CHECKING, name: "Checking" },
      to: { id: CARD, name: "Amex" },
    });
    const out = await executeWrite(s.connector, BANKING_TOOLS.transferCreate, payment, s.ctx());
    expect(s.qbo.get("Transfer", (out.output as { id: string }).id)).toMatchObject({
      FromAccountRef: { value: CHECKING },
      ToAccountRef: { value: CARD },
      Amount: 500,
    });
    const again = await executeWrite(s.connector, BANKING_TOOLS.transferCreate, payment, s.ctx());
    expect(again.output).toMatchObject({ alreadyDone: true });
  });

  it("refuses a transfer to the same account", async () => {
    const s = await setup();
    expect(
      await refusal(
        captureBefore(
          s.connector,
          BANKING_TOOLS.transferCreate,
          { ...payment, toAccountId: CHECKING },
          s.propose(),
        ),
      ),
    ).toContain("two different accounts");
  });
});

describe("qbo.banking.find (docs/plan.md §1.187)", () => {
  const deposit = {
    accountId: CHECKING,
    txnDate: "2026-11-04",
    expectedTotal: "1200.00",
    reference: "bt-dep-earlier",
    lines: [{ accountId: "400", amount: "1200.00" }],
  };

  it("finds a deposit written under any of the marks, the first preferred, and only that day's", async () => {
    const s = await setup();
    const out = await executeWrite(s.connector, BANKING_TOOLS.depositCreate, deposit, s.ctx());
    const id = (out.output as { id: string }).id;
    const find = (input: unknown) =>
      runReadTool(s.connector, BANKING_FIND_TOOL, input, s.propose()).then((r) => r.output);
    // A later copy's own mark, then the earlier copy's: the earlier copy's write is found.
    expect(
      await find({
        entity: "deposit",
        txnDate: "2026-11-04",
        references: ["bt-dep-later", "bt-dep-earlier"],
      }),
    ).toEqual({ found: true, entity: "deposit", id, reference: "bt-dep-earlier" });
    // Another day, another kind, or no mark of these: nothing.
    for (const input of [
      { entity: "deposit", txnDate: "2026-11-05", references: ["bt-dep-earlier"] },
      { entity: "transfer", txnDate: "2026-11-04", references: ["bt-dep-earlier"] },
      { entity: "deposit", txnDate: "2026-11-04", references: ["bt-dep-other"] },
    ]) {
      expect(await find(input), JSON.stringify(input)).toEqual({
        found: false,
        entity: input.entity,
        id: null,
        reference: null,
      });
    }
    // It only reads.
    expect(
      s.qbo.requests.filter((r) => r.method === "POST" && r.url.includes("/deposit")),
    ).toHaveLength(1);
  });
});
