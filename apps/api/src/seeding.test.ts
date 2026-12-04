// Test data on staging (docs/test-data-plan.md), through the API with a small simulated vendor:
// the catalog, a simulated connection whose stored token the simulated fetch answers from the
// seeded state, a seed set with a reference on every record, the ledger, cleanup of exactly that
// set (twice a no-op, a kept set left alone), and the guards: production, TEST_DATA off, a client
// that isn't a sandbox, a connection that isn't a vendor sandbox, and the MCP tool list.

import {
  generateEncryptionKey,
  type SeedDriver,
  type Simulator,
  simulatedFetch,
} from "@countersign/connectors";
import { jsonResponse } from "@countersign/connectors/testing";
import type { JsonObject } from "@countersign/core";
import { auditEvent, connection, seedSet, tenant } from "@countersign/db";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { type ApiHarness, createApiHarness, OPERATOR } from "./api.test-helper";
import type { Bindings } from "./env";
import { credentialsFor } from "./runs/execute";
import { ensureTestData } from "./seeding/service";
import { SimulatedObjects, testDataOn } from "./seeding/simulated";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const SECRET = "state-secret-".repeat(4);
const ENCRYPTION_KEY = generateEncryptionKey();

type Note = { id: string; text: string; memo: string };
const notesOf = (s: JsonObject) => (s.notes as Note[] | undefined) ?? [];

/** A vendor of notes: GET lists them. */
const simulator: Simulator = {
  credentials: (token) => ({ access_token: token, expires_at: "2999-01-01T00:00:00Z" }),
  account: (id) => ({ externalAccountId: `sim-${id.slice(-6)}`, config: { region: "us" } }),
  initial: () => ({ notes: [{ id: "n0", text: "Already there", memo: "" }], next: 1 }),
  handle: (state) => ({ status: 200, body: { notes: notesOf(state) } }),
  seed(state, records) {
    let next = Number(state.next ?? 1);
    const made = records.map((r) => ({ kind: r.kind, id: `n${next++}` }));
    const notes = [
      ...notesOf(state),
      ...records.map((r, i) => ({
        id: made[i]?.id ?? "",
        text: String(r.data.text),
        memo: String(r.data.memo),
      })),
    ];
    return { state: { notes, next }, made };
  },
  remove(state, made) {
    const ids = new Set(made.map((m) => m.id));
    const notes = notesOf(state);
    return {
      state: { ...state, notes: notes.filter((n) => !ids.has(n.id)) },
      outcomes: made.map((m) => (notes.some((n) => n.id === m.id) ? "removed" : "left")),
    };
  },
};

const NoteData = z.object({ text: z.string().min(1) }).passthrough();
const driver: SeedDriver = {
  connector: "testkit",
  kinds: { note: NoteData as unknown as z.ZodType<JsonObject> },
  mark: (d, reference) => ({ ...d.data, memo: reference }),
  scenarios: [
    {
      name: "testkit.notes",
      title: "Notes",
      description: "A few notes",
      params: z.object({
        count: z.number().int().min(1).max(20).default(3),
        seed: z.number().int().default(1),
      }) as unknown as z.ZodType<JsonObject>,
      build: (params, ctx) =>
        Array.from({ length: Number(params.count) }, (_, i) => ({
          kind: "note",
          data: { text: `Call ${ctx.business.vendors[i % ctx.business.vendors.length]?.name}` },
        })),
    },
  ],
  simulator,
  vendor: {
    isSandbox: async () => false,
    put: async () => {
      throw new Error("never");
    },
    remove: async () => "left",
  },
};

const h = await createApiHarness({
  seedDrivers: [driver],
  env: {
    ENCRYPTION_KEY,
    OAUTH_STATE_SECRET: SECRET,
    TEST_DATA: "on",
  },
});
afterAll(() => h?.close());

