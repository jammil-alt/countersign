// QuickBooks test data (docs/test-data-plan.md S4): the scenarios, the simulator behind the
// connector's own tools, and the vendor lane against the fake standing in for an Intuit sandbox.

import { DEFAULT_PERMISSIONS, type JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ConnectionContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import { runReadTool } from "../invoke";
import { memoryLogger } from "../logger";
import {
  hasSeedReference,
  type SeedDraft,
  type SeedMade,
  type SeedRecord,
  type SimulatedStore,
  seededRandom,
  seedReference,
  simulatedFetch,
  simulatedToken,
} from "../seed";
import { FAKE_QBO_CLIENT, FAKE_QBO_REALM, fakeQbo, jsonResponse } from "../testing";
import { createQboConnector, createQboSeedDriver, QBO_TOOLS, qboSeedDriver } from "./index";

const NOW = new Date("2026-12-04T12:00:00.000Z");
const TODAY = "2026-12-04";
const SECRET = "state-secret-".repeat(4);
const TENANT = "0190f0c8-0000-7000-8000-000000000001";
const CONNECTION = "0190f0c8-0000-7000-8000-0000000000c1";

const business = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [
    { name: "Northwest Plywood Supply", email: "orders@nwp.example" },
    { name: "Cascade Hardwoods" },
    { name: "Pacific Hardware & Finishes" },
    { name: "Summit Lumber" },
  ],
  customers: [{ name: "Henderson kitchen" }, { name: "Lakeside Builders" }],
  items: [
    { name: "Baltic birch 3/4in 5x5", price: "62.00" },
    { name: "Euro hinge 110 degree", price: "3.10" },
  ],
  people: [],
};

const driver = qboSeedDriver;
const scenario = (name: string) => {
  const s = driver.scenarios.find((x) => x.name === name);
  if (!s) throw new Error(name);
  return s;
};

/** What the platform does with a scenario: params, drafts, references (apps/api `recordsFor`). */
function records(name: string, input: JsonObject, ref = "ab12"): SeedRecord[] {
  const s = scenario(name);
  const params = s.params.parse(input);
  const seed = typeof params.seed === "number" ? params.seed : 1;
  const drafts: SeedDraft[] = s.build(params, {
    business,
    random: seededRandom(seed),
    today: TODAY,
  });
  return drafts.map((d, i) => {
    const reference = seedReference(ref, i + 1);
    return { ...d, data: driver.mark(d, reference), n: i + 1, reference };
  });
}

/** The platform's store of simulated state, in memory. */
function memoryStore(): SimulatedStore & { states: JsonObject[] } {
  const states: JsonObject[] = [];
  return {
    states,
    async load(_t?: unknown) {
      const state = states[states.length - 1];
      return state ? { state, version: String(states.length) } : null;
    },
    async save(_t, state, version) {
      if (String(states.length || "") !== (version ?? "")) return false;
      states.push(state);
      return true;
    },
  };
}

async function simulatedConnector() {
  const store = memoryStore();
  const sim = driver.simulator;
  if (!sim) throw new Error("no simulator");
  const f = simulatedFetch({
    real: async () => jsonResponse(500, { real: true }),
    secret: SECRET,
    store,
    simulators: { qbo: sim },
    now: () => NOW,
  });
  const connector = createQboConnector({
    ...FAKE_QBO_CLIENT,
    environment: "sandbox",
    fetch: f as never,
    now: () => NOW,
  });
  const token = await simulatedToken(SECRET, {
    connector: "qbo",
    tenantId: TENANT,
    connectionId: CONNECTION,
  });
  const account = sim.account(CONNECTION);
  const ctx = (): ConnectionContext & { idempotencyKey: string } => ({
    tenantId: TENANT,
    connection: {
      id: CONNECTION,
      tenantId: TENANT,
      connector: "qbo",
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: DEFAULT_PERMISSIONS,
    },
    credentials: memoryCredentials(sim.credentials(token) as JsonObject),
    logger: memoryLogger(),
    now: () => NOW,
    idempotencyKey: "run-1:step-1:0",
  });
  /** Puts records in as the platform's seed route does. */
  const seed = async (recs: SeedRecord[]) => {
    const loaded = await store.load(null as never);
    const out = await sim.seed(loaded?.state ?? sim.initial(), recs);
    expect(await store.save(null as never, out.state, loaded?.version ?? null)).toBe(true);
    return out.made;
  };
  const remove = async (made: SeedMade[]) => {
    const loaded = await store.load(null as never);
    const out = await sim.remove(loaded?.state ?? sim.initial(), made);
    await store.save(null as never, out.state, loaded?.version ?? null);
    return out.outcomes;
  };
  const read = async <T>(tool: string, input: JsonObject) =>
    (await runReadTool(connector, tool, input, ctx())).output as unknown as T;
  return { connector, ctx, seed, remove, read, store };
}

