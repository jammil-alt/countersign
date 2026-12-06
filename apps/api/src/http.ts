// The request plumbing every route goes through (docs/plan.md §1.2 "Role checks"): one database
// client per request, the session from packages/auth, the route's roles from the contract, the
// client scope (`app.tenant_ids`, `app.operator`) set on the transaction the handler runs in, Zod
// on the way in and on the way out, and work that must wait for the commit. A session route reads
// its user and memberships in that same transaction (withSession, docs/plan.md §1.90).

import { AgentsError } from "@countersign/agents";
import {
  type AuthRefusal,
  accountFresh,
  type CarriedAccount,
  epochSec,
  refuse,
  requireRole,
  type Session,
  secondFactorGate,
  sessionFromAccount,
  tenantScope,
  type WorkOSClient,
} from "@countersign/auth";
import type { CodeVerifier } from "@countersign/connectors";
import {
  createStripeClient,
  type FetchLike,
  globalFetch,
  type ObjectStore,
  R2ObjectStore,
  type StripeClient,
} from "@countersign/connectors";
import {
  assignedUserMayUse,
  ComplianceRefusal,
  type Role,
  type RouteSpec,
  routeFamily,
} from "@countersign/core";
import {
  closeDb,
  createDb,
  type Db,
  isClientLocked,
  LockError,
  membership,
  ScopeError,
  type Tx,
  withInvestigation,
  withOperator,
  withSession,
  withTenant,
  withTenants,
} from "@countersign/db";
import type { LlmTransport, Transcriber } from "@countersign/llm";
import { captureException } from "@sentry/cloudflare";
import { and, eq } from "drizzle-orm";
import type { Context, Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { type AuditEntry, auditAction, auditAlone, auditInTx, auditTarget } from "./audit";
import { type AdapterChoice, accountInTx, authDirectory, chooseAdapter } from "./auth";
import { readTextLimited } from "./body";
import type { BrowserDeps } from "./browser/services";
import type { Bindings } from "./env";
import type { ExportJobs } from "./exports/instances";
import { flowLockedAway, flowLockedRoute, flowLockOn } from "./flow-lock";
import { noteLockedClients } from "./lockdown/inbound";
import { isSecurityOfficer, provedRecently } from "./lockdown/officer";
import type { McpDeps } from "./mcp/routes";
import { PHONE_ENDED_MESSAGE, phoneEndedForPerson } from "./mobile/phone-session";
import { reportHandled } from "./observability/report";
import { type Platform, platformFor } from "./platform";
import type { QboSyncInstances } from "./qbo/instances";
import { isJsonContentType, originExempt } from "./request-origin";
import { workerTransport } from "./runs/execute";
import { type RunInstances, workflowInstances } from "./runs/instances";
import { secondFactorPolicy, secondFactorSetupOf } from "./second-factor";
import { SOP_CHANGE_ROUTES } from "./sop/change-routes";
import { recordSopRevisionQuietly } from "./sop/revisions";
// v0.12 W2-C
import type { TestSuiteJobs } from "./testbench/instances";

// ── Dependencies and per-request state ───────────────────────────────────────────────────────────

/** What the app is built from; tests replace any of them. */
export interface AppDeps {
  platform(env: Bindings): Platform;
  /** A database client for one request (or one job), and how to close it. */
  openDb(env: Bindings): { db: Db; close(): Promise<void> };
  instances(env: Bindings): RunInstances;
  /** The Builder's model transport; default the Worker's live one (tests pass a FakeModel). */
  llm?(env: Bindings): LlmTransport;
  /** Object storage for originals: the R2 binding; memory in tests. */
  objects(env: Bindings): ObjectStore;
  // Wave 4 (docs/plan.md §1.86 "Scripts (wave 4)")
  /**
   * A fresh browser for a script's recording or test; default Browser Run over the `BROWSER`
   * binding (tests pass a fake browser). Undefined: no browser here.
   */
  browserOpener?(env: Bindings): BrowserDeps["open"];
  /**
   * The model transport that reads uploaded and forwarded documents in the background; null when
   * no model key is configured (documents then wait for an agent's `docs.extract`).
   */
  extractionTransport(env: Bindings): LlmTransport | null;
  // P-7
  /**
   * The model transport that translates messages outside a run (docs/plan.md §1.69); left out, the
   * extraction transport. Tests pass a FakeModel.
   */
  translationTransport?(env: Bindings): LlmTransport | null;
  /** The WorkOS API client for the WorkOS sign-in; default over `fetch` (tests pass a fake). */
  workos?(env: Bindings): WorkOSClient;
  /** Outbound HTTP for provisioning calls (Twilio numbers); tests pass a fake. */
  fetch?(env: Bindings): FetchLike;
  /** Mezonas' Stripe (billing); null when STRIPE_SECRET_KEY is not set. Tests pass a fake. */
  stripe?(env: Bindings): StripeClient | null;
  /** QuickBooks syncs (QboSyncWorkflow); default the QBO_SYNC binding. Tests pass memory. */
  qboSync?(env: Bindings): QboSyncInstances | null;
  /** Client data exports (ExportWorkflow); default the EXPORT_WORKFLOW binding. Tests pass memory. */
  exports?(env: Bindings): ExportJobs | null;
  // v0.12 W2-C
  /** Test suites (TestSuiteWorkflow); default the TEST_SUITE_WORKFLOW binding. Tests pass their own. */
  testSuites?(env: Bindings): TestSuiteJobs | null;
  /** The MCP server's authorization server, audit, rate limit and clock; tests pass fakes. */
  mcp?: McpDeps;
  /** §1.100: the code service for sign-in codes; default Twilio Verify. Tests pass one in memory. */
  codeVerifier?(env: Bindings): CodeVerifier;
  /**
   * §1.109: voice typing's speech-to-text; default OpenAI's on OPENAI_API_KEY, null without it.
   * Tests pass a fake.
   */
  transcriber?(env: Bindings): Transcriber | null;
}

/** The Stripe client for billing, or null where billing is off (no key). */
export function stripeFor(deps: AppDeps, env: Bindings): StripeClient | null {
  if (deps.stripe) return deps.stripe(env);
  const key = env.STRIPE_SECRET_KEY?.trim();
  return key ? createStripeClient({ secretKey: key, fetch: globalFetch() }) : null;
}

export const defaultDeps: AppDeps = {
  platform: (env) => platformFor(env),
  openDb(env) {
    // Hyperdrive pools the connections; one per request is all a handler needs.
    const db = createDb(env.HYPERDRIVE.connectionString, { max: 1 });
    return { db, close: () => closeDb(db) };
  },
  instances: (env) => workflowInstances(env.RUN_WORKFLOW),
  objects: (env) => new R2ObjectStore(env.ARTIFACTS),
  extractionTransport: (env) => (env.ANTHROPIC_API_KEY?.trim() ? workerTransport(env) : null),
};

export interface Services {
  env: Bindings;
  db: Db;
  platform: Platform;
  instances: RunInstances;
  deps: AppDeps;
  auth(): AdapterChoice;
}

interface RequestState {
  services(): Services;
  /** Work to do after the response: dispatching events, then closing the client. */
  deferred: (() => Promise<unknown>)[];
}

export type AppEnv = { Bindings: Bindings; Variables: { req: RequestState } };
export type AppContext = Context<AppEnv>;

/** Hands work to the runtime after the response; without an execution context, runs it now. */
export function waitUntil(c: Context, promise: Promise<unknown>): void {
  const logged = promise.catch((error: unknown) =>
    reportHandled("deferred work failed", error, { kind: "deferred" }),
  );
  try {
    c.executionCtx.waitUntil(logged);
  } catch {
    // No execution context (a plain app.request in tests): the promise runs on its own.
  }
}

/** Mounted on /api/*: opens the database lazily, and closes it after any deferred work. */
export function requestState(deps: AppDeps) {
  return createMiddleware<AppEnv>(async (c, next) => {
    let services: Services | undefined;
    let close: (() => Promise<void>) | undefined;
    const state: RequestState = {
      deferred: [],
      services() {
        if (!services) {
          const env = c.env;
          const opened = deps.openDb(env);
          close = opened.close;
          let auth: AdapterChoice | undefined;
          let platform: Platform | undefined;
          services = {
            env,
            db: opened.db,
            // DECISION: built on first use, not for every request (docs/plan.md §1.82): the tool
            // registry and skill catalog take tens of ms to build in a fresh isolate, and most
            // requests (lists, counts, the command center) never read them.
            get platform() {
              platform ??= deps.platform(env);
              return platform;
            },
            instances: deps.instances(env),
            deps,
            auth: () => {
              auth ??= chooseAdapter(
                env,
                opened.db,
                deps.workos?.(env),
                secondFactorPolicy(
                  secondFactorSetupOf(env, {
                    ...(deps.codeVerifier ? { verifier: deps.codeVerifier } : {}),
                  }),
                  opened.db,
                ),
              );
              return auth;
            },
          };
        }
        return services;
      },
    };
    c.set("req", state);
    try {
      await next();
    } finally {
      if (state.deferred.length > 0 || close) {
        const tasks = state.deferred.splice(0);
        const done = close;
        waitUntil(
          c,
          (async () => {
            for (const task of tasks) {
              await task().catch((error: unknown) =>
                reportHandled("deferred task failed", error, { kind: "deferred" }),
              );
            }
            await done?.();
          })(),
        );
      }
    }
  });
}

// ── Errors ───────────────────────────────────────────────────────────────────────────────────────

export class HttpError extends Error {
  constructor(
    readonly status:
      | 400
      | 401
      | 403
      | 404
      | 409
      | 413
      | 415
      | 422
      | 423
      | 429
      | 500
      | 501
      | 502
      | 503,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new HttpError(404, "not_found", `${what} not found`);

/** Lockdown (§1.243): what every request for a locked client is answered. */
export const CLIENT_LOCKED_MESSAGE =
  "This account is locked while we look into a security concern. We'll be in touch.";
export const clientLocked = () => new HttpError(423, "client_locked", CLIENT_LOCKED_MESSAGE);

const AGENTS_STATUS: Record<AgentsError["code"], HttpError["status"]> = {
  not_found: 404,
  invalid_bundle: 422,
  invalid_definition: 422,
  no_op: 409,
  stale_parent: 409,
  not_a_template: 422,
  not_a_client_agent: 422,
  not_linked: 409,
  no_live_version: 409,
  no_update: 409,
  merge_conflicts: 409,
  activation_refused: 409,
  invalid_state: 409,
  unknown_skill: 422,
  unknown_tool: 422,
  not_assignee: 403,
  test_run: 409,
  invalid_grant: 422,
  run_ended: 409,
};

/** A lock or unlock refused before anything changed (§1.243). */
const LOCK_ERROR_STATUS: Record<LockError["code"], HttpError["status"]> = {
  invalid_input: 422,
  no_such_client: 404,
  not_in_scope: 403,
  everything_locked: 409,
};

/** Postgres errors that mean the request, not the server, is at fault. */
function pgStatus(error: unknown): HttpError | null {
  const code = (error as { code?: unknown } | null)?.code;
  const cause = (error as { cause?: { code?: unknown } } | null)?.cause?.code;
  switch (code ?? cause) {
    case "42501": // insufficient_privilege: row-level security refused the row.
      return new HttpError(403, "forbidden", "that is outside this session's clients");
    case "23505":
      return new HttpError(409, "conflict", "that already exists");
    case "23503":
      return new HttpError(422, "invalid_reference", "that refers to something that is not there");
    // BUILDER_QA INPUT-1: text the schemas let through and Postgres can't store (a NUL, half of a
    // character in jsonb, text that isn't valid in its type). The schemas refuse it first; this is
    // the backstop, so it is the request's fault, not a 500.
    case "22021": // character_not_in_repertoire
    case "22P05": // untranslatable_character
    case "22P02": // invalid_text_representation
      return new HttpError(
        400,
        "invalid_text",
        "a value can't be stored as it is: a NUL, half of a character, or text in the wrong form",
      );
    default:
      return null;
  }
}

export function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  if (error instanceof AgentsError) {
    return new HttpError(
      AGENTS_STATUS[error.code] ?? 400,
      error.code,
      error.message,
      error.details,
    );
  }
  // Lockdown (§1.243): the client, or everything, is locked. Not a fault, so never a 500.
  if (isClientLocked(error)) return clientLocked();
  if (error instanceof LockError) {
    const status = LOCK_ERROR_STATUS[error.code];
    return new HttpError(status, error.code, error.message);
  }
  if (error instanceof ScopeError) return new HttpError(403, "forbidden", error.message);
  // HIPAA mode (§1.35): a call that would send a client's data to a vendor without a BAA.
  if (error instanceof ComplianceRefusal) return new HttpError(409, "hipaa", error.message);
  if (error instanceof z.ZodError) {
    return new HttpError(400, "invalid_request", z.prettifyError(error), error.issues);
  }
  return pgStatus(error) ?? new HttpError(500, "internal", "something went wrong");
}

/**
 * A handler answered with something its route's contract does not allow: a bug on our side. The
 * caller gets the plain 500; Sentry gets the validation error (paths and expectations, not values)
 * once, grouped by route, rather than the generic 500 errorResponse would send.
 */
function contractBroken(c: Context, spec: RouteSpec, error: z.ZodError) {
  reportHandled(`response of ${spec.method} ${spec.path} does not match its contract`, error, {
    kind: "contract",
    route: `${spec.method} ${spec.path}`,
  });
  return c.json({ error: { code: "internal", message: "something went wrong" } }, 500);
}

export function errorResponse(c: Context, error: unknown, setCookies: readonly string[] = []) {
  const e = toHttpError(error);
  // §1.243: which client a lockdown refusal named, for the inbound routes to count.
  if (e.status === 423) noteLockedClients(c, error);
  if (e.status === 500) {
    console.error(error);
    // A no-op where Sentry is off (no SENTRY_DSN, the tests): src/observability/sentry.ts.
    captureException(error, { tags: { route: c.req.routePath, method: c.req.method } });
  }
  for (const cookie of setCookies) c.header("Set-Cookie", cookie, { append: true });
  return c.json(
    { error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) } },
    e.status,
  );
}

