// Excel test data through the API (docs/test-data-plan.md S6): a simulated Excel connection with its
// workbook picked, rows pushed into it, the connector's own `excel.range.read` answering from the
// connection's stored credentials, and cleanup of exactly that set. Nothing here reaches Microsoft.

import { toConnectionRef } from "@countersign/agents";
import {
  createExcelConnector,
  EXCEL_CONNECTOR_ID,
  EXCEL_TOOLS,
  excelSeedDriver,
  generateEncryptionKey,
  runReadTool,
  SIMULATED_WORKBOOK_ID,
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
const sim = excelSeedDriver.simulator;
if (!sim) throw new Error("Excel has no simulator");

const h = await createApiHarness({
  seedDrivers: [excelSeedDriver],
  connectors: () => [
    createExcelConnector({
      clientId: "id",
      clientSecret: "secret",
      fetch: (url, init) =>
        simulatedFetch({
          real: async () => {
            throw new Error("the real Microsoft was called");
          },
          secret: SECRET,
          store: new SimulatedObjects((harness as ApiHarness).objects),
          simulators: { [EXCEL_CONNECTOR_ID]: sim },
        })(url, init),
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("test data: Excel", () => {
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

  /** The connector's own read tool, with the connection's stored credentials; no header row. */
  async function rows() {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    const ref = toConnectionRef(row);
    const connector = H.platform.connectors.get(EXCEL_CONNECTOR_ID);
    if (!connector) throw new Error("no excel connector");
    const out = await runReadTool(
      connector,
      EXCEL_TOOLS.read,
      { workbookId: SIMULATED_WORKBOOK_ID, limit: 500 },
      {
        tenantId: A(),
        connection: ref,
        credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] })(ref),
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        now: () => new Date(),
      } as never,
    );
    return (out.output as { values: unknown[][] }).values.slice(1);
  }

  it("offers Excel's scenarios, simulated only, and connects a simulated Excel", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    const c = j(cat.json).connectors.find((x: { connector: string }) => x.connector === "excel");
    expect(c).toMatchObject({ simulated: true, vendor: false });
    expect(c.kinds).toEqual(["row"]);
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "excel.job_costs",
      "excel.repeated_lines",
    ]);
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "excel" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.config).toMatchObject({
      simulated: true,
      workbooks: [{ id: SIMULATED_WORKBOOK_ID }],
    });
    expect(row?.externalAccountId).toContain(conn);
  });

  it("seeds rows the read tool then returns, and cleans up exactly them", async () => {
    expect(await rows()).toEqual([]);
    const first = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "excel.job_costs",
      params: { count: 3 },
    });
    expect(first.status, JSON.stringify(first.json)).toBe(200);
    const set = j(first.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied" });
    expect(set.items).toHaveLength(3);
    const second = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "excel.repeated_lines",
      params: { count: 2, seed: 5 },
    });
    expect(second.status, JSON.stringify(second.json)).toBe(200);
    const other = j(second.json);

    const all = await rows();
    expect(all).toHaveLength(5);
    expect(all.filter((r) => String(r[4]).startsWith(`MZ-SEED-${set.ref}-`))).toHaveLength(3);
    expect(all.filter((r) => String(r[4]).startsWith(`MZ-SEED-${other.ref}-`))).toHaveLength(2);

    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { set: set.id });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const cleaned = j(out.json).sets[0];
    expect(cleaned.status).toBe("cleaned");
    expect(cleaned.items.every((i: { outcome: string }) => i.outcome === "removed")).toBe(true);
    const left = await rows();
    expect(left).toHaveLength(2);
    expect(left.every((r) => String(r[4]).startsWith(`MZ-SEED-${other.ref}-`))).toBe(true);
    const sets = await H.t.db.select().from(seedSet).where(eq(seedSet.tenantId, A()));
    expect(sets).toHaveLength(2);
  });
});
