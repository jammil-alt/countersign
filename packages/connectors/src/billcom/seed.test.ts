// BILL's seed driver (docs/test-data-plan.md S4): scenarios are the same for the same inputs and
// every record carries its reference; the simulated BILL is the connector's own fake, so the
// connector's tools read what was seeded and what cleanup voided; BILL's sandbox (Lane A) is
// checked against the fake.

import { DEFAULT_PERMISSIONS, type JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ConnectionContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import { runReadTool } from "../invoke";
import { noopLogger } from "../logger";
import {
  hasSeedReference,
  type SampleBusiness,
  type SeedDraft,
  type SeedMade,
  type SeedRecord,
  type SimulatedStore,
  type SimulatedTarget,
  type Simulator,
  seededRandom,
  seedReference,
  simulatedFetch,
  simulatedToken,
} from "../seed";
import { FAKE_BILLCOM, fakeBillcom } from "./fake";
import { BILLCOM_CONNECTOR_ID, BILLCOM_TOOLS, createBillcomConnector } from "./index";
import { billcomSeedDriver, createBillcomSeedDriver } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000003";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";
const NOW = new Date(`${TODAY}T15:00:00.000Z`);

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [
    { name: "Cascade Lumber", email: "ap@cascade.example" },
    { name: "Summit Electric Supply" },
    { name: "Granite Peak Concrete" },
  ],
  customers: [{ name: "Alder Homes" }],
  items: [],
  people: [],
};

const scenario = (name: string) => {
  const s = billcomSeedDriver.scenarios.find((x) => x.name === name);
  if (!s) throw new Error(`no scenario ${name}`);
  return s;
};

function build(name: string, over: JsonObject = {}, seed = 1): SeedDraft[] {
  const s = scenario(name);
  const params = s.params.parse({ ...over, seed });
  return s.build(params, { business, random: seededRandom(seed), today: TODAY });
}

function records(drafts: SeedDraft[], ref = "4f2a"): SeedRecord[] {
  return drafts.map((d, i) => {
    const reference = seedReference(ref, i + 1);
    return { kind: d.kind, data: billcomSeedDriver.mark(d, reference), n: i + 1, reference };
  });
}

class MemoryStore implements SimulatedStore {
  state: JsonObject | null = null;
  version = 0;
  async load(_t: SimulatedTarget) {
    return this.state ? { state: this.state, version: String(this.version) } : null;
  }
  async save(_t: SimulatedTarget, state: JsonObject, version: string | null) {
    if ((version ? Number(version) : 0) !== this.version) return false;
    this.state = state;
    this.version += 1;
    return true;
  }
}

const sim: Simulator =
  billcomSeedDriver.simulator ??
  (() => {
    throw new Error("BILL has no simulator");
  })();

function context(credentials: JsonObject, account = sim.account(CONNECTION)): ConnectionContext {
  return {
    tenantId: TENANT,
    connection: {
      id: CONNECTION,
      tenantId: TENANT,
      connector: BILLCOM_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: DEFAULT_PERMISSIONS,
    },
    credentials: memoryCredentials(credentials),
    logger: noopLogger,
    now: () => NOW,
  };
}

