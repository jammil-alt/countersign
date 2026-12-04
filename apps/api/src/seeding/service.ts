// Test data on staging (docs/test-data-plan.md): the seed routes' work. Seeding is on only where
// `TEST_DATA=on` and the environment isn't production (guard 1), only in sandbox clients (guard 2,
// the routes check), and Lane A only on a connection its driver proves is a vendor sandbox (guard
// 3). Every record carries its reference (`MZ-SEED-<ref>-<n>`); every set is ledgered in
// `seed_set` and stays until someone cleans it.
//
// Owner, 2026-12-04 (D1): seeding writes straight to our own sandbox accounts through the
// connector's API client, without external actions or approvals, and cleanup deletes what it made.
// Agents are unchanged: their writes to a seeded vendor still go through the gate.

import { toConnectionRef } from "@countersign/agents";
import {
  type ConnectionContext,
  credentialKeysFromEnv,
  hasSeedReference,
  noopLogger,
  type SampleBusiness,
  type SeedDriver,
  type SeedMade,
  type SeedOutcome,
  type SeedRecord,
  type SimulatedStore,
  seededRandom,
  seedReference,
  simulatedToken,
} from "@countersign/connectors";
import type { JsonObject, SeedSetView } from "@countersign/core";
import { connection, type SeedItem, seedSet, type Tx } from "@countersign/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Bindings } from "../env";
import { HttpError, type Services } from "../http";
import type { Platform } from "../platform";
import { credentialsFor } from "../runs/execute";
import {
  CUSTOMERS,
  EMPLOYEES,
  ITEMS,
  SAMPLE_COMPANY,
  VENDOR_ITEMS,
  VENDORS,
} from "../sandbox/sample-company";
import { connectionCredentials } from "../secrets";
import { simulatedStore, testDataOn } from "./simulated";

// ── Guard 1 ──────────────────────────────────────────────────────────────────────────────────

export function ensureTestData(env: Bindings): string {
  if (!testDataOn(env) || !env.OAUTH_STATE_SECRET) {
    throw new HttpError(404, "test_data_off", "Test data is for staging only");
  }
  return env.OAUTH_STATE_SECRET;
}

// ── The sample business ─────────────────────────────────────────────────────────────────────────

/** Ridgeline Builders, as seed scenarios use it (./sandbox/sample-company.ts). */
export function sampleBusiness(): SampleBusiness {
  return {
    name: SAMPLE_COMPANY.name,
    domain: SAMPLE_COMPANY.domain,
    vendors: VENDORS.map((v) => ({ name: v.name, email: v.rep.email })),
    customers: CUSTOMERS.map((c) => ({ name: c.name, email: c.person.email })),
    items: Object.entries(ITEMS).map(([key, name]) => ({
      name,
      sku: key.toUpperCase(),
      price: VENDOR_ITEMS.find((v) => v.item === key)?.price ?? "25.00",
    })),
    people: EMPLOYEES.map((p) => {
      const [first = p.name, ...rest] = p.name.split(" ");
      return { first, last: rest.join(" "), email: p.email, phone: p.phone };
    }),
  };
}

// ── The catalog ─────────────────────────────────────────────────────────────────────────────────

type ConnectionRow = typeof connection.$inferSelect;

export const isSimulated = (row: { config: unknown }) =>
  (row.config as { simulated?: unknown } | null)?.simulated === true;

function driverOf(drivers: readonly SeedDriver[], connector: string): SeedDriver {
  const d = drivers.find((x) => x.connector === connector);
  if (!d) throw new HttpError(422, "no_seed_driver", `${connector} has no test data yet`);
  return d;
}

export async function seedCatalog(tx: Tx, platform: Platform, tenantId: string) {
  const drivers = platform.seedDrivers;
  const rows = await tx
    .select()
    .from(connection)
    .where(
      and(
        eq(connection.tenantId, tenantId),
        inArray(connection.connector, drivers.map((d) => d.connector).concat("-")),
      ),
    )
    .orderBy(desc(connection.createdAt));
  return {
    connectors: drivers.map((d) => ({
      connector: d.connector,
      name: platform.connectors.get(d.connector)?.manifest.name ?? d.connector,
      simulated: Boolean(d.simulator),
      vendor: Boolean(d.vendor),
      kinds: Object.keys(d.kinds),
      scenarios: d.scenarios.map((s) => ({
        name: s.name,
        title: s.title,
        description: s.description,
        params: z.toJSONSchema(s.params, { io: "input" }) as Record<string, unknown>,
      })),
    })),
    connections: rows.map((r) => {
      const d = drivers.find((x) => x.connector === r.connector);
      return {
        id: r.id,
        connector: r.connector,
        status: r.status,
        lane: isSimulated(r)
          ? ("simulated" as const)
          : d?.vendor && r.status === "connected"
            ? ("vendor" as const)
            : null,
      };
    }),
  };
}