function refusalResponse(c: Context, refusal: AuthRefusal) {
  for (const cookie of refusal.setCookies) c.header("Set-Cookie", cookie, { append: true });
  return c.json({ error: { code: refusal.code, message: refusal.message } }, refusal.status);
}

// ── Mounting contract routes ─────────────────────────────────────────────────────────────────────

/** A route spec's optional schema, parsed (`undefined` when the route declares none). */
type Parsed<T> = [Exclude<T, undefined>] extends [never]
  ? undefined
  : Exclude<T, undefined> extends z.ZodType
    ? z.output<Exclude<T, undefined>>
    : undefined;

export interface PublicCtx<R extends RouteSpec> {
  c: AppContext;
  body: Parsed<R["body"]>;
  query: Parsed<R["query"]>;
  services: Services;
}

export interface HandlerCtx<R extends RouteSpec> extends PublicCtx<R> {
  params: Parsed<R["params"]>;
  /** The transaction the handler runs in, scoped to `tenantIds` (and templates for operators). */
  tx: Tx;
  session: Session;
  role: Role;
  /** The clients this request may touch: one for the portal, those served for the back office. */
  tenantIds: readonly string[];
  operator: boolean;
  /**
   * docs/plan.md §1.122: the client agents a portal client user is limited to; null for every
   * agent (always null for client admins and operators). Routes that name an agent, a run or an
   * item check it (`apps/api/src/assigned.ts`).
   */
  agents: readonly string[] | null;
  /** Runs after the transaction commits, before the response (e.g. resuming a waiting run). */
  afterCommit(task: () => Promise<unknown>): void;
  /** Runs after the response (e.g. dispatching emitted events). */
  defer(task: () => Promise<unknown>): void;
  /**
   * This request changed the signed-in person's own memberships (a client they now serve): the
   * response drops the account their cookie carries, so the next request reads it (§1.93).
   */
  accountChanged(): void;
}

