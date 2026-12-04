// Test data on staging (packages/core `seedingRoutes`, docs/test-data-plan.md): operators only,
// where test data is on (404 `test_data_off` elsewhere, production always), in sandbox clients only
// (403 `not_sandbox`). `mount()` and `mountLong()` write the audit row; seeding and cleanup talk to
// the vendor, so they hold no transaction across it.

import { seedingRoutes as routes } from "@countersign/core";
import {
  admitTenant,
  ClientLockedError,
  connection,
  membership,
  seedSet,
  tenant,
} from "@countersign/db";
import { and, eq, ne } from "drizzle-orm";
import type { Hono } from "hono";
import { type AppEnv, mount, mountLong, txOnly } from "../http";
import {
  applySeed,
  cleanupSeed,
  connectSimulated,
  ensureTestData,
  isSimulated,
  listSets,
  seedCatalog,
} from "../seeding/service";
import { disconnect } from "./connections";
import { sandboxClient } from "./ops-clients";

const REFUSAL = "test data goes into sandbox clients only";

export function seedingRoutesFor(app: Hono<AppEnv>): void {
  // A client of its own for each test: a Sandbox client with nothing in it, so seeded records
  // reach only the agents the test puts there (owner, 2026-12-04: test only in test clients).
  mount(app, routes.opsSeedClient, async (ctx) => {
    ensureTestData(ctx.services.env);
    const name =
      ctx.body.name ?? `Test data ${new Date().toISOString().slice(0, 16).replace("T", " ")}`;
    const [row] = await ctx.tx
      .insert(tenant)
      .values({
        name,
        timezone: "America/Chicago",
        settings: { sandbox: true, testData: true, connectors_offered: [] },
      })
      .returning();
    if (!row) throw new Error("tenant insert returned nothing");
    // As `opsCreateClient`: the operator who makes it serves it, in this transaction too.
    if (!(await admitTenant(ctx.tx, row.id))) throw new ClientLockedError([row.id]);
    await ctx.tx
      .insert(membership)
      .values({ tenantId: row.id, userId: ctx.session.user.id, role: "operator" });
    ctx.accountChanged();
    return { client: { id: row.id, name: row.name } };
  });

  mount(app, routes.opsSeedCatalog, async (ctx) => {
    ensureTestData(ctx.services.env);
    const t = await sandboxClient(ctx, ctx.params.id, REFUSAL);
    return seedCatalog(ctx.tx, ctx.services.platform, t.id);
  });

  mount(app, routes.opsSeedSimulated, async (ctx) => {
    const secret = ensureTestData(ctx.services.env);
    const t = await sandboxClient(ctx, ctx.params.id, REFUSAL);
    return connectSimulated(ctx.tx, ctx.services, {
      tenantId: t.id,
      connector: ctx.body.connector,
      userId: ctx.session.user.id,
      secret,
    });
  });

  mount(app, routes.opsSeedSets, async (ctx) => {
    ensureTestData(ctx.services.env);
    const t = await sandboxClient(ctx, ctx.params.id, REFUSAL);
    return { sets: await listSets(ctx.tx, t.id) };
  });

  mountLong(app, routes.opsSeedApply, async (ctx) => {
    ensureTestData(ctx.services.env);
    const t = await ctx.inTx(({ tx, tenantIds }) =>
      sandboxClient({ tx, tenantIds }, ctx.params.id, REFUSAL),
    );
    return applySeed(ctx.services, txOnly(ctx.inTx), {
      tenantId: t.id,
      userId: ctx.session.user.id,
      body: ctx.body,
    });
  });

  mountLong(app, routes.opsSeedCleanup, async (ctx) => {
    ensureTestData(ctx.services.env);
    const t = await ctx.inTx(({ tx, tenantIds }) =>
      sandboxClient({ tx, tenantIds }, ctx.params.id, REFUSAL),
    );
    const sets = await cleanupSeed(ctx.services, txOnly(ctx.inTx), {
      tenantId: t.id,
      set: ctx.body.set,
      all: ctx.body.all,
    });
    // With all and disconnect: the simulated connections no open set still uses go too.
    const disconnected =
      ctx.body.all && ctx.body.disconnect
        ? await ctx.inTx(async ({ tx }) => {
            const rows = await tx
              .select()
              .from(connection)
              .where(and(eq(connection.tenantId, t.id), ne(connection.status, "disconnected")));
            const open = await tx
              .select({ connectionId: seedSet.connectionId })
              .from(seedSet)
              .where(and(eq(seedSet.tenantId, t.id), ne(seedSet.status, "cleaned")));
            const inUse = new Set(open.map((o) => o.connectionId));
            const done: string[] = [];
            for (const row of rows.filter((r) => isSimulated(r) && !inUse.has(r.id))) {
              await disconnect(tx, ctx.services, row, {
                actorId: ctx.session.user.id,
                by: "operator",
              });
              done.push(row.id);
            }
            return done;
          })
        : [];
    return { sets, disconnected };
  });
}
