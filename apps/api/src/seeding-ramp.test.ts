// Ramp test data through the API (docs/test-data-plan.md S5): a simulated Ramp connection, card
// spend seeded into it, the platform's own Ramp poll (the connector built with the simulated
// fetch, as platform.ts wires it) storing the transactions with their references, and cleanup of
// exactly that set. Nothing here reaches Ramp.

import {
  createRampConnector,
  generateEncryptionKey,
  RAMP_CONNECTOR_ID,
  RAMP_TRANSACTION_ENTITY,
  type RampFetch,
  rampSeedDriver,
  simulatedFetch,
} from "@countersign/connectors";
import { connection, rawRecord, tenant } from "@countersign/db";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ApiHarness, createApiHarness, OPERATOR } from "./api.test-helper";
import { pollRampConnection } from "./ramp/poll";
import { credentialsFor } from "./runs/execute";
import { SimulatedObjects } from "./seeding/simulated";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const SECRET = "state-secret-".repeat(4);
const ENCRYPTION_KEY = generateEncryptionKey();

// The harness's object store exists only once it is made: the connector reaches it lazily.
let harness: ApiHarness | null = null;
const sim = rampSeedDriver.simulator;
if (!sim) throw new Error("Ramp has no simulator");

const h = await createApiHarness({
  seedDrivers: [rampSeedDriver],
  connectors: () => [
    createRampConnector({
      clientId: "id",
      clientSecret: "secret",
      fetch: ((url: string, init: never) =>
        simulatedFetch({
          real: async () => {
            throw new Error("the real Ramp was called");
          },
          secret: SECRET,
          store: new SimulatedObjects((harness as ApiHarness).objects),
          simulators: { [RAMP_CONNECTOR_ID]: sim },
        })(url, init)) as unknown as RampFetch,
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("test data: Ramp", () => {
  const H = h as ApiHarness;
  const A = () => H.A.tenantId;
  const base = () => `/api/ops/clients/${A()}/seed`;
  let conn = "";

  const poll = async (at = new Date()) => {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    return pollRampConnection(
      {
        db: H.db,
        platform: H.platform,
        credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] }),
      },
      row,
      at,
    );
  };
  const stored = () =>
    H.t.db
      .select()
      .from(rawRecord)
      .where(
        and(eq(rawRecord.connectionId, conn), eq(rawRecord.entityType, RAMP_TRANSACTION_ENTITY)),
      );

  beforeAll(async () => {
    await H.t.db
      .update(tenant)
      .set({ settings: sql`${tenant.settings} || '{"sandbox": true}'::jsonb` })
      .where(eq(tenant.id, A()));
  });

  it("offers Ramp's scenario, simulated only, and connects a simulated Ramp", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    const c = j(cat.json).connectors.find((x: { connector: string }) => x.connector === "ramp");
    expect(c).toMatchObject({ simulated: true, vendor: false, kinds: ["transaction", "user"] });
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual(["ramp.card_spend"]);
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "ramp" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.config).toMatchObject({ simulated: true });
  });

  it("seeds card spend that the Ramp poll stores with its references", async () => {
    expect(await poll(new Date(Date.now() - 20 * 86_400_000))).toMatchObject({ stored: 0 });
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "ramp.card_spend",
      params: { count: 5, days: 10 },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const set = j(r.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied", connector: "ramp" });
    // Cardholders (up to three of Ridgeline's people) and the five charges.
    expect(set.items.filter((i: { kind: string }) => i.kind === "transaction")).toHaveLength(5);
    expect(set.items.some((i: { kind: string }) => i.kind === "user")).toBe(true);

    expect(await poll()).toMatchObject({ stored: 5 });
    const rows = await stored();
    expect(rows).toHaveLength(5);
    expect(
      rows.every((x) => (x.payload as { memo: string }).memo.startsWith(`MZ-SEED-${set.ref}-`)),
    ).toBe(true);
  });

  it("cleans the set up, and the poll finds nothing new", async () => {
    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { all: true });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const sets = j(out.json).sets;
    expect(sets).toHaveLength(1);
    expect(sets[0].items.every((i: { outcome: string }) => i.outcome === "removed")).toBe(true);
    // Ramp's poll has no removals (NOTES.md): the stored rows are history and stay.
    expect(await poll()).toMatchObject({ stored: 0 });
    expect(await stored()).toHaveLength(5);
  });
});
