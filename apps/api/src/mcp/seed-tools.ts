// Test data on staging from the MCP server (docs/test-data-plan.md §7): list what can be seeded,
// connect a simulated vendor, seed, list the sets and clean up, over the back office's own routes
// (the same roles, client scope, guards and audit). Listed only where test data is on, never on
// production's server. Owner, 2026-12-04 (D3): one call each, no two-step confirm, so a test can
// create data, feed it and run unattended; the routes still refuse any client that isn't a sandbox.

import { allRoutes, type RouteSpec } from "@countersign/core";
import { z } from "zod";
import { invokeRoute, type RouteInput } from "../http";
import type { OpsToolCtx } from "./ops-tools";
import { dataResult } from "./output";
import type { Tool } from "./protocol";

function route<R extends RouteSpec>(ctx: OpsToolCtx, spec: R, raw: RouteInput = {}) {
  return invokeRoute(ctx.app, ctx.c, ctx.session, spec, raw, ctx.via ?? "mcp");
}

const READ = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const WRITE = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
} as const;

const Client = z.string().describe("A Mezonas Lab client's id, from clients_list");

type SetView = { ref: string; scenario: string; status: string; items: unknown[]; lane: string };
const setLine = (s: SetView) =>
  `${s.scenario} (MZ-SEED-${s.ref}, ${s.lane}): ${s.items.length} records, ${s.status}`;

const seedClient: Tool<OpsToolCtx> = {
  name: "seed_client",
  title: "Test data: a new test client",
  description:
    "Staging only. Makes a new, empty Mezonas Lab client to test in (no agents, no connections), served by you, so seeded data never reaches another client's live agents. Answers its id for seed_simulated and seed_apply; put the agents under test in it.",
  input: z.strictObject({
    name: z.string().trim().min(1).max(120).optional().describe("Defaults to 'Test data <time>'"),
  }),
  annotations: WRITE,
  async run(ctx, args) {
    const out = await route(ctx, allRoutes.opsSeedClient, { body: args as { name?: string } });
    ctx.audit.target = { client: out.client.id };
    return dataResult("seed_client", `Made ${out.client.name} (${out.client.id}).`, out);
  },
};

const seedCatalog: Tool<OpsToolCtx> = {
  name: "seed_catalog",
  title: "Test data: what can be seeded",
  description:
    "Staging only. For a Mezonas Lab client: each connector's seed scenarios (their parameters as JSON Schema) and record kinds, whether it has a simulated vendor and a vendor-sandbox lane, and the client's connections with the lane each can take (simulated, vendor or none). Use seed_simulated to add a simulated vendor, then seed_apply.",
  input: z.strictObject({ client: Client }),
  annotations: READ,
  async run(ctx, args) {
    const { client } = args as { client: string };
    const out = await route(ctx, allRoutes.opsSeedCatalog, { params: { id: client } });
    return dataResult(
      "seed_catalog",
      `${out.connectors.length} connectors can be seeded; this client has ${out.connections.filter((c) => c.lane).length} connections that can take test data.`,
      out,
    );
  },
};

const seedSimulated: Tool<OpsToolCtx> = {
  name: "seed_simulated",
  title: "Test data: connect a simulated vendor",
  description:
    "Staging only. Connects a simulated vendor (e.g. zoho_crm, qbo, bankfeed) in a Mezonas Lab client: a connection with no sign-in whose calls a simulator answers in the vendor's own format, so agents bound to it read and write it through the unchanged connector, as in real life. Answers the new connection's id for seed_apply and for binding agents.",
  input: z.strictObject({
    client: Client,
    connector: z.string().min(1).max(64).describe("The connector's id, from seed_catalog"),
  }),
  annotations: WRITE,
  async run(ctx, args) {
    const { client, connector } = args as { client: string; connector: string };
    ctx.audit.target = { client };
    const out = await route(ctx, allRoutes.opsSeedSimulated, {
      params: { id: client },
      body: { connector },
    });
    return dataResult(
      "seed_simulated",
      `Connected ${out.connection.name} (${out.connection.id}).`,
      out,
    );
  },
};