type Result<R extends RouteSpec> = z.input<R["response"]>;

/**
 * The most a route with no session takes as its JSON body. DECISION (audit 6.5): 1 MiB. It holds
 * a form of 40 long answers at their 20,000-character cap (about 800 KB) and is far past the
 * sign-in steps' and texting sign-up's few fields. It does not hold the form schema's ceiling: 40
 * table questions of 50 rows by 8 long-text cells allow 320 million characters, which no limit
 * should take; a form that large gets 413 when its draft is saved or it is sent.
 */
export const PUBLIC_BODY_MAX_BYTES = 1024 * 1024;

async function parseInput<R extends RouteSpec>(
  c: AppContext,
  spec: R,
  /** Read the body bounded, refusing a longer one with 413 (routes with no session). */
  maxBytes?: number,
) {
  const params = spec.params ? spec.params.parse(c.req.param()) : undefined;
  const query = spec.query ? spec.query.parse(c.req.query()) : undefined;
  let body: unknown;
  if (spec.body) {
    // DECISION: a JSON body must say so on every route the origin check covers
    // (./request-origin.ts): a browser sends text, form and multipart bodies to another origin
    // without asking first, never JSON. Exempt paths (providers' webhooks) keep what they send.
    if (!originExempt(c.req.path) && !isJsonContentType(c.req.header("content-type"))) {
      throw new HttpError(415, "invalid_request", "the body must be JSON (application/json)");
    }
    let raw: unknown;
    const text = maxBytes === undefined ? undefined : await readTextLimited(c.req.raw, maxBytes);
    if (text === null) throw new HttpError(413, "too_large", "the body is too large");
    try {
      raw = text === undefined ? await c.req.json() : JSON.parse(text);
    } catch {
      throw new HttpError(400, "invalid_request", "the body must be JSON");
    }
    body = spec.body.parse(raw);
  }
  return { params, query, body } as {
    params: Parsed<R["params"]>;
    query: Parsed<R["query"]>;
    body: Parsed<R["body"]>;
  };
}

function respond<R extends RouteSpec>(c: AppContext, spec: R, result: unknown) {
  const out = spec.response.safeParse(result);
  if (!out.success) {
    return contractBroken(c, spec, out.error);
  }
  return c.json(out.data as object);
}

/** A route anyone may call (health, sign-in). */
export function mountPublic<R extends RouteSpec>(
  app: Hono<AppEnv>,
  spec: R,
  handler: (ctx: PublicCtx<R>) => Promise<Result<R>> | Result<R>,
): void {
  app.on(spec.method, spec.path, async (c) => {
    try {
      const { query, body } = await parseInput(c, spec, PUBLIC_BODY_MAX_BYTES);
      const services = c.get("req").services();
      return respond(c, spec, await handler({ c, body, query, services }));
    } catch (error) {
      return errorResponse(c, error);
    }
  });
}