// ── A simulated connection ──────────────────────────────────────────────────────────────────────

export async function connectSimulated(
  tx: Tx,
  services: Services,
  input: { tenantId: string; connector: string; userId: string; secret: string },
) {
  const driver = driverOf(services.platform.seedDrivers, input.connector);
  const sim = driver.simulator;
  if (!sim) {
    throw new HttpError(422, "no_simulator", `${input.connector} has no simulated vendor yet`);
  }
  const id = crypto.randomUUID();
  const account = sim.account(id);
  const [row] = await tx
    .insert(connection)
    .values({
      id,
      tenantId: input.tenantId,
      connector: input.connector,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: { ...account.config, simulated: true },
      ...(account.syncCursor ? { syncCursor: account.syncCursor } : {}),
      connectedBy: input.userId,
    })
    .returning();
  if (!row) throw new Error("no connection");
  const token = await simulatedToken(input.secret, {
    connector: input.connector,
    tenantId: input.tenantId,
    connectionId: id,
  });
  await (await connectionCredentials(tx, services.env, row)).set(await sim.credentials(token));
  const name = services.platform.connectors.get(input.connector)?.manifest.name ?? input.connector;
  return { connection: { id, connector: input.connector, name: `Simulated ${name}` } };
}

// ── Seeding ─────────────────────────────────────────────────────────────────────────────────────

type InTx = <T>(work: (tx: Tx) => Promise<T>) => Promise<T>;

export function setView(row: typeof seedSet.$inferSelect): SeedSetView {
  return {
    id: row.id,
    ref: row.ref,
    connectionId: row.connectionId,
    connector: row.connector,
    lane: row.lane,
    scenario: row.scenario,
    params: row.params as Record<string, unknown>,
    status: row.status,
    keep: row.keep,
    items: row.items,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    cleanedAt: row.cleanedAt?.toISOString() ?? null,
  };
}

function connectionContext(services: Services, row: ConnectionRow): ConnectionContext {
  const ref = toConnectionRef(row);
  return {
    tenantId: row.tenantId,
    connection: ref,
    credentials: credentialsFor(services.db, credentialKeysFromEnv(services.env))(ref),
    logger: noopLogger,
    now: () => new Date(),
  };
}

/** The same store the simulated fetch uses: R2 where deployed, the app's object store in tests. */
function storeFor(services: Services): SimulatedStore {
  const { env } = services;
  const store = simulatedStore(env, env.ARTIFACTS ? undefined : services.deps.objects(env));
  if (!store) throw new HttpError(503, "no_store", "No store for simulated vendors");
  return store;
}

/** The records to put in, each marked with its reference, from a scenario or explicit records. */
export function recordsFor(
  driver: SeedDriver,
  ref: string,
  body: {
    scenario?: string | undefined;
    params?: Record<string, unknown> | undefined;
    records?: { kind: string; data: Record<string, unknown> }[] | undefined;
  },
  today: string,
): { scenario: string; params: JsonObject; records: SeedRecord[] } {
  let scenario = "records";
  let params: JsonObject = {};
  let drafts: { kind: string; data: JsonObject }[];
  if (body.scenario !== undefined) {
    const s = driver.scenarios.find((x) => x.name === body.scenario);
    if (!s) {
      throw new HttpError(
        422,
        "unknown_scenario",
        `${driver.connector} has no scenario ${body.scenario}`,
      );
    }
    const parsed = s.params.safeParse(body.params ?? {});
    if (!parsed.success) {
      throw new HttpError(422, "invalid_params", z.prettifyError(parsed.error));
    }
    scenario = s.name;
    params = parsed.data;
    const seed = typeof params.seed === "number" ? params.seed : 1;
    drafts = s.build(params, { business: sampleBusiness(), random: seededRandom(seed), today });
  } else {
    drafts = (body.records ?? []).map((r, i) => {
      const schema = driver.kinds[r.kind];
      if (!schema) {
        throw new HttpError(
          422,
          "unknown_kind",
          `record ${i + 1}: ${driver.connector} has no kind ${r.kind}`,
        );
      }
      const parsed = schema.safeParse(r.data);
      if (!parsed.success) {
        throw new HttpError(
          422,
          "invalid_record",
          `record ${i + 1}: ${z.prettifyError(parsed.error)}`,
        );
      }
      return { kind: r.kind, data: parsed.data };
    });
  }
  if (drafts.length === 0) throw new HttpError(422, "no_records", "the scenario made no records");
  if (drafts.length > 500) throw new HttpError(422, "too_many", "at most 500 records a set");
  const records = drafts.map((d, i) => {
    const reference = seedReference(ref, i + 1);
    const data = driver.mark(d, reference);
    // Every seeded record says it is seeded (owner, 2026-12-04).
    if (!hasSeedReference(data, reference)) {
      throw new Error(`${driver.connector}: ${d.kind} record ${i + 1} doesn't carry ${reference}`);
    }
    return { kind: d.kind, data, n: i + 1, reference };
  });
  return { scenario, params, records };
}