const seedApply: Tool<OpsToolCtx> = {
  name: "seed_apply",
  title: "Test data: seed a connection",
  description:
    "Staging only. Seeds a Mezonas Lab client's connection with a scenario of its connector (seed_catalog) or with explicit records in the vendor's own format, each marked with its reference MZ-SEED-<ref>-<n> in a field the vendor shows. A simulated connection gets it in its simulator; a real connection only if it is provably the vendor's sandbox (else 409 not_vendor_sandbox). No approval: test data only. The data stays until seed_cleanup, so several agents can work on it in turn; keep true leaves the set out of a clean-up of everything. Then trigger the agent's run and check it with run_get.",
  input: z.strictObject({
    client: Client,
    connection: z.string().describe("The connection's id, from seed_catalog or seed_simulated"),
    scenario: z.string().optional().describe("A scenario's name, e.g. qbo.ap_bills"),
    params: z
      .record(z.string(), z.unknown())
      .optional()
      .describe("The scenario's parameters (count, seed, …), per its JSON Schema"),
    records: z
      .array(z.strictObject({ kind: z.string(), data: z.record(z.string(), z.unknown()) }))
      .optional()
      .describe("Instead of a scenario: records in the vendor's format, each of a kind it lists"),
    keep: z.boolean().optional(),
  }),
  annotations: WRITE,
  async run(ctx, args) {
    const { client, ...body } = args as { client: string } & Record<string, unknown>;
    ctx.audit.target = { client };
    const out = await route(ctx, allRoutes.opsSeedApply, { params: { id: client }, body });
    return dataResult("seed_apply", `Seeded ${setLine(out)}.`, out);
  },
};

const seedSets: Tool<OpsToolCtx> = {
  name: "seed_sets",
  title: "Test data: what is seeded",
  description:
    "Staging only. A Mezonas Lab client's seed sets, newest first: each one's reference, scenario, lane, the records it made (kind, vendor id, reference), status (applied, partial, cleaned) and whether it is kept.",
  input: z.strictObject({ client: Client }),
  annotations: READ,
  async run(ctx, args) {
    const { client } = args as { client: string };
    const out = await route(ctx, allRoutes.opsSeedSets, { params: { id: client } });
    const open = out.sets.filter((s) => s.status !== "cleaned");
    return dataResult(
      "seed_sets",
      open.length ? open.map(setLine).join("\n") : "No seeded data is left in this client.",
      out,
    );
  },
};

const seedCleanup: Tool<OpsToolCtx> = {
  name: "seed_cleanup",
  title: "Test data: clean up",
  description:
    "Staging only. Cleans up one seed set (set) or every open set of a Mezonas Lab client not marked keep (all true): removes exactly the records each made, newest first, or voids them where the vendor won't delete; with all and disconnect true, also disconnects the simulated connections no open set uses. Nothing else in the vendor is touched, and Mezonas' own history (synced records, runs, the audit log) stays. Twice is a no-op.",
  input: z.strictObject({
    client: Client,
    set: z.string().optional().describe("One set's id, from seed_sets"),
    all: z.literal(true).optional(),
    disconnect: z
      .literal(true)
      .optional()
      .describe(
        "With all: also disconnect the simulated connections no open set uses (after the last sync you need)",
      ),
  }),
  annotations: { ...WRITE, destructiveHint: true },
  async run(ctx, args) {
    const { client, ...body } = args as { client: string } & Record<string, unknown>;
    ctx.audit.target = { client };
    const out = await route(ctx, allRoutes.opsSeedCleanup, { params: { id: client }, body });
    return dataResult(
      "seed_cleanup",
      [
        out.sets.length ? out.sets.map(setLine).join("\n") : "Nothing to clean up.",
        ...(out.disconnected.length
          ? [`Disconnected ${out.disconnected.length} simulated connection(s).`]
          : []),
      ].join("\n"),
      out,
    );
  },
};

export const SEED_TOOLS: readonly Tool<OpsToolCtx>[] = [
  seedClient,
  seedCatalog,
  seedSimulated,
  seedApply,
  seedSets,
  seedCleanup,
];
export const SEED_TOOL_NAMES: ReadonlySet<string> = new Set(SEED_TOOLS.map((t) => t.name));