/**
 * The client a request asks to act in: `?client=` (the back office's switcher, and the filter of
 * the cross-client lists) or the `x-countersign-client` header.
 */
// DECISION: the active client travels with each request (query or header), never in the cookie,
// as packages/auth decided; a portal user with one client needs neither.
export function requestedClient(c: AppContext): string | null {
  return c.req.query("client") ?? c.req.header("x-countersign-client") ?? null;
}

/** What a request may touch once its session, roles and client scope have been checked. */
export interface Scope {
  readonly role: Role;
  /** The clients this request may touch: one for the portal, those served for the back office. */
  readonly tenantIds: readonly string[];
  readonly operator: boolean;
}

/**
 * The route's roles and the client scope for a session (invariant 1): the back office gets the
 * clients the operator serves, the portal exactly one client. Shared by `mount` and the MCP server.
 */
export function scopeOf(
  session: Session,
  roles: readonly Role[],
  family: "ops" | "portal",
): ({ readonly ok: true } & Scope) | AuthRefusal {
  const role = requireRole(session, roles);
  if (!role.ok) return role;
  const scope = tenantScope(session, family);
  if (!scope.ok) return scope;
  return { ok: true, role: role.role, tenantIds: scope.tenantIds, operator: scope.operator };
}

/** The scoped part of a handler's context, inside its transaction. */
export type Scoped = Scope & Pick<HandlerCtx<RouteSpec>, "tx" | "afterCommit" | "defer">;

/** A portal request acts for exactly one client (invariant 1); the back office for those served. */
function checkScope(scope: Scope): void {
  if (!scope.operator && (scope.tenantIds.length !== 1 || !scope.tenantIds[0])) {
    throw new HttpError(403, "forbidden", "a portal request acts for exactly one client");
  }
}

/** The scoped part of a handler's context for `tx`; after-commit tasks are collected in `after`. */
function scopedFor(c: AppContext, scope: Scope, tx: Tx, after: (() => Promise<unknown>)[]): Scoped {
  return {
    role: scope.role,
    tenantIds: scope.tenantIds,
    operator: scope.operator,
    tx,
    afterCommit: (task) => after.push(task),
    defer: (task) => c.get("req").deferred.push(task),
  };
}

/** Runs the after-commit tasks in order, once the transaction has committed. */
async function runAfterCommit(after: (() => Promise<unknown>)[]): Promise<void> {
  for (const task of after) {
    await task().catch((error: unknown) =>
      reportHandled("after-commit task failed", error, { kind: "after_commit" }),
    );
  }
}

/**
 * Runs `work` in one transaction scoped to `scope` (withOperator for the back office, withTenant
 * for the portal: exactly one client), then the after-commit tasks.
 */
export async function inScope<T>(
  c: AppContext,
  scope: Scope,
  work: (scoped: Scoped) => Promise<T>,
  options: MountOptions = {},
): Promise<T> {
  checkScope(scope);
  const ids = scope.tenantIds;
  const services = c.get("req").services();
  const after: (() => Promise<unknown>)[] = [];
  const run = (tx: Tx) => work(scopedFor(c, scope, tx, after));
  // §1.243: a route that must answer while its client is locked opens the portal's one client as
  // a sweep does: left out of the scope (its rows unseen) but named, so unlockClient may admit it.
  const output = await (scope.operator
    ? withOperator(services.db, ids, run)
    : options.whileLocked
      ? withTenants(services.db, ids, run)
      : withTenant(services.db, ids[0] as string, run));
  await runAfterCommit(after);
  return output;
}

// biome-ignore lint/suspicious/noExplicitAny: one registry holds the handlers of every route spec.
type AnyHandler = (ctx: HandlerCtx<any>) => Promise<unknown>;
/** Each app's mounted handlers by route spec, so the MCP server runs the same code as /api. */
const mounted = new WeakMap<object, Map<RouteSpec, AnyHandler>>();
// biome-ignore lint/suspicious/noExplicitAny: one registry holds the handlers of every route spec.
type AnyLongHandler = (ctx: LongHandlerCtx<any>) => Promise<unknown>;
/** The slow routes' handlers (`mountLong`), apart: invokeRoute runs them with no transaction. */
const mountedLong = new WeakMap<object, Map<RouteSpec, AnyLongHandler>>();

/**
 * A session route: sign-in, the route's roles, the client scope, then the handler inside
 * withOperator (back office) or withTenant (portal).
 */
export function mount<R extends RouteSpec>(
  app: Hono<AppEnv>,
  spec: R,
  handler: (ctx: HandlerCtx<R>) => Promise<Result<R>>,
): void {
  mountWith(app, spec, handler, respond);
}

/**
 * What a slow route's handler gets (`mountLong`): the request's scope without a transaction, and
 * `inTx` to open short ones in that scope (withOperator or withTenant, as `mount`'s), each
 * committed before the next starts.
 */
export interface LongHandlerCtx<R extends RouteSpec>
  extends Omit<HandlerCtx<R>, "tx" | "afterCommit"> {
  /** One short transaction in the request's scope; its after-commit tasks run once it commits. */
  inTx<T>(work: (scoped: Scoped) => Promise<T>): Promise<T>;
}

/**
 * A session route whose handler waits on something slow between its reads and writes (a browser,
 * a client's tool through the external-action path): the same sign-in, roles, client scope and
 * input checks as `mount`, but no transaction held across the handler. A Worker's database has one
 * pooled connection (`openDb`), so a handler that opens transactions of its own (the vault, the
 * browser's services, the runtime) must never run inside the request's: it would wait on itself.
 * The handler reads and writes in short `inTx` transactions; the ok audit row is written alone once
 * it returns (auditAlone), and a refusal or failure is audited as `mount` audits it. Reachable
 * through `invokeRoute` the same way: short `inTx` transactions and the ok row alone.
 */
// DECISION: a variant of `mount`, not routes with session code of their own: sign-in, roles, scope
// and the audit row stay in one place (invariant 14). The ok row is written after the handler's
// last transaction, so a write that committed beside an audit row that didn't is possible;
// auditAlone reports that miss, as it does for refusals.
export function mountLong<R extends RouteSpec>(
  app: Hono<AppEnv>,
  spec: R,
  handler: (ctx: LongHandlerCtx<R>) => Promise<Result<R>>,
  options: MountOptions = {},
): void {
  mountWith(app, spec, handler, respond, "long", options);
}

