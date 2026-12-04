// OneDrive test data through the API (docs/test-data-plan.md S6): a simulated OneDrive connection,
// invoice files pushed into its app folder, the connector's own `drive.file.list` answering from the
// connection's stored credentials, and cleanup of exactly that set. Nothing here reaches Microsoft.

import { toConnectionRef } from "@countersign/agents";
import {
  createOnedriveConnector,
  type FetchLike,
  generateEncryptionKey,
  ONEDRIVE_CONNECTOR_ID,
  ONEDRIVE_TOOLS,
  onedriveSeedDriver,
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
const sim = onedriveSeedDriver.simulator;
if (!sim) throw new Error("OneDrive has no simulator");

const h = await createApiHarness({
  seedDrivers: [onedriveSeedDriver],
  connectors: () => [
    createOnedriveConnector({
      clientId: "id",
      clientSecret: "secret",
      fetch: ((url: string, init?: Parameters<FetchLike>[1]) =>
        simulatedFetch({
          real: async () => {
            throw new Error("the real Microsoft was called");
          },
          secret: SECRET,
          store: new SimulatedObjects((harness as ApiHarness).objects),
          simulators: { [ONEDRIVE_CONNECTOR_ID]: sim },
        })(url, init)) as FetchLike,
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("test data: OneDrive", () => {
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

  /** The connector's own list tool, with the connection's stored credentials. */
  async function list(path: string) {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    const ref = toConnectionRef(row);
    const connector = H.platform.connectors.get(ONEDRIVE_CONNECTOR_ID);
    if (!connector) throw new Error("no onedrive connector");
    const out = await runReadTool(connector, ONEDRIVE_TOOLS.list, { path, limit: 100 }, {
      tenantId: A(),
      connection: ref,
      credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] })(ref),
      logger: { debug() {}, info() {}, warn() {}, error() {} },
      now: () => new Date(),
    } as never);
    return (out.output as { files: { name: string }[] }).files;
  }

  it("offers OneDrive's scenarios, simulated only, and connects a simulated OneDrive", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    const c = j(cat.json).connectors.find((x: { connector: string }) => x.connector === "onedrive");
    expect(c).toMatchObject({ simulated: true, vendor: false });
    expect(c.kinds).toEqual(["file"]);
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "onedrive.invoice_files",
      "onedrive.monthly_bills",
    ]);
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "onedrive" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.config).toMatchObject({ simulated: true });
    expect(row?.externalAccountId).toContain(conn);
  });

  it("seeds invoice files the list tool then returns, and cleans up exactly them", async () => {
    expect(await list("")).toEqual([]);
    const first = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "onedrive.invoice_files",
      params: { count: 3, folder: "Bills/Incoming" },
    });
    expect(first.status, JSON.stringify(first.json)).toBe(200);
    const set = j(first.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied" });
    expect(set.items).toHaveLength(3);
    const second = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "onedrive.invoice_files",
      params: { count: 2, seed: 5, folder: "Bills/Incoming" },
    });
    expect(second.status, JSON.stringify(second.json)).toBe(200);
    const other = j(second.json);

    // Two sets of one scenario in one folder: every name carries its own set's reference.
    const files = await list("Bills/Incoming");
    expect(files).toHaveLength(5);
    expect(files.filter((f) => f.name.startsWith(`MZ-SEED-${set.ref}-`))).toHaveLength(3);
    expect(files.filter((f) => f.name.startsWith(`MZ-SEED-${other.ref}-`))).toHaveLength(2);

    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { set: set.id });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const cleaned = j(out.json).sets[0];
    expect(cleaned.status).toBe("cleaned");
    expect(cleaned.items.every((i: { outcome: string }) => i.outcome === "removed")).toBe(true);
    const left = await list("Bills/Incoming");
    expect(left).toHaveLength(2);
    expect(left.every((f) => f.name.startsWith(`MZ-SEED-${other.ref}-`))).toBe(true);
    const rows = await H.t.db.select().from(seedSet).where(eq(seedSet.tenantId, A()));
    expect(rows).toHaveLength(2);
  });
});
