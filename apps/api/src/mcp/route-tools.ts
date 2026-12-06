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

import { isUuid, type RouteSpec, routes } from "@countersign/core";
import { inboxItem, tenant, withTenants } from "@countersign/db";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { HttpError, invokeRoute } from "../http";
import { CONFIRM_ARG } from "./confirm";
import type { OpsToolCtx } from "./ops-tools";
import { clip, dataResult, mcpFingerprint } from "./output";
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
  // Owner, 2026-11-30: the Sandbox's personas, and the people a client's agents reach.
  "/api/ops/clients/:id/personas",
  "/api/ops/clients/:id/contacts",
  "/api/ops/inbox/",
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
  // It lands drafts only; publishing them (opsAgentImportPublish) takes the confirm.
  "opsAgentImport",
  // The same import, on production over the link: drafts there, published by a person there.
  "opsAgentSend",
  // DECISION: no confirm: a pull writes only into the scratch stand-in client it makes and
  // reuses (a Sandbox client, never a real client's agents, connections or data), and replaces
  // only copies that came from a pull; edits made there since are refused until `force`.
  "opsAgentPull",
]);

/**
 * Writes with no confirm in the Sandbox only (owner, 2026-11-30: tests play its people): a
 * persona's reply, its people, and the Sandbox's inbox items answered as the person. Anywhere else
 * they take the confirm, and an inbox item is answered only in the Sandbox (`SANDBOX_ONLY`).
 */
const SANDBOX_FREE: ReadonlySet<Name> = new Set<Name>([
  "opsPersonaReply",
  "opsCreateContact",
  "opsUpdateContact",
  "opsResolveInbox",
  "opsSandboxTestMessage",
  "opsSandboxSender",
]);

/**
 * Writes reachable outside production only (owner, 2026-12-01: cancelling a run while testing
 * agents on staging). Each takes the two-step confirm like any other write.
 */
// DECISION: by environment, not by client: a run cancelled from here is a test's, on staging.
const NOT_IN_PRODUCTION: ReadonlySet<Name> = new Set<Name>(["opsCancelRun"]);

/** Writes refused here outside the Sandbox: approving a client's real write is a person's click. */
const SANDBOX_ONLY: ReadonlySet<Name> = new Set<Name>(["opsResolveInbox"]);

export function isWrite(spec: RouteSpec): boolean {
  return spec.method !== "GET" && !spec.readOnly;
}

/**
 * The routes reachable here: the back office's, with a session, none that shows a secret once;
 * in `environment` (the MCP server's: production leaves out NOT_IN_PRODUCTION).
 */
export function reachable(environment: string): [Name, RouteSpec][] {
  return (Object.entries(routes) as [Name, RouteSpec][]).filter(
    ([n, s]) =>
      s.auth === "session" &&
      s.path.startsWith("/api/ops/") &&
      !s.secretShownOnce?.length &&
      (!isWrite(s) ||
        WRITE_PREFIXES.some((p) => s.path.startsWith(p)) ||
        (NOT_IN_PRODUCTION.has(n) && environment !== "production")),
  );
}

function needsConfirm(name: Name, spec: RouteSpec): boolean {
  return isWrite(spec) && !DRAFT_ONLY.has(name);
}

/**
 * Whether a SANDBOX_FREE call is in the Sandbox: the client in its path, or its inbox item's
 * client. The Sandbox's test messages and senders refuse any other client themselves (422).
 */
