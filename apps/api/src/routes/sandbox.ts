// A client's sandbox (docs/plan.md §1.243): the portal's routes (a client person runs an agent on
// their own data and sees what it would do) and the back office's (the same runs, read by the
// operator; a run is started there with a test run marked `sandbox`). Every route goes through
// `mount()`, which writes the audit row.
import { mayReachOf, sandboxRoutes as routes } from "@countersign/core";
import { membership, type Tx, tenant } from "@countersign/db";
import { and, eq } from "drizzle-orm";
import type { Hono } from "hono";
import { ensureSeesAgent } from "../assigned";
import {
  type AppEnv,
  ensureClient,
  type HandlerCtx,
  HttpError,
  mount,
  mountLong,
  notFound,
} from "../http";
import { texterFromEnv } from "../notify/mailer";
import { startAfterCommit } from "../runs/reconcile";
import {
  agentState,
  isSandboxClient,
  lastTestOf,
  oneAgent,
  operatorMade,
  portalSandbox,
  type SandboxDeps,
  type SandboxReader,
  sandboxAgentOf,
  sandboxRuns,
  sandboxRunView,
  sandboxUse,
  sendToMe,
  startPortalSandboxRun,
} from "../sandbox/sandbox";
import { makeSandboxTestData } from "../sandbox/test-data";
import { handoffRefusals, publishLoops, publishOne } from "./ops-agent-import";

// biome-ignore lint/suspicious/noExplicitAny: any route's context, for the helpers below.
type Ctx = HandlerCtx<any>;

/** Whether the person may sign in this client: an admin always; a client user unless a viewer. */
async function canSignHere(
  ctx: Pick<Ctx, "tx" | "role" | "session">,
  tenantId: string,
): Promise<boolean> {
  if (ctx.role === "client_admin") return true;
  const [m] = await ctx.tx
    .select({ canSign: membership.canSign })
    .from(membership)
    .where(and(eq(membership.tenantId, tenantId), eq(membership.userId, ctx.session.user.id)));
  return m?.canSign ?? false;
}

function deps(ctx: Ctx): SandboxDeps {
  const { services } = ctx;
  return {
    platform: services.platform,
    texter: texterFromEnv(services.env, services.deps.fetch?.(services.env)),
    env: services.env,
  };
}

async function portalReader(ctx: Ctx): Promise<SandboxReader> {
  const tenantId = ctx.tenantIds[0] as string;
  return {
    tenantId,
    userId: ctx.session.user.id,
    email: ctx.session.user.email,
    side: "portal",
    sees: ctx.agents,
    cannotSend: (await canSignHere(ctx, tenantId))
      ? null
      : "Only someone who can sign can have a preview sent.",
  };
}

async function opsReader(ctx: Ctx, tenantId: string): Promise<SandboxReader> {
  ensureClient(ctx, tenantId);
  return {
    tenantId,
    userId: ctx.session.user.id,
    email: ctx.session.user.email,
    side: "ops",
    sees: null,
    // In a real client only the client's own people send from its tools (invariant 8).
    cannotSend: (await isSandboxClient(ctx.tx, tenantId))
      ? null
      : "Only the client's own people can send from their tools. They can press Send to me in their sandbox.",
  };
}

/** The portal person, with what the sandbox's list and publish need. */
async function portalPerson(ctx: Ctx) {
  const tenantId = ctx.tenantIds[0] as string;
  return {
    tenantId,
    userId: ctx.session.user.id,
    name: ctx.session.user.name ?? null,
    canSign: await canSignHere(ctx, tenantId),
    sees: ctx.agents,
    platform: ctx.services.platform,
    admin: ctx.role === "client_admin",
  };
}

/**
 * A draft sent from staging publishes here under the import's own checks (ops-agent-import.ts
 * `publishGroup`): nothing else went live since it was made, its handoffs meet what is live, and
 * the Loops it pins pass their test sets. Refused in the client's words; the details are ours.
 */
// DECISION: one agent at a time from the sandbox; a draft that needs a partner's draft live first
// is refused with "ask your lead", who publishes the group from the back office.
async function importChecks(
  tx: Tx,
  row: Parameters<typeof publishLoops>[1],
  v: Parameters<typeof publishOne>[2],
  name: string,
) {
  if (row.liveVersionId !== null && row.liveVersionId !== v.parentVersionId) {
    throw new HttpError(
      409,
      "reimport",
      `Another version of ${name} went live since this draft was made. Ask your lead to send it again.`,
    );
  }
  const refusals = await handoffRefusals(tx, [{ row, v }]);
  if (refusals.length > 0) {
    throw new HttpError(
      409,
      "handoff",
      `${name} works with another agent's draft. Ask your lead to publish them together.`,
    );
  }
  await publishLoops(tx, row, v.bundle);
}

