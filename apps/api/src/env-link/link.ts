// The production link (docs/environment-link-plan.md): staging sends agents up and pulls them
// down by calling production directly, so the send-up file never leaves Cloudflare.
//
// Production's half: `EnvLink` (./entrypoint.ts), a WorkerEntrypoint reachable only through a
// service binding, hands each call to `callEnvLink`, which sends this Worker a request made here
// and kept in a WeakMap keyed by the Request object itself (as ../build/draft-job.ts does), so no
// request from outside reaches `ENV_LINK_PATH`. Before any work: the shared key, compared in
// constant time (no key set: every call refused); this Worker is production; the operator, found
// by email among production's operators, with a session built from their account as it is now.
// Then the back office's own routes run as that operator (`invokeRoute`, via "link"): the import,
// the export and the client list keep every check and audit row they have.
//
// Staging's half: `productionLink` (the PRODUCTION binding and the key, or 409 `link_off`) and
// `overLink` (a link answer back into the route's answer or its HttpError).
//
// DECISION: the link carries client agents only. A template is refused both ways, and an import
// names its client. File send-up can still carry a template if one is ever needed.

import { buildSession, type Session, timingSafeEqual } from "@countersign/auth";
import { isUuid, LINK_FRESH_SEC, routes } from "@countersign/core";
import { agent, withOperator } from "@countersign/db";
import { eq } from "drizzle-orm";
import type { Context, Hono } from "hono";
import { auditAlone } from "../audit";
import { authDirectory } from "../auth";
import type { Bindings } from "../env";
import { environmentOf } from "../environment";
import {
  type AppDeps,
  type AppEnv,
  HttpError,
  invokeRoute,
  requestState,
  scopeOf,
  toHttpError,
} from "../http";
import { reportHandled } from "../observability/report";
import type {
  EnvLinkAnswer,
  EnvLinkCaller,
  EnvLinkExportArgs,
  EnvLinkImportArgs,
  EnvLinkService,
} from "./types";

/** The path a link call's request takes; outside /api, so no browser's request reaches it. */
export const ENV_LINK_PATH = "/internal/env-link";

export type EnvLinkMethod = "clients" | "import" | "export";

interface LinkCall {
  method: EnvLinkMethod;
  args: unknown;
}

const calls = new WeakMap<Request, LinkCall>();

/** The request a link call sends this Worker; only a request made here carries a call. */
function envLinkRequest(call: LinkCall): Request {
  const request = new Request(`https://env-link.internal${ENV_LINK_PATH}`, { method: "POST" });
  calls.set(request, call);
  return request;
}

/** What `callEnvLink` needs of the app: its fetch handler. */
interface Fetches {
  fetch(request: Request, env: Bindings, ctx?: ExecutionContext): Response | Promise<Response>;
}

/** One link call, answered by this Worker as production (the entrypoint's methods, and tests). */
export async function callEnvLink(
  app: Fetches,
  env: Bindings,
  ctx: ExecutionContext | undefined,
  method: EnvLinkMethod,
  args: unknown,
): Promise<EnvLinkAnswer<never>> {
  const res = await app.fetch(envLinkRequest({ method, args }), env, ctx);
  return (await res.json()) as EnvLinkAnswer<never>;
}

const refusal = (
  status: number,
  code: string,
  message: string,
  details?: unknown,
): EnvLinkAnswer<never> => ({
  ok: false,
  status,
  code,
  message,
  ...(details === undefined ? {} : { details }),
});

export function envLinkRoutes(app: Hono<AppEnv>, deps: AppDeps): void {
  app.use(ENV_LINK_PATH, requestState(deps));
  app.post(ENV_LINK_PATH, async (c) => {
    const call = calls.get(c.req.raw);
    if (!call) return c.json({ error: { code: "not_found", message: "not found" } }, 404);
    return c.json(await answer(app, c, call));
  });
}

