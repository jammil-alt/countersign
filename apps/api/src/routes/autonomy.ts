// The agent's Autonomy tab and What if (docs/plan.md §1.253), from its first draft to live. Both
// read the version on the page through the SOP's own reader (`sopInputFor`, `sopView`), so they say
// what the gate would decide and what the client's SOP says. Back office only (invariant 11): the
// outline and the walk-through name steps and people, never a prompt or a cost.
//
// What if is one model call over that outline: it calls no tool, reads no record and writes
// nothing. Its answer names only steps the outline has (`whatIfProblems`), or it is refused.

import { getAgent } from "@countersign/agents";
import {
  autonomyView,
  complianceOf,
  parseCoveredProcessors,
  processingRefusal,
  type SopInput,
  type SopView,
  sopRoutes,
  sopView,
  WHAT_IF_FEATURE,
  WHAT_IF_NOT_ANSWERED,
  WHAT_IF_TOOL,
  WHAT_IF_TOOL_DESCRIPTION,
  WhatIfAnswer,
  type WhatIfStage,
  whatIfMessages,
  whatIfOutline,
  whatIfProblems,
  whatIfShown,
  whatIfSteps,
  whatIfSystemPrompt,
} from "@countersign/core";
import { agent, agentVersion, type Tx, tenant } from "@countersign/db";
import { DEFAULT_MODELS, LlmToolError } from "@countersign/llm";
import { and, eq } from "drizzle-orm";
import type { Hono } from "hono";
import { clientModels } from "../compliance/models";
import { type AppEnv, HttpError, mount, mountLong, notFound } from "../http";
import { claimMetered } from "../metered";
import { meterDepsOf, meteredLlm } from "../metering";
import type { Platform } from "../platform";
import { sopInputFor } from "../sop/inputs";
import { sopSettings } from "../sop/revisions";

/** The model What if walks a scenario on: the Builder's assistant's (fast, and good at reading a flow). */
// DECISION (§1.253): Sonnet, as Draft's; the answer is checked against the outline, not trusted.
export const WHAT_IF_MODEL = DEFAULT_MODELS.assist;
export const WHAT_IF_MAX_TOKENS = 4096;

type AgentRow = typeof agent.$inferSelect;

/** The client agent, in the operator's clients; a template has no client to read it against. */
async function clientAgent(tx: Tx, id: string, tenantIds: readonly string[]): Promise<AgentRow> {
  const row = await getAgent(tx, id);
  if (row.tenantId !== null && !tenantIds.includes(row.tenantId)) throw notFound("agent");
  if (row.kind !== "client" || row.tenantId === null) {
    throw new HttpError(
      422,
      "template",
      "a template has no client's people or connections to read it against: copy it into a client first",
    );
  }
  const [a] = await tx.select().from(agent).where(eq(agent.id, row.id));
  if (!a) throw notFound("agent");
  return a;
}

/** The version by its number, else the one that runs (else the latest): `sopInputFor`'s own. */
async function versionOf(tx: Tx, a: AgentRow, number: number | undefined) {
  if (number === undefined) return undefined;
  const [v] = await tx
    .select()
    .from(agentVersion)
    .where(and(eq(agentVersion.agentId, a.id), eq(agentVersion.version, number)));
  if (!v) throw notFound("version");
  return v;
}

/** The SOP's views of one version: at the agent's stage, and read as live when it isn't. */
async function readViews(
  tx: Tx,
  platform: Platform,
  a: AgentRow,
  number: number | undefined,
): Promise<{ now: SopView; live: SopView | null; version: { id: string; number: number } }> {
  const version = await versionOf(tx, a, number);
  const read = await sopInputFor(tx, platform, a, {
    learned: null,
    measures: [],
    settings: await sopSettings(tx, platform, a.tenantId as string, a.id),
    asOf: new Date(),
    ...(version ? { version } : {}),
  });
  if (!read) throw notFound("version");
  const base: SopInput = { ...read.input, revision: null, previous: null, history: [] };
  const now = sopView(base);
  const live =
    base.agent.stage === "live"
      ? null
      : sopView({ ...base, agent: { ...base.agent, stage: "live" } });
  return { now, live, version: { id: read.versionId, number: read.versionNumber } };
}

export function autonomyRouteHandlers(app: Hono<AppEnv>): void {
  mount(app, sopRoutes.opsAgentAutonomy, async (ctx) => {
    const a = await clientAgent(ctx.tx, ctx.params.id, ctx.tenantIds);
    const views = await readViews(ctx.tx, ctx.services.platform, a, ctx.query.version);
    return autonomyView(views);
  });

  mountLong(app, sopRoutes.opsAgentWhatIf, async (ctx) => {
    const { body, services } = ctx;
    const stage: WhatIfStage = body.stage;
    const read = await ctx.inTx(async ({ tx }) => {
      const a = await clientAgent(tx, ctx.params.id, ctx.tenantIds);
      const [t] = await tx
        .select({ settings: tenant.settings })
        .from(tenant)
        .where(eq(tenant.id, a.tenantId as string));
      // HIPAA mode (§1.35): the outline names the client's people and tools.
      const refusal = processingRefusal(
        complianceOf((t?.settings ?? {}) as Record<string, unknown>),
        parseCoveredProcessors(services.env.BAA_PROCESSORS),
        WHAT_IF_FEATURE.processors,
        WHAT_IF_FEATURE.what,
      );
      if (refusal) throw new HttpError(409, "hipaa", refusal);
      const views = await readViews(tx, services.platform, a, body.version);
      await claimMetered(tx, ctx.c, {
        kind: "what_if",
        tenantId: a.tenantId,
        session: ctx.session,
        role: ctx.role,
      });
      return { tenantId: a.tenantId as string, views };
    });
    const view = stage === "live" && read.views.live ? read.views.live : read.views.now;
    const steps = whatIfSteps(view);
    // §1.210: our own cost, recorded as the back office's (never the client's) when it ends.
    const { llm } = meteredLlm(meterDepsOf(ctx), {
      transport: clientModels(services, { clients: [read.tenantId], read: services.db }),
      tenantId: read.tenantId,
      source: "questions",
    });
    try {
      const result = await llm.callTool({
        model: WHAT_IF_MODEL,
        system: whatIfSystemPrompt(whatIfOutline(view, stage)),
        messages: whatIfMessages(body.turns),
        tool: { name: WHAT_IF_TOOL, description: WHAT_IF_TOOL_DESCRIPTION, schema: WhatIfAnswer },
        maxTokens: WHAT_IF_MAX_TOKENS,
        label: "what_if",
      });
      const problems = whatIfProblems(result.value, steps);
      if (problems.length > 0) {
        console.info(JSON.stringify({ event: "what_if.refused", problems }));
        return { ok: false as const, message: WHAT_IF_NOT_ANSWERED };
      }
      return {
        ok: true as const,
        version: read.views.version,
        stage,
        answer: whatIfShown(result.value, steps),
      };
    } catch (error) {
      if (error instanceof LlmToolError) {
        console.info(JSON.stringify({ event: "what_if.refused", code: error.code }));
        return { ok: false as const, message: WHAT_IF_NOT_ANSWERED };
      }
      throw error;
    }
  });
}
