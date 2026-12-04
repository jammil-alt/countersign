// Test data on staging (docs/test-data-plan.md): where it is on (guard 1), and the simulated
// vendors' state and fetch. Imported by platform.ts, so it imports nothing of the request's.

import {
  type FetchLike,
  type ObjectStore,
  R2ObjectStore,
  type SeedDriver,
  type SimulatedStore,
  type SimulatedTarget,
  type Simulator,
  simulatedFetch,
} from "@countersign/connectors";
import type { JsonObject } from "@countersign/core";
import type { Bindings } from "../env";

// ── Guard 1: where seeding is on ────────────────────────────────────────────────────────────────

/** `TEST_DATA=on`, never in production, and a secret to sign simulated connections with. */
export function testDataOn(
  env: Pick<Bindings, "ENVIRONMENT" | "TEST_DATA" | "OAUTH_STATE_SECRET">,
): boolean {
  return (
    env.TEST_DATA?.trim().toLowerCase() === "on" &&
    env.ENVIRONMENT?.trim().toLowerCase() !== "production" &&
    Boolean(env.OAUTH_STATE_SECRET)
  );
}

// ── Simulated vendors' state ────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(8, "0");
const stateKey = (t: SimulatedTarget, v: number) =>
  `simulated/${t.tenantId}/${t.connectionId}/v${pad(v)}.json`;
const latestKey = (t: SimulatedTarget) => `simulated/${t.tenantId}/${t.connectionId}/latest`;

/**
 * Each save is a new object (`v00000001.json`, …) written only if absent, so two saves of the same
 * version can't both win; `latest` points at the newest and a reader walks past a pointer a crashed
 * save left behind. Kept in the Worker's own bucket: connector calls have no database handle.
 */
// DECISION: R2 objects, not a table (one pooled connection per request; a connector call inside a
// run's transaction must not open another). Old versions stay; it is staging's test data.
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
  const store = objects ?? (env.ARTIFACTS ? new R2ObjectStore(env.ARTIFACTS) : null);
  if (!store) return undefined;
  const real: FetchLike = (url, init) =>
    (globalThis as unknown as { fetch: FetchLike }).fetch(url, init);
  return simulatedFetch({
    real,
    secret: env.OAUTH_STATE_SECRET,
    store: new SimulatedObjects(store),
    simulators: simulatorsOf(drivers),
  });
}
