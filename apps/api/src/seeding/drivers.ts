// Test data on staging (docs/test-data-plan.md §6): the seed drivers this deployment offers, one
// per connector folder's `seed.ts`. A connector without one is in SEED_EXEMPT with its reason
// (S8's test holds every registered connector to one or the other).

import {
  type Connector,
  createQboSeedDriver,
  QBO_CONNECTOR_ID,
  type QboConnector,
  qboSeedDriver,
  type SeedDriver,
} from "@countersign/connectors";

/** The drivers' simulators (Lane B); what `testDataFetch` builds the simulated fetch from. */
export const SEED_DRIVERS: readonly SeedDriver[] = [qboSeedDriver];

/**
 * The drivers with their vendor lanes (Lane A), which run through this deployment's own
 * connector (its app keys refresh the tokens), so they are made from the connectors it built.
 */
export function seedDriversFor(connectors: readonly Connector[]): SeedDriver[] {
  return SEED_DRIVERS.map((d) => {
    const connector = connectors.find((c) => c.manifest.id === d.connector) as
      | QboConnector
      | undefined;
    return d.connector === QBO_CONNECTOR_ID && typeof connector?.client === "function"
      ? createQboSeedDriver(connector)
      : d;
  });
}
