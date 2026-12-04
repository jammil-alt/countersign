// Test data on staging (docs/test-data-plan.md §6): the seed drivers this deployment offers, one
// per connector folder's `seed.ts`. A connector without one is in SEED_EXEMPT with its reason
// (S8's test holds every registered connector to one or the other).

import {
  bankfeedSeedDriver,
  type Connector,
  createQboSeedDriver,
  hubspotSeedDriver,
  podioSeedDriver,
  QBO_CONNECTOR_ID,
  type QboConnector,
  qboSeedDriver,
  rampSeedDriver,
  type SeedDriver,
  zohoCrmSeedDriver,
} from "@countersign/connectors";

/** The drivers' simulators (Lane B); what `testDataFetch` builds the simulated fetch from. */
export const SEED_DRIVERS: readonly SeedDriver[] = [
  qboSeedDriver,
  bankfeedSeedDriver,
  zohoCrmSeedDriver,
  podioSeedDriver,
  hubspotSeedDriver,
  rampSeedDriver,
];

/**
 * The drivers with their vendor lanes (Lane A), which run through this deployment's own
 * connector (its app keys refresh the tokens), so they are made from the connectors it built.
 */
export function seedDriversFor(connectors: readonly Connector[]): SeedDriver[] {
  const drivers = SEED_DRIVERS.map((d) => {
    const connector = connectors.find((c) => c.manifest.id === d.connector) as
      | QboConnector
      | undefined;
    return d.connector === QBO_CONNECTOR_ID && typeof connector?.client === "function"
      ? createQboSeedDriver(connector)
      : d;
  });
  return offeredDrivers(drivers);
}

/**
 * The connectors `deploymentConnectors` gives the simulated fetch to. A driver's simulator is
 * offered only for these, so a simulated connection is never made for a connector whose calls
 * would go out to the real vendor.
 */
export const SIMULATED_CONNECTORS: ReadonlySet<string> = new Set<string>([
  QBO_CONNECTOR_ID,
  "bankfeed",
  "zoho_crm",
  "podio",
  "hubspot",
  "ramp",
]);

/** The drivers as offered: a simulator kept only where its connector is wired to it. */
export function offeredDrivers(drivers: readonly SeedDriver[]): SeedDriver[] {
  return drivers.map((d) => {
    if (!d.simulator || SIMULATED_CONNECTORS.has(d.connector)) return d;
    const { simulator: _unwired, ...rest } = d;
    return rest;
  });
}
