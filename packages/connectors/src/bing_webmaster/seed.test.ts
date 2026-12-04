// Bing Webmaster's seed driver (docs/test-data-plan.md S7): the same rows as Search Console's; the
// simulated Bing answers the connector's own sync (GetQueryStats, GetPageStats) from what was seeded; cleanup takes out only the
// rows that carry the set's reference. There is no vendor lane.

import type { JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ConnectionContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import { readSearchDayPayload, type SearchSpan } from "../gsc/records";
import { SearchRowData } from "../gsc/seed";
import type { FetchLike } from "../http";
import { noopLogger } from "../logger";
import {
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
import { BING_WEBMASTER_CONNECTOR_ID, createBingWebmasterConnector } from "./index";
import { bingWebmasterSeedDriver } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000003";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";
const NOW = new Date(`${TODAY}T15:00:00.000Z`);
const SPAN: SearchSpan = { from: "2026-11-01", to: "2026-12-03", today: TODAY, first: true };

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example.com",
  vendors: [],
  customers: [],
  items: [],
  people: [],
};

const scenario = () => {
  const s = bingWebmasterSeedDriver.scenarios[0];
  if (!s) throw new Error("no scenario");
  return s;
};

function build(over: JsonObject = {}, seed = 1): SeedDraft[] {
  const params = scenario().params.parse({ ...over, seed });
  return scenario().build(params, { business, random: seededRandom(seed), today: TODAY });
}

function records(drafts: SeedDraft[], ref = "4f2a"): SeedRecord[] {
  return drafts.map((d, i) => {
    const reference = seedReference(ref, i + 1);
    return { kind: d.kind, data: bingWebmasterSeedDriver.mark(d, reference), n: i + 1, reference };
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
async function simulatedBing() {
  const sim = bingWebmasterSeedDriver.simulator;
  if (!sim) throw new Error("no simulator");
  const store = new MemoryStore();
  const target = {
    connector: BING_WEBMASTER_CONNECTOR_ID,
    tenantId: TENANT,
    connectionId: CONNECTION,
  };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real Bing was called");
    },
    secret: SECRET,
    store,
    simulators: { [BING_WEBMASTER_CONNECTOR_ID]: sim },
  });
  const connector = createBingWebmasterConnector({ fetch: () => fetch as FetchLike });
  const account = sim.account(CONNECTION);
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: CONNECTION,
      tenantId: TENANT,
      connector: BING_WEBMASTER_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: {},
    },
    credentials: memoryCredentials(await sim.credentials(token)),
    logger: noopLogger,
    now: () => NOW,
  };
  const save = async (state: JsonObject) => {
    expect(await store.save(target, state, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  return { sim, store, connector, ctx, save };
}

/** What the connector's sync read, as the stored payloads. */
async function synced(c: Awaited<ReturnType<typeof simulatedBing>>) {
  const read = await c.connector.search.read(c.ctx, SPAN);
  return read.records.map((r) => ({
    entity: r.entityType,
    ...(readSearchDayPayload(r.payload) as NonNullable<ReturnType<typeof readSearchDayPayload>>),
  }));
}

describe("bing seed scenarios", () => {
  it("is the same for the same inputs and differs with the seed", () => {
    expect(build({}, 7)).toEqual(build({}, 7));
    expect(build({}, 7)).not.toEqual(build({}, 8));
    expect(build({ count: 6, days: 14 })).toHaveLength(6 * 14);
  });

  it("tells a query near page one and a page losing ground, in final days only", () => {
    const rows = build({ count: 4, days: 14 }).map((d) => SearchRowData.parse(d.data));
    const of = (query: string) => rows.filter((r) => r.query === query);
    const near = of("kitchen remodel cost");
    expect(near[0]?.position).toBeGreaterThan(12);
    expect(near.at(-1)?.position).toBeLessThan(11.5);
    const losing = of("bathroom remodel contractor");
    expect(losing[0]?.position).toBeLessThan(5);
    expect(losing.at(-1)?.position).toBeGreaterThan(7.5);
    expect(losing[0]?.clicks).toBeGreaterThan((losing.at(-1)?.clicks ?? 0) * 1.5);
    expect(rows.every((r) => r.day <= "2026-12-01" && r.clicks <= r.impressions)).toBe(true);
    expect(rows.every((r) => r.page.startsWith("https://ridgeline.example.com/"))).toBe(true);
  });

  it("writes the reference into every query, so two sets never collide", () => {
    const a = records(build({ count: 3, days: 7 }), "4f2a");
    const b = records(build({ count: 3, days: 7 }), "9c1d");
    for (const r of a) expect((r.data as { query: string }).query).toContain(r.reference);
    const keys = [...a, ...b].map((r) => JSON.stringify([r.data.day, r.data.query, r.data.page]));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("refuses a row with more clicks than impressions", () => {
    const schema = bingWebmasterSeedDriver.kinds.search_row;
    const row = { day: "2026-11-20", query: "q", page: "https://a.example/", position: 3 };
    expect(schema?.safeParse({ ...row, impressions: 5, clicks: 2 }).success).toBe(true);
    expect(schema?.safeParse({ ...row, impressions: 2, clicks: 5 }).success).toBe(false);
  });
});

describe("bing simulated Bing", () => {
  it("is read by the connector's own sync", async () => {
    const c = await simulatedBing();
    expect(await synced(c)).toEqual([]);
    const made = await c.sim.seed(
      c.store.state as JsonObject,
      records(build({ count: 3, days: 7 })),
    );
    await c.save(made.state);
    expect(made.made).toHaveLength(21);

    const days = await synced(c);
    const pages = days.filter((d) => d.entity === "search.page_day" && d.rows.length > 0);
    const queries = days.filter((d) => d.entity === "search.query_day" && d.rows.length > 0);
    expect(pages).toHaveLength(7);
    expect(queries).toHaveLength(7);
    expect(
      days.every((d) => d.provider === "bing" && d.property === "https://ridgeline.example.com/"),
    ).toBe(true);
    const first = queries[0];
    expect(first?.rows).toHaveLength(3);
    expect(first?.rows.every((r) => r.query?.includes("MZ-SEED-4f2a-"))).toBe(true);
    // Bing's query figures have no page; its page figures are the pages' own, without a reference.
    expect(first?.rows.every((r) => r.url === undefined)).toBe(true);
    expect(
      pages[0]?.rows.map((r) => r.url?.replace("https://ridgeline.example.com", "")).sort(),
    ).toEqual(["/services/bathroom-remodels", "/services/decks", "/services/kitchen-remodels"]);
  });

  it("refuses a call that carries no simulated token and never reaches Google", async () => {
    const c = await simulatedBing();
    c.ctx.credentials = memoryCredentials({
      ...(await c.ctx.credentials.get()),
      apiKey: "someone-elses-key",
    });
    await expect(c.connector.search.read(c.ctx, SPAN)).rejects.toThrow("the real Bing was called");
  });

  it("cleans up only the set's rows, and leaves what it can't prove is its own", async () => {
    const c = await simulatedBing();
    const mine = records(build({ count: 2, days: 7 }), "4f2a");
    const other = records(build({ count: 2, days: 7 }), "9c1d");
    const a = await c.sim.seed(c.store.state as JsonObject, mine);
    const b = await c.sim.seed(a.state, other);
    const withRef = (m: typeof a.made, rs: SeedRecord[]) =>
      m.map((x, i) => ({ ...x, reference: rs[i]?.reference ?? "" }));

    // A made id with no reference, a wrong reference, and one that is gone are all "left".
    const none = await c.sim.remove(b.state, a.made.slice(0, 1));
    expect(none.outcomes).toEqual(["left"]);
    const wrong = await c.sim.remove(
      b.state,
      a.made.slice(0, 1).map((m) => ({ ...m, reference: "MZ-SEED-0000-0001" })),
    );
    expect(wrong.outcomes).toEqual(["left"]);

    const out = await c.sim.remove(b.state, withRef(a.made, mine));
    expect(out.outcomes.every((o) => o === "removed")).toBe(true);
    await c.save(out.state);
    const left = (await synced(c)).filter((d) => d.entity === "search.query_day");
    const queries = left.flatMap((d) => d.rows.map((r) => r.query));
    expect(queries.length).toBeGreaterThan(0);
    expect(queries.every((q) => q?.includes("MZ-SEED-9c1d-"))).toBe(true);

    const again = await c.sim.remove(out.state, withRef(a.made, mine));
    expect(again.outcomes.every((o) => o === "left")).toBe(true);
  });
});
