// The back office's own routes through the MCP server (owner, 2026-11-30: "everything from here,
// from creating a new agent from scratch to modifying it for a client"). ops_routes finds a route
// and its input; ops_call calls it as this operator through `invokeRoute`, so the route's roles,
// client scope, validation and audit row are the back office's own, and nothing here decides
// anything the back office page doesn't.
//
// DECISION (owner, 2026-11-30): every back-office route may be read; writes are limited to the
// routes that make and set up agents (WRITE_PREFIXES), not billing, operators, lockdown or the
// rest. A write takes the two-step confirm unless it only changes a draft or a test (DRAFT_ONLY).
// First publish, go-live stages, turning an approval off and letting an agent act are allowed
// here now, each behind that confirm (it replaces the 2026-11-24 hold).

import { type RouteSpec, routes } from "@countersign/core";
import { z } from "zod";
import { HttpError, invokeRoute } from "../http";
import { CONFIRM_ARG } from "./confirm";
import type { OpsToolCtx } from "./ops-tools";
import { clip, dataResult } from "./output";
import type { Tool } from "./protocol";
import { issueFor, useToken } from "./two-step";

type Name = keyof typeof routes;

/** Paths whose writes make or set up an agent: templates, client agents, skills, their set-up. */
const WRITE_PREFIXES = [
  "/api/ops/agents",
  "/api/ops/templates",
  "/api/ops/clients/:id/agents",
  "/api/ops/skills",
  "/api/ops/automations",
  "/api/ops/builder/",
  "/api/ops/builds",
  "/api/ops/owners/",
  "/api/ops/tests",
  "/api/ops/clients/:id/connectors",
  "/api/ops/clients/:id/connections",
  "/api/ops/clients/:clientId/connections",
  "/api/ops/connections/",
  "/api/ops/clients/:id/packs",
  "/api/ops/packs/",
  "/api/ops/platform-templates",
  "/api/ops/clients/:id/match-rules",
  "/api/ops/clients/:id/approver-rules",
  "/api/ops/clients/:id/write-thresholds",
  "/api/ops/sandbox/",
  "/api/ops/clients/:id/sandbox",
  "/api/ops/clients/:id/uploads/json",
  "/api/ops/browser-scripts",
  "/api/ops/browser-sites",
] as const;

/** Writes that change only a draft, a check or a test: no confirm. */
const DRAFT_ONLY: ReadonlySet<Name> = new Set<Name>([
  "opsCreateTemplate",
  "opsCreateClientAgent",
  "opsSaveVersion",
  "opsDraftAgent",
  "opsReviseAgent",
  "opsTestRun",
  "opsStepSuggest",
  "opsStepSkillsStore",
  "opsWorkflowCheck",
  "opsStepSaveAsSkill",
  "opsCreateSkill",
  "opsCloneSkill",
  "opsSaveSkillVersion",
]);

export function isWrite(spec: RouteSpec): boolean {
  return spec.method !== "GET" && !spec.readOnly;
}

/** The routes reachable here: the back office's, with a session, none that shows a secret once. */
export function reachable(): [Name, RouteSpec][] {
  return (Object.entries(routes) as [Name, RouteSpec][]).filter(
    ([, s]) =>
      s.auth === "session" &&
      s.path.startsWith("/api/ops/") &&
      !s.secretShownOnce?.length &&
      (!isWrite(s) || WRITE_PREFIXES.some((p) => s.path.startsWith(p))),
  );
}

function needsConfirm(name: Name, spec: RouteSpec): boolean {
  return isWrite(spec) && !DRAFT_ONLY.has(name);
}

function schemaOf(t: z.ZodType | undefined): unknown {
  if (!t) return null;
  try {
    return z.toJSONSchema(t, { io: "input", unrepresentable: "any" });
  } catch {
    return "not expressible as JSON Schema: call it and read the validation error";
  }
}

const RouteName = z.string().min(1).max(100).describe("A route's name, from ops_routes");