describe.skipIf(!h)("test data on staging", () => {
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

  it("is on only where TEST_DATA is on, outside production, with a secret", () => {
    const env = (e: Partial<Bindings>) => e as Bindings;
    expect(
      testDataOn(env({ TEST_DATA: "on", ENVIRONMENT: "staging", OAUTH_STATE_SECRET: "s" })),
    ).toBe(true);
    expect(
      testDataOn(env({ TEST_DATA: "on", ENVIRONMENT: "production", OAUTH_STATE_SECRET: "s" })),
    ).toBe(false);
    expect(
      testDataOn(env({ TEST_DATA: "on", ENVIRONMENT: " Production ", OAUTH_STATE_SECRET: "s" })),
    ).toBe(false);
    expect(testDataOn(env({ ENVIRONMENT: "staging", OAUTH_STATE_SECRET: "s" }))).toBe(false);
    expect(testDataOn(env({ TEST_DATA: "on", ENVIRONMENT: "staging" }))).toBe(false);
  });

  it("refuses a client that isn't a sandbox", async () => {
    const r = await H.call(OPERATOR, "GET", `/api/ops/clients/${H.B.tenantId}/seed`);
    expect(r.status).toBe(403);
    expect(j(r.json).error.code ?? j(r.json).code).toBe("not_sandbox");
  });

  it("lists the scenarios and connects a simulated vendor", async () => {
    const cat = await H.call(OPERATOR, "GET", base());
    expect(cat.status, JSON.stringify(cat.json)).toBe(200);
    const c = j(cat.json).connectors[0];
    expect(c).toMatchObject({
      connector: "testkit",
      simulated: true,
      vendor: true,
      kinds: ["note"],
    });
    expect(c.scenarios[0].params.properties.count).toBeTruthy();

    const made = await H.call(OPERATOR, "POST", `${base()}/simulated`, { connector: "testkit" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    conn = j(made.json).connection.id;
    const [row] = await H.t.db.select().from(connection).where(eq(connection.id, conn));
    expect(row).toMatchObject({ status: "connected", config: { simulated: true, region: "us" } });
    expect(row?.externalAccountId).toBe(`sim-${conn.slice(-6)}`);

    const again = await H.call(OPERATOR, "GET", base());
    expect(j(again.json).connections).toContainEqual(
      expect.objectContaining({ id: conn, lane: "simulated" }),
    );
  });

  it("seeds a scenario with a reference on every record, read back through the connection's token", async () => {
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      scenario: "testkit.notes",
      params: { count: 2 },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const set = j(r.json);
    expect(set).toMatchObject({ lane: "simulated", status: "applied", scenario: "testkit.notes" });
    expect(set.items.map((i: { reference: string }) => i.reference)).toEqual([
      `MZ-SEED-${set.ref}-0001`,
      `MZ-SEED-${set.ref}-0002`,
    ]);

    // The connection's stored credentials carry the token; the simulated fetch answers from state.
    const creds = await credentialsFor(H.db, { current: ENCRYPTION_KEY, previous: [] })({
      id: conn,
      tenantId: A(),
    } as never).get();
    const f = simulatedFetch({
      real: async () => jsonResponse(500, { real: true }),
      secret: SECRET,
      store: new SimulatedObjects(H.objects),
      simulators: { testkit: simulator },
    });
    const listed = await f("https://notes.example/notes", {
      headers: { authorization: `Bearer ${String(creds?.access_token)}` },
    });
    const notes = j(JSON.parse(await listed.text())).notes as Note[];
    expect(notes.map((n) => n.memo)).toEqual([
      "",
      `MZ-SEED-${set.ref}-0001`,
      `MZ-SEED-${set.ref}-0002`,
    ]);
  });

  it("seeds explicit records of a kind, refusing one that doesn't fit", async () => {
    const bad = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      records: [{ kind: "note", data: { text: "" } }],
    });
    expect(bad.status).toBe(422);
    const unknown = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      records: [{ kind: "deal", data: {} }],
    });
    expect(unknown.status).toBe(422);
    const ok = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: conn,
      records: [{ kind: "note", data: { text: "Edge case" } }],
      keep: true,
    });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(j(ok.json)).toMatchObject({ scenario: "records", keep: true });
  });

  it("refuses the vendor lane on a connection that isn't provably the vendor's sandbox", async () => {
    const [real] = await H.t.db
      .insert(connection)
      .values({ tenantId: A(), connector: "testkit", status: "connected" })
      .returning();
    const r = await H.call(OPERATOR, "POST", `${base()}/sets`, {
      connection: real?.id,
      scenario: "testkit.notes",
    });
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.json)).toContain("not_vendor_sandbox");
  });

  it("cleans up every set not kept, exactly its records, twice a no-op", async () => {
    const out = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { all: true });
    expect(out.status, JSON.stringify(out.json)).toBe(200);
    const sets = j(out.json).sets;
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ status: "cleaned", scenario: "testkit.notes" });
    expect(sets[0].items.every((i: { outcome: string }) => i.outcome === "removed")).toBe(true);
    // The kept set still uses the simulated connection, so it stays connected.
    expect(j(out.json).disconnected).toEqual([]);

    const store = new SimulatedObjects(H.objects);
    const left = await store.load({ connector: "testkit", tenantId: A(), connectionId: conn });
    const memos = notesOf(left?.state ?? {}).map((n) => n.text);
    // The note that was there before and the kept set's record stay.
    expect(memos).toEqual(["Already there", "Edge case"]);

    const twice = await H.call(OPERATOR, "POST", `${base()}/cleanup`, { all: true });
    expect(j(twice.json).sets.map((s: { status: string }) => s.status)).toEqual(["cleaned"]);

    const listed = await H.call(OPERATOR, "GET", `${base()}/sets`);
    expect(
      j(listed.json)
        .sets.map((s: { status: string }) => s.status)
        .sort(),
    ).toEqual(["applied", "cleaned"]);
    // Never deleted: both sets are still rows.
    const rows = await H.t.db.select().from(seedSet).where(eq(seedSet.tenantId, A()));
    expect(rows).toHaveLength(2);
    const audited = await H.t.db
      .select()
      .from(auditEvent)
      .where(sql`${auditEvent.action} like '%/seed%'`);
    expect(audited.length).toBeGreaterThan(0);
  });

  it("makes a test client of its own, and cleanup disconnects its simulated connections", async () => {
    const made = await H.call(OPERATOR, "POST", "/api/ops/seed/clients", { name: "Seed test" });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    const id = j(made.json).client.id as string;
    const [row] = await H.t.db.select().from(tenant).where(eq(tenant.id, id));
    expect(row?.settings).toMatchObject({ sandbox: true, testData: true });
    const at = `/api/ops/clients/${id}/seed`;
    const sim = await H.call(OPERATOR, "POST", `${at}/simulated`, { connector: "testkit" });
    expect(sim.status, JSON.stringify(sim.json)).toBe(200);
    const c = j(sim.json).connection.id as string;
    const seeded = await H.call(OPERATOR, "POST", `${at}/sets`, {
      connection: c,
      scenario: "testkit.notes",
      params: { count: 2 },
    });
    expect(seeded.status, JSON.stringify(seeded.json)).toBe(200);
    const out = await H.call(OPERATOR, "POST", `${at}/cleanup`, { all: true, disconnect: true });
    expect(j(out.json).disconnected).toEqual([c]);
    const [after] = await H.t.db.select().from(connection).where(eq(connection.id, c));
    expect(after?.status).toBe("disconnected");
  });

  it("answers 404 where test data is off, and refuses production whatever TEST_DATA says", async () => {
    const env = H.env as unknown as Record<string, unknown>;
    env.TEST_DATA = "off";
    try {
      const r = await H.call(OPERATOR, "GET", base());
      expect(r.status).toBe(404);
      expect(JSON.stringify(r.json)).toContain("test_data_off");
    } finally {
      env.TEST_DATA = "on";
    }
    expect(() =>
      ensureTestData({ ...H.env, ENVIRONMENT: "production", TEST_DATA: "on" } as Bindings),
    ).toThrow(/staging only/);
  });
});
