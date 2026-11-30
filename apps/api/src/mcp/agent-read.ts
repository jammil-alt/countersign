// An agent as the MCP tools read it (docs/plan.md §1.34): through the back office's own agent route
// as this operator, and a step's own settings. Shared by the agent tools and the lookup.

import { routes } from "@countersign/core";
import { invokeRoute } from "../http";
import type { OpsToolCtx } from "./ops-tools";
import { clip } from "./output";

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** The agent with its live and latest versions, from the back office's agent route. */
export function agentRead(ctx: OpsToolCtx, id: string) {
  return invokeRoute(
    ctx.app,
    ctx.c,
    ctx.session,
    routes.opsAgent,
    { params: { id } },
    ctx.via ?? "mcp",
  );
}

export function agentHeader(a: Awaited<ReturnType<typeof agentRead>>["agent"], ctx: OpsToolCtx) {
  const client = a.tenantId
    ? (ctx.session.memberships.find((m) => m.tenantId === a.tenantId)?.tenantName ?? null)
    : null;
  return {
    id: a.id,
    name: a.name,
    slug: a.slug,
    kind: a.kind,
    client: a.tenantId ? { id: a.tenantId, name: client } : null,
    status: a.status,
    stage: a.stage ?? null,
    templateId: a.templateId,
    linked: a.linked,
    liveVersionId: a.liveVersionId,
  };
}

/** A step's own settings: everything but the steps inside it, which are counted instead. */
export function ownSettings(step: Json, clipAt?: number): Json {
  const out: Json = {};
  for (const [k, v] of Object.entries(step)) {
    if (k === "steps" && Array.isArray(v)) out.stepsInside = v.length;
    else if (k === "paths" && Array.isArray(v)) {
      out.paths = v.map((p) =>
        isObj(p)
          ? {
              ...Object.fromEntries(Object.entries(p).filter(([pk]) => pk !== "steps")),
              stepsInside: Array.isArray(p.steps) ? p.steps.length : 0,
            }
          : p,
      );
    } else if (k === "otherwise" && isObj(v)) {
      out.otherwise = {
        ...Object.fromEntries(Object.entries(v).filter(([pk]) => pk !== "steps")),
        stepsInside: Array.isArray(v.steps) ? v.steps.length : 0,
      };
    } else out[k] = clipAt && k !== "id" && k !== "kind" && k !== "name" ? clip(v, clipAt) : v;
  }
  return out;
}
