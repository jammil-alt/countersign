// Odoo's seed driver (docs/test-data-plan.md S4): scenarios are the same for the same inputs and
// every record carries its reference; the simulated Odoo is the connector's own fake, so the
// connector's tools read what was seeded and what cleanup took out. Odoo has no vendor lane.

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
import { createOdooConnector, ODOO_CONNECTOR_ID, ODOO_TOOLS } from "./index";
import { odooSeedDriver } from "./seed";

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
  customers: [{ name: "Alder Homes" }, { name: "Birch Family Trust" }],
  items: [
    { name: "2x4 stud, 8 ft", sku: "STUD-8", price: "4.25" },
    { name: "Deck screws, 1 lb", sku: "SCR-1", price: "9.99" },
  ],
  people: [],
};

const scenario = (name: string) => {
  const s = odooSeedDriver.scenarios.find((x) => x.name === name);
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
    return { kind: d.kind, data: odooSeedDriver.mark(d, reference), n: i + 1, reference };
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
  odooSeedDriver.simulator ??
  (() => {
    throw new Error("Odoo has no simulator");
  })();

/** A simulated connection as the platform wires it: the connector's fetch is the simulated one. */
async function simulatedOdoo() {
  const store = new MemoryStore();
  const target = { connector: ODOO_CONNECTOR_ID, tenantId: TENANT, connectionId: CONNECTION };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real Odoo was called");
    },
    secret: SECRET,
    store,
    simulators: { [ODOO_CONNECTOR_ID]: sim },
  });
  const connector = createOdooConnector({ fetch });
  const account = sim.account(CONNECTION);
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: CONNECTION,
      tenantId: TENANT,
      connector: ODOO_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: DEFAULT_PERMISSIONS,
    },
    credentials: memoryCredentials(await sim.credentials(token)),
    logger: noopLogger,
    now: () => NOW,
  };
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
  const search = (model: string, query = "MZ-SEED-4f2a", extra: JsonObject = {}) =>
    read(ODOO_TOOLS.search, { model, query, limit: 100, ...extra });
  return { store, connector, ctx, save, read, seed, search };
}

describe("odoo seed: scenarios", () => {
  it("give the same records for the same seed, and others for another", () => {
    expect(build("odoo.purchasing", { count: 6 })).toEqual(build("odoo.purchasing", { count: 6 }));
    expect(build("odoo.purchasing", { count: 6 })).not.toEqual(
      build("odoo.purchasing", { count: 6 }, 2),
    );
    expect(build("odoo.sales_pipeline", { count: 4 })).toEqual(
      build("odoo.sales_pipeline", { count: 4 }),
    );
  });

  it("make partners and products first, then what names them", () => {
    const drafts = build("odoo.purchasing", { count: 4, vendors: 2 });
    const kinds = drafts.map((d) => d.kind);
    expect(kinds.slice(0, 4)).toEqual(["partner", "partner", "product", "product"]);
    expect(kinds.filter((k) => k === "purchase_order")).toHaveLength(4);
    // Half confirmed, so two receipts, and a bill for the first.
    expect(kinds.filter((k) => k === "receipt")).toHaveLength(2);
    expect(kinds.filter((k) => k === "invoice")).toHaveLength(1);
    // Every link points at an earlier record of the right kind.
    drafts.forEach((d, i) => {
      const data = d.data as { partnerRef?: number };
      if (data.partnerRef !== undefined) {
        expect(data.partnerRef).toBeLessThanOrEqual(i);
        expect(drafts[data.partnerRef - 1]?.kind).toBe("partner");
      }
    });
    const sales = build("odoo.sales_pipeline", { count: 4, customers: 2 });
    expect(sales.filter((d) => d.kind === "lead")).toHaveLength(4);
    expect(sales.filter((d) => d.kind === "sale_order")).toHaveLength(2);
    expect(sales.filter((d) => d.kind === "invoice")).toHaveLength(1);
  });

  it("put the reference in every record, in the field Odoo searches", () => {
    for (const name of ["odoo.purchasing", "odoo.sales_pipeline"]) {
      for (const r of records(build(name, { count: 4 }))) {
        expect(hasSeedReference(r.data, r.reference)).toBe(true);
      }
    }
    const [vendor, , product] = records(build("odoo.purchasing", { count: 2, vendors: 2 }));
    expect(((vendor as SeedRecord).data as { ref: string }).ref).toBe("MZ-SEED-4f2a-0001");
    expect(((product as SeedRecord).data as { default_code: string }).default_code).toBe(
      "STUD-8 MZ-SEED-4f2a-0003",
    );
  });

  it("refuse a record that doesn't fit or names something outside its set", () => {
    const kinds = odooSeedDriver.kinds;
    const order = {
      partnerRef: 1,
      date_order: "2026-12-01 10:00:00",
      order_line: [{ productRef: 2, product_uom_qty: 3 }],
    };
    expect(kinds.sale_order?.safeParse(order).success).toBe(true);
    expect(kinds.sale_order?.safeParse({ ...order, partner_id: 11 }).success).toBe(false);
    expect(
      kinds.sale_order?.safeParse({
        ...order,
        order_line: [{ product_id: 21, product_uom_qty: 3 }],
      }).success,
    ).toBe(false);
    expect(kinds.sale_order?.safeParse({ ...order, order_line: [] }).success).toBe(false);
    expect(kinds.partner?.safeParse({ name: "X", email: "nope" }).success).toBe(false);
  });
});