async function answer(
  app: Hono<AppEnv>,
  c: Context<AppEnv>,
  call: LinkCall,
): Promise<EnvLinkAnswer<unknown>> {
  const services = c.get("req").services();
  const env = services.env;
  const args = (call.args ?? {}) as Partial<EnvLinkCaller> & Record<string, unknown>;
  const action = `link.${call.method}`;
  // A refusal before the operator is known: audited alone, with no actor.
  const refuse = async (status: number, code: string, message: string) => {
    await auditAlone(services.db, null, {
      tenantId: null,
      actorKind: "anonymous",
      action,
      outcome: "refused",
      httpStatus: status,
      target: { link: call.method, code },
    });
    return refusal(status, code, message);
  };

  // 1. The key, before anything else is read. No key here: the link is off.
  const expected = env.ENV_LINK_KEY?.trim() ?? "";
  if (expected === "") return refuse(503, "link_off", "The production link isn't set up.");
  if (typeof args.key !== "string" || !timingSafeEqual(args.key, expected)) {
    return refuse(403, "bad_key", "The production link's key doesn't match.");
  }
  // 2. Only production answers.
  let where: string | null;
  try {
    where = environmentOf(env);
  } catch {
    where = null;
  }
  if (where !== "production") {
    return refuse(403, "not_production", "Only production answers the production link.");
  }
  // 3. The operator, by email among production's operators, as their account is now.
  const email = typeof args.operatorEmail === "string" ? args.operatorEmail.trim() : "";
  const directory = authDirectory(services.db);
  const user = email ? await directory.userByEmail(email) : null;
  const built = user
    ? buildSession(
        { id: user.id, email: user.email, name: user.name },
        await directory.memberships(user.id),
        "workos",
        null,
      )
    : null;
  if (!built?.ok || !built.session.isOperator) {
    await auditAlone(services.db, null, {
      tenantId: null,
      actorKind: "anonymous",
      actorEmail: email.slice(0, 200) || null,
      action,
      outcome: "refused",
      httpStatus: 403,
      target: { link: call.method, code: "not_an_operator" },
    });
    return refusal(
      403,
      "not_an_operator",
      `${email || "That person"} isn't an operator on production.`,
    );
  }
  const session = built.session;
  const scope = scopeOf(session, routes.opsClients.roles, "ops");
  const served: readonly string[] = scope.ok ? scope.tenantIds : [];
  // A refusal once the operator is known: audited with them as the actor.
  const refuseAs = async (status: number, code: string, message: string, tenantId?: string) => {
    await auditAlone(services.db, null, {
      tenantId: tenantId && served.includes(tenantId) ? tenantId : null,
      actorKind: "user",
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      actorRole: "operator",
      action,
      outcome: "refused",
      httpStatus: status,
      target: { link: call.method, code },
    });
    return refusal(status, code, message);
  };

  try {
    switch (call.method) {
      case "clients": {
        const out = await invokeRoute(
          app,
          c,
          session,
          routes.opsClients,
          { query: { view: "names" } },
          "link",
        );
        return {
          ok: true,
          value: { clients: out.clients.map((x) => ({ id: x.id, name: x.name })) },
        };
      }
      case "import": {
        const a = args as Partial<EnvLinkImportArgs>;
        if (typeof a.clientId !== "string" || !isUuid(a.clientId)) {
          return refuseAs(
            422,
            "client_required",
            "Say which production client the agents go to: templates don't go over the link.",
          );
        }
        if (!served.includes(a.clientId)) {
          return refuseAs(403, "not_served", "You don't serve that client on production.");
        }
        const agents = (a.file as { agents?: unknown } | null)?.agents;
        if (
          Array.isArray(agents) &&
          agents.some((x) => (x as { kind?: unknown } | null)?.kind !== "client")
        ) {
          return refuseAs(
            422,
            "template_refused",
            "Templates don't go over the link: send a client agent, or send the file.",
            a.clientId,
          );
        }
        const out = await invokeRoute(
          app,
          c,
          session,
          routes.opsAgentImport,
          {
            body: {
              file: a.file,
              clientId: a.clientId,
              ...(a.resolutions ? { resolutions: a.resolutions } : {}),
            },
          },
          "link",
        );
        return { ok: true, value: out };
      }
      case "export": {
        const a = args as Partial<EnvLinkExportArgs>;
        if (typeof a.agentId !== "string" || !isUuid(a.agentId)) {
          return refuseAs(422, "agent_required", "Say which production agent to pull.");
        }
        const agentId = a.agentId;
        const [row] = await withOperator(services.db, served, (tx) =>
          tx.select({ tenantId: agent.tenantId }).from(agent).where(eq(agent.id, agentId)),
        );
        if (!row || (row.tenantId !== null && !served.includes(row.tenantId))) {
          return refuseAs(404, "not_found", "No agent of a client you serve has that id here.");
        }
        if (row.tenantId === null) {
          return refuseAs(
            422,
            "template_refused",
            "That's a template: a pull takes a client's agents.",
          );
        }
        // DECISION: the export route as it is, answering the whole file (`inline`). It still
        // stores the file under the client's prefix, as every export does (retention deletes it).
        const out = await invokeRoute(
          app,
          c,
          session,
          routes.opsAgentExport,
          { params: { id: agentId }, query: { inline: "1" } },
          "link",
        );
        return { ok: true, value: out };
      }
    }
  } catch (error) {
    // invokeRoute has audited the refusal or failure with the operator as the actor.
    const e = toHttpError(error);
    if (e.status >= 500) reportHandled("a production link call failed", error, { kind: "link" });
    return refusal(e.status, e.code, e.message, e.details);
  }
}