/** How a route's scope is opened. */
export interface MountOptions {
  /**
   * Lockdown (§1.243): the portal route answers while its client is locked (the locked page's
   * state, the client's own unlock). Its scope leaves a locked client's rows out until the handler
   * unlocks it. Only for `mountLong`, so the sign-in half never opens the client's scope.
   */
  readonly whileLocked?: boolean;
}

/** A slow route's `inTx` for code that takes only the transaction. */
export function txOnly(
  inTx: LongHandlerCtx<RouteSpec>["inTx"],
): <T>(work: (tx: Tx) => Promise<T>) => Promise<T> {
  return (work) => inTx((scoped) => work(scoped.tx));
}

/** What a file route's handler hands back: the bytes, their type and the name to save them as. */
export interface FileResult {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}

/**
 * A session route that answers with a file (an export's CSV or ZIP) instead of JSON: the same
 * sign-in, roles, client scope, transaction and audit row as `mount`. The route's response schema
 * checks what the handler hands back (core's `ExportFile`).
 */
export function mountFile<R extends RouteSpec>(
  app: Hono<AppEnv>,
  spec: R,
  handler: (ctx: HandlerCtx<R>) => Promise<Result<R> & FileResult>,
): void {
  mountWith(app, spec, handler, sendFile);
}

/**
 * Wave 6: a file route whose handler reads slow things outside a transaction (object storage):
 * `mountLong`'s short `inTx` transactions and its audit row, answered as `mountFile` answers.
 */
export function mountLongFile<R extends RouteSpec>(
  app: Hono<AppEnv>,
  spec: R,
  handler: (ctx: LongHandlerCtx<R>) => Promise<Result<R> & FileResult>,
): void {
  mountWith(app, spec, handler, sendFile, "long");
}

function sendFile<R extends RouteSpec>(c: AppContext, spec: R, result: unknown) {
  const out = spec.response.safeParse(result);
  if (!out.success) {
    return contractBroken(c, spec, out.error);
  }
  const file = out.data as FileResult;
  // c.body keeps the headers already set on the context (the session's cookies).
  return c.body(file.bytes as Uint8Array<ArrayBuffer>, 200, {
    "content-type": file.contentType,
    "content-disposition": contentDisposition(file.filename, "attachment"),
    "cache-control": "private, max-age=0, no-store",
  });
}

/**
 * `inline` or `attachment` with the file's name: a plain ASCII fallback for old clients plus the
 * exact name as RFC 5987 UTF-8, so a non-Latin-1 name (e.g. a Chinese invoice) is a valid header,
 * not a 500.
 */
export function contentDisposition(name: string, kind: "inline" | "attachment" = "inline"): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") || "document";
  const utf8 = encodeURIComponent(name.replace(/[\r\n]/g, "")).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

/**
 * docs/plan.md §1.122: the agents a request is limited to (null: every agent), read from the
 * person's membership in the request's transaction, refusing a route a limited client user may not
 * use (core's `ASSIGNED_USER_ROUTES`). Only a portal client user is ever limited.
 */
export async function agentScope(
  spec: Pick<RouteSpec, "method" | "path">,
  tx: Tx,
  ctx: Pick<Scope, "role" | "operator" | "tenantIds"> & { session: Session },
): Promise<readonly string[] | null> {
  if (ctx.operator || ctx.role !== "client_user") return null;
  const tenantId = ctx.tenantIds[0];
  if (!tenantId) return null;
  const [row] = await tx
    .select({ agentIds: membership.agentIds })
    .from(membership)
    .where(and(eq(membership.tenantId, tenantId), eq(membership.userId, ctx.session.user.id)));
  const agents = row?.agentIds ?? null;
  if (agents !== null && !assignedUserMayUse(spec)) {
    throw new HttpError(403, "not_assigned", "this isn't part of the agents you work on");
  }
  return agents;
}

/** The handler with `agents` filled in (and a limited user's refusal) before it runs. */
function withAgentScope<R extends RouteSpec>(
  spec: R,
  handler:
    | ((ctx: HandlerCtx<R>) => Promise<unknown>)
    | ((ctx: LongHandlerCtx<R>) => Promise<unknown>),
  mode: "tx" | "long",
): (ctx: HandlerCtx<R> & LongHandlerCtx<R>) => Promise<unknown> {
  if (mode === "long") {
    const run = handler as (ctx: LongHandlerCtx<R>) => Promise<unknown>;
    return async (ctx) =>
      run({
        ...ctx,
        agents: await ctx.inTx((scoped) => agentScope(spec, scoped.tx, ctx)),
      });
  }
  const run = handler as (ctx: HandlerCtx<R>) => Promise<unknown>;
  return async (ctx) => run({ ...ctx, agents: await agentScope(spec, ctx.tx, ctx) });
}

/**
 * docs/sop-plan.md §6: after a route that changes what agents' SOPs say, their revisions are
 * recorded in the same transaction, with the signed-in person as who made the change. A revision
 * that can't be made never fails the change (it is reported; the next read makes it).
 */
function withSopRevisions<R extends RouteSpec>(
  spec: R,
  handler: (ctx: HandlerCtx<R> & LongHandlerCtx<R>) => Promise<unknown>,
  mode: "tx" | "long",
): (ctx: HandlerCtx<R> & LongHandlerCtx<R>) => Promise<unknown> {
  const change = SOP_CHANGE_ROUTES[`${spec.method} ${spec.path}`];
  if (!change) return handler;
  const record = async (tx: Tx, ctx: HandlerCtx<R> & LongHandlerCtx<R>) => {
    const scope = await change.scope({
      tx,
      params: ctx.params as Record<string, string>,
      tenantIds: ctx.tenantIds,
    });
    if (scope && scope.agentIds.length > 0) {
      await recordSopRevisionQuietly(tx, ctx.services.platform, {
        tenantId: scope.tenantId,
        agentIds: scope.agentIds,
        by: { userId: ctx.session.user.id, side: ctx.role === "operator" ? "operator" : "client" },
        source: change.source,
      });
    }
  };
  // DECISION (Sentry MEZONAS-API-F): a long route (signing in to a tool, whose handler holds no
  // transaction) records its revisions in one short transaction of its own once it returns, so a
  // connection made or made again is a revision at the time, not one the hourly check finds.
  if (mode === "long") {
    return async (ctx) => {
      const out = await handler(ctx);
      await ctx.inTx((scoped) => record(scoped.tx, ctx));
      return out;
    };
  }
  return async (ctx) => {
    const out = await handler(ctx);
    await record(ctx.tx, ctx);
    return out;
  };
}

