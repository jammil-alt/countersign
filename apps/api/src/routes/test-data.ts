// Test data on staging (packages/core `testDataRoutes`, docs/test-data-plan.md): operators only,
// where test data is on (404 `test_data_off` elsewhere, production always), in sandbox clients only
// (403 `not_sandbox`). `mount()` and `mountLong()` write the audit row; seeding and cleanup talk to
// the vendor, so they hold no transaction across it.

import { testDataRoutes as routes } from "@countersign/core";
import type { Hono } from "hono";
import { type AppEnv, mount, mountLong } from "../http";
import {
  applySeed,
  cleanupSeed,
  connectSimulated,
  ensureTestData,
  listSets,
  seedCatalog,
} from "../test-data/service";
import { sandboxClient } from "./ops-clients";

const REFUSAL = "test data goes into sandbox clients only";

export function testDataRoutesFor(app: Hono<AppEnv>): void {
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
    return applySeed(ctx.services, (work) => ctx.inTx(({ tx }) => work(tx)), {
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
    return {
      sets: await cleanupSeed(ctx.services, (work) => ctx.inTx(({ tx }) => work(tx)), {
        tenantId: t.id,
        set: ctx.body.set,
        all: ctx.body.all,
      }),
    };
  });
}
