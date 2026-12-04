// Outlook Calendar test data through the API (docs/test-data-plan.md S6): a simulated calendar
// connection, events pushed into it, the shared `calendar.events.list` answering from the
// connection's stored credentials, and cleanup of exactly that set. Nothing here reaches Microsoft.

import { toConnectionRef } from "@countersign/agents";
import {
  CALENDAR_TOOLS,
  createOutlookCalendarConnector,
  type FetchLike,
  generateEncryptionKey,
  OUTLOOK_CALENDAR_CONNECTOR_ID,
  outlookCalendarSeedDriver,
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
const sim = outlookCalendarSeedDriver.simulator;
if (!sim) throw new Error("Outlook Calendar has no simulator");

const h = await createApiHarness({
  seedDrivers: [outlookCalendarSeedDriver],
  connectors: () => [
    createOutlookCalendarConnector({
      clientId: "id",
      clientSecret: "secret",
      fetch: ((url: string, init?: Parameters<FetchLike>[1]) =>
        simulatedFetch({
          real: async () => {
            throw new Error("the real Microsoft was called");
          },
          secret: SECRET,
          store: new SimulatedObjects((harness as ApiHarness).objects),
          simulators: { [OUTLOOK_CALENDAR_CONNECTOR_ID]: sim },
        })(url, init)) as FetchLike,
    }),
  ],
  env: { ENCRYPTION_KEY, OAUTH_STATE_SECRET: SECRET, TEST_DATA: "on" },
});
harness = h;
afterAll(() => h?.close());

describe.skipIf(!h)("test data: Outlook Calendar", () => {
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

  /** The shared list tool over the next 40 days, with the connection's stored credentials. */
  async function events() {
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    if (!row) throw new Error("no connection");
    const ref = toConnectionRef(row);
    const connector = H.platform.connectors.get(OUTLOOK_CALENDAR_CONNECTOR_ID);
    if (!connector) throw new Error("no outlook_calendar connector");
    const from = new Date();
    from.setUTCHours(0, 0, 0, 0);
    const out = await runReadTool(
      connector,
      CALENDAR_TOOLS.list,
      {
        from: from.toISOString(),
        to: new Date(from.getTime() + 40 * 86_400_000).toISOString(),
        limit: 100,
      },
      {
        tenantId: A(),
        connection: ref,
        credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] })(ref),
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        now: () => new Date(),
      } as never,
    );
    return (out.output as { events: { title: string }[] }).events;
  }

  it("offers the calendar's scenarios, simulated only, and connects a simulated calendar", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    const c = j(cat.json).connectors.find(
      (x: { connector: string }) => x.connector === "outlook_calendar",
    );
    expect(c).toMatchObject({ simulated: true, vendor: false });
    expect(c.kinds).toEqual(["event"]);
    expect(c.scenarios.map((s: { name: string }) => s.name)).toEqual([
      "outlook_calendar.week_schedule",
      "outlook_calendar.double_booked",
    ]);
    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, {
      connector: "outlook_calendar",
    });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row?.config).toMatchObject({ simulated: true });
    expect(row?.externalAccountId).toContain(conn);
  });

  it("seeds events the list tool then returns, and cleans up exactly them", async () => {
    expect(await events()).toEqual([]);
    const first = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "outlook_calendar.week_schedule",
      params: { count: 5, days: 10 },
    });
    expect(first.status, JSON.stringify(first.json)).toBe(200);
    const set = j(first.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied" });
    expect(set.items).toHaveLength(5);
    const second = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "outlook_calendar.double_booked",
      params: { pairs: 2, days: 10 },
    });
    expect(second.status, JSON.stringify(second.json)).toBe(200);
    const other = j(second.json);

    const all = await events();
    expect(all).toHaveLength(9);
    expect(all.filter((e) => e.title.includes(`MZ-SEED-${set.ref}-`))).toHaveLength(5);
    expect(all.filter((e) => e.title.includes(`MZ-SEED-${other.ref}-`))).toHaveLength(4);

    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { set: set.id });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const cleaned = j(out.json).sets[0];
    expect(cleaned.status).toBe("cleaned");
    expect(cleaned.items.every((i: { outcome: string }) => i.outcome === "removed")).toBe(true);
    const left = await events();
    expect(left).toHaveLength(4);
    expect(left.every((e) => e.title.includes(`MZ-SEED-${other.ref}-`))).toBe(true);
    const sets = await H.t.db.select().from(seedSet).where(eq(seedSet.tenantId, A()));
    expect(sets).toHaveLength(2);
  });
});