function mountWith<R extends RouteSpec>(
  app: Hono<AppEnv>,
  spec: R,
  handler:
    | ((ctx: HandlerCtx<R>) => Promise<unknown>)
    | ((ctx: LongHandlerCtx<R>) => Promise<unknown>),
  send: (c: AppContext, spec: R, result: unknown) => Response | Promise<Response>,
  mode: "tx" | "long" = "tx",
  options: MountOptions = {},
): void {
  if (spec.auth !== "session") throw new Error(`${spec.path} is public: use mountPublic`);
  const family = routeFamily(spec);
  // §1.122: every route, the MCP server's calls included, reads the request's agent scope first.
  handler = withAgentScope(spec, handler, mode) as typeof handler;
  handler = withSopRevisions(spec, handler as never, mode) as typeof handler;
  // docs/environments-plan.md §2: with AGENT_FLOW_LOCK=on, the Builder, builds and the like are off
  // (the MCP server's calls reach this handler too). Outermost: it refuses before anything runs.
  if (flowLockedRoute(spec)) {
    const run = handler as (ctx: { services: { env: Bindings } }) => Promise<unknown>;
    handler = (async (ctx: { services: { env: Bindings } }) => {
      if (flowLockOn(ctx.services.env)) throw flowLockedAway();
      return run(ctx);
    }) as unknown as typeof handler;
  }
  let handlers = mounted.get(app);
  if (!handlers) {
    handlers = new Map();
    mounted.set(app, handlers);
  }
  // A slow route's handler takes no transaction: invokeRoute runs it with short ones of its own.
  if (mode === "tx") handlers.set(spec, handler as AnyHandler);
  else {
    let long = mountedLong.get(app);
    if (!long) {
      long = new Map();
      mountedLong.set(app, long);
    }
    long.set(spec, handler as AnyLongHandler);
  }
  app.on(spec.method, spec.path, async (c) => {
    let setCookies: readonly string[] = [];
    // The audit row (docs/plan.md §1.35): who, once known, and the client acted in.
    let actor: AuditActor = { actorKind: "anonymous" };
    let auditTenant: string | null = null;
    const entry = (outcome: AuditEntry["outcome"], httpStatus: number): AuditEntry => ({
      ...actor,
      tenantId: auditTenant,
      action: auditAction(c),
      outcome,
      httpStatus,
      target: auditTarget(c, requestedClient(c)),
    });
    const refused = async (refusal: AuthRefusal) => {
      // No credentials at all is a signed-out browser asking, not an access attempt worth a row.
      if (refusal.code !== "unauthenticated") {
        await auditAlone(c.get("req").services().db, c, entry("refused", refusal.status));
      }
      return refusalResponse(c, refusal);
    };
    try {
      const services = c.get("req").services();
      const choice = services.auth();
      if (!choice.ok) return refused(choice.refusal);
      // Who is asking, from the cookie (a WorkOS refresh included): no database transaction yet.
      const now = new Date();
      const identified = await choice.adapter.identify(c.req.raw, now);
      if (!identified.ok) return refused(identified);
      // The second step (docs/plan.md §1.100): a pending sign-in reaches only the step's own routes,
      // which run outside mount. Checked before any account is read or carried.
      const pending = secondFactorGate(identified);
      if (pending) return refused(pending);
      // Audit 5.2: a phone app's session signed in before the person removed one of their phones,
      // in any of their clients, is over (./mobile/phone-session.ts). Its own short reads, before
      // the request's transaction; a browser's session reads nothing here.
      if (
        identified.phone &&
        (await phoneEndedForPerson(services.db, {
          phone: identified.phone,
          user: { id: identified.userId },
        }))
      ) {
        return refused(refuse("session_invalid", PHONE_ENDED_MESSAGE, identified.setCookies));
      }
      const { userId } = identified;
      const requested = requestedClient(c);
      const nowSec = epochSec(now);
      // The session and its scope from the user's account, or the refusal (with its cookies).
      const decide = (account: Parameters<typeof sessionFromAccount>[0]) => {
        // Each decision starts clean: a carried account that refused, then a read that refused
        // too, is audited as what was read, never as what the cookie carried (§1.93).
        actor = { actorKind: "anonymous" };
        auditTenant = null;
        setCookies = [];
        const result = sessionFromAccount(
          account,
          choice.adapter.kind,
          requested,
          identified.setCookies,
          identified.secondFactor,
          identified,
        );
        if (!result.ok) return result;
        setCookies = result.setCookies;
        const { session } = result;
        actor = auditActor(session);
        const scope = scopeOf(session, spec.roles, family);
        if (!scope.ok) return { ...scope, setCookies };
        auditTenant = auditClient(scope, requested, routeParams(c));
        return { ok: true as const, session, scope };
      };

      // The account the cookie carries, while it is younger than the window (docs/plan.md §1.93):
      // the session and scope come from it and the account is not read. Only a carried account
      // that admits the request is used; one that would refuse it is read again first, so a
      // request naming a new client or needing a new role is not delayed (lists across clients
      // and a role raised in place wait for the window: §1.93).
      const carried =
        identified.account && accountFresh(identified.account, nowSec) ? identified.account : null;
      const fromCookie = carried ? decide(carried) : null;
      const admitted = fromCookie?.ok ? fromCookie : null;
      // An account read by this request, to carry from now on; and whether the handler changed it.
      let read: CarriedAccount | null = null;
      let changed = false;
      const accountChanged = () => {
        changed = true;
      };
      const readAccount = <
        A extends { user: Session["user"] | null } & Pick<CarriedAccount, "memberships">,
      >(
        account: A,
      ): A => {
        read = account.user
          ? { at: nowSec, user: account.user, memberships: account.memberships }
          : null;
        return account;
      };

      let output: unknown;
      // Lockdown (§1.243): the security officer's investigation, a back-office read with
      // `?investigate=1`. Locked clients stay in its scope, in a read-only transaction the
      // database enforces; its audit row is written alone, after, as a slow route's is.
      const investigating =
        mode === "tx" &&
        family === "ops" &&
        spec.method === "GET" &&
        c.req.query("investigate") === "1";
      if (investigating) {
        const directory = authDirectory(services.db);
        const decided =
          admitted ??
          decide(
            readAccount(
              directory.account
                ? await directory.account(userId)
                : {
                    user: await directory.user(userId),
                    memberships: await directory.memberships(userId),
                  },
            ),
          );
        if (!decided.ok) return refused(decided);
        const { session, scope } = decided;
        if (!isSecurityOfficer(session, services.env)) {
          throw new HttpError(
            403,
            "not_security_officer",
            "only the security officer investigates",
          );
        }
        if (!provedRecently(session, now)) {
          throw new HttpError(
            403,
            "sign_in_again",
            "sign in again (or pass the second step) to investigate: in the last 10 minutes",
          );
        }
        checkScope(scope);
        const input = await parseInput(c, spec);
        const after: (() => Promise<unknown>)[] = [];
        output = await withInvestigation(services.db, scope.tenantIds, (tx) =>
          (handler as (ctx: HandlerCtx<R>) => Promise<unknown>)({
            c,
            session,
            ...scopedFor(c, scope, tx, after),
            agents: null,
            accountChanged,
            ...input,
            services,
          }),
        );
        await auditAlone(services.db, c, entry("ok", 200));
      } else if (mode === "long") {
        // No transaction is held across a slow handler: the account in one of its own (withUser),
        // unless the cookie carries it, then the handler's short `inTx` transactions in the scope.
        const directory = authDirectory(services.db);
        const decided =
          admitted ??
          decide(
            readAccount(
              directory.account
                ? await directory.account(userId)
                : {
                    user: await directory.user(userId),
                    memberships: await directory.memberships(userId),
                  },
            ),
          );
        if (!decided.ok) return refused(decided);
        const { session, scope } = decided;
        // §1.243: input that doesn't parse is checked against the client's lock before it is
        // answered 400, so a locked client is always answered 423 (a valid request meets the lock
        // in the handler's first transaction).
        const input = await parseInput(c, spec).catch(async (error: unknown) => {
          await inScope(c, scope, async () => undefined, options);
          throw error;
        });
        output = await (handler as (ctx: LongHandlerCtx<R>) => Promise<unknown>)({
          c,
          session,
          role: scope.role,
          tenantIds: scope.tenantIds,
          operator: scope.operator,
          defer: (task) => c.get("req").deferred.push(task),
          inTx: (work) => inScope(c, scope, work, options),
          // Filled in by withAgentScope before the handler runs.
          agents: null,
          accountChanged,
          ...input,
          services,
        } as LongHandlerCtx<R>);
        // No request transaction to commit with: its own, once the handler's work is done.
        await auditAlone(services.db, c, entry("ok", 200));
      } else if (admitted) {
        // One transaction in the carried scope: no account read, no `app.user_id` at all.
        if (spec.body) await c.req.text().catch(() => undefined);
        const { session, scope } = admitted;
        output = await inScope(c, scope, async (scoped) => {
          const input = await parseInput(c, spec);
          const out = await (handler as (ctx: HandlerCtx<R>) => Promise<unknown>)({
            c,
            session,
            ...scoped,
            agents: null,
            accountChanged,
            ...input,
            services,
          });
          await auditInTx(scoped.tx, c, entry("ok", 200));
          return out;
        });
      } else {
        // One transaction (docs/plan.md §1.90): the user and memberships under `app.user_id`, then
        // the scope in place of it, then the handler and the ok audit row, committed together.
        // DECISION: the body is read before the transaction opens, so a slow or trickled upload
        // never holds a connection and a transaction (docs/plan.md §1.90). Hono keeps what it read;
        // `parseInput` parses it inside, after the scope check, so a refusal still comes before a
        // 400 as it did. A body that fails to read fails there, as before.
        if (spec.body) await c.req.text().catch(() => undefined);
        const after: (() => Promise<unknown>)[] = [];
        const result = await withSession(
          services.db,
          userId,
          async (tx) => {
            const decided = decide(readAccount(await accountInTx(tx, userId)));
            if (!decided.ok) return { ok: false as const, refusal: decided };
            checkScope(decided.scope);
            return {
              ok: true as const,
              scope: decided.scope,
              value: { session: decided.session, scope: decided.scope },
            };
          },
          async (tx, { session, scope }) => {
            // Parsed in the scoped half (§1.243): a locked client's scope fails with it, and its
            // 423 wins over a 400 (withSession's scopeFirst). Roles and scope are still checked
            // before any input is.
            const input = await parseInput(c, spec);
            const out = await (handler as (ctx: HandlerCtx<R>) => Promise<unknown>)({
              c,
              session,
              ...scopedFor(c, scope, tx, after),
              agents: null,
              accountChanged,
              ...input,
              services,
            });
            // In the request's own transaction: it commits with what the request wrote.
            await auditInTx(tx, c, entry("ok", 200));
            return out;
          },
        );
        // A refusal is audited alone, after the read-only sign-in half has ended.
        if (!result.ok) return refused(result.refusal);
        await runAfterCommit(after);
        output = result.value;
      }
      // The cookie carries what this request read, or nothing once the handler changed the
      // person's own memberships; a request that used the carried account leaves it as it is.
      if (identified.carry && (changed || read)) {
        setCookies = await identified.carry(changed ? null : read, new Date());
      }
      for (const cookie of setCookies) c.header("Set-Cookie", cookie, { append: true });
      return send(c, spec, output);
    } catch (error) {
      const status = toHttpError(error).status;
      await auditAlone(
        c.get("req").services().db,
        c,
        entry(status >= 500 ? "error" : "refused", status),
      );
      return errorResponse(c, error, setCookies);
    }
  });
}

