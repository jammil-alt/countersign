// The production link, staging's side (docs/environment-link-plan.md): the production clients an
// operator serves there, and "Send to production": this environment's export of the agent and its
// handoff group, imported by production as drafts in the client picked. The pull's link half is
// in ./ops-agent-pull.ts (`productionAgentId`). Each call goes as the signed-in operator, whom
// production finds by email among its own operators. Off (409 `link_off`) without the PRODUCTION
// binding and ENV_LINK_KEY, and on production itself.
//
// DECISION: slow routes (`mountLong`): no transaction is held while production answers. The
// export runs as its own route here (`invokeRoute`, via "link"), so every check and audit row it
// has stays; production's import does the same there.

import { routes } from "@countersign/core";
import { agent } from "@countersign/db";
import { eq } from "drizzle-orm";
import type { Hono } from "hono";
import { auditInTx } from "../audit";
import { overLink, productionLink } from "../env-link/link";
import { type AppEnv, auditActor, HttpError, invokeRoute, mountLong, notFound } from "../http";

export function opsProductionLinkRoutes(app: Hono<AppEnv>): void {
  mountLong(app, routes.opsProductionClients, async (ctx) => {
    const { link, key } = productionLink(ctx.services.env, ctx.session);
    return overLink(() => link.clients({ key, operatorEmail: ctx.session.user.email }));
  });

  mountLong(app, routes.opsAgentSend, async (ctx) => {
    const { link, key } = productionLink(ctx.services.env, ctx.session);
    const { clientId, drafts, resolutions } = ctx.body;
    // Client agents only: a template goes by file, if ever (the link carries none).
    const [row] = await ctx.inTx((scoped) =>
      scoped.tx
        .select({ tenantId: agent.tenantId, testCopy: agent.testCopy })
        .from(agent)
        .where(eq(agent.id, ctx.params.id)),
    );
    if (!row) throw notFound("agent");
    if (row.tenantId === null || row.testCopy) {
      throw new HttpError(
        422,
        "template_refused",
        "Templates don't go to production over the link: send a client agent.",
      );
    }
    const file = await invokeRoute(
      app,
      ctx.c,
      ctx.session,
      routes.opsAgentExport,
      { params: { id: ctx.params.id }, query: { inline: "1", ...(drafts ? { drafts: "1" } : {}) } },
      "link",
    );
    const out = await overLink(() =>
      link.import({
        key,
        operatorEmail: ctx.session.user.email,
        clientId,
        file,
        ...(resolutions ? { resolutions } : {}),
      }),
    );
    // Invariant 14: which agents went to which production client, and what they became there.
    await ctx.inTx((scoped) =>
      auditInTx(scoped.tx, null, {
        ...auditActor(ctx.session),
        tenantId: row.tenantId,
        action: "agent.send",
        outcome: "ok",
        target: {
          link: "production",
          productionClient: clientId,
          ...Object.fromEntries(
            out.agents.map((a) => [
              `agent:${a.slug}`,
              `${a.landed} ${a.agentId ?? "-"} ${a.version ? `v${a.version.version} ${a.version.id}` : "-"}`,
            ]),
          ),
        },
      }),
    );
    return out;
  });
}
