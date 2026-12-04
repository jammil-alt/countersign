// BILL test data through the API (docs/test-data-plan.md S4): a simulated BILL connection, a set of
// bills pushed into it, the connector's own list tool answering from the connection's stored
// login, and cleanup of exactly that set. Nothing here reaches BILL.

import { toConnectionRef } from "@countersign/agents";
import {
  BILLCOM_TOOLS,
  billcomSeedDriver,
  createBillcomConnector,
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
  seedDrivers: [billcomSeedDriver],
  connectors: () => [
    createBillcomConnector({
      devKey: "any-dev-key",
      environment: "sandbox",
      fetch: ((url: string, init: never) =>
        simulatedFetch({
          real,
          secret: SECRET,
          store: new SimulatedObjects((harness as ApiHarness).objects),
          simulators: { billcom: billcomSeedDriver.simulator as never },
        })(url, init)) as never,
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("BILL test data", () => {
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

  /** The connector's own bill tool, with the connection's stored credentials. */
  async function bills(includeArchived = false) {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    const ref = toConnectionRef(row);
    const connector = H.platform.connectors.get("billcom");
    if (!connector) throw new Error("no billcom connector");
    const out = await runReadTool(connector, BILLCOM_TOOLS.billList, { includeArchived }, {
      tenantId: A(),
      connection: ref,
      credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] })(ref),
      logger: { debug() {}, info() {}, warn() {}, error() {} },
      now: () => new Date(),
    } as never);
    return (out.output as { bills: { description: string; vendorName: string }[] }).bills;
  }

  it("offers BILL's scenarios and connects a simulated organization", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    const c = j(cat.json).connectors.find((x: { connector: string }) => x.connector === "billcom");
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "billcom.ap_bills",
      "billcom.paid_history",
    ]);
    expect(c.kinds).toEqual(["vendor", "bill", "payment"]);
    expect(c.simulated).toBe(true);
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "billcom" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.config).toMatchObject({ simulated: true });
  });

  it("seeds bills the BILL list tool then returns, and cleans up exactly them", async () => {
    expect(await bills()).toEqual([]);
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "billcom.ap_bills",
      params: { count: 4, seed: 5, vendors: 2 },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const set = j(r.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied" });
    expect(set.items.filter((i: { kind: string }) => i.kind === "bill")).toHaveLength(4);
    expect(set.items.filter((i: { kind: string }) => i.kind === "vendor")).toHaveLength(2);

    const seen = await bills();
    expect(seen).toHaveLength(4);
    expect(seen.every((b) => b.description.includes(`MZ-SEED-${set.ref}-`))).toBe(true);
    expect(seen.every((b) => b.vendorName.includes(`MZ-SEED-${set.ref}-`))).toBe(true);

    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { set: set.id });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const cleaned = j(out.json).sets[0];
    expect(cleaned.status).toBe("cleaned");
    expect(cleaned.items.every((i: { outcome: string }) => i.outcome === "voided")).toBe(true);
    expect(await bills()).toEqual([]);
    // BILL archives: the bills are still there for a reader who asks for them.
    expect(await bills(true)).toHaveLength(4);
    const rows = await H.t.db.select().from(seedSet).where(eq(seedSet.tenantId, A()));
    expect(rows).toHaveLength(1);
  });
});