type AuditActor = Pick<AuditEntry, "actorKind" | "actorUserId" | "actorEmail" | "actorRole">;

/** Who a session is, for an audit row. */
export function auditActor(session: Session): AuditActor {
  return {
    actorKind: "user",
    actorUserId: session.user.id,
    actorEmail: session.user.email,
    actorRole: session.activeRole ?? (session.isOperator ? "operator" : null),
  };
}

function routeParams(c: AppContext): Record<string, string> {
  try {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(c.req.param() as Record<string, unknown>)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * The client a request acted in, for its audit row: the portal's one client; for the back office,
 * the client it named (`?client=`, or a path id that is one of its clients), or null for a list
 * across clients.
 */
export function auditClient(
  scope: Pick<Scope, "tenantIds" | "operator">,
  requested: string | null,
  params: Record<string, string>,
): string | null {
  const ids = scope.tenantIds;
  if (!scope.operator) return ids[0] ?? null;
  if (requested && ids.includes(requested)) return requested;
  for (const v of Object.values(params)) if (ids.includes(v)) return v;
  return ids.length === 1 ? (ids[0] ?? null) : null;
}

/** Raw inputs for `invokeRoute`, as a request carries them (query values are strings). */
export interface RouteInput {
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
}

/**
 * Calls a mounted route's handler for `session` without HTTP: the same roles, client scope, input
 * schemas, transaction and response contract as the route itself. The MCP server reads through
 * this, so its tools show what the back office shows, scoped as the back office is.
 */
export async function invokeRoute<R extends RouteSpec>(
  app: Hono<AppEnv>,
  c: AppContext,
  session: Session,
  spec: R,
  raw: RouteInput = {},
  /**
   * Which front door called it, for the audit row: the MCP server, Reggie (§1.101), a build
   * (§1.108), a deal's set-up (§1.124.2), a to-do done from Your call (§1.124.3), or the
   * production link (docs/environment-link-plan.md).
   */
  via: "mcp" | "reggie" | "build" | "deal" | "todo" | "link" = "mcp",
): Promise<z.output<R["response"]>> {
  const handler = mounted.get(app)?.get(spec);
  const longHandler = handler ? undefined : mountedLong.get(app)?.get(spec);
  if (!handler && !longHandler) throw new Error(`${spec.method} ${spec.path} is not mounted`);
  const scope = scopeOf(session, spec.roles, routeFamily(spec));
  if (!scope.ok) throw new HttpError(scope.status, scope.code, scope.message);
  const input = {
    params: spec.params ? spec.params.parse(raw.params ?? {}) : undefined,
    query: spec.query ? spec.query.parse(raw.query ?? {}) : undefined,
    body: spec.body ? spec.body.parse(raw.body) : undefined,
  };
  const services = c.get("req").services();
  // Audited like the route itself, marked as through the MCP server or Reggie (§1.35, §1.101).
  const entry = (outcome: AuditEntry["outcome"], httpStatus: number): AuditEntry => ({
    ...auditActor(session),
    tenantId: auditClient(scope, raw.query?.client ?? null, raw.params ?? {}),
    action: `${via} ${spec.method} ${spec.path}`,
    outcome,
    httpStatus,
    target: {
      ...Object.fromEntries(
        Object.entries(raw.params ?? {}).map(([k, v]) => [k, String(v).slice(0, 200)]),
      ),
      ...(raw.query?.client ? { client: raw.query.client.slice(0, 200) } : {}),
    },
  });
  // No cookie here: the MCP server reads the account on each call (docs/plan.md §1.90).
  const accountChanged = () => undefined;
  try {
    if (longHandler) {
      // DECISION (docs/plan.md §1.34, builds through the MCP): a slow route (a Builder turn, a
      // try, a test run) runs as `mountLong` runs it: no transaction held across the handler, its
      // own short `inTx` ones in the scope, and the ok audit row alone once it returns.
      const output = await longHandler({
        c,
        session,
        role: scope.role,
        tenantIds: scope.tenantIds,
        operator: scope.operator,
        defer: (task: () => Promise<unknown>) => c.get("req").deferred.push(task),
        inTx: <T>(work: (scoped: Scoped) => Promise<T>) => inScope(c, scope, work),
        agents: null,
        accountChanged,
        ...input,
        services,
      } as LongHandlerCtx<R>);
      await auditAlone(services.db, c, entry("ok", 200));
      return spec.response.parse(output) as z.output<R["response"]>;
    }
    if (!handler) throw new Error(`${spec.method} ${spec.path} is not mounted`);
    const output = await inScope(c, scope, async (scoped) => {
      const out = await handler({
        c,
        session,
        ...scoped,
        agents: null,
        accountChanged,
        ...input,
        services,
      });
      await auditInTx(scoped.tx, c, entry("ok", 200));
      return out;
    });
    return spec.response.parse(output) as z.output<R["response"]>;
  } catch (error) {
    const status = toHttpError(error).status;
    await auditAlone(services.db, c, entry(status >= 500 ? "error" : "refused", status));
    throw error;
  }
}

/** Throws 404 unless `tenantId` is one of the request's clients (ids in paths are untrusted). */
export function ensureClient(ctx: { tenantIds: readonly string[] }, tenantId: string): void {
  if (!ctx.tenantIds.includes(tenantId)) throw notFound("client");
}

export const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

// ── v0.12 W2-G: a file streamed after the request's transaction commits ─────────────────────────

/** What a streamed file route's handler hands back: a stream, its type and the name to save it as. */
export interface StreamResult {
  filename: string;
  contentType: string;
  stream: ReadableStream<Uint8Array>;
}

/**
 * A session route that answers with a stream (the audit export): the same sign-in, roles, client
 * scope, transaction and audit row as `mount`. The handler checks and audits inside the request's
 * transaction and hands back a stream that reads after it commits, each read in its own scoped
 * transaction; the handler `defer`s the stream's end, so the database closes only after it.
 */
export function mountStream<R extends RouteSpec>(
  app: Hono<AppEnv>,
  spec: R,
  handler: (ctx: HandlerCtx<R>) => Promise<Result<R> & StreamResult>,
): void {
  mountWith(app, spec, handler, sendStream);
}

function sendStream<R extends RouteSpec>(c: AppContext, spec: R, result: unknown) {
  const out = spec.response.safeParse(result);
  if (!out.success) {
    return contractBroken(c, spec, out.error);
  }
  const file = out.data as StreamResult;
  return c.body(file.stream, 200, {
    "content-type": file.contentType,
    "content-disposition": contentDisposition(file.filename, "attachment"),
    "cache-control": "private, max-age=0, no-store",
  });
}
