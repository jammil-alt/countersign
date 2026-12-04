// Test data on staging (docs/test-data-plan.md §6): the seed drivers this deployment offers, one
// per connector folder's `seed.ts`. A connector without one is in SEED_EXEMPT with its reason
// (S8's test holds every registered connector to one or the other).

import type { SeedDriver } from "@countersign/connectors";

export const SEED_DRIVERS: readonly SeedDriver[] = [];

/**
 * The connectors `deploymentConnectors` gives the simulated fetch to. A driver's simulator is
 * offered only for these, so a simulated connection is never made for a connector whose calls
 * would go out to the real vendor.
 */
export const SIMULATED_CONNECTORS: ReadonlySet<string> = new Set<string>([]);

/** The drivers as offered: a simulator kept only where its connector is wired to it. */
export function offeredDrivers(drivers: readonly SeedDriver[]): SeedDriver[] {
  return drivers.map((d) => {
    if (!d.simulator || SIMULATED_CONNECTORS.has(d.connector)) return d;
    const { simulator: _unwired, ...rest } = d;
    return rest;
  });
}