// ── Staging's half ──────────────────────────────────────────────────────────────────────────────

/** The refusal of a link call whose sign-in is too old (see `productionLink`). */
export const LINK_SIGN_IN_AGAIN = "sign_in_again";

/**
 * The production link here, or 409 `link_off`: on production itself, and wherever the PRODUCTION
 * binding or ENV_LINK_KEY is missing (local development has no link: it uses files).
 *
 * Owner, 2026-12-06: staging's sign-ins last up to 7 days, so a call that reaches production
 * also needs the session to have proved who it is in the last LINK_FRESH_SEC (12 hours): its
 * sign-in or second step in a browser, or its Claude approval (`provedAt`). Otherwise 403
 * `sign_in_again`. A session with no proof time (the dev sign-in, the tests, a Claude
 * connection where the second step is off) is not held to it, as `provedRecently` does.
 */
export function productionLink(
  env: Bindings,
  session: Pick<Session, "provedAt">,
  now: Date = new Date(),
): { link: EnvLinkService; key: string } {
  if (environmentOf(env) === "production") {
    throw new HttpError(409, "link_off", "This is production: agents are sent here from staging.", {
      where: "production",
    });
  }
  if (
    session.provedAt !== undefined &&
    Math.floor(now.getTime() / 1000) - session.provedAt > LINK_FRESH_SEC
  ) {
    throw new HttpError(
      403,
      LINK_SIGN_IN_AGAIN,
      `Reaching production needs a sign-in from the last ${LINK_FRESH_SEC / 3600} hours. Sign out and in again, then try again.`,
    );
  }
  const key = env.ENV_LINK_KEY?.trim() ?? "";
  if (!env.PRODUCTION || key === "") {
    throw new HttpError(409, "link_off", "The production link isn't set up.");
  }
  return { link: env.PRODUCTION, key };
}

/** Production's refusals of the link itself: a set-up problem here, not the operator's. */
const LINK_REFUSALS = new Set(["link_off", "bad_key", "not_production"]);

const STATUSES: ReadonlySet<number> = new Set([
  400, 401, 403, 404, 409, 413, 415, 422, 423, 429, 500, 501, 502, 503,
]);

/** A link call's answer: the value, or production's refusal as this route's HttpError. */
export async function overLink<T>(call: () => Promise<EnvLinkAnswer<T>>): Promise<T> {
  let answered: EnvLinkAnswer<T>;
  try {
    answered = await call();
  } catch (error) {
    reportHandled("the production link didn't answer", error, { kind: "link" });
    throw new HttpError(
      502,
      "link_failed",
      "We couldn't reach production. Try again, or use the file.",
    );
  }
  if (answered.ok) return answered.value;
  if (LINK_REFUSALS.has(answered.code)) {
    throw new HttpError(409, "link_off", `The production link isn't set up: ${answered.message}`);
  }
  const status = STATUSES.has(answered.status) ? (answered.status as HttpError["status"]) : 502;
  throw new HttpError(status, answered.code, answered.message, answered.details);
}
