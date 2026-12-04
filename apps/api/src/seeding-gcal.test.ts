// Google Calendar test data through the API (docs/test-data-plan.md S6): a simulated Calendar
// connection, a set of client meetings seeded into it, the shared calendar list tool answering from
// the connection's stored login, and cleanup of exactly that set. Nothing here reaches Google.

import { toConnectionRef } from "@countersign/agents";
import {
  CALENDAR_TOOLS,
  createGcalConnector,
  gcalSeedDriver,
  generateEncryptionKey,
  runReadTool,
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
  seedDrivers: [gcalSeedDriver],
  connectors: () => [
    createGcalConnector({
      clientId: "mezonas-test",
      clientSecret: "mezonas-test-secret",
      fetch: ((url: string, init: never) =>
        simulatedFetch({
          real,
          secret: SECRET,
          store: new SimulatedObjects((harness as ApiHarness).objects),
          simulators: { gcal: gcalSeedDriver.simulator as never },
        })(url, init)) as never,
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("Google Calendar test data", () => {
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

  /** The shared calendar list tool, with the connection's stored credentials. */
  async function events() {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    const ref = toConnectionRef(row);
    const connector = H.platform.connectors.get("gcal");
    if (!connector) throw new Error("no gcal connector");
    const from = new Date();
    const out = await runReadTool(
      connector,
      CALENDAR_TOOLS.list,
      {
        from: from.toISOString(),
        to: new Date(from.getTime() + 60 * 86_400_000).toISOString(),
        timeZone: "America/Chicago",
      },
      {
        tenantId: A(),
        connection: ref,
        credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] })(ref),
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        now: () => new Date(),
      } as never,
    );
    return (out.output as { events: { title: string; description: string | null }[] }).events;
  }

  it("offers the scenarios, with no vendor lane, and connects a simulated Calendar", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    const c = j(cat.json).connectors.find((x: { connector: string }) => x.connector === "gcal");
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "gcal.client_meetings",
      "gcal.site_visits",
    ]);
    expect(c).toMatchObject({ simulated: true, vendor: false, kinds: ["event"] });
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "gcal" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.externalAccountId).toBe(`sim-${conn}@simulated.mezonas.example`);
    expect(row?.config).toMatchObject({ simulated: true, calendarId: "primary" });
  });

  it("seeds meetings the calendar list tool then returns, and cleans up exactly them", async () => {
    expect(await events()).toEqual([]);
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "gcal.client_meetings",
      params: { count: 5, seed: 3, days: 20 },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const set = j(r.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied", connector: "gcal" });
    expect(set.items).toHaveLength(5);

    const seen = await events();
    expect(seen).toHaveLength(5);
    expect(seen.every((e) => e.description?.includes(`MZ-SEED-${set.ref}-`))).toBe(true);

    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { set: set.id });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const cleaned = j(out.json).sets[0];
    expect(cleaned.items.every((i: { outcome: string }) => i.outcome === "removed")).toBe(true);
    expect(await events()).toEqual([]);
    const sets = await H.t.db.select().from(seedSet).where(eq(seedSet.tenantId, A()));
    expect(sets).toHaveLength(1);
  });
});
