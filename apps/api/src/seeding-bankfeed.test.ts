// Test data for the bank feed (docs/test-data-plan.md S4), through the API: a sandbox client
// connects a simulated bank feed, seeds `bankfeed.card_month`, and the platform's own bank feed
// sync (the connector built with the simulated fetch, as platform.ts wires it) stores the 5
// transactions with their references; cleanup takes them out and the next sync reports them
// removed. Nothing here reaches Plaid.

import {
  BANKFEED_CONNECTOR_ID,
  BANKFEED_TRANSACTION_ENTITY,
  bankfeedSeedDriver,
  createBankfeedConnector,
  generateEncryptionKey,
  type ObjectStore,
  simulatedFetch,
} from "@countersign/connectors";
import { connection, rawRecord, tenant } from "@countersign/db";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ApiHarness, createApiHarness, OPERATOR } from "./api.test-helper";
import { syncBankfeedConnection } from "./bankfeed/sync";
import { credentialsFor } from "./runs/execute";
import { SimulatedObjects } from "./seeding/simulated";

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

const sim = bankfeedSeedDriver.simulator;
if (!sim) throw new Error("the bank feed has no simulator");

const h = await createApiHarness({
  seedDrivers: [bankfeedSeedDriver],
  connectors: () => [
    createBankfeedConnector({
      clientId: "mezonas-test",
      secret: "mezonas-test-secret",
      fetch: simulatedFetch({
        real: async () => {
          throw new Error("the real Plaid was called");
        },
        secret: SECRET,
        store: new SimulatedObjects(lazyObjects),
        simulators: { [BANKFEED_CONNECTOR_ID]: sim },
      }),
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("test data: the bank feed", () => {
  const H = h as ApiHarness;
  const A = () => H.A.tenantId;
  const base = () => `/api/ops/clients/${A()}/seed`;
  let conn = "";

  const sync = async () => {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    return syncBankfeedConnection(
      {
        db: H.db,
        platform: H.platform,
        credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] }),
      },
      row,
      new Date(),
    );
  };
  const stored = () =>
    H.t.db
      .select()
      .from(rawRecord)
      .where(
        and(
          eq(rawRecord.connectionId, conn),
          eq(rawRecord.entityType, BANKFEED_TRANSACTION_ENTITY),
        ),
      );

  beforeAll(async () => {
    await H.t.db
      .update(tenant)
      .set({ settings: sql`${tenant.settings} || '{"sandbox": true}'::jsonb` })
      .where(eq(tenant.id, A()));
  });

  it("offers the bank feed's two scenarios and connects a simulated bank", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    expect(cat.status, JSON.stringify(cat.json)).toBe(200);
    const c = j(cat.json).connectors.find((x: { connector: string }) => x.connector === "bankfeed");
    expect(c).toMatchObject({ simulated: true, vendor: true, kinds: ["transaction"] });
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "bankfeed.card_month",
      "bankfeed.deposits",
    ]);

    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "bankfeed" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.externalAccountId).toBe(`item-sim-${conn}`);
    expect(row?.config).toMatchObject({ simulated: true, accountName: "First Platypus Bank" });
  });

  it("seeds 5 card charges that the bank feed sync stores with their references", async () => {
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "bankfeed.card_month",
      params: { count: 5 },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const set = j(r.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied", connector: "bankfeed" });
    expect(set.items).toHaveLength(5);

    const out = await sync();
    expect(out).toMatchObject({ status: "synced", stored: 5 });
    const rows = await stored();
    expect(rows).toHaveLength(5);
    const names = rows.map((x) => (x.payload as { description: string }).description);
    expect(names.every((n) => n.startsWith(`MZ-SEED-${set.ref}-`))).toBe(true);
    expect(rows.some((x) => (x.payload as { direction: string }).direction === "in")).toBe(true);
  });

  it("cleans the set up, and the next sync reports them removed", async () => {
    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { all: true });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const sets = j(out.json).sets;
    expect(sets).toHaveLength(1);
    expect(sets[0].items.every((i: { outcome: string }) => i.outcome === "removed")).toBe(true);

    expect(await sync()).toMatchObject({ status: "synced" });
    const rows = await stored();
    // The five rows stay (history is never deleted); each now has a removal row beside it.
    expect(rows.filter((x) => x.isDeleted)).toHaveLength(5);
    expect(rows).toHaveLength(10);
  });
});