async function inSandbox(
  ctx: OpsToolCtx,
  name: Name,
  spec: RouteSpec,
  params: Record<string, string>,
): Promise<boolean> {
  if (name === "opsSandboxTestMessage" || name === "opsSandboxSender") return true;
  const db = ctx.c.get("req").services().db;
  let clientId: string | null = spec.path.startsWith("/api/ops/clients/:id/")
    ? (params.id ?? null)
    : null;
  if (name === "opsResolveInbox" && params.id && isUuid(params.id)) {
    const served = ctx.session.servedTenantIds;
    const [item] = served.length
      ? await withTenants(db, served, (tx) =>
          tx
            .select({ tenantId: inboxItem.tenantId })
            .from(inboxItem)
            .where(and(eq(inboxItem.id, params.id as string), inArray(inboxItem.tenantId, served))),
        )
      : [];
    clientId = item?.tenantId ?? null;
  }
  if (!clientId || !isUuid(clientId)) return false;
  const [t] = await db
    .select({ settings: tenant.settings })
    .from(tenant)
    .where(eq(tenant.id, clientId));
  return (t?.settings as { sandbox?: unknown } | null)?.sandbox === true;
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
  async run(ctx, args) {
    const a = args as { find?: string; route?: string };
    const all = reachable(ctx.config.environment);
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
        ...(SANDBOX_FREE.has(name) ? { noConfirmInSandbox: true } : {}),
        ...(SANDBOX_ONLY.has(name) ? { sandboxOnly: true } : {}),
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
    "Call one back-office route by name (ops_routes finds it and its input) as you, with params (the path's :names), query and body. A read answers at once. A write that only changes a draft, a check or a test is done at once too, and so is a persona's reply, a Sandbox person or test message, or a Sandbox inbox item answered as the person (inbox items only in the Sandbox); any other write takes two steps: call it without confirm_token to see what it will call and get a token, then again with the same arguments and that token.",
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
    const found = reachable(ctx.config.environment).find(([n]) => n === a.route);
    if (!found) throw new HttpError(404, "not_found", "no such route here: ops_routes lists them");
    const [name, spec] = found;
    const params = Object.fromEntries(
      Object.entries(a.params ?? {}).map(([k, v]) => [k, String(v)]),
    );
    const query = a.query
      ? Object.fromEntries(Object.entries(a.query).map(([k, v]) => [k, String(v)]))
      : undefined;
    ctx.audit.target = { route: name, ...params };
    const sandbox = SANDBOX_FREE.has(name) ? await inSandbox(ctx, name, spec, params) : false;
    if (SANDBOX_ONLY.has(name) && !sandbox) {
      throw new HttpError(
        403,
        "sandbox_only",
        "an item is answered as the person from here in the Sandbox only; a client's own approval is their click, or yours in the back office",
      );
    }
    if (needsConfirm(name, spec) && !sandbox) {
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
    return dataResult(
      "ops_call",
      `${spec.method} ${spec.path}: done.`,
      clip(name === "opsInbox" ? await withFingerprints(out) : fileAsText(out), 60_000),
    );
  },
};

/**
 * A route that answers a file (`{ filename, contentType, bytes }`) as something a reader can
 * read: JSON parsed, any other text as text. Staging, 2026-12-02: opsRunExport came back as a
 * map of byte numbers. Any other answer is returned as it is.
 */
export function fileAsText(out: unknown): unknown {
  if (typeof out !== "object" || out === null) return out;
  const f = out as { filename?: unknown; contentType?: unknown; bytes?: unknown };
  if (!(f.bytes instanceof Uint8Array) || typeof f.contentType !== "string") return out;
  const text = new TextDecoder().decode(f.bytes);
  if (f.contentType.startsWith("application/json")) {
    try {
      return { filename: f.filename, contentType: f.contentType, content: JSON.parse(text) };
    } catch {
      // Not JSON after all: shown as text below.
    }
  }
  return { filename: f.filename, contentType: f.contentType, text };
}

/**
 * opsInbox's items, each with the fingerprint opsResolveInbox takes for it (`mcpFingerprint`), so
 * an item answered from here never needs its whole payload recomputed (staging, 2026-12-01).
 */
async function withFingerprints(out: unknown): Promise<unknown> {
  const items = (out as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return out;
  return {
    ...(out as object),
    items: await Promise.all(
      items.map(async (i: { id: string; title: string }) => ({
        ...i,
        fingerprint: await mcpFingerprint(i),
      })),
    ),
  };
}

export const ROUTE_TOOLS: readonly Tool<OpsToolCtx>[] = [opsRoutes, opsCall];