async function newRef(tx: Tx, tenantId: string): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const ref = crypto.randomUUID().replace(/-/g, "").slice(0, 4);
    const [taken] = await tx
      .select({ id: seedSet.id })
      .from(seedSet)
      .where(and(eq(seedSet.tenantId, tenantId), eq(seedSet.ref, ref)));
    if (!taken) return ref;
  }
  throw new HttpError(409, "ref_taken", "Couldn't find a free reference; try again");
}

const itemsOf = (records: readonly SeedRecord[], made: readonly SeedMade[]): SeedItem[] =>
  made.map((m, i) => ({
    n: records[i]?.n ?? i + 1,
    kind: m.kind,
    id: m.id,
    reference: records[i]?.reference ?? "",
  }));

export async function applySeed(
  services: Services,
  inTx: InTx,
  input: {
    tenantId: string;
    userId: string;
    body: {
      connection: string;
      scenario?: string | undefined;
      params?: Record<string, unknown> | undefined;
      records?: { kind: string; data: Record<string, unknown> }[] | undefined;
      keep?: boolean | undefined;
    };
  },
): Promise<SeedSetView> {
  const { tenantId, body } = input;
  const row = await inTx(async (tx) => {
    const [r] = await tx
      .select()
      .from(connection)
      .where(and(eq(connection.id, body.connection), eq(connection.tenantId, tenantId)));
    if (!r) throw new HttpError(404, "not_found", "No such connection in this client");
    return r;
  });
  if (row.status !== "connected") {
    throw new HttpError(409, "not_connected", "The connection isn't connected");
  }
  const driver = driverOf(services.platform.seedDrivers, row.connector);
  const simulated = isSimulated(row);
  const sim = driver.simulator;
  const vendor = driver.vendor;
  if (simulated && !sim) {
    throw new HttpError(422, "no_simulator", `${row.connector} has no simulated vendor`);
  }
  const ctx = simulated ? null : connectionContext(services, row);
  if (ctx && (!vendor || !(await vendor.isSandbox(ctx)))) {
    throw new HttpError(
      409,
      "not_vendor_sandbox",
      `This ${row.connector} connection isn't one we can prove is the vendor's sandbox: seed a simulated connection instead`,
    );
  }
  // The ledger row comes first (`applying`, its ref claimed by the unique key), so whatever the
  // vendor writes after is always found by cleanup, even if this request dies halfway.
  const today = new Date().toISOString().slice(0, 10);
  const { set, records } = await inTx(async (tx) => {
    const ref = await newRef(tx, tenantId);
    const built = recordsFor(driver, ref, body, today);
    const [saved] = await tx
      .insert(seedSet)
      .values({
        tenantId,
        connectionId: row.id,
        connector: row.connector,
        lane: simulated ? "simulated" : "vendor",
        scenario: built.scenario,
        params: built.params,
        ref,
        items: [],
        status: "applying",
        keep: body.keep === true,
        notes: [],
        createdBy: input.userId,
      })
      .returning();
    if (!saved) throw new Error("no seed set");
    return { set: saved, records: built.records };
  });
  const made: SeedMade[] = [];
  const notes: string[] = [];
  const stopped = (error: unknown) =>
    `Stopped at record ${made.length + 1} of ${records.length}: ${error instanceof Error ? error.message : String(error)}`;
  if (simulated && sim) {
    const target = { connector: row.connector, tenantId, connectionId: row.id };
    try {
      const store = storeFor(services);
      const loaded = await store.load(target);
      const out = await sim.seed(loaded?.state ?? sim.initial(), records);
      if (await store.save(target, out.state, loaded?.version ?? null)) made.push(...out.made);
      else notes.push("The simulated vendor changed meanwhile; nothing was seeded. Try again.");
    } catch (error) {
      notes.push(stopped(error));
    }
  }
  if (ctx && vendor) {
    for (const record of records) {
      try {
        made.push(await vendor.put(ctx, record, made));
        // Each record goes in the ledger as soon as the vendor has it.
        await inTx((tx) =>
          tx
            .update(seedSet)
            .set({ items: itemsOf(records, made) })
            .where(and(eq(seedSet.id, set.id), eq(seedSet.tenantId, tenantId))),
        );
      } catch (error) {
        // What was made stays in the ledger, so cleanup can take it out.
        notes.push(stopped(error));
        break;
      }
    }
  }
  const [saved] = await inTx((tx) =>
    tx
      .update(seedSet)
      .set({
        items: itemsOf(records, made),
        status: notes.length ? "partial" : "applied",
        notes,
      })
      // Never over a cleanup that took the set meanwhile.
      .where(
        and(eq(seedSet.id, set.id), eq(seedSet.tenantId, tenantId), eq(seedSet.status, "applying")),
      )
      .returning(),
  );
  if (!saved) throw new HttpError(409, "cleaned_meanwhile", "The set was cleaned up meanwhile");
  return setView(saved);
}

