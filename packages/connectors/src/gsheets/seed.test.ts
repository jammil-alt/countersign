// Google Sheets' seed driver (docs/test-data-plan.md S6): scenarios are the same for the same inputs
// and every row carries its reference; the simulated Sheets is the connector's own fake, so the
// connector's read tool returns what was seeded and what an agent appended, and cleanup takes out
// only the rows that carry the set's reference. There is no vendor lane: Google has no sandbox.

import type { JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ConnectionContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import { executeWrite, runReadTool } from "../invoke";
import { noopLogger } from "../logger";
import {
  hasSeedReference,
  type SampleBusiness,
  type SeedDraft,
  type SeedRecord,
  type SimulatedStore,
  type SimulatedTarget,
  seededRandom,
  seedReference,
  simulatedFetch,
  simulatedToken,
} from "../seed";
import {
  createGsheetsConnector,
  GSHEETS_CONNECTOR_ID,
  GSHEETS_TOOLS,
  type SheetsFetch,
} from "./index";
import { gsheetsSeedDriver, SIMULATED_SHEET_ID } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000003";
const OTHER_CONNECTION = "0192f7a0-0000-7000-8000-000000000004";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";
const NOW = new Date(`${TODAY}T15:00:00.000Z`);

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [{ name: "Cascade Lumber" }, { name: "Summit Electric Supply" }],
  customers: [{ name: "Alder Homes" }],
  items: [
    { name: "2x4x8 stud", sku: "LUM-248", price: "4.50" },
    { name: "Romex 12/2", price: "98.00" },
  ],
  people: [],
};

