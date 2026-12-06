// QuickBooks test data through the API (docs/test-data-plan.md S4): a simulated QuickBooks
// connection, a set of bills pushed into it, the connector's own read tool answering from the
// connection's stored credentials, and cleanup of exactly that set.

import { toConnectionRef } from "@countersign/agents";
import {
  createQboConnector,
  generateEncryptionKey,
  QBO_TOOLS,
  qboSeedDriver,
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
// platform wires it (apps/api platform.ts passes the simulated fetch as the connector's `fetch`).
let harness: ApiHarness | null = null;
const real = async () => jsonResponse(500, { real: true });

const h = await createApiHarness({
  seedDrivers: [qboSeedDriver],
  connectors: () => [
    createQboConnector({
      clientId: "id",
      clientSecret: "secret",
      environment: "sandbox",
      fetch: ((url: string, init: never) =>
        simulatedFetch({
          real,
          secret: SECRET,
          store: new SimulatedObjects((harness as ApiHarness).objects),
          simulators: { qbo: qboSeedDriver.simulator as never },
        })(url, init)) as never,
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("QuickBooks test data", () => {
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
  async function bills() {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    const ref = toConnectionRef(row);
    const connector = H.platform.connectors.get("qbo");
    if (!connector) throw new Error("no qbo connector");
    const out = await runReadTool(connector, QBO_TOOLS.billQuery, { lastDays: 365 }, {
      tenantId: A(),
      connection: ref,
      credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] })(ref),
      logger: { debug() {}, info() {}, warn() {}, error() {} },
      now: () => new Date(),
    } as never);
    return (out.output as { bills: { docNumber: string; vendor: { name: string } }[] }).bills;
  }

  it("offers QuickBooks scenarios and connects a simulated company", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    const q = j(cat.json).connectors.find((c: { connector: string }) => c.connector === "qbo");
    expect(q.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "qbo.ap_bills",
      "qbo.ar_invoices",
      "qbo.bill_rows",
      "qbo.invoice_rows",
    ]);
    expect(q.kinds).toContain("bill");
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "qbo" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.config).toMatchObject({ simulated: true, environment: "sandbox" });
  });

  it("seeds bills the QuickBooks read tool then returns, and cleans up exactly them", async () => {
    expect(await bills()).toEqual([]);
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "qbo.ap_bills",
      params: { count: 3, seed: 5 },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const set = j(r.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied" });
    expect(set.items.filter((i: { kind: string }) => i.kind === "bill")).toHaveLength(3);

    const seen = await bills();
    expect(seen).toHaveLength(3);
    expect(seen.every((b) => b.docNumber.startsWith(`MZ-SEED-${set.ref}-`))).toBe(true);
    expect(seen.every((b) => b.vendor.name.includes(`MZ-SEED-${set.ref}-`))).toBe(true);

    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { set: set.id });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const cleaned = j(out.json).sets[0];
    expect(cleaned.status).toBe("cleaned");
    expect(
      cleaned.items.map((i: { kind: string; outcome: string }) => [i.kind, i.outcome]),
    ).toContainEqual(["vendor", "voided"]);
    expect(await bills()).toEqual([]);
    const rows = await H.t.db.select().from(seedSet).where(eq(seedSet.tenantId, A()));
    expect(rows).toHaveLength(1);
  });

  it("takes many bills of your own at once, as rows, and refuses a bad row", async () => {
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "qbo.bill_rows",
      params: {
        rows: [
          { vendor: "Lone Star Lumber", amount: "768.01" },
          { vendor: "Lone Star Lumber", amount: "40.00", description: "Nails" },
          { vendor: "Gulf Glass", amount: "1200.00", due: "2027-01-03" },
        ],
      },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const set = j(r.json);
    expect(set.items.map((i: { kind: string }) => i.kind)).toEqual([
      "vendor",
      "vendor",
      "bill",
      "bill",
      "bill",
    ]);
    const seen = await bills();
    expect(seen.map((b) => b.docNumber).sort()).toEqual(
      [3, 4, 5].map((n) => `MZ-SEED-${set.ref}-000${n}`),
    );

    const bad = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "qbo.bill_rows",
      params: { rows: [{ vendor: "Lone Star Lumber", amount: "7,68" }] },
    });
    expect(bad.status).toBe(422);
    await H.call(OPERATOR, "POST", `${base()}/cleanup`, { set: set.id });
    expect(await bills()).toEqual([]);
  });
});