export function sandboxRoutesFor(app: Hono<AppEnv>): void {
  // ── Portal ─────────────────────────────────────────────────────────────────────────────────

  mount(app, routes.portalSandbox, async (ctx) => portalSandbox(ctx.tx, await portalPerson(ctx)));

  // Owner, 2026-12-04: one agent in the sandbox: where it stands and its runs. Its steps come
  // from its SOP route (`version=sandbox`), never its bundle.
  mount(app, routes.portalSandboxAgent, async (ctx) => {
    const person = await portalPerson(ctx);
    ensureSeesAgent(ctx.agents, ctx.params.id);
    const row = await oneAgent(ctx.tx, person.tenantId, ctx.params.id);
    const one = await sandboxAgentOf(ctx.tx, person, row);
    if (!one) throw notFound("agent");
    const runs = await sandboxRuns(ctx.tx, {
      tenantId: person.tenantId,
      sees: ctx.agents,
      side: "portal",
      platform: ctx.services.platform,
      agentId: row.id,
    });
    return {
      agent: one.agent,
      runs,
      canTry: person.canSign,
      canPublish: person.admin,
    };
  });

  // Making up data spends the client's assist meter: only someone who may run a test may.
  mountLong(app, routes.portalSandboxTestData, async (ctx) => {
    const tenantId = ctx.tenantIds[0] as string;
    const canSign = await ctx.inTx(({ tx }) => canSignHere({ ...ctx, tx }, tenantId));
    if (!canSign) {
      throw new HttpError(403, "cannot_sign", "Only someone who can sign may test an agent here.");
    }
    return makeSandboxTestData(ctx);
  });

  // Owner, 2026-12-04: a client admin publishes the draft once a whole test run of that exact
  // draft passed (the fail safe), whatever its stage; a draft sent from staging too.
  mount(app, routes.portalSandboxPublish, async (ctx) => {
    const person = await portalPerson(ctx);
    ensureSeesAgent(ctx.agents, ctx.params.id);
    const row = await oneAgent(ctx.tx, person.tenantId, ctx.params.id, true);
    const one = await sandboxAgentOf(ctx.tx, person, row);
    if (!one) throw notFound("agent");
    const v = one.version;
    if (agentState(row, v) === "live") {
      throw new HttpError(409, "nothing_to_publish", `${one.agent.name} has no draft to publish.`);
    }
    const tested = await lastTestOf(ctx.tx, person.tenantId, row.id, v.id);
    if (tested?.status !== "passed") {
      throw new HttpError(
        409,
        "untested_draft",
        `Run a test of ${one.agent.name} and publish once it passes.`,
      );
    }
    if (!operatorMade(v)) {
      throw new HttpError(
        409,
        "not_ours_to_publish",
        `Your lead reviews this draft of ${one.agent.name} before it goes live.`,
      );
    }
    if (v.authorType === "import") await importChecks(ctx.tx, row, v, one.agent.name);
    await publishOne({ tx: ctx.tx, session: ctx.session, services: ctx.services }, row, v);
    const after = await oneAgent(ctx.tx, person.tenantId, row.id);
    const now = await sandboxAgentOf(ctx.tx, person, after);
    if (!now) throw notFound("agent");
    return { agent: now.agent };
  });

  mount(app, routes.portalSandboxStart, async (ctx) => {
    const tenantId = ctx.tenantIds[0] as string;
    const request = await startPortalSandboxRun(ctx.tx, {
      tenantId,
      userId: ctx.session.user.id,
      name: ctx.session.user.name ?? null,
      canSign: await canSignHere(ctx, tenantId),
      sees: ctx.agents,
      body: ctx.body,
      ctx: ctx.services.platform.ctx,
    });
    // The run's instance starts once its row has committed, as the back office's Test run does.
    ctx.afterCommit(() => startAfterCommit(ctx.services, request));
    const people = request.testPeople;
    const [t] = people
      ? await ctx.tx
          .select({ settings: tenant.settings })
          .from(tenant)
          .where(eq(tenant.id, tenantId))
      : [];
    return {
      run: await sandboxRunView(ctx.tx, await portalReader(ctx), deps(ctx), request.runId),
      ...(people
        ? {
            mayReach: mayReachOf(
              t?.settings,
              (t?.settings as { sandbox?: unknown } | undefined)?.sandbox === true,
              people,
            ),
          }
        : {}),
    };
  });

  mount(app, routes.portalSandboxRun, async (ctx) => ({
    run: await sandboxRunView(ctx.tx, await portalReader(ctx), deps(ctx), ctx.params.runId),
  }));

  mount(app, routes.portalSandboxSend, async (ctx) => ({
    run: await sendToMe(ctx.tx, await portalReader(ctx), deps(ctx), ctx.params),
  }));

  // ── Back office ────────────────────────────────────────────────────────────────────────────

  mount(app, routes.opsSandbox, async (ctx) => {
    const reader = await opsReader(ctx, ctx.params.id);
    return {
      runs: await sandboxRuns(ctx.tx, {
        tenantId: reader.tenantId,
        sees: null,
        side: "ops",
        platform: ctx.services.platform,
      }),
      use: await sandboxUse(ctx.tx, reader.tenantId),
      canSend: reader.cannotSend === null,
    };
  });

  mount(app, routes.opsSandboxRun, async (ctx) => ({
    run: await sandboxRunView(
      ctx.tx,
      await opsReader(ctx, ctx.params.id),
      deps(ctx),
      ctx.params.runId,
    ),
  }));

  mount(app, routes.opsSandboxSend, async (ctx) => ({
    run: await sendToMe(ctx.tx, await opsReader(ctx, ctx.params.id), deps(ctx), {
      runId: ctx.params.runId,
      changeId: ctx.params.changeId,
    }),
  }));
}