const scenario = (name: string) => {
  const s = gsheetsSeedDriver.scenarios.find((x) => x.name === name);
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
    return { kind: d.kind, data: gsheetsSeedDriver.mark(d, reference), n: i + 1, reference };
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

/** A simulated connection as the platform wires it: the connector's fetch is the simulated one. */
async function simulatedSheets(connectionId = CONNECTION) {
  const sim = gsheetsSeedDriver.simulator;
  if (!sim) throw new Error("no simulator");
  const store = new MemoryStore();
  const target = { connector: GSHEETS_CONNECTOR_ID, tenantId: TENANT, connectionId };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real Google was called");
    },
    secret: SECRET,
    store,
    simulators: { [GSHEETS_CONNECTOR_ID]: sim },
  });
  const connector = createGsheetsConnector({
    clientId: "id",
    clientSecret: "secret",
    fetch: fetch as unknown as SheetsFetch,
  });
  const account = sim.account(connectionId);
  const credentials = memoryCredentials(await sim.credentials(token));
  const ctx: ConnectionContext & { idempotencyKey: string } = {
    tenantId: TENANT,
    connection: {
      id: connectionId,
      tenantId: TENANT,
      connector: GSHEETS_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: {},
    },
    credentials,
    logger: noopLogger,
    now: () => NOW,
    idempotencyKey: "0192f7a0-run:log-invoice:0",
  };
  const save = async (state: JsonObject) => {
    expect(await store.save(target, state, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  return { sim, store, connector, ctx, credentials, save };
}

async function read(c: Awaited<ReturnType<typeof simulatedSheets>>, sheet: string) {
  const r = await runReadTool(
    c.connector,
    GSHEETS_TOOLS.read,
    { spreadsheetId: SIMULATED_SHEET_ID, sheet, limit: 500 },
    c.ctx,
  );
  return (r.output as { values: unknown[][] }).values;
}

describe("gsheets seed: scenarios", () => {
  it("give the same rows for the same seed, and others for another", () => {
    expect(build("gsheets.invoice_log", { count: 8 })).toEqual(
      build("gsheets.invoice_log", { count: 8 }),
    );
    expect(build("gsheets.invoice_log", { count: 8 })).not.toEqual(
      build("gsheets.invoice_log", { count: 8 }, 2),
    );
    expect(build("gsheets.price_list", { count: 4 })).toEqual(
      build("gsheets.price_list", { count: 4 }),
    );
    expect(build("gsheets.invoice_log", { count: 7 })).toHaveLength(7);
  });

  it("make invoice rows and price rows, with money as numbers", () => {
    const inv = records(build("gsheets.invoice_log", { count: 6 }));
    for (const r of inv) {
      const v = (r.data as { values: unknown[]; tab: string }).values;
      expect(v[0]).toBe(r.reference);
      expect(v).toHaveLength(6);
      expect(typeof v[4]).toBe("number");
      expect(["open", "paid", "disputed"]).toContain(v[5]);
    }
    const prices = records(build("gsheets.price_list", { count: 5 }));
    expect(prices.every((r) => (r.data as { tab: string }).tab === "Prices")).toBe(true);
    // A few percent either side of the catalog price (4.50 or 98.00).
    for (const r of prices) {
      const price = (r.data as { values: number[] }).values[4] as number;
      expect(price > 4.2 && price < 4.8 ? true : price > 93 && price < 103).toBe(true);
    }
  });

  it("put the reference in every row (column A), and refuse a row that doesn't fit", () => {
    for (const r of records(build("gsheets.invoice_log", { count: 6 }))) {
      expect(hasSeedReference(r.data, r.reference)).toBe(true);
    }
    const row = gsheetsSeedDriver.kinds.row;
    expect(row?.safeParse({ values: ["a", 1, true, null] }).success).toBe(true);
    expect(row?.safeParse({ values: [] }).success).toBe(false);
    expect(row?.safeParse({ values: [{ nested: 1 }] }).success).toBe(false);
    expect(row?.safeParse({ tab: "Elsewhere", values: ["a"] }).success).toBe(false);
  });
});

describe("gsheets seed: the simulated Sheets (Lane B)", () => {
  it("stores the credentials and the picked sheet a sign-in and a pick would, one account per connection", async () => {
    const a = await simulatedSheets();
    const b = await simulatedSheets(OTHER_CONNECTION);
    const creds = (await a.ctx.credentials.get()) as { accessToken: string; address: string };
    expect(creds.accessToken).toMatch(/^mzsim\.gsheets\./);
    expect(a.ctx.connection.externalAccountId).toBe(creds.address);
    expect(a.ctx.connection.externalAccountId).not.toBe(b.ctx.connection.externalAccountId);
    expect(a.ctx.connection.config).toMatchObject({
      sheets: [{ id: SIMULATED_SHEET_ID, account: creds.address }],
    });
  });

  it("returns seeded rows through the connector's own read tool, tab by tab", async () => {
    const c = await simulatedSheets();
    expect(await read(c, "Invoices")).toEqual([]);
    const invoices = records(build("gsheets.invoice_log", { count: 5 }), "aaaa");
    const prices = records(build("gsheets.price_list", { count: 3 }), "bbbb");
    const a = await c.sim.seed(c.store.state as JsonObject, invoices);
    const b = await c.sim.seed(a.state, prices);
    expect(a.made.map((m) => m.id)).toEqual(invoices.map((r) => `Invoices:${r.reference}`));
    await c.save(b.state);

    const rows = await read(c, "Invoices");
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r[0])).toEqual(invoices.map((r) => r.reference));
    // Formatted, as Sheets shows it: the amount reads back as text.
    expect(rows[0]?.[4]).toMatch(/^\d+(\.\d+)?$/);
    expect(
      (await read(c, "Prices")).map((r) => r[0] as string).every((n) => typeof n === "string"),
    ).toBe(true);
    expect(await read(c, "Prices")).toHaveLength(3);
  });

  it("takes an agent's append after the seeded rows, and refreshes an expired token itself", async () => {
    const c = await simulatedSheets();
    const seeded = await c.sim.seed(
      c.store.state as JsonObject,
      records(build("gsheets.invoice_log", { count: 2 })),
    );
    await c.save(seeded.state);
    await c.credentials.set({
      ...(c.credentials.current() ?? {}),
      expiresAt: "2026-12-04T14:00:00.000Z",
    });
    const done = await executeWrite(
      c.connector,
      GSHEETS_TOOLS.append,
      { spreadsheetId: SIMULATED_SHEET_ID, sheet: "Invoices", rows: [["agent row", 1]] },
      c.ctx,
    );
    expect(done.output).toMatchObject({ spreadsheetId: SIMULATED_SHEET_ID });
    expect(c.credentials.current()).toMatchObject({
      accessToken: expect.stringMatching(/^mzsim\./),
    });
    const rows = await read(c, "Invoices");
    expect(rows).toHaveLength(3);
    expect(rows[2]).toEqual(["agent row", "1"]);
  });

  it("refuses a spreadsheet the connection hasn't picked, before any call", async () => {
    const c = await simulatedSheets();
    await expect(
      runReadTool(c.connector, GSHEETS_TOOLS.read, { spreadsheetId: "1SomeOtherSheetId" }, c.ctx),
    ).rejects.toThrow(/not one the client picked/);
  });

  it("removes exactly the set's rows (found by reference), and a second cleanup is a no-op", async () => {
    const c = await simulatedSheets();
    const a = await c.sim.seed(
      c.store.state as JsonObject,
      records(build("gsheets.invoice_log", { count: 4 }), "aaaa"),
    );
    const b = await c.sim.seed(
      a.state,
      records(build("gsheets.invoice_log", { count: 3 }), "bbbb"),
    );
    // An agent's row lands among them, as one set's rows move when another's are removed.
    await c.save(b.state);
    expect(await read(c, "Invoices")).toHaveLength(7);

    const made = a.made.map((m, i) => ({ ...m, reference: seedReference("aaaa", i + 1) }));
    const cleaned = await c.sim.remove(b.state, made);
    expect(cleaned.outcomes).toEqual(made.map(() => "removed"));
    await c.save(cleaned.state);
    const left = await read(c, "Invoices");
    expect(left).toHaveLength(3);
    expect(left.every((r) => String(r[0]).startsWith("MZ-SEED-bbbb-"))).toBe(true);

    const again = await c.sim.remove(cleaned.state, made);
    expect(again.outcomes).toEqual(made.map(() => "left"));
    expect(again.state).toEqual(cleaned.state);
  });

  it("leaves a row when the reference differs or none is given", async () => {
    const c = await simulatedSheets();
    const seeded = await c.sim.seed(
      c.store.state as JsonObject,
      records(build("gsheets.invoice_log", { count: 2 })),
    );
    const [m1, m2] = seeded.made;
    if (!m1 || !m2) throw new Error("nothing made");
    const out = await c.sim.remove(seeded.state, [{ ...m1, reference: "MZ-SEED-zzzz-0001" }, m2]);
    expect(out.outcomes).toEqual(["left", "left"]);
    expect(out.state).toEqual(seeded.state);
  });
});

describe("gsheets seed: the driver", () => {
  it("has no vendor lane: Google has no sandbox a connection can prove", () => {
    expect(gsheetsSeedDriver.vendor).toBeUndefined();
    expect(gsheetsSeedDriver.scenarios.map((s) => s.name)).toEqual([
      "gsheets.invoice_log",
      "gsheets.price_list",
    ]);
  });
});
