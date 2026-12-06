// Test data on staging (docs/test-data-plan.md §6): the seed drivers this deployment offers, one
// per connector folder's `seed.ts`. A connector without one is in SEED_EXEMPT with its reason
// (S8's test holds every registered connector to one or the other).

import {
  APOLLO_CONNECTOR_ID,
  apolloSeedDriver,
  BILLCOM_CONNECTOR_ID,
  BING_WEBMASTER_CONNECTOR_ID,
  bankfeedSeedDriver,
  billcomSeedDriver,
  bingWebmasterSeedDriver,
  type Connector,
  createBillcomSeedDriver,
  createQboSeedDriver,
  EXCEL_CONNECTOR_ID,
  excelSeedDriver,
  GSC_CONNECTOR_ID,
  gcalSeedDriver,
  gdriveSeedDriver,
  gscSeedDriver,
  gsheetsSeedDriver,
  hubspotSeedDriver,
  ODOO_CONNECTOR_ID,
  ONEDRIVE_CONNECTOR_ID,
  OUTLOOK_CALENDAR_CONNECTOR_ID,
  odooSeedDriver,
  onedriveSeedDriver,
  outlookCalendarSeedDriver,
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
  billcomSeedDriver,
  odooSeedDriver,
  gdriveSeedDriver,
  gsheetsSeedDriver,
  gcalSeedDriver,
  onedriveSeedDriver,
  excelSeedDriver,
  outlookCalendarSeedDriver,
  gscSeedDriver,
  bingWebmasterSeedDriver,
  apolloSeedDriver,
];

/**
 * The drivers with their vendor lanes (Lane A), which run through this deployment's own
 * connector (its app keys refresh the tokens), so they are made from the connectors it built.
 */
export function seedDriversFor(
  connectors: readonly Connector[],
  // BILL's vendor lane needs our developer key and which BILL this deployment is (BILL_ENV).
  env: { BILL_DEV_KEY?: string | undefined; BILL_ENV?: string | undefined } = {},
): SeedDriver[] {
  const drivers = SEED_DRIVERS.map((d) => {
    if (d.connector === BILLCOM_CONNECTOR_ID) {
      return createBillcomSeedDriver({
        devKey: env.BILL_DEV_KEY,
        // Only a deployment that names the sandbox outright (the connector itself defaults to it).
        environment: env.BILL_ENV?.trim().toLowerCase() === "sandbox" ? "sandbox" : "production",
      });
    }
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
  BILLCOM_CONNECTOR_ID,
  ODOO_CONNECTOR_ID,
  "gdrive",
  "gsheets",
  "gcal",
  ONEDRIVE_CONNECTOR_ID,
  EXCEL_CONNECTOR_ID,
  OUTLOOK_CALENDAR_CONNECTOR_ID,
  GSC_CONNECTOR_ID,
  BING_WEBMASTER_CONNECTOR_ID,
  APOLLO_CONNECTOR_ID,
]);

/** The drivers as offered: a simulator kept only where its connector is wired to it. */
export function offeredDrivers(drivers: readonly SeedDriver[]): SeedDriver[] {
  return drivers.map((d) => {
    if (!d.simulator || SIMULATED_CONNECTORS.has(d.connector)) return d;
    const { simulator: _unwired, ...rest } = d;
    return rest;
  });
}

/**
 * The connectors with no seed driver, each with why (docs/test-data-plan.md §8). A new connector
 * gets a driver (`<id>/seed.ts`) in the PR that adds it, or a line here saying why it can't have
 * one; `seeding-coverage.test.ts` holds every registered connector to one or the other.
 */
export const SEED_EXEMPT: Readonly<Record<string, string>> = {
  upload: "inbound documents arrive by forwarding or sandbox_upload, not from a vendor's API",
  webhook: "inbound events arrive on its own signed route; a test posts them there",
  website: "writes guides to the client's own site; there is nothing at a vendor to read",
  twilio: "texts and calls come in from Mezonas Lab's personas (opsPersonaReply)",
  whatsapp_meta: "messages come in from Mezonas Lab's personas",
  gmail: "send only; replies come in from Mezonas Lab's personas",
  outlook: "send only; replies come in from Mezonas Lab's personas",
  resend: "send only",
  slack: "a channel people talk in; Mezonas Lab's personas stand in for them",
  teams: "a channel people talk in; Mezonas Lab's personas stand in for them",
  gchat: "a channel people talk in; Mezonas Lab's personas stand in for them",
  browser:
    "a website login, run by the browser service on the site itself; no vendor API to answer",
  gsc_oauth: "the same Search Console figures as gsc; seed a gsc connection",
  hackernews: "public, read-only data with no account to seed",
  linkedin: "posts only; nothing it reads back",
  desktop:
    "its jobs go to the paired computer, not over HTTP; needs a simulated computer (open.md)",
  testkit: "the platform's own test connector",
};