/** A simulated connection as the platform wires it: the connector's fetch is the simulated one. */
async function simulatedBill() {
  const store = new MemoryStore();
  const target = { connector: BILLCOM_CONNECTOR_ID, tenantId: TENANT, connectionId: CONNECTION };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real BILL was called");
    },
    secret: SECRET,
    store,
    simulators: { [BILLCOM_CONNECTOR_ID]: sim },
  });
  // Our own developer key (any: the simulator doesn't check it) on the sandbox host.
  const connector = createBillcomConnector({
    devKey: "any-dev-key",
    environment: "sandbox",
    fetch: fetch as never,
  });
  const ctx = context(await sim.credentials(token));
  const save = async (state: JsonObject) => {
    expect(await store.save(target, state, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  const read = async (tool: string, input: unknown, c: ConnectionContext = ctx) =>
    // biome-ignore lint/suspicious/noExplicitAny: outputs are read loosely in tests.
    (await runReadTool(connector, tool, input, c)).output as any;
  const seed = async (recs: SeedRecord[]) => {
    const out = await sim.seed(store.state ?? {}, recs);
    await save(out.state);
    // As cleanup hands them back: each with its reference.
    return {
      ...out,
      made: out.made.map((m, i) => ({ ...m, reference: (recs[i] as SeedRecord).reference })),
    };
  };
  return { store, connector, ctx, save, read, seed };
}

describe("billcom seed: scenarios", () => {
  it("give the same records for the same seed, and others for another", () => {
    expect(build("billcom.ap_bills", { count: 8 })).toEqual(
      build("billcom.ap_bills", { count: 8 }),
    );
    expect(build("billcom.ap_bills", { count: 8 })).not.toEqual(
      build("billcom.ap_bills", { count: 8 }, 2),
    );
    expect(build("billcom.paid_history", { count: 3 })).toEqual(
      build("billcom.paid_history", { count: 3 }),
    );
  });

  it("make vendors first, then the asked-for bills, with a repeated invoice number", () => {
    const drafts = build("billcom.ap_bills", { count: 8, vendors: 2, duplicates: 1 });
    expect(drafts.filter((d) => d.kind === "vendor")).toHaveLength(2);
    const bills = drafts.filter((d) => d.kind === "bill").map((d) => d.data as JsonObject);
    expect(bills).toHaveLength(8);
    expect(drafts.slice(0, 2).every((d) => d.kind === "vendor")).toBe(true);
    const keys = bills.map(
      (b) => `${b.vendorRef}/${(b.invoice as { invoiceNumber: string }).invoiceNumber}`,
    );
    expect(keys.length - new Set(keys).size).toBe(1);
    // BILL's numbers are dollars with at most cents.
    for (const b of bills) {
      for (const l of b.billLineItems as { amount: number }[]) {
        expect(Math.round(l.amount * 100) / 100).toBe(l.amount);
      }
    }
  });

  it("make paid bills with the payment that paid each", () => {
    const drafts = build("billcom.paid_history", { count: 3, vendors: 1 });
    expect(drafts.map((d) => d.kind)).toEqual([
      "vendor",
      "bill",
      "bill",
      "bill",
      "payment",
      "payment",
      "payment",
    ]);
    const recs = records(drafts);
    const pay = recs[4]?.data as { billPayments: { billRef: number; amount: number }[] };
    expect(pay.billPayments[0]?.billRef).toBe(2);
  });

  it("put the reference in every record, and refuse a record that doesn't fit", () => {
    for (const name of ["billcom.ap_bills", "billcom.paid_history"]) {
      for (const r of records(build(name, { count: 4 }))) {
        expect(hasSeedReference(r.data, r.reference)).toBe(true);
      }
    }
    // A vendor's real name stays at the start, so a search by it still finds it.
    const [vendor] = records(build("billcom.ap_bills", { count: 2 }));
    expect(String(((vendor as SeedRecord).data as { name: string }).name)).toBe(
      "Cascade Lumber MZ-SEED-4f2a-0001",
    );
    const kinds = billcomSeedDriver.kinds;
    const bill = {
      vendorRef: 1,
      invoice: { invoiceNumber: "A-1", invoiceDate: "2026-12-01" },
      dueDate: "2026-12-31",
      billLineItems: [{ amount: 10, description: "x" }],
    };
    expect(kinds.bill?.safeParse(bill).success).toBe(true);
    expect(kinds.bill?.safeParse({ ...bill, vendorId: "00901X" }).success).toBe(false);
    expect(
      kinds.bill?.safeParse({ ...bill, billLineItems: [{ amount: "10", description: "x" }] })
        .success,
    ).toBe(false);
    expect(kinds.vendor?.safeParse({ name: "X", email: "nope" }).success).toBe(false);
  });
});

describe("billcom seed: the simulated BILL (Lane B)", () => {
  it("stores the login a sign-in would, with the token as the password", async () => {
    const c = await simulatedBill();
    const creds = (await c.ctx.credentials.get()) as { password: string; organizationId: string };
    expect(creds.password).toMatch(/^mzsim\.billcom\./);
    expect(creds.organizationId).toBe(c.ctx.connection.externalAccountId);
  });

  it("gives seeded vendors and bills to the connector's tools, with their references", async () => {
    const c = await simulatedBill();
    const recs = records(build("billcom.ap_bills", { count: 6, vendors: 2, duplicates: 0 }));
    const out = await c.seed(recs);
    expect(out.made.map((m) => m.kind)).toEqual(recs.map((r) => r.kind));

    const vendors = await c.read(BILLCOM_TOOLS.vendorSearch, { name: "Cascade" });
    expect(vendors.vendors).toHaveLength(1);
    expect(vendors.vendors[0].name).toBe("Cascade Lumber MZ-SEED-4f2a-0001");

    const bills = await c.read(BILLCOM_TOOLS.billList, { paymentStatus: "UNPAID" });
    expect(bills.bills).toHaveLength(6);
    for (const b of bills.bills) {
      expect(b.description).toContain("MZ-SEED-4f2a-");
      expect(b.vendorName).toContain("MZ-SEED-4f2a-");
      expect(b.amount.currency).toBe("USD");
      expect(b.dueAmount.amount).toBe(b.amount.amount);
    }
    const one = await c.read(BILLCOM_TOOLS.billGet, { id: bills.bills[0].id });
    expect(one.bill.id).toBe(bills.bills[0].id);
  });

  it("gives paid bills and their payments to the payment tools", async () => {
    const c = await simulatedBill();
    const out = await c.seed(records(build("billcom.paid_history", { count: 2, vendors: 1 })));
    const paid = await c.read(BILLCOM_TOOLS.billList, { paymentStatus: "PAID" });
    expect(paid.bills).toHaveLength(2);
    expect(
      paid.bills.every((b: { dueAmount: { amount: string } }) => Number(b.dueAmount.amount) === 0),
    ).toBe(true);
    const payments = await c.read(BILLCOM_TOOLS.paymentList, { status: "PAID" });
    expect(payments.payments).toHaveLength(2);
    // Each payment names the seeded bill it paid.
    const billIds = out.made.filter((m) => m.kind === "bill").map((m) => m.id);
    expect(
      payments.payments.map((p: { bills: { billId: string }[] }) => p.bills[0]?.billId).sort(),
    ).toEqual([...billIds].sort());
  });

  it("saves nothing for a read", async () => {
    const c = await simulatedBill();
    await c.seed(records(build("billcom.ap_bills", { count: 3, vendors: 1, duplicates: 0 })));
    const version = c.store.version;
    const before = await c.read(BILLCOM_TOOLS.billList, {});
    expect(c.store.version).toBe(version);
    expect(before.bills).toHaveLength(3);
  });

  it("voids a set on cleanup and leaves the others; again changes nothing", async () => {
    const c = await simulatedBill();
    const a = await c.seed(
      records(build("billcom.ap_bills", { count: 4, vendors: 1, duplicates: 0 }), "aaaa"),
    );
    const b = await c.seed(
      records(build("billcom.ap_bills", { count: 2, vendors: 1, duplicates: 0 }), "bbbb"),
    );
    const cleaned = await sim.remove(b.state, a.made);
    expect(cleaned.outcomes).toEqual(a.made.map(() => "voided"));
    await c.save(cleaned.state);
    const left = await c.read(BILLCOM_TOOLS.billList, {});
    expect(left.bills).toHaveLength(2);
    expect(left.bills.every((x: { description: string }) => x.description.includes("-bbbb-"))).toBe(
      true,
    );
    const all = await c.read(BILLCOM_TOOLS.billList, { includeArchived: true });
    expect(all.bills).toHaveLength(6);
    const again = await sim.remove(cleaned.state, a.made);
    expect(again.outcomes).toEqual(a.made.map(() => "voided"));
    expect(
      await sim.remove(cleaned.state, [
        { kind: "bill", id: "nope", reference: "MZ-SEED-aaaa-0001" },
      ]),
    ).toMatchObject({ outcomes: ["left"] });
    // A record without the set's reference is never ours, whatever its id.
    const other = b.made.find((m) => m.kind === "bill");
    const wrong = await sim.remove(cleaned.state, [
      { ...(other as SeedMade), reference: "MZ-SEED-zzzz-0001" },
    ]);
    expect(wrong.outcomes).toEqual(["left"]);
    expect(wrong.state).toEqual(cleaned.state);
  });

  it("refuses a forged token", async () => {
    const c = await simulatedBill();
    const creds = (await c.ctx.credentials.get()) as { password: string };
    const forged = memoryCredentials({ ...creds, password: `${creds.password.slice(0, -4)}0000` });
    await expect(
      c.read(BILLCOM_TOOLS.billList, {}, { ...c.ctx, credentials: forged }),
    ).rejects.toThrow();
  });
});

describe("billcom seed: BILL's sandbox (Lane A)", () => {
  const LOGIN = {
    username: FAKE_BILLCOM.username,
    password: FAKE_BILLCOM.password,
    organizationId: FAKE_BILLCOM.organizationId,
  };
  const sandboxCtx = () => context(LOGIN);

  it("proves the sandbox: the environment, our key and a complete login", async () => {
    const bill = fakeBillcom();
    const ok = createBillcomSeedDriver({
      devKey: FAKE_BILLCOM.devKey,
      environment: "sandbox",
      fetch: bill.fetch,
    }).vendor;
    expect(await ok?.isSandbox(sandboxCtx())).toBe(true);
    // No key, an unset or production environment, or an incomplete login: never.
    expect(await billcomSeedDriver.vendor?.isSandbox(sandboxCtx())).toBe(false);
    expect(
      await createBillcomSeedDriver({ devKey: FAKE_BILLCOM.devKey }).vendor?.isSandbox(
        sandboxCtx(),
      ),
    ).toBe(false);
    expect(
      await createBillcomSeedDriver({
        devKey: FAKE_BILLCOM.devKey,
        environment: "production",
      }).vendor?.isSandbox(sandboxCtx()),
    ).toBe(false);
    expect(await ok?.isSandbox(context({ username: "x" }))).toBe(false);
  });

  it("creates vendors then bills through the connector's own client, and archives the bills", async () => {
    const bill = fakeBillcom({ now: () => NOW });
    const vendor = createBillcomSeedDriver({
      devKey: FAKE_BILLCOM.devKey,
      environment: "sandbox",
      fetch: bill.fetch,
    }).vendor;
    const recs = records(
      build("billcom.ap_bills", { count: 3, vendors: 2, duplicates: 0 }),
      "cccc",
    );
    const ctx = sandboxCtx();
    const made: SeedMade[] = [];
    for (const r of recs) if (vendor) made.push(await vendor.put(ctx, r, made));
    expect(made.map((m) => m.kind)).toEqual(["vendor", "vendor", "bill", "bill", "bill"]);
    const posted = bill.apiCalls().filter((r) => r.method === "POST");
    expect(posted).toHaveLength(5);
    const first = JSON.parse(posted[2]?.body ?? "{}");
    expect(first.vendorId).toBe(made[0]?.id);
    expect(first.description).toContain("MZ-SEED-cccc-");
    expect(first.vendorRef).toBeUndefined();
    expect(first.paymentStatus).toBeUndefined();
    expect(bill.vendors.filter((v) => String(v.name).includes("MZ-SEED-cccc-"))).toHaveLength(2);
    expect(bill.bills.filter((b) => String(b.description).includes("MZ-SEED-cccc-"))).toHaveLength(
      3,
    );
    // Every call signed out.
    expect(bill.logouts()).toBe(bill.logins());

    const outcomes: string[] = [];
    expect(
      await vendor?.remove(ctx, { ...(made[2] as SeedMade), reference: "MZ-SEED-zzzz-0001" }),
    ).toBe("left");
    for (let i = made.length - 1; i >= 0; i--) {
      const m = made[i] as SeedMade;
      outcomes.push(
        (await vendor?.remove(ctx, { ...m, reference: (recs[i] as SeedRecord).reference })) ?? "",
      );
    }
    expect(outcomes).toEqual(["voided", "voided", "voided", "left", "left"]);
    expect(bill.bills.filter((b) => b.archived)).toHaveLength(3);
  });

  it("refuses a payment, which BILL takes only from an MFA-trusted session", async () => {
    const bill = fakeBillcom();
    const vendor = createBillcomSeedDriver({
      devKey: FAKE_BILLCOM.devKey,
      environment: "sandbox",
      fetch: bill.fetch,
    }).vendor;
    const payment = records(build("billcom.paid_history", { count: 1, vendors: 1 })).at(-1);
    if (!payment) throw new Error("no payment");
    await expect(vendor?.put(sandboxCtx(), payment, [])).rejects.toThrow(/simulated connection/);
  });
});
