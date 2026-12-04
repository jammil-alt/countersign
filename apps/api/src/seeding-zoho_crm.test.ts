// Test data for Zoho CRM (docs/test-data-plan.md), through the API: a sandbox client connects a
// simulated Zoho, seeds `zoho_crm.deals_pipeline`, and the platform's own Zoho sync (the connector
// built with the simulated fetch, as platform.ts wires it) stores the records with their
// references; cleanup takes them out and the next sync marks them deleted. Nothing here reaches Zoho.

import {
  createZohoCrmConnector,
  generateEncryptionKey,
  type ObjectStore,
  simulatedFetch,
  ZOHO_CRM_CONNECTOR_ID,
  zohoCrmSeedDriver,
} from "@countersign/connectors";
import { rawRecord, tenant } from "@countersign/db";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ApiHarness, createApiHarness, OPERATOR } from "./api.test-helper";
import { credentialsFor } from "./runs/execute";
import { SimulatedObjects } from "./seeding/simulated";
import { runZohoSync } from "./zoho/sync";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const SECRET = "state-secret-".repeat(4);
const ENCRYPTION_KEY = generateEncryptionKey();

// The harness's object store exists only after it is made: reach it through the harness, lazily.
let harness: ApiHarness | null = null;
const objects = (): ObjectStore => (harness as ApiHarness).objects;
const lazyObjects: ObjectStore = {
  get: (...a) => objects().get(...a),
  head: (...a) => objects().head(...a),
  put: (...a) => objects().put(...a),
  delete: (...a) => objects().delete(...a),
} as ObjectStore;

const sim = zohoCrmSeedDriver.simulator;
if (!sim) throw new Error("Zoho CRM has no simulator");

const h = await createApiHarness({
  seedDrivers: [zohoCrmSeedDriver],
  connectors: () => [
    createZohoCrmConnector({
      clientId: "mezonas-test",
      clientSecret: "mezonas-test-secret",
      fetch: simulatedFetch({
        real: async () => {
          throw new Error("the real Zoho was called");
        },
        secret: SECRET,
        store: new SimulatedObjects(lazyObjects),
        simulators: { [ZOHO_CRM_CONNECTOR_ID]: sim },
      }),
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("test data: Zoho CRM", () => {
  const H = h as ApiHarness;
  const A = () => H.A.tenantId;
  const base = () => `/api/ops/clients/${A()}/seed`;
  let conn = "";

  const sync = () =>
    runZohoSync(
      {
        db: H.db,
        platform: H.platform,
        credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] }),
      },
      { tenantId: A(), connectionId: conn },
    );
  const stored = (entity: string) =>
    H.t.db
      .select()
      .from(rawRecord)
      .where(and(eq(rawRecord.connectionId, conn), eq(rawRecord.entityType, entity)));

  beforeAll(async () => {
    await H.t.db
      .update(tenant)
      .set({ settings: sql`${tenant.settings} || '{"sandbox": true}'::jsonb` })
      .where(eq(tenant.id, A()));
  });

  it("offers Zoho's two scenarios and connects a simulated Zoho", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    expect(cat.status, JSON.stringify(cat.json)).toBe(200);
    const c = j(cat.json).connectors.find((x: { connector: string }) => x.connector === "zoho_crm");
    expect(c).toMatchObject({ simulated: true, vendor: false });
    expect(c.kinds).toEqual(["Accounts", "Contacts", "Leads", "Deals"]);
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "zoho_crm.deals_pipeline",
      "zoho_crm.leads",
    ]);
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "zoho_crm" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
  });

  it("seeds deals that the Zoho sync stores with their references", async () => {
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "zoho_crm.deals_pipeline",
      params: { count: 4 },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const set = j(r.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied", connector: "zoho_crm" });
    const count = (kind: string) =>
      set.items.filter((i: { kind: string }) => i.kind === kind).length;
    expect(count("Deals")).toBe(4);

    expect(await sync()).toMatchObject({ pages: expect.any(Number) });
    const deals = await stored("Deals");
    expect(deals).toHaveLength(4);
    const names = deals.map((d) => String((d.payload as { Deal_Name: string }).Deal_Name));
    expect(names.every((n) => n.includes(`MZ-SEED-${set.ref}-`))).toBe(true);
    expect(await stored("Accounts")).toHaveLength(count("Accounts"));
    expect(await stored("Contacts")).toHaveLength(count("Contacts"));
  });

  it("cleans the set up, and the next sync marks its records deleted", async () => {
    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { all: true });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const sets = j(out.json).sets;
    expect(sets).toHaveLength(1);
    expect(sets[0].items.every((i: { outcome: string }) => i.outcome === "removed")).toBe(true);

    await sync();
    const deals = await stored("Deals");
    expect(deals).toHaveLength(4);
    expect(deals.every((d) => d.isDeleted)).toBe(true);
  });
});
