// Test data on staging (docs/test-data-plan.md): where it is on (guard 1), and the simulated
// vendors' state and fetch. Imported by platform.ts, so it imports nothing of the request's.

import {
  type FetchLike,
  type ObjectStore,
  type SeedDriver,
  type SimulatedStore,
  type SimulatedTarget,
  type Simulator,
  simulatedFetch,
} from "@countersign/connectors";
import type { JsonObject } from "@countersign/core";
import type { Bindings } from "../env";

// ── Guard 1: where seeding is on ────────────────────────────────────────────────────────────────

/** Where test data may ever be on: an allow-list, so a new or misspelt environment stays off. */
const TEST_DATA_ENVIRONMENTS: ReadonlySet<string> = new Set(["staging", "development"]);

/**
 * `TEST_DATA=on`, in staging or development only, and a secret to sign simulated connections with.
 * The secret is `OAUTH_STATE_SECRET`, under its own label (`mezonas/simulated-connection/v1`), so a
 * simulated token can't be mistaken for an OAuth state or the other way round.
 */
export function testDataOn(
  env: Pick<Bindings, "ENVIRONMENT" | "TEST_DATA" | "OAUTH_STATE_SECRET">,
): boolean {
  return (
    env.TEST_DATA?.trim().toLowerCase() === "on" &&
    TEST_DATA_ENVIRONMENTS.has(env.ENVIRONMENT?.trim().toLowerCase() ?? "") &&
    Boolean(env.OAUTH_STATE_SECRET)
  );
}

// ── Simulated vendors' state ────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(8, "0");
const stateKey = (t: SimulatedTarget, v: number) =>
  `simulated/${t.tenantId}/${t.connectionId}/v${pad(v)}.json`;
const latestKey = (t: SimulatedTarget) => `simulated/${t.tenantId}/${t.connectionId}/latest`;

const r2Key = (t: SimulatedTarget) => `simulated/${t.tenantId}/${t.connectionId}.json`;

/**
 * A simulated vendor's state in R2, one object per connection, saved with R2's own conditional put
 * (the object's etag, or "only if absent" for the first save), so two calls that read the same state
 * can't both save: the second gets null and the vendor answers 409.
 */
// DECISION: R2 objects, not a table (one pooled connection per request; a connector call inside a
// run's transaction must not open another). Staging's test data: nothing deletes it yet (docs/open.md).
export class R2SimulatedStore implements SimulatedStore {
  constructor(private readonly bucket: R2Bucket) {}

  async load(t: SimulatedTarget) {
    const got = await this.bucket.get(r2Key(t));
    if (!got) return null;
    return { state: (await got.json()) as JsonObject, version: got.etag };
  }

  async save(t: SimulatedTarget, state: JsonObject, version: string | null) {
    const put = await this.bucket.put(r2Key(t), JSON.stringify(state), {
      httpMetadata: { contentType: "application/json" },
      onlyIf: version === null ? new Headers({ "if-none-match": "*" }) : { etagMatches: version },
    });
    return put !== null;
  }
}

/**
 * Tests' and local development's store, on any ObjectStore: each save is a new object (`v00000001.json`, …) written only if absent, so two saves of the same
 * version can't both win where "only if absent" is atomic (the memory store); `latest` points at the
 * newest and a reader walks past a pointer a crashed save left behind. Deployed Workers use
 * `R2SimulatedStore`.
 */
export class SimulatedObjects implements SimulatedStore {
  constructor(private readonly objects: ObjectStore) {}

  async load(t: SimulatedTarget) {
    const pointer = await this.objects.get(latestKey(t));
    let v = pointer ? Number(new TextDecoder().decode(pointer.bytes)) || 0 : 0;
    while (await this.objects.head(stateKey(t, v + 1))) v++;
    if (v === 0) return null;
    const got = await this.objects.get(stateKey(t, v));
    if (!got) return null;
    return {
      state: JSON.parse(new TextDecoder().decode(got.bytes)) as JsonObject,
      version: String(v),
    };
  }

  async save(t: SimulatedTarget, state: JsonObject, version: string | null) {
    const next = (version ? Number(version) : 0) + 1;
    const bytes = new TextEncoder().encode(JSON.stringify(state));
    const put = await this.objects.put(stateKey(t, next), bytes, {
      onlyIfAbsent: true,
      contentType: "application/json",
    });
    if (!put) return false;
    await this.objects.put(latestKey(t), new TextEncoder().encode(String(next)), {
      contentType: "text/plain",
    });
    return true;
  }
}

/** R2 where the Worker has its bucket; else the given ObjectStore (tests). */
export function simulatedStore(
  env: Pick<Bindings, "ARTIFACTS">,
  objects?: ObjectStore,
): SimulatedStore | null {
  if (objects) return new SimulatedObjects(objects);
  return env.ARTIFACTS ? new R2SimulatedStore(env.ARTIFACTS) : null;
}

/** The simulators by connector id. */
export function simulatorsOf(drivers: readonly SeedDriver[]): Record<string, Simulator> {
  return Object.fromEntries(
    drivers.flatMap((d) => (d.simulator ? [[d.connector, d.simulator] as const] : [])),
  );
}

/**
 * The fetch connectors with a simulator are given where seeding is on: a simulated connection's
 * calls are answered by its simulator, every other call goes out as before. Undefined where seeding
 * is off, so production builds its connectors exactly as it always has.
 */
export function testDataFetch(
  env: Pick<Bindings, "ENVIRONMENT" | "TEST_DATA" | "OAUTH_STATE_SECRET" | "ARTIFACTS">,
  drivers: readonly SeedDriver[],
  objects?: ObjectStore,
): FetchLike | undefined {
  if (!testDataOn(env) || !env.OAUTH_STATE_SECRET) return undefined;
  const store = simulatedStore(env, objects);
  if (!store) return undefined;
  const real: FetchLike = (url, init) =>
    (globalThis as unknown as { fetch: FetchLike }).fetch(url, init);
  return simulatedFetch({
    real,
    secret: env.OAUTH_STATE_SECRET,
    store,
    simulators: simulatorsOf(drivers),
  });
}