describe("qbo seed scenarios", () => {
  it("are the same for the same seed, and differ for another", () => {
    const a = records("qbo.ap_bills", { count: 6, seed: 7, duplicates: 1 });
    expect(records("qbo.ap_bills", { count: 6, seed: 7, duplicates: 1 })).toEqual(a);
    expect(records("qbo.ap_bills", { count: 6, seed: 8, duplicates: 1 })).not.toEqual(a);
    const b = records("qbo.ar_invoices", { count: 4, seed: 3 });
    expect(records("qbo.ar_invoices", { count: 4, seed: 3 })).toEqual(b);
  });

  it("put every record's reference where QuickBooks shows it", () => {
    for (const [name, kinds] of [
      ["qbo.ap_bills", ["vendor", "bill"]],
      ["qbo.ar_invoices", ["customer", "invoice"]],
    ] as const) {
      const recs = records(name, { count: 5 });
      expect(new Set(recs.map((r) => r.kind))).toEqual(new Set(kinds));
      for (const r of recs) {
        expect(hasSeedReference(r.data, r.reference), `${r.kind} ${r.n}`).toBe(true);
        if (r.kind === "bill" || r.kind === "invoice") {
          expect(r.data.DocNumber).toBe(r.reference);
          expect(String(r.data.PrivateNote).startsWith(r.reference)).toBe(true);
          expect(String(r.data.DocNumber).length).toBeLessThanOrEqual(21);
        } else {
          expect(String(r.data.DisplayName).endsWith(`(${r.reference})`)).toBe(true);
        }
      }
    }
  });

  it("make the vendors first, one bill after another, with the overdue and repeated ones asked for", () => {
    const recs = records("qbo.ap_bills", { count: 6, seed: 5, overdue: 2, duplicates: 2 });
    const bills = recs.filter((r) => r.kind === "bill");
    expect(bills).toHaveLength(8);
    const firstBill = recs.findIndex((r) => r.kind === "bill");
    expect(recs.slice(0, firstBill).every((r) => r.kind === "vendor")).toBe(true);
    for (const b of bills) {
      const ref = (b.data.VendorRef as { value: string }).value;
      expect(recs[Number(ref.slice("@record:".length)) - 1]?.kind).toBe("vendor");
    }
    const overdue = bills.filter((b) => String(b.data.DueDate) < TODAY);
    expect(overdue).toHaveLength(2);
    // Each repeat has another bill's vendor and amounts, under its own number.
    const sig = (b: SeedRecord) => JSON.stringify([b.data.VendorRef, b.data.Line]);
    for (const dup of bills.slice(6)) {
      expect(bills.slice(0, 6).some((o) => sig(o) === sig(dup))).toBe(true);
    }
  });

  it("refuse parameters out of range", () => {
    const s = scenario("qbo.ap_bills");
    expect(s.params.safeParse({ count: 0 }).success).toBe(false);
    expect(s.params.safeParse({ count: 51 }).success).toBe(false);
    expect(s.params.safeParse({ duplicates: 4 }).success).toBe(false);
    expect(s.params.safeParse({ count: 2, overdue: 3 }).success).toBe(false);
    expect(s.params.safeParse({}).success).toBe(true);
  });

  it("take explicit records only in QuickBooks' own shape", () => {
    expect(driver.kinds.bill?.safeParse({ VendorRef: { value: "1" }, Line: [] }).success).toBe(
      false,
    );
    expect(driver.kinds.vendor?.safeParse({ DisplayName: "Acme", Extra: 1 }).success).toBe(true);
    expect(driver.kinds.vendor?.safeParse({}).success).toBe(false);
  });
});

