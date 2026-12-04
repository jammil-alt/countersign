// HubSpot test data through the API (docs/test-data-plan.md S5): a simulated HubSpot connection,
// companies, contacts and deals pushed into it, the connector's own search tool answering from the
// connection's stored credentials, and cleanup of exactly that set. Nothing here reaches HubSpot.

import { toConnectionRef } from "@countersign/agents";
import {
  createHubspotConnector,
  generateEncryptionKey,
  HUBSPOT_CONNECTOR_ID,
  HUBSPOT_TOOLS,
  hubspotSeedDriver,
  runReadTool,
  simulatedFetch,
} from "@countersign/connectors";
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
// platform wires it (apps/api platform.ts passes the simulated fetch as the connector's `fetch`).
let harness: ApiHarness | null = null;
const sim = hubspotSeedDriver.simulator;
if (!sim) throw new Error("HubSpot has no simulator");

const h = await createApiHarness({
  seedDrivers: [hubspotSeedDriver],
  connectors: () => [
    createHubspotConnector({
      clientId: "id",
      clientSecret: "secret",
      fetch: (url, init) =>
        simulatedFetch({
          real: async () => {
            throw new Error("the real HubSpot was called");
          },
          secret: SECRET,
          store: new SimulatedObjects((harness as ApiHarness).objects),
          simulators: { [HUBSPOT_CONNECTOR_ID]: sim },
        })(url, init),
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("test data: HubSpot", () => {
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

  /** The connector's own search tool, with the connection's stored credentials. */
  async function search(objectType: "contacts" | "companies" | "deals") {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    const ref = toConnectionRef(row);
    const connector = H.platform.connectors.get(HUBSPOT_CONNECTOR_ID);
    if (!connector) throw new Error("no hubspot connector");
    const out = await runReadTool(
      connector,
      HUBSPOT_TOOLS.search,
      { objectType, query: "MZ-SEED", limit: 100 },
      {
        tenantId: A(),
        connection: ref,
        credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] })(ref),
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        now: () => new Date(),
      } as never,
    );
    return (out.output as { records: { properties: Record<string, string> }[] }).records;
  }

  it("offers HubSpot's scenarios, simulated only, and connects a simulated HubSpot", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    const c = j(cat.json).connectors.find((x: { connector: string }) => x.connector === "hubspot");
    expect(c).toMatchObject({ simulated: true, vendor: false });
    expect(c.kinds).toEqual(["contact", "company", "deal"]);
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "hubspot.customers_contacts",
      "hubspot.deals_pipeline",
    ]);
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "hubspot" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.config).toMatchObject({ simulated: true });
  });

  it("seeds companies, contacts and deals the search tool then returns, and cleans up exactly them", async () => {
    expect(await search("deals")).toEqual([]);
    const people = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "hubspot.customers_contacts",
      params: { count: 2, contactsPerCompany: 2 },
    });
    expect(people.status, JSON.stringify(people.json)).toBe(200);
    const set = j(people.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied" });
    expect(set.items).toHaveLength(6);
    const deals = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "hubspot.deals_pipeline",
      params: { count: 3, seed: 5 },
    });
    expect(deals.status, JSON.stringify(deals.json)).toBe(200);
    const dealSet = j(deals.json);

    const companies = await search("companies");
    expect(companies).toHaveLength(2);
    expect(companies.every((r) => r.properties.name?.includes(`MZ-SEED-${set.ref}-`))).toBe(true);
    expect(await search("contacts")).toHaveLength(4);
    const seenDeals = await search("deals");
    expect(seenDeals).toHaveLength(3);
    expect(seenDeals.every((r) => r.properties.dealname?.includes(`MZ-SEED-${dealSet.ref}-`))).toBe(
      true,
    );

    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { set: set.id });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const cleaned = j(out.json).sets[0];
    expect(cleaned.status).toBe("cleaned");
    expect(cleaned.items.every((i: { outcome: string }) => i.outcome === "removed")).toBe(true);
    expect(await search("companies")).toEqual([]);
    expect(await search("contacts")).toEqual([]);
    // The other set is still there.
    expect(await search("deals")).toHaveLength(3);
    const rows = await H.t.db.select().from(seedSet).where(eq(seedSet.tenantId, A()));
    expect(rows).toHaveLength(2);
  });
});
