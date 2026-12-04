// Excel's seed driver (docs/test-data-plan.md S6): scenarios are the same for the same inputs and
// every row carries its reference; the simulated Excel is the connector's own fake, so
// `excel.range.read` returns what was seeded from the picked workbook, an append through the
// connector lands in the same state, and cleanup takes the set's rows out again.

import type { JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ConnectionContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import { runReadTool } from "../invoke";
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
import { createExcelConnector, EXCEL_CONNECTOR_ID, EXCEL_TOOLS } from "./index";
import { excelSeedDriver, SIMULATED_WORKBOOK_ID } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000004";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";
const NOW = new Date(`${TODAY}T15:00:00.000Z`);

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [{ name: "Cascade Lumber" }, { name: "Summit Concrete" }],
  customers: [{ name: "Alder Homes" }],
  items: [],
  people: [],
};

const scenario = (name: string) => {
  const s = excelSeedDriver.scenarios.find((x) => x.name === name);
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
    return { kind: d.kind, data: excelSeedDriver.mark(d, reference), n: i + 1, reference };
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

async function simulatedExcel(connectionId = CONNECTION) {
  const sim = excelSeedDriver.simulator;
  if (!sim) throw new Error("no simulator");
  const store = new MemoryStore();
  const target = { connector: EXCEL_CONNECTOR_ID, tenantId: TENANT, connectionId };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real Microsoft was called");
    },
    secret: SECRET,
    store,
    simulators: { [EXCEL_CONNECTOR_ID]: sim },
    now: () => NOW,
  });
  const connector = createExcelConnector({ clientId: "id", clientSecret: "secret", fetch });
  const account = sim.account(connectionId);
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: connectionId,
      tenantId: TENANT,
      connector: EXCEL_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: {},
    },
    credentials: memoryCredentials(await sim.credentials(token)),
    logger: noopLogger,
    now: () => NOW,
  };
  const state = async () => (await store.load(target))?.state ?? sim.initial();
  const save = async (next: JsonObject) => {
    expect(await store.save(target, next, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  return { sim, store, connector, ctx, state, save, token };
}

async function read(c: Awaited<ReturnType<typeof simulatedExcel>>) {
  const out = await runReadTool(
    c.connector,
    EXCEL_TOOLS.read,
    { workbookId: SIMULATED_WORKBOOK_ID, limit: 500 },
    c.ctx,
  );
  return (
    out as unknown as {
      output: { workbook: string; sheet: string; values: (string | number | boolean | null)[][] };
    }
  ).output;
}

describe("excel seed: scenarios", () => {
  it("give the same rows for the same seed, and others for another", () => {
    const a = build("excel.job_costs", { count: 5 });
    expect(a).toEqual(build("excel.job_costs", { count: 5 }));
    expect(a).not.toEqual(build("excel.job_costs", { count: 5 }, 2));
    expect(build("excel.repeated_lines", { count: 6 })).toEqual(
      build("excel.repeated_lines", { count: 6 }),
    );
  });

  it("make job costs from Ridgeline's vendors with amounts as two-decimal numbers", () => {
    for (const d of build("excel.job_costs", { count: 10 })) {
      const [date, vendor, , amount] = (d.data as { values: [string, string, string, number] })
        .values;
      expect(date).toMatch(/^2026-(11|12)-\d{2}$/);
      expect(["Cascade Lumber", "Summit Concrete"]).toContain(vendor);
      expect(Number(amount.toFixed(2))).toBe(amount);
    }
  });

  it("repeat later the lines they say they repeat", () => {
    const rows = build("excel.repeated_lines", { count: 6 }).map(
      (d) => (d.data as { values: [string, string, string, number] }).values,
    );
    expect(rows).toHaveLength(6);
    for (let i = 0; i < 3; i++) {
      expect(rows[3 + i]?.slice(1)).toEqual(rows[i]?.slice(1));
    }
  });

  it("put the reference in the Ref column of every row, and refuse a row that doesn't fit", () => {
    for (const name of ["excel.job_costs", "excel.repeated_lines"]) {
      for (const r of records(build(name, { count: 4 }))) {
        expect(hasSeedReference(r.data, r.reference)).toBe(true);
        const values = (r.data as { values: unknown[] }).values;
        expect(values).toHaveLength(5);
        expect(values[4]).toBe(r.reference);
      }
    }
    const kind = excelSeedDriver.kinds.row;
    expect(kind?.safeParse({ values: ["2026-12-01", "Cascade Lumber"] }).success).toBe(true);
    expect(kind?.safeParse({ values: [1, 2, 3, 4, 5] }).success).toBe(false);
    expect(kind?.safeParse({ sheet: "Other", values: ["x"] }).success).toBe(false);
  });
});

describe("excel seed: the simulated Excel (Lane B)", () => {
  it("stores the credentials and account a sign-in would, with the workbook already picked", async () => {
    const c = await simulatedExcel();
    const creds = (await c.ctx.credentials.get()) as { accessToken: string };
    expect(creds.accessToken).toMatch(/^mzsim\.excel\./);
    const config = c.ctx.connection.config as { address: string; workbooks: { id: string }[] };
    expect(config.address).toBe(c.ctx.connection.externalAccountId);
    expect(config.workbooks.map((w) => w.id)).toEqual([SIMULATED_WORKBOOK_ID]);
    const other = excelSeedDriver.simulator?.account("0192f7a0-0000-7000-8000-000000000005");
    expect(other?.externalAccountId).not.toBe(c.ctx.connection.externalAccountId);
  });

  it("starts with the header row, then reads seeded rows with the connector's own tool", async () => {
    const c = await simulatedExcel();
    const empty = await read(c);
    expect(empty.workbook).toBe("Ridgeline job costs.xlsx");
    expect(empty.values).toEqual([["Date", "Vendor", "Description", "Amount", "Ref"]]);

    const recs = records(build("excel.job_costs", { count: 4 }));
    const seeded = await c.sim.seed(await c.state(), recs);
    expect(seeded.made.map((m) => m.kind)).toEqual(["row", "row", "row", "row"]);
    await c.save(seeded.state);

    const now = await read(c);
    expect(now.sheet).toBe("Costs");
    expect(now.values).toHaveLength(5);
    expect(now.values.slice(1).map((r) => r[4])).toEqual(recs.map((r) => r.reference));
  });

  it("adds a second set after the first, and removes exactly one set's rows; twice is a no-op", async () => {
    const c = await simulatedExcel();
    const recsA = records(build("excel.job_costs", { count: 3 }), "aaaa");
    const a = await c.sim.seed(await c.state(), recsA);
    const b = await c.sim.seed(
      a.state,
      records(build("excel.repeated_lines", { count: 2 }), "bbbb"),
    );
    await c.save(b.state);
    expect((await read(c)).values).toHaveLength(6);

    // A ledger entry whose row doesn't carry its reference is left alone.
    const wrong = a.made.map((m) => ({ ...m, reference: "MZ-SEED-zzzz-0001" }));
    const kept = await c.sim.remove(b.state, wrong);
    expect(kept.outcomes).toEqual(["left", "left", "left"]);
    expect(kept.state).toEqual(b.state);
    expect((await c.sim.remove(b.state, a.made)).outcomes).toEqual(["left", "left", "left"]);

    const madeA = a.made.map((m, i) => ({ ...m, reference: recsA[i]?.reference ?? "" }));
    const cleaned = await c.sim.remove(b.state, madeA);
    expect(cleaned.outcomes).toEqual(["removed", "removed", "removed"]);
    await c.save(cleaned.state);
    const left = (await read(c)).values;
    expect(left).toHaveLength(3);
    expect(left[0]?.[0]).toBe("Date");
    expect(left.slice(1).every((r) => String(r[4]).startsWith("MZ-SEED-bbbb-"))).toBe(true);
    const again = await c.sim.remove(cleaned.state, madeA);
    expect(again.outcomes).toEqual(["left", "left", "left"]);
    expect(again.state).toEqual(cleaned.state);
  });

  it("saves no state for a read, and refuses a forged token", async () => {
    const c = await simulatedExcel();
    const before = c.store.version;
    await read(c);
    expect(c.store.version).toBe(before);
    const forged = memoryCredentials({
      accessToken: `${c.token.slice(0, -4)}0000`,
      expiresAt: "2099-01-01T00:00:00.000Z",
    });
    await expect(
      runReadTool(
        c.connector,
        EXCEL_TOOLS.read,
        { workbookId: SIMULATED_WORKBOOK_ID },
        { ...c.ctx, credentials: forged },
      ),
    ).rejects.toThrow();
  });

  it("has no vendor lane: Microsoft has no sandbox a connection can be proven to be on", () => {
    expect(excelSeedDriver.vendor).toBeUndefined();
  });
});