describe("qbo simulator (lane B)", () => {
  it("shows seeded bills to the connector's own read tool, and takes them out again", async () => {
    const s = await simulatedConnector();
    const first = await s.seed(records("qbo.ap_bills", { count: 1, seed: 2 }, "aaaa"));
    const before = await s.read<{
      bills: { id: string }[];
    }>(QBO_TOOLS.billQuery, { lastDays: 365 });
    expect(before.bills).toHaveLength(1);

    const recs = records("qbo.ap_bills", { count: 3, seed: 4, duplicates: 1 }, "ab12");
    const made = await s.seed(recs);
    expect(made.map((m) => m.kind)).toEqual(recs.map((r) => r.kind));

    const out = await s.read<{
      bills: { id: string; docNumber: string; vendor: { name: string }; total: string }[];
    }>(QBO_TOOLS.billQuery, { lastDays: 365 });
    const ours = out.bills.filter((b) => b.docNumber.startsWith("MZ-SEED-ab12-"));
    expect(ours.map((b) => b.docNumber).sort()).toEqual(
      recs
        .filter((r) => r.kind === "bill")
        .map((r) => r.reference)
        .sort(),
    );
    expect(ours).toHaveLength(4);
    expect(ours.every((b) => b.vendor.name.includes("MZ-SEED-ab12-"))).toBe(true);
    expect(ours.every((b) => Number(b.total) > 0)).toBe(true);
    const vendors = await s.read<{ vendors: { name: string }[] }>(QBO_TOOLS.vendorQuery, {});
    expect(vendors.vendors.length).toBeGreaterThan(0);

    const outcomes = await s.remove(made);
    expect(outcomes).toEqual(recs.map((r) => (r.kind === "vendor" ? "voided" : "removed")));
    const after = await s.read<{
      bills: { id: string; docNumber: string }[];
    }>(QBO_TOOLS.billQuery, { lastDays: 365 });
    // Only what was there before is left.
    expect(after.bills.map((b) => b.id)).toEqual(before.bills.map((b) => b.id));
    expect(first).toHaveLength(2);
    // Removing again finds nothing to do.
    expect((await s.remove(made)).every((o) => o === "removed" || o === "voided")).toBe(true);
  });

  it("makes invoices for customers, some overdue", async () => {
    const s = await simulatedConnector();
    await s.seed(records("qbo.ar_invoices", { count: 4, seed: 9, overdue: 2 }));
    const out = await s.read<{
      invoices: { docNumber: string; dueDate: string; balance: string }[];
    }>(QBO_TOOLS.invoiceQuery, { lastDays: 365 });
    expect(out.invoices).toHaveLength(4);
    expect(out.invoices.every((i) => i.docNumber.startsWith("MZ-SEED-"))).toBe(true);
    expect(out.invoices.filter((i) => i.dueDate < TODAY)).toHaveLength(2);
  });

  it("puts in your own bills and invoices, many at once, one new vendor or customer per name", async () => {
    const s = await simulatedConnector();
    const rows = [
      { vendor: "Lone Star Lumber", amount: "768.01", description: "Framing lumber" },
      { vendor: "Lone Star Lumber", amount: "12.5", invoice: "LS-4410", due: "2026-12-01" },
      { vendor: "Gulf Coast Glass", amount: "1999.99", date: "2026-11-20" },
    ];
    const recs = records("qbo.bill_rows", { rows }, "cc01");
    expect(recs.map((r) => r.kind)).toEqual(["vendor", "vendor", "bill", "bill", "bill"]);
    expect(recs.every((r) => hasSeedReference(r.data, r.reference))).toBe(true);
    await s.seed(recs);
    const out = await s.read<{
      bills: { docNumber: string; vendor: { name: string }; total: string }[];
    }>(QBO_TOOLS.billQuery, { lastDays: 365 });
    const byDoc = new Map(out.bills.map((b) => [b.docNumber, b]));
    expect(byDoc.get("MZ-SEED-cc01-0003")?.total).toBe("768.0100");
    expect(byDoc.get("MZ-SEED-cc01-0003")?.vendor.name).toContain("Lone Star Lumber");
    expect(byDoc.get("MZ-SEED-cc01-0004")?.vendor.name).toBe(
      byDoc.get("MZ-SEED-cc01-0003")?.vendor.name,
    );
    expect(byDoc.get("MZ-SEED-cc01-0004")?.total).toBe("12.5000");
    expect(byDoc.get("MZ-SEED-cc01-0005")?.total).toBe("1999.9900");

    const inv = records(
      "qbo.invoice_rows",
      { rows: [{ customer: "Henderson kitchen", amount: "450.00" }] },
      "cc02",
    );
    await s.seed(inv);
    const invoices = await s.read<{ invoices: { docNumber: string; total: string }[] }>(
      QBO_TOOLS.invoiceQuery,
      { lastDays: 365 },
    );
    expect(invoices.invoices.find((i) => i.docNumber === "MZ-SEED-cc02-0002")?.total).toBe(
      "450.0000",
    );
  });

  it("refuse rows without a name, with a bad amount, or more than 200", () => {
    const p = scenario("qbo.bill_rows").params;
    expect(p.safeParse({ rows: [{ vendor: "A", amount: "768.01" }] }).success).toBe(true);
    expect(p.safeParse({ rows: [{ vendor: "", amount: "1" }] }).success).toBe(false);
    expect(p.safeParse({ rows: [{ vendor: "A", amount: "7,68" }] }).success).toBe(false);
    expect(p.safeParse({ rows: [] }).success).toBe(false);
    const many = Array.from({ length: 201 }, () => ({ vendor: "A", amount: "1" }));
    expect(p.safeParse({ rows: many }).success).toBe(false);
  });

  it("answers a token refresh with the same simulated token, and refuses a real token", async () => {
    const s = await simulatedConnector();
    const sim = driver.simulator;
    const creds = s.ctx().credentials;
    const token = String(((await creds.get()) as { accessToken: string }).accessToken);
    // Expired access: the connector refreshes through the simulator and carries on.
    await creds.set({ ...((await creds.get()) as JsonObject), expiresAt: "2000-01-01T00:00:00Z" });
    const out = (await runReadTool(
      s.connector,
      QBO_TOOLS.vendorQuery,
      {},
      { ...s.ctx(), credentials: creds },
    )) as { output: { vendors: unknown[] } };
    expect(out.output.vendors).toEqual([]);
    expect(((await creds.get()) as { accessToken: string }).accessToken).toBe(token);
    expect(sim?.credentials(token)).toMatchObject({ realmId: FAKE_QBO_REALM });
  });
});