const opsRoutes: Tool<OpsToolCtx> = {
  name: "ops_routes",
  title: "Find a back-office route",
  description:
    "The back office's routes this server can call with ops_call: name, method, path, summary, and whether a call takes the two-step confirm. find filters by words in the name, path or summary. With route, that one route's params, query and body as JSON Schema. Every back-office route can be read; writes are the ones that make and set up agents (templates, client agents, versions, steps, publish, stages, trial, go-live, grants, channels, people, area, set-up, skills, builds, connections, tests).",
  input: z.strictObject({
    find: z.string().trim().max(200).optional(),
    route: RouteName.optional(),
  }),
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  async run(_ctx, args) {
    const a = args as { find?: string; route?: string };
    const all = reachable();
    if (a.route) {
      const found = all.find(([n]) => n === a.route);
      if (!found)
        throw new HttpError(404, "not_found", "no such route here: ops_routes lists them");
      const [name, s] = found;
      return dataResult("ops_routes", `${s.method} ${s.path}`, {
        name,
        method: s.method,
        path: s.path,
        summary: s.summary,
        write: isWrite(s),
        confirm: needsConfirm(name, s),
        params: schemaOf(s.params),
        query: schemaOf(s.query),
        body: schemaOf(s.body),
      });
    }
    const words = (a.find ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const rows = all
      .filter(([n, s]) => {
        const hay = `${n} ${s.path} ${s.summary}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .map(([n, s]) => ({
        name: n,
        method: s.method,
        path: s.path,
        summary: s.summary,
        ...(isWrite(s) ? { confirm: needsConfirm(n, s) } : {}),
      }));
    return dataResult(
      "ops_routes",
      `${rows.length} route${rows.length === 1 ? "" : "s"}. ops_routes with route gives one's input.`,
      rows,
    );
  },
};

const Values = z.record(z.string().min(1).max(100), z.unknown());

const opsCall: Tool<OpsToolCtx> = {
  name: "ops_call",
  title: "Call a back-office route",
  description:
    "Call one back-office route by name (ops_routes finds it and its input) as you, with params (the path's :names), query and body. A read answers at once. A write that only changes a draft, a check or a test is done at once too; any other write takes two steps: call it without confirm_token to see what it will call and get a token, then again with the same arguments and that token.",
  input: z.strictObject({
    route: RouteName,
    params: Values.optional(),
    query: Values.optional(),
    body: z.unknown().optional(),
    [CONFIRM_ARG]: z
      .string()
      .min(1)
      .max(4000)
      .optional()
      .describe("From the first call's answer; leave out to preview"),
  }),
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  async run(ctx, args) {
    const a = args as {
      route: string;
      params?: Record<string, unknown>;
      query?: Record<string, unknown>;
      body?: unknown;
      [CONFIRM_ARG]?: string;
    };
    const found = reachable().find(([n]) => n === a.route);
    if (!found) throw new HttpError(404, "not_found", "no such route here: ops_routes lists them");
    const [name, spec] = found;
    const params = Object.fromEntries(
      Object.entries(a.params ?? {}).map(([k, v]) => [k, String(v)]),
    );
    const query = a.query
      ? Object.fromEntries(Object.entries(a.query).map(([k, v]) => [k, String(v)]))
      : undefined;
    ctx.audit.target = { route: name, ...params };
    if (needsConfirm(name, spec)) {
      const bound = { route: name, params, query: query ?? null, body: a.body ?? null };
      const token = a[CONFIRM_ARG];
      if (!token) {
        // The input is checked before a token is handed out, so a token is for a call that parses.
        spec.params?.parse(params);
        spec.query?.parse(query ?? {});
        spec.body?.parse(a.body);
        const issued = await issueFor(ctx, "ops_call", bound);
        return dataResult(
          "ops_call",
          [
            `Preview, nothing changed yet. This will call ${spec.method} ${spec.path} (${spec.summary}) as you, in Mezonas ${ctx.config.environment}.`,
            issued.offer,
          ].join("\n"),
          { route: name, params, query: query ?? null, body: clip(a.body ?? null, 12_000) },
        );
      }
      await useToken(ctx, "ops_call", bound, token);
    }
    const out = await invokeRoute(
      ctx.app,
      ctx.c,
      ctx.session,
      spec,
      { params, ...(query ? { query } : {}), body: a.body },
      ctx.via ?? "mcp",
    );
    if (isWrite(spec)) ctx.audit.outcome = "done";
    return dataResult("ops_call", `${spec.method} ${spec.path}: done.`, clip(out, 60_000));
  },
};

export const ROUTE_TOOLS: readonly Tool<OpsToolCtx>[] = [opsRoutes, opsCall];
