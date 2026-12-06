// Where a client's people email and text Sloan (docs/plan.md §1.150): `GET /api/sloan/reach` for
// the client's people, and the client's own under `/api/ops/clients/:id` for its operators.

import { routes } from "@countersign/core";
import { tenant, tenantChange } from "@countersign/db";
import { eq } from "drizzle-orm";
import type { Hono } from "hono";
import { sloanReach } from "../account/reach";
import { type AppEnv, ensureClient, HttpError, mount } from "../http";

function pgCode(error: unknown): unknown {
  const e = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return e?.code ?? e?.cause?.code;
}

export function sloanReachRoutes(app: Hono<AppEnv>): void {
  mount(app, routes.portalSloanReach, async (ctx) =>
    sloanReach(ctx.tx, ctx.tenantIds[0] as string, ctx.services.env.EMAIL_FORWARDING_DOMAIN),
  );
  mount(app, routes.opsSloanReach, async (ctx) => {
    ensureClient(ctx, ctx.params.id);
    return sloanReach(ctx.tx, ctx.params.id, ctx.services.env.EMAIL_FORWARDING_DOMAIN);
  });

  // Owner, 2026-12-06: only operators change a handle; the portal shows it. The database holds the
  // rule (a check and a trigger that remembers every handle and refuses another client's, old ones
  // included), so its two refusals are answered here. DECISION: the history row is a
  // `tenant_change`, as for the account's channels.
  mount(app, routes.opsSetClientHandle, async (ctx) => {
    const { tx, params, body, session } = ctx;
    ensureClient(ctx, params.id);
    const [before] = await tx
      .select({ handle: tenant.handle })
      .from(tenant)
      .where(eq(tenant.id, params.id));
    if (!before) throw new HttpError(404, "not_found", "no such client");
    if (before.handle !== body.handle) {
      try {
        await tx.update(tenant).set({ handle: body.handle }).where(eq(tenant.id, params.id));
      } catch (error) {
        const code = pgCode(error);
        if (code === "23505") {
          throw new HttpError(409, "handle_taken", "another client has or had that handle");
        }
        if (code === "23514") {
          throw new HttpError(422, "invalid_handle", "that is not a handle we can use");
        }
        throw error;
      }
      await tx.insert(tenantChange).values({
        tenantId: params.id,
        actorId: session.user.id,
        change: { setting: "handle", from: before.handle, to: body.handle },
        reason: "The client's email handle changed",
      });
    }
    return sloanReach(tx, params.id, ctx.services.env.EMAIL_FORWARDING_DOMAIN);
  });
}