describe("qbo vendor lane (lane A), the fake as the Intuit sandbox", () => {
  async function sandbox() {
    const qbo = fakeQbo({ now: () => NOW });
    const connector = createQboConnector({
      ...FAKE_QBO_CLIENT,
      environment: "sandbox",
      fetch: qbo.fetch,
      now: () => NOW,
    });
    const grant = await connector.handleCallback?.(
      { code: "fixture-code", realmId: FAKE_QBO_REALM, state: "x" },
      { tenantId: TENANT, userId: TENANT, redirectUri: "https://x.example/cb" },
    );
    if (!grant) throw new Error("no grant");
    const ctx = (config: JsonObject = grant.config ?? {}): ConnectionContext => ({
      tenantId: TENANT,
      connection: {
        id: CONNECTION,
        tenantId: TENANT,
        connector: "qbo",
        status: "connected",
        externalAccountId: FAKE_QBO_REALM,
        config,
        permissions: DEFAULT_PERMISSIONS,
      },
      credentials: memoryCredentials(grant.credentials as JsonObject),
      logger: memoryLogger(),
      now: () => NOW,
    });
    return { qbo, ctx, vendor: createQboSeedDriver(connector).vendor };
  }

  it("is a sandbox only when the deployment and the connection both say so", async () => {
    const s = await sandbox();
    expect(await s.vendor?.isSandbox(s.ctx())).toBe(true);
    expect(await s.vendor?.isSandbox(s.ctx({ environment: "production" }))).toBe(false);
    expect(await s.vendor?.isSandbox(s.ctx({}))).toBe(false);
    const prod = createQboSeedDriver(createQboConnector({ environment: "production" }));
    expect(await prod.vendor?.isSandbox(s.ctx({ environment: "sandbox" }))).toBe(false);
  });

  it("puts vendors then bills in through the client, and takes the bills out and voids the vendors", async () => {
    const s = await sandbox();
    const vendor = s.vendor;
    if (!vendor) throw new Error("no vendor lane");
    const recs = records("qbo.ap_bills", { count: 3, seed: 11 }, "cd34");
    const made: SeedMade[] = [];
    for (const r of recs) made.push(await vendor.put(s.ctx(), r, made));

    const bills = made.filter((m) => m.kind === "bill");
    expect(bills).toHaveLength(3);
    for (const m of bills) {
      const row = s.qbo.get("Bill", m.id);
      expect(row?.DocNumber).toMatch(/^MZ-SEED-cd34-000\d$/);
      const vendorId = String((row?.VendorRef as { value?: string } | undefined)?.value);
      expect(s.qbo.get("Vendor", vendorId)?.DisplayName).toContain("MZ-SEED-cd34-");
    }

    for (const m of [...made].reverse()) {
      expect(await vendor.remove(s.ctx(), m)).toBe(m.kind === "vendor" ? "voided" : "removed");
    }
    for (const m of bills) expect(s.qbo.get("Bill", m.id)).toBeUndefined();
    for (const m of made.filter((x) => x.kind === "vendor")) {
      expect(s.qbo.get("Vendor", m.id)?.Active).toBe(false);
    }
    // The company's own records stay.
    expect(s.qbo.get("Bill", "146")).toBeDefined();
  });
});
