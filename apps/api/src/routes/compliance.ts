// Compliance (docs/plan.md §1.35): the audit log and the access review, a client's HIPAA mode, and
// retiring a client. Operator only; every route is itself audited by mount().

import { retire as retireAgent } from "@countersign/agents";
import {
  type AccessReviewUser,
  auditActionWords,
  type ClientCompliance,
  complianceOf,
  hipaaReadiness,
  INFRASTRUCTURE_PROCESSORS,
  isAuditRefresh,
  PROCESSOR_NAMES,
  PROCESSORS,
  type Processor,
  parseCoveredProcessors,
  processorsForOffer,
  RETIREMENT_PURGE_DAYS,
  routes,
} from "@countersign/core";
import {
  agent,
  appUser,
  auditEvent,
  connection,
  membership,
  modelCall,
  type Tx,
  tenant,
  tenantChange,
} from "@countersign/db";
import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  like,
  lt,
  lte,
  max,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { Hono } from "hono";
import { auditNames } from "../audit-names";
import { returnAgentLine } from "../channels/agent-line";
import type { Bindings } from "../env";
import { type AppEnv, ensureClient, HttpError, iso, mount, notFound, type Services } from "../http";
import { disconnect } from "./connections";
import { isSandbox, offeredConnectors } from "./ops-clients";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The vendors with a signed BAA, from `BAA_PROCESSORS`. */
export function coveredProcessors(env: Pick<Bindings, "BAA_PROCESSORS">): ReadonlySet<Processor> {
  return parseCoveredProcessors(env.BAA_PROCESSORS);
}

/** When a retired client's data may be purged. */
export const purgeAfter = (retiredAt: Date): Date =>
  new Date(retiredAt.getTime() + RETIREMENT_PURGE_DAYS * DAY_MS);

const COMPLIANCE_SETTINGS = ["hipaa", "retired"];

/** The client's own people, as the Security section counts them (Mezonas staff are not). */
const CLIENT_ROLES = ["client_admin", "client_user"] as const;

async function complianceView(tx: Tx, env: Bindings, tenantId: string): Promise<ClientCompliance> {
  const [t] = await tx.select().from(tenant).where(eq(tenant.id, tenantId));
  if (!t) throw notFound("client");
  const covered = coveredProcessors(env);
  const settings = t.settings as Record<string, unknown>;
  const problems = hipaaReadiness(covered, offeredConnectors(settings));
  const changes = await tx
    .select({
      id: tenantChange.id,
      change: tenantChange.change,
      reason: tenantChange.reason,
      actorId: tenantChange.actorId,
      email: appUser.email,
      createdAt: tenantChange.createdAt,
    })
    .from(tenantChange)
    .leftJoin(appUser, eq(appUser.id, tenantChange.actorId))
    .where(eq(tenantChange.tenantId, tenantId))
    .orderBy(desc(tenantChange.createdAt), desc(tenantChange.id));
  return {
    clientId: t.id,
    hipaa: complianceOf(settings).hipaa,
    readiness: { ready: problems.length === 0, problems },
    processors: PROCESSORS.map((id) => ({
      id,
      name: PROCESSOR_NAMES[id],
      covered: covered.has(id),
    })),
    retiredAt: iso(t.retiredAt),
    purgeAfter: t.retiredAt ? purgeAfter(t.retiredAt).toISOString() : null,
    changes: changes
      .filter((r) => COMPLIANCE_SETTINGS.includes(String(r.change.setting)))
      .map((r) => ({
        id: r.id,
        setting: String(r.change.setting),
        to: r.change.to ?? null,
        reason: r.reason,
        by: r.actorId ? { id: r.actorId, email: r.email ?? "" } : null,
        createdAt: r.createdAt.toISOString(),
      })),
  };
}

