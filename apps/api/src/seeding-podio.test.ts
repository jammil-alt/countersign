// Test data for Podio (docs/test-data-plan.md), through the API: a sandbox client connects a
// simulated Podio, seeds `podio.jobs`, the connector's own filter tool (built with the simulated
// fetch, as platform.ts wires it, and run with the connection's stored credentials) returns the
// items with their references, and cleanup takes out exactly that set. Nothing here reaches Podio.

import { toConnectionRef } from "@countersign/agents";
import {
  createPodioConnector,
  generateEncryptionKey,
  PODIO_CONNECTOR_ID,
  PODIO_SIM_APPS,
  PODIO_TOOLS,
  podioSeedDriver,
  runReadTool,
  simulatedFetch,
} from "@countersign/connectors";
import { connection, tenant } from "@countersign/db";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ApiHarness, createApiHarness, OPERATOR } from "./api.test-helper";
import { credentialsFor } from "./runs/execute";
import { SimulatedObjects } from "./seeding/simulated";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const SECRET = "state-secret-".repeat(4);
const ENCRYPTION_KEY = generateEncryptionKey();

// The harness's object store exists only once it is made: the connector reaches it lazily.
let harness: ApiHarness | null = null;

const sim = podioSeedDriver.simulator;
if (!sim) throw new Error("Podio has no simulator");

const h = await createApiHarness({
  seedDrivers: [podioSeedDriver],
  connectors: () => [
    createPodioConnector({
      clientId: "mezonas-test",
      clientSecret: "mezonas-test-secret",
      fetch: ((url: string, init: never) =>
        simulatedFetch({
          real: async () => {
            throw new Error("the real Podio was called");
          },
          secret: SECRET,
          store: new SimulatedObjects((harness as ApiHarness).objects),
          simulators: { [PODIO_CONNECTOR_ID]: sim },
        })(url, init)) as never,
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("test data: Podio", () => {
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

  /** The connector's own item filter, with the connection's stored credentials. */
  async function jobs() {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    const ref = toConnectionRef(row);
    const connector = H.platform.connectors.get("podio");
    if (!connector) throw new Error("no podio connector");
    const out = await runReadTool(connector, PODIO_TOOLS.filter, { appId: PODIO_SIM_APPS.jobs }, {
      tenantId: A(),
      connection: ref,
      credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] })(ref),
      logger: { debug() {}, info() {}, warn() {}, error() {} },
      now: () => new Date(),
    } as never);
    return (out.output as { items: { title: string }[] }).items;
  }

  it("offers Podio's two scenarios and connects a simulated workspace", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    const c = j(cat.json).connectors.find((x: { connector: string }) => x.connector === "podio");
    expect(c).toMatchObject({ simulated: true, vendor: false, kinds: ["item"] });
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "podio.jobs",
      "podio.customers",
    ]);
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "podio" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.config).toMatchObject({ simulated: true });
  });

  it("seeds jobs the Podio filter tool then returns, and cleans up exactly them", async () => {
    expect(await jobs()).toEqual([]);
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "podio.jobs",
      params: { count: 3, seed: 5 },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const set = j(r.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied", connector: "podio" });
    expect(set.items).toHaveLength(3);

    const seen = await jobs();
    expect(seen).toHaveLength(3);
    expect(seen.every((i) => i.title.endsWith(`MZ-SEED-${set.ref}-${i.title.slice(-4)}`))).toBe(
      true,
    );

    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { set: set.id });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const cleaned = j(out.json).sets[0];
    expect(cleaned.status).toBe("cleaned");
    expect(cleaned.items.every((i: { outcome: string }) => i.outcome === "removed")).toBe(true);
    expect(await jobs()).toEqual([]);
  });
});
