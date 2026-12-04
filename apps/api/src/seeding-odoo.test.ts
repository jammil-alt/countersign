// Odoo test data through the API (docs/test-data-plan.md S4): a simulated Odoo connection, a set of
// purchase orders pushed into it, the connector's own search tool answering from the connection's
// stored login, and cleanup of exactly that set. Nothing here reaches an Odoo.

import { toConnectionRef } from "@countersign/agents";
import {
  createOdooConnector,
  generateEncryptionKey,
  ODOO_TOOLS,
  odooSeedDriver,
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
  seedDrivers: [odooSeedDriver],
  connectors: () => [
    createOdooConnector({
      fetch: ((url: string, init: never) =>
        simulatedFetch({
          real,
          secret: SECRET,
          store: new SimulatedObjects((harness as ApiHarness).objects),
          simulators: { odoo: odooSeedDriver.simulator as never },
        })(url, init)) as never,
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("Odoo test data", () => {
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
  async function search(model: string, includeArchived = false) {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    const ref = toConnectionRef(row);
    const connector = H.platform.connectors.get("odoo");
    if (!connector) throw new Error("no odoo connector");
    const out = await runReadTool(
      connector,
      ODOO_TOOLS.search,
      { model, query: "MZ-SEED", includeArchived, limit: 100 },
      {
        tenantId: A(),
        connection: ref,
        credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] })(ref),
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        now: () => new Date(),
      } as never,
    );
    return (out.output as { total: number; records: { fields: Record<string, unknown> }[] })
      .records;
  }

  it("offers Odoo's scenarios, with no vendor lane, and connects a simulated Odoo", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    const c = j(cat.json).connectors.find((x: { connector: string }) => x.connector === "odoo");
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "odoo.purchasing",
      "odoo.sales_pipeline",
    ]);
    expect(c).toMatchObject({ simulated: true, vendor: false });
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "odoo" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.config).toMatchObject({ simulated: true });
  });

  it("seeds purchase orders the Odoo search tool then returns, and cleans up exactly them", async () => {
    expect(await search("purchase.order")).toEqual([]);
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "odoo.purchasing",
      params: { count: 4, seed: 5, vendors: 2 },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const set = j(r.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied" });
    expect(set.items.filter((i: { kind: string }) => i.kind === "purchase_order")).toHaveLength(4);

    const seen = await search("purchase.order");
    expect(seen).toHaveLength(4);
    expect(seen.every((o) => String(o.fields.partner_ref).includes(`MZ-SEED-${set.ref}-`))).toBe(
      true,
    );
    expect(await search("stock.picking")).toHaveLength(2);

    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { set: set.id });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const cleaned = j(out.json).sets[0];
    // A receipt already done can't be undone in Odoo, so the set says it left it: partial.
    expect(cleaned.status).toBe("partial");
    const outcomes = cleaned.items.map((i: { kind: string; outcome: string }) => [
      i.kind,
      i.outcome,
    ]);
    expect(outcomes).toContainEqual(["partner", "voided"]);
    expect(outcomes).toContainEqual(["purchase_order", "removed"]);
    expect(outcomes).toContainEqual(["receipt", "left"]);
    // Drafts are gone; confirmed orders stay, canceled; partners are archived.
    const left = await search("purchase.order");
    expect(left).toHaveLength(2);
    expect(left.every((o) => o.fields.state === "cancel")).toBe(true);
    expect(await search("res.partner")).toEqual([]);
    expect(await search("res.partner", true)).toHaveLength(2);
    const rows = await H.t.db.select().from(seedSet).where(eq(seedSet.tenantId, A()));
    expect(rows).toHaveLength(1);
  });
});