export function complianceRouteHandlers(app: Hono<AppEnv>): void {
  // ── The audit log ──────────────────────────────────────────────────────────────────────────────

  mount(app, routes.opsAudit, async ({ tx, query }) => {
    // Row-level security already limits rows to the clients this operator serves (and `?client=`
    // narrows the scope), plus rows with no client whose actor is none, a person of those clients,
    // or in no client at all (migration 0071, PLATFORM_QA SEC-6).
    const where: SQL[] = [];
    if (query.client) where.push(eq(auditEvent.tenantId, query.client));
    if (query.user) where.push(eq(auditEvent.actorUserId, query.user));
    if (query.action) where.push(like(auditEvent.action, `${escapeLike(query.action)}%`));
    if (query.outcome) where.push(eq(auditEvent.outcome, query.outcome));
    if (query.from) where.push(gte(auditEvent.createdAt, new Date(query.from)));
    if (query.to) where.push(lte(auditEvent.createdAt, new Date(query.to)));
    if (query.before) where.push(lt(auditEvent.id, query.before));
    const rows = await tx
      .select({ e: auditEvent, clientName: tenant.name })
      .from(auditEvent)
      .leftJoin(tenant, eq(tenant.id, auditEvent.tenantId))
      .where(where.length ? and(...where) : undefined)
      // uuid v7 ids sort by time: the id is the page cursor.
      .orderBy(desc(auditEvent.id))
      .limit(query.limit + 1);
    const page = rows.slice(0, query.limit);
    // S6.9: the action in words and the target's ids by name, beside the row as it was written.
    const named = await auditNames(
      tx,
      page.map(({ e }) => e),
    );
    return {
      events: page.map(({ e, clientName }) => ({
        id: e.id,
        client: e.tenantId ? { id: e.tenantId, name: clientName ?? null } : null,
        actor: {
          kind: e.actorKind,
          id: e.actorUserId,
          email: e.actorEmail,
          role: e.actorRole,
          name: e.actorUserId ? (named.actors.get(e.actorUserId) ?? null) : null,
        },
        action: e.action,
        words: auditActionWords(e.action),
        names: named.targets.get(e.id) ?? {},
        refresh: isAuditRefresh(e.target),
        outcome: e.outcome,
        httpStatus: e.httpStatus,
        target: e.target,
        ip: e.ip,
        userAgent: e.userAgent,
        createdAt: e.createdAt.toISOString(),
      })),
      nextBefore: rows.length > query.limit ? (page.at(-1)?.e.id ?? null) : null,
    };
  });

  // ── The access review ──────────────────────────────────────────────────────────────────────────

  mount(app, routes.opsAccessReview, async ({ tx, tenantIds }) => ({
    users: await accessReviewUsers(tx, tenantIds),
    generatedAt: new Date().toISOString(),
  }));

  // ── The Security section (§1.102) ──────────────────────────────────────────────────────────────

  mount(app, routes.opsSecurity, async ({ tx, tenantIds, services }) => {
    const covered = [...coveredProcessors(services.env)];
    const generatedAt = new Date();
    if (tenantIds.length === 0) {
      return {
        covered,
        clients: [],
        audit30d: { events: 0, refused: 0 },
        generatedAt: generatedAt.toISOString(),
      };
    }
    const ids = [...tenantIds];
    const tenants = await tx
      .select({
        id: tenant.id,
        name: tenant.name,
        settings: tenant.settings,
        retiredAt: tenant.retiredAt,
      })
      .from(tenant)
      .where(inArray(tenant.id, ids))
      .orderBy(tenant.name);
    const people = await tx
      .select({ tenantId: membership.tenantId, role: membership.role, n: count() })
      .from(membership)
      .where(and(inArray(membership.tenantId, ids), inArray(membership.role, [...CLIENT_ROLES])))
      .groupBy(membership.tenantId, membership.role);
    // A sign-in names no client and no role (it happens before a client is chosen): it counts
    // for each client the person is a client admin or user of now (QA SC1).
    const signIns = await tx
      .select({ tenantId: membership.tenantId, at: max(auditEvent.createdAt) })
      .from(auditEvent)
      .innerJoin(membership, eq(membership.userId, auditEvent.actorUserId))
      .where(
        and(
          inArray(membership.tenantId, ids),
          inArray(membership.role, [...CLIENT_ROLES]),
          eq(auditEvent.action, "session.sign_in"),
          eq(auditEvent.outcome, "ok"),
        ),
      )
      .groupBy(membership.tenantId);
    const since = new Date(generatedAt.getTime() - 30 * DAY_MS);
    const [audit] = await tx
      .select({
        events: count(),
        refused: count(sql`case when ${auditEvent.outcome} = 'refused' then 1 end`),
      })
      .from(auditEvent)
      .where(and(inArray(auditEvent.tenantId, ids), gte(auditEvent.createdAt, since)));
    // QA2 SC1: which clients use each vendor, from what we hold per client.
    const connected = await tx
      .selectDistinct({ tenantId: connection.tenantId, connector: connection.connector })
      .from(connection)
      .where(and(inArray(connection.tenantId, ids), ne(connection.status, "disconnected")));
    const modelVendors = await tx
      .selectDistinct({ tenantId: modelCall.tenantId, provider: modelCall.provider })
      .from(modelCall)
      .where(and(inArray(modelCall.tenantId, ids), gte(modelCall.createdAt, since)));
    const users = new Map<Processor, Set<string>>();
    const uses = (p: Processor, tenantId: string) => {
      const set = users.get(p) ?? new Set<string>();
      set.add(tenantId);
      users.set(p, set);
    };
    for (const p of INFRASTRUCTURE_PROCESSORS) for (const t of tenants) uses(p, t.id);
    for (const c of connected) for (const p of processorsForOffer(c.connector)) uses(p, c.tenantId);
    const known = new Set<string>(PROCESSORS);
    for (const m of modelVendors) {
      if (known.has(m.provider)) uses(m.provider as Processor, m.tenantId);
    }
    // In the clients' order (by name).
    const vendorClients = Object.fromEntries(
      [...users].map(([p, set]) => [p, tenants.filter((t) => set.has(t.id)).map((t) => t.id)]),
    );
    const lastSignIn = new Map(signIns.map((r) => [r.tenantId, r.at]));
    const peopleOf = (id: string, role: string) =>
      people.find((p) => p.tenantId === id && p.role === role)?.n ?? 0;
    return {
      covered,
      clients: tenants.map((t) => {
        const settings = t.settings as Record<string, unknown>;
        return {
          id: t.id,
          name: t.name,
          tier: complianceOf(settings).hipaa ? ("regulated" as const) : ("standard" as const),
          sandbox: isSandbox(settings),
          retiredAt: iso(t.retiredAt),
          purgeAfter: t.retiredAt ? purgeAfter(t.retiredAt).toISOString() : null,
          admins: peopleOf(t.id, "client_admin"),
          users: peopleOf(t.id, "client_user"),
          lastSignInAt: iso(lastSignIn.get(t.id) ?? null),
        };
      }),
      audit30d: { events: audit?.events ?? 0, refused: audit?.refused ?? 0 },
      generatedAt: generatedAt.toISOString(),
      vendorClients,
    };
  });

  // ── HIPAA mode ─────────────────────────────────────────────────────────────────────────────────

  mount(app, routes.opsClientCompliance, async ({ tx, params, tenantIds, services }) => {
    ensureClient({ tenantIds }, params.id);
    return complianceView(tx, services.env, params.id);
  });

  mount(
    app,
    routes.opsClientComplianceSet,
    async ({ tx, params, tenantIds, services, session, body }) => {
      ensureClient({ tenantIds }, params.id);
      const [t] = await tx.select().from(tenant).where(eq(tenant.id, params.id)).for("update");
      if (!t) throw notFound("client");
      if (t.retiredAt) throw new HttpError(409, "retired", "this client is retired");
      const settings = t.settings as Record<string, unknown>;
      const before = complianceOf(settings).hipaa;
      if (before === body.hipaa) return complianceView(tx, services.env, t.id);
      if (body.hipaa) {
        const problems = hipaaReadiness(
          coveredProcessors(services.env),
          offeredConnectors(settings),
        );
        if (problems.length > 0) {
          throw new HttpError(409, "not_ready", problems.join("; "), { problems });
        }
      }
      await tx
        .update(tenant)
        .set({
          settings: { ...settings, compliance: { ...complianceOf(settings), hipaa: body.hipaa } },
        })
        .where(eq(tenant.id, t.id));
      await tx.insert(tenantChange).values({
        tenantId: t.id,
        actorId: session.user.id,
        change: { setting: "hipaa", from: before, to: body.hipaa },
        reason: body.reason || (body.hipaa ? "HIPAA mode switched on" : "HIPAA mode switched off"),
      });
      return complianceView(tx, services.env, t.id);
    },
  );

  // ── Retiring a client ──────────────────────────────────────────────────────────────────────────

  mount(app, routes.opsClientRetire, async ({ tx, params, tenantIds, services, session, body }) => {
    ensureClient({ tenantIds }, params.id);
    const [t] = await tx.select().from(tenant).where(eq(tenant.id, params.id)).for("update");
    if (!t) throw notFound("client");
    if (t.retiredAt) throw new HttpError(409, "retired", "this client is already retired");
    if (isSandbox(t.settings as Record<string, unknown>)) {
      throw new HttpError(409, "sandbox", "The Mezonas Lab client can't be retired");
    }
    if (body.confirmName.toLowerCase() !== t.name.trim().toLowerCase()) {
      throw new HttpError(422, "confirm_name", "type the client's name exactly to retire it");
    }
    await retireClient(tx, services, t.id, session.user.id);
    await tx.insert(tenantChange).values({
      tenantId: t.id,
      actorId: session.user.id,
      change: { setting: "retired", from: null, to: new Date().toISOString() },
      reason: body.reason || "Retired from the back office",
    });
    return complianceView(tx, services.env, t.id);
  });
}