describe("odoo seed: the simulated Odoo (Lane B)", () => {
  it("has no vendor lane: Odoo has no sandbox to prove", () => {
    expect(odooSeedDriver.vendor).toBeUndefined();
  });

  it("stores the login a sign-in would, with the token as the API key", async () => {
    const c = await simulatedOdoo();
    const creds = (await c.ctx.credentials.get()) as { apiKey: string };
    expect(creds.apiKey).toMatch(/^mzsim\.odoo\./);
  });

  it("gives seeded partners, orders, receipts and bills to the connector's tools", async () => {
    const c = await simulatedOdoo();
    const recs = records(build("odoo.purchasing", { count: 4, vendors: 2 }));
    const out = await c.seed(recs);
    expect(out.made.map((m) => m.kind)).toEqual(recs.map((r) => r.kind));

    const partners = await c.search("res.partner");
    expect(partners.total).toBe(2);
    expect(
      partners.records.every((p: { fields: { ref: string } }) =>
        p.fields.ref.startsWith("MZ-SEED-4f2a-"),
      ),
    ).toBe(true);

    const orders = await c.search("purchase.order");
    expect(orders.total).toBe(4);
    const states = orders.records.map((o: { fields: { state: string } }) => o.fields.state).sort();
    expect(states).toEqual(["draft", "draft", "purchase", "purchase"]);
    const first = await c.read(ODOO_TOOLS.get, {
      model: "purchase.order",
      id: orders.records[0].id,
    });
    expect(first.lines.length).toBeGreaterThan(0);
    expect(first.record.fields.partner_ref).toMatch(/^MZ-SEED-4f2a-/);

    const receipts = await c.search("stock.picking");
    expect(receipts.total).toBe(2);
    const bills = await c.search("account.move");
    expect(bills.total).toBe(1);
    expect(bills.records[0].fields).toMatchObject({ move_type: "in_invoice" });
    expect(bills.records[0].fields.amount_total).toMatch(/^\d+\.\d+$/);
  });

  it("gives a sales pipeline: leads, quotations and invoices, one paid", async () => {
    const c = await simulatedOdoo();
    await c.seed(records(build("odoo.sales_pipeline", { count: 4, customers: 2 })));
    expect((await c.search("crm.lead")).total).toBe(4);
    expect((await c.search("sale.order")).total).toBe(2);
    const invoices = await c.search("account.move");
    expect(
      invoices.records.map((i: { fields: { payment_state: string } }) => i.fields.payment_state),
    ).toEqual(["paid"]);
  });

  it("saves nothing for a read", async () => {
    const c = await simulatedOdoo();
    await c.seed(records(build("odoo.sales_pipeline", { count: 2, customers: 1 })));
    const version = c.store.version;
    await c.search("crm.lead");
    expect(c.store.version).toBe(version);
  });

  it("takes a set out on cleanup and leaves the others; again changes nothing", async () => {
    const c = await simulatedOdoo();
    const a = await c.seed(records(build("odoo.purchasing", { count: 4, vendors: 2 }), "4f2a"));
    const b = await c.seed(
      records(build("odoo.sales_pipeline", { count: 2, customers: 1 }), "bbbb"),
    );
    const cleaned = await sim.remove(b.state, a.made);
    const byKind = (k: string) => cleaned.outcomes.filter((_, i) => a.made[i]?.kind === k);
    // Drafts go; confirmed orders, posted bills and open receipts are canceled; done receipts stay;
    // partners and products are archived.
    expect(byKind("partner")).toEqual(["voided", "voided"]);
    expect(byKind("product")).toEqual(["voided", "voided"]);
    expect(byKind("purchase_order").sort()).toEqual(["removed", "removed", "voided", "voided"]);
    expect(byKind("receipt").sort()).toEqual(["left", "voided"]);
    expect(byKind("invoice")).toEqual(["voided"]);
    await c.save(cleaned.state);

    expect((await c.search("purchase.order")).total).toBe(2);
    expect((await c.search("res.partner")).total).toBe(0);
    expect((await c.search("res.partner", "MZ-SEED-4f2a", { includeArchived: true })).total).toBe(
      2,
    );
    // The other set is untouched.
    expect((await c.search("crm.lead", "MZ-SEED-bbbb")).total).toBe(2);

    const again = await sim.remove(cleaned.state, a.made);
    expect(again.outcomes.filter((o) => o === "removed")).toEqual([]);
  });

  it("never takes out a record that doesn't carry the set's reference", async () => {
    const c = await simulatedOdoo();
    const a = await c.seed(records(build("odoo.sales_pipeline", { count: 2, customers: 1 })));
    const state = c.store.state as JsonObject;
    const wrong = a.made.map((m) => ({ ...m, reference: "MZ-SEED-zzzz-0001" }));
    const noRef: SeedMade[] = a.made.map((m) => ({ kind: m.kind, id: m.id }));
    for (const made of [wrong, noRef]) {
      const out = await sim.remove(state, made);
      expect(out.outcomes.every((o) => o === "left")).toBe(true);
      expect(out.state).toEqual(state);
    }
  });

  it("refuses a forged token", async () => {
    const c = await simulatedOdoo();
    const creds = (await c.ctx.credentials.get()) as JsonObject & { apiKey: string };
    const forged = memoryCredentials({ ...creds, apiKey: `${creds.apiKey.slice(0, -4)}0000` });
    await expect(
      c
        .search("res.partner", "MZ", {})
        .then(() =>
          c.read(ODOO_TOOLS.search, { model: "res.partner" }, { ...c.ctx, credentials: forged }),
        ),
    ).rejects.toThrow();
  });
});
