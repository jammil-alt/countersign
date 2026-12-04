// Bing Webmaster test data through the API (docs/test-data-plan.md S7): a simulated site, a month of
// search figures seeded into it, the connector's own sync reading them with the stored API key
// (GetQueryStats and GetPageStats answered by the simulator), and cleanup of exactly that set.
// Nothing here reaches Bing.

import { toConnectionRef } from "@countersign/agents";
import {
  bingWebmasterSeedDriver,
  createBingWebmasterConnector,
  generateEncryptionKey,
  readSearchDayPayload,
  type SearchConnector,
  simulatedFetch,
} from "@countersign/connectors";
import { jsonResponse } from "@countersign/connectors/testing";
import { connection, seedSet, tenant } from "@countersign/db";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ApiHarness, createApiHarness, OPERATOR } from "./api.test-helper";
import { credentialsFor } from "./runs/execute";
import { SimulatedObjects } from "./seeding/simulated";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const SECRET = "state-secret-".repeat(4);
const ENCRYPTION_KEY = generateEncryptionKey();

// The harness's object store exists only once it is made: the connector reaches it lazily, as the
// platform wires it (platform.ts passes the simulated fetch as the connector's `fetch`).
let harness: ApiHarness | null = null;
const real = async () => jsonResponse(500, { real: true });

const h = await createApiHarness({
  seedDrivers: [bingWebmasterSeedDriver],
  connectors: () => [
    createBingWebmasterConnector({
      fetch: () =>
        ((url: string, init: never) =>
          simulatedFetch({
            real,
            secret: SECRET,
            store: new SimulatedObjects((harness as ApiHarness).objects),
            simulators: { bing_webmaster: bingWebmasterSeedDriver.simulator as never },
          })(url, init)) as never,
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!h)("Bing Webmaster test data", () => {
  const H = h as ApiHarness;
  const A = () => H.A.tenantId;
  const base = () => `/api/ops/clients/${A()}/seed`;
  let conn = "";

  beforeAll(async () => {
    await H.t.db
      .update(tenant)
      .set({ settings: sql`${tenant.settings} || '{"sandbox": true}'::jsonb` })
      .where(eq(tenant.id, A()));
  });

  /** The connector's nightly read, with the connection's stored key: every query row. */
  async function figures() {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    const ref = toConnectionRef(row);
    const connector = H.platform.connectors.get("bing_webmaster") as SearchConnector | undefined;
    if (!connector) throw new Error("no bing_webmaster connector");
    const read = await connector.search.read(
      {
        tenantId: A(),
        connection: ref,
        credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] })(ref),
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        now: () => new Date(),
      },
      { from: day(40), to: day(1), today: day(0), first: true },
    );
    return read.records
      .filter((r) => r.entityType === "search.query_day")
      .flatMap((r) => readSearchDayPayload(r.payload)?.rows ?? []);
  }

  it("offers the scenario, with no vendor lane, and connects a simulated site", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    const c = j(cat.json).connectors.find(
      (x: { connector: string }) => x.connector === "bing_webmaster",
    );
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "bing_webmaster.search_month",
    ]);
    expect(c).toMatchObject({ simulated: true, vendor: false, kinds: ["search_row"] });
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, {
      connector: "bing_webmaster",
    });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.externalAccountId).toBe(`sim-${conn}@simulated.mezonas.example`);
    expect(row?.config).toMatchObject({
      simulated: true,
      siteUrl: "https://ridgeline.example.com/",
    });
  });

  it("seeds figures the sync then reads, and cleans up exactly them", async () => {
    expect(await figures()).toEqual([]);
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "bing_webmaster.search_month",
      params: { count: 4, seed: 3, days: 10 },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const set = j(r.json);
    expect(set).toMatchObject({
      lane: "simulated",
      status: "applied",
      connector: "bing_webmaster",
    });
    expect(set.items).toHaveLength(40);

    const seen = await figures();
    expect(seen).toHaveLength(40);
    expect(seen.every((x) => x.query?.includes(`MZ-SEED-${set.ref}-`))).toBe(true);

    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { set: set.id });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const cleaned = j(out.json).sets[0];
    expect(cleaned.items.every((i: { outcome: string }) => i.outcome === "removed")).toBe(true);
    expect(await figures()).toEqual([]);
    const sets = await H.t.db.select().from(seedSet).where(eq(seedSet.tenantId, A()));
    expect(sets).toHaveLength(1);
  });
});
