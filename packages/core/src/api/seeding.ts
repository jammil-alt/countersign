// Test data on staging (docs/test-data-plan.md): seed a sandbox client's connections with records
// in each vendor's own format, list what was seeded, and clean it up. Every route answers 404
// `test_data_off` where seeding is off (production, or TEST_DATA unset) and 403 `not_sandbox` for a
// client that isn't a sandbox.

import { z } from "zod";
import { isUuid } from "../ids";
import { defineRoute } from "./contract";

const Id = z.string().refine((v) => isUuid(v), "not an id");
const OPS = ["operator"] as const;

export const SeedLane = z.enum(["vendor", "simulated"]);

export const SeedScenarioView = z.object({
  name: z.string(),
  title: z.string(),
  description: z.string(),
  /** The scenario's parameters, as JSON Schema. */
  params: z.record(z.string(), z.unknown()),
});

export const SeedCatalog = z.object({
  connectors: z.array(
    z.object({
      connector: z.string(),
      name: z.string(),
      /** What a simulated connection offers, and whether Lane A exists at all for it. */
      simulated: z.boolean(),
      vendor: z.boolean(),
      kinds: z.array(z.string()),
      scenarios: z.array(SeedScenarioView),
    }),
  ),
  connections: z.array(
    z.object({
      id: z.string(),
      connector: z.string(),
      status: z.string(),
      /** `simulated` for a simulated connection; `vendor` for one a driver can seed in Lane A. */
      lane: SeedLane.nullable(),
    }),
  ),
});

export const SeedSetView = z.object({
  id: z.string(),
  ref: z.string(),
  connectionId: z.string(),
  connector: z.string(),
  lane: SeedLane,
  scenario: z.string(),
  params: z.record(z.string(), z.unknown()),
  status: z.enum(["applying", "applied", "cleaned", "partial"]),
  keep: z.boolean(),
  items: z.array(
    z.object({
      n: z.number(),
      kind: z.string(),
      id: z.string(),
      reference: z.string(),
      outcome: z.enum(["removed", "voided", "left"]).optional(),
    }),
  ),
  notes: z.array(z.string()),
  createdAt: z.string(),
  cleanedAt: z.string().nullable(),
});
export type SeedSetView = z.infer<typeof SeedSetView>;

export const SeedApplyBody = z
  .strictObject({
    connection: Id,
    /** A scenario of the connector's (`seed_catalog`), or leave out and give `records`. */
    scenario: z.string().min(1).max(100).optional(),
    params: z.record(z.string(), z.unknown()).optional(),
    /** Explicit records in the vendor's format, each a `kind` the driver lists. At most 200. */
    records: z
      .array(z.strictObject({ kind: z.string().min(1), data: z.record(z.string(), z.unknown()) }))
      .min(1)
      .max(200)
      .optional(),
    /** Left out of "clean up everything" in this client. */
    keep: z.boolean().optional(),
  })
  .refine((b) => (b.scenario === undefined) !== (b.records === undefined), {
    message: "give a scenario or records, not both",
    path: ["scenario"],
  });

export const SeedCleanupBody = z
  .strictObject({
    /** One set, by id; or `all` for every open set of the client not marked keep. */
    set: Id.optional(),
    all: z.literal(true).optional(),
    /**
     * With all: also disconnect the simulated connections no open set uses. Leave it out while
     * a sync should still see the removals (it marks the synced records deleted).
     */
    disconnect: z.literal(true).optional(),
  })
  .refine((b) => (b.set === undefined) !== (b.all === undefined), {
    message: "give a set or all, not both",
    path: ["set"],
  });

export const seedingRoutes = {
  opsSeedClient: defineRoute({
    method: "POST",
    path: "/api/ops/seed/clients",
    auth: "session",
    roles: OPS,
    summary:
      "Test data on staging: make a new, empty sandbox client to seed and test in (no agents, no connections, no Sloan), served by the operator who makes it, so seeded data never reaches another client's live agents (404 test_data_off in production)",
    body: z.strictObject({ name: z.string().trim().min(1).max(120).optional() }),
    response: z.object({ client: z.object({ id: z.string(), name: z.string() }) }),
  }),
  opsSeedCatalog: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id/seed",
    auth: "session",
    roles: OPS,
    summary:
      "Test data on staging: each connector's seed scenarios (with their parameters as JSON Schema) and record kinds, whether it has a simulated vendor and a vendor sandbox lane, and the client's connections with the lane each can take (404 test_data_off in production, 403 not_sandbox for a client that isn't a sandbox)",
    params: z.object({ id: Id }),
    response: SeedCatalog,
  }),
  opsSeedSimulated: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/seed/simulated",
    auth: "session",
    roles: OPS,
    summary:
      "Connect a simulated vendor in a sandbox client: a connection with no sign-in whose calls a simulator answers in the vendor's own format, so agents read and write it through the unchanged connector (404 test_data_off, 403 not_sandbox, 422 no_simulator for a connector without one)",
    params: z.object({ id: Id }),
    body: z.strictObject({ connector: z.string().min(1).max(64) }),
    response: z.object({
      connection: z.object({ id: z.string(), connector: z.string(), name: z.string() }),
    }),
  }),
  opsSeedApply: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/seed/sets",
    auth: "session",
    roles: OPS,
    summary:
      "Seed a sandbox client's connection with a scenario or explicit records, in the vendor's own format, each carrying its reference MZ-SEED-<ref>-<n>: into its simulated vendor, or into the vendor's sandbox through the connector (no approval: test data only). Answers the set with what it made; the data stays until cleaned (404 test_data_off, 403 not_sandbox, 409 not_vendor_sandbox for a connection that isn't provably a vendor sandbox, 422 for an unknown scenario or a record that doesn't fit its kind)",
    params: z.object({ id: Id }),
    body: SeedApplyBody,
    response: SeedSetView,
  }),
  opsSeedSets: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id/seed/sets",
    auth: "session",
    roles: OPS,
    summary:
      "A sandbox client's seed sets, newest first (at most 100): what each put where, its status and whether it is kept (404 test_data_off, 403 not_sandbox)",
    params: z.object({ id: Id }),
    response: z.object({ sets: z.array(SeedSetView) }),
  }),
  opsSeedCleanup: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/seed/cleanup",
    auth: "session",
    roles: OPS,
    summary:
      "Clean up one seed set, or every open set of a sandbox client not marked keep: removes exactly the records each made (newest first), or voids them where the vendor won't delete; nothing else is touched and Mezonas' own history stays. With all and disconnect, it also disconnects the client's simulated connections that no open set uses. Twice is a no-op (404 test_data_off, 403 not_sandbox)",
    params: z.object({ id: Id }),
    body: SeedCleanupBody,
    response: z.object({ sets: z.array(SeedSetView), disconnected: z.array(z.string()) }),
  }),
} as const;