/**
 * Retires a client (docs/plan.md §1.35): every client agent retired (no new runs), every
 * connection disconnected (grants revoked at the provider, credentials removed), and
 * `retired_at` set, which ends its users' access.
 */
export async function retireClient(
  tx: Tx,
  services: Services,
  tenantId: string,
  actorId: string,
): Promise<void> {
  const agents = await tx
    .select({ id: agent.id })
    .from(agent)
    .where(
      and(
        eq(agent.tenantId, tenantId),
        eq(agent.kind, "client"),
        or(isNull(agent.runStatus), ne(agent.runStatus, "retired")),
      ),
    );
  for (const a of agents) {
    await retireAgent(tx, { agentId: a.id, actorId });
    await returnAgentLine(tx, { tenantId, agentId: a.id, actorId, reason: "client retired" });
  }
  const connections = await tx
    .select()
    .from(connection)
    .where(and(eq(connection.tenantId, tenantId), ne(connection.status, "disconnected")));
  for (const row of connections) {
    await disconnect(tx, services, row, { actorId, by: "operator" });
  }
  await tx
    .update(tenant)
    .set({ retiredAt: new Date() })
    .where(and(eq(tenant.id, tenantId), isNull(tenant.retiredAt)));
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Every person in these clients, with their role in each, their last sign-in and last request:
 * the access review (§1.35), and what a recorded review keeps (§1.218).
 */
export async function accessReviewUsers(
  tx: Tx,
  tenantIds: readonly string[],
): Promise<AccessReviewUser[]> {
  if (tenantIds.length === 0) return [];
  const rows = await tx
    .select({
      userId: appUser.id,
      email: appUser.email,
      name: appUser.name,
      tenantId: tenant.id,
      tenantName: tenant.name,
      retiredAt: tenant.retiredAt,
      role: membership.role,
    })
    .from(membership)
    .innerJoin(appUser, eq(appUser.id, membership.userId))
    .innerJoin(tenant, eq(tenant.id, membership.tenantId))
    .where(inArray(membership.tenantId, [...tenantIds]))
    .orderBy(appUser.email, tenant.name);
  const userIds = [...new Set(rows.map((r) => r.userId))];
  const lastSignIn = new Map<string, Date>();
  const lastSeen = new Map<string, Date>();
  if (userIds.length > 0) {
    for (const r of await tx
      .select({ id: auditEvent.actorUserId, at: max(auditEvent.createdAt) })
      .from(auditEvent)
      .where(
        and(
          inArray(auditEvent.actorUserId, userIds),
          eq(auditEvent.action, "session.sign_in"),
          eq(auditEvent.outcome, "ok"),
        ),
      )
      .groupBy(auditEvent.actorUserId)) {
      if (r.id && r.at) lastSignIn.set(r.id, r.at);
    }
    for (const r of await tx
      .select({ id: auditEvent.actorUserId, at: max(auditEvent.createdAt) })
      .from(auditEvent)
      .where(inArray(auditEvent.actorUserId, userIds))
      .groupBy(auditEvent.actorUserId)) {
      if (r.id && r.at) lastSeen.set(r.id, r.at);
    }
  }
  const users = new Map<string, ReturnType<typeof userOut>>();
  function userOut(r: (typeof rows)[number]) {
    return {
      id: r.userId,
      email: r.email,
      name: r.name,
      memberships: [] as {
        client: { id: string; name: string; retired: boolean };
        role: string;
      }[],
      lastSignInAt: iso(lastSignIn.get(r.userId)),
      lastSeenAt: iso(lastSeen.get(r.userId)),
    };
  }
  for (const r of rows) {
    const u = users.get(r.userId) ?? userOut(r);
    u.memberships.push({
      client: { id: r.tenantId, name: r.tenantName, retired: r.retiredAt !== null },
      role: r.role,
    });
    users.set(r.userId, u);
  }
  return [...users.values()];
}