export async function listSets(tx: Tx, tenantId: string): Promise<SeedSetView[]> {
  const rows = await tx
    .select()
    .from(seedSet)
    .where(eq(seedSet.tenantId, tenantId))
    .orderBy(desc(seedSet.createdAt))
    .limit(100);
  return rows.map(setView);
}

const APPLYING_GRACE_MS = 15 * 60_000;

/** Cleans one set, or every open set not marked keep; each removes only its own ledger. */
export async function cleanupSeed(
  services: Services,
  inTx: InTx,
  input: { tenantId: string; set?: string | undefined; all?: true | undefined },
): Promise<SeedSetView[]> {
  const { tenantId } = input;
  const sets = await inTx((tx) =>
    tx
      .select()
      .from(seedSet)
      .where(
        and(
          eq(seedSet.tenantId, tenantId),
          input.set ? eq(seedSet.id, input.set) : eq(seedSet.keep, false),
        ),
      )
      .orderBy(desc(seedSet.createdAt)),
  );
  if (input.set && sets.length === 0) throw new HttpError(404, "not_found", "No such seed set");
  const out: SeedSetView[] = [];
  for (const set of sets) {
    // A set still being applied is left alone for a while; one older than that died halfway.
    const inFlight =
      set.status === "applying" && Date.now() - set.createdAt.getTime() < APPLYING_GRACE_MS;
    if (set.status === "cleaned" || inFlight) {
      out.push(setView(set));
      continue;
    }
    const [row] = await inTx((tx) =>
      tx
        .select()
        .from(connection)
        .where(and(eq(connection.id, set.connectionId), eq(connection.tenantId, tenantId))),
    );
    const driver = services.platform.seedDrivers.find((d) => d.connector === set.connector);
    const open = set.items.filter((i) => !i.outcome || i.outcome === "left");
    const outcomes = new Map<number, SeedOutcome>();
    const notes = [...set.notes];
    if (!row || !driver) {
      notes.push("The connection or its driver is gone: nothing could be removed");
    } else if (set.lane === "simulated" && driver.simulator) {
      const target = { connector: row.connector, tenantId, connectionId: row.id };
      const store = storeFor(services);
      const loaded = await store.load(target);
      if (loaded) {
        const res = await driver.simulator.remove(loaded.state, open);
        if (!(await store.save(target, res.state, loaded.version))) {
          throw new HttpError(
            409,
            "changed_meanwhile",
            "The simulated vendor changed meanwhile; try again",
          );
        }
        for (const [i, item] of open.entries()) outcomes.set(item.n, res.outcomes[i] ?? "left");
      }
    } else if (set.lane === "vendor" && driver.vendor) {
      const ctx = connectionContext(services, row);
      if (!(await driver.vendor.isSandbox(ctx))) {
        throw new HttpError(
          409,
          "not_vendor_sandbox",
          "The connection is no longer one we can prove is the vendor's sandbox: nothing was removed",
        );
      }
      for (const item of [...open].reverse()) {
        try {
          outcomes.set(item.n, await driver.vendor.remove(ctx, item));
        } catch (error) {
          outcomes.set(item.n, "left");
          notes.push(
            `${item.reference}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    }
    const items: SeedItem[] = set.items.map((i) => {
      const outcome = outcomes.get(i.n);
      return outcome ? { ...i, outcome } : i;
    });
    const done = items.every((i) => i.outcome === "removed" || i.outcome === "voided");
    const [saved] = await inTx((tx) =>
      tx
        .update(seedSet)
        .set({
          items,
          notes,
          status: done ? "cleaned" : "partial",
          ...(done ? { cleanedAt: new Date() } : {}),
        })
        .where(and(eq(seedSet.id, set.id), eq(seedSet.tenantId, tenantId)))
        .returning(),
    );
    if (saved) out.push(setView(saved));
  }
  return out;
}
