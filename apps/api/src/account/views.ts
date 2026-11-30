// The portal's views and writes, for Sloan's account tools (ARCHITECTURE §9.8; docs/plan.md
// §1.47): `AccountViews` for packages/agents' account port. Every read is the portal's own query
// for the person asking (their role and, for the Desk, their own items), returned in the portal's
// own shapes; every write is the portal's own function, attributed to that person. Runs inside
// the port's client-scoped transaction (invariant 1).

import { AccountRefusal, type AccountScope, type AccountViews } from "@countersign/agents";
import {
  type AccountService,
  DESK_WORDS,
  isPlainObject,
  type Locale,
  oversightLine,
  ownerDid,
  ownerRole,
  readWhyApproval,
} from "@countersign/core";
import {
  agent,
  areaOwner,
  inboxItem,
  membership,
  OVERSIGHT_CAUSES,
  type OversightAction,
  oversightDecision,
  run,
  thread,
} from "@countersign/db";
import { and, desc, eq, gte, inArray, ne, type SQL, sql } from "drizzle-orm";
import { HttpError, notFound, type Services } from "../http";
import { controllableAgents, pauseAgent, resumeAgent, serviceControl } from "../lifecycle/pause";
import { processesOf } from "../owners/store";
import type { Platform } from "../platform";
import { tenantLocale } from "../routes/language";
import {
  portalInboxFilter,
  portalItems,
  portalRunView,
  runSummaries,
  snoozedNow,
} from "../routes/portal";
import { raiseRequest } from "../routes/requests";
import { runFilterWhere } from "../routes/run-controls";
import { readSop } from "../routes/sop";
import { aboutRefs } from "../runs/about";
import type { ClientReader } from "../setup/client-list";
import { checkSetupOffer, sloanSetupView } from "../setup/sloan";
import { clientDescription } from "../weekly/stats";
import { draftAccountChange } from "./changes";

const ACTIVE_RUN = ["queued", "running", "waiting"] as const;

async function localeOf(s: AccountScope): Promise<Locale> {
  return s.call.language ?? tenantLocale(s.tx, s.tenantId);
}

/** The asker's Desk filter: their role, and their own items for a client user. */
function deskFilter(s: AccountScope): SQL {
  return portalInboxFilter(s.asker.role, s.asker.userId ?? "");
}

/** A service of this client that the asker's controls show, never Sloan itself. */
async function controllable(s: AccountScope, serviceId: string) {
  if (serviceId === s.call.agentId) {
    throw new AccountRefusal("Sloan doesn't pause or resume itself: ask your lead");
  }
  const rows = await controllableAgents(s.tx, s.tenantId);
  const row = rows.find((a) => a.id === serviceId);
  if (!row) throw notFound("service");
  return row;
}

/** An error the portal would answer with, as words for the model to pass on. */
function refusalOf(error: unknown): never {
  if (error instanceof HttpError) throw new AccountRefusal(error.message);
  throw error;
}

/** AS6: the person asking, as the client's setup list reads them (a test run: the admin). */
async function setupReader(s: AccountScope): Promise<ClientReader> {
  const admin = s.asker.role === "client_admin";
  let canSign = admin;
  if (!admin && s.asker.userId) {
    const [m] = await s.tx
      .select({ canSign: membership.canSign })
      .from(membership)
      .where(and(eq(membership.tenantId, s.tenantId), eq(membership.userId, s.asker.userId)));
    canSign = m?.canSign ?? false;
  }
  return {
    tenantId: s.tenantId,
    userId: s.asker.userId ?? "",
    role: s.asker.role,
    canSign,
    name: s.asker.name,
    // A client user limited to some agents has no Sloan at all (the port refuses them).
    sees: null,
  };
}

export interface AccountViewsOptions {
  /** EMAIL_FORWARDING_DOMAIN, for where work comes in on a setup item; null: none. */
  forwardingDomain?: string | null;
}

export function accountViews(platform: Platform, options: AccountViewsOptions = {}): AccountViews {
  // The setup list reads the platform and the forwarding domain only, as a route's services.
  // DECISION: Sloan's run has no request, so the list is given the two things it reads from one.
  const setupCtx = (s: AccountScope) => ({
    tx: s.tx,
    services: {
      platform,
      env: { EMAIL_FORWARDING_DOMAIN: options.forwardingDomain ?? undefined },
    } as unknown as Services,
  });
  return {
    // AS6 (docs/agent-setup-plan.md §6): one setup item, the client's own list for the asker.
    async setupItem(s, about) {
      return sloanSetupView(setupCtx(s), await setupReader(s), about).catch(refusalOf);
    },
    async setupOffer(s, offer) {
      return checkSetupOffer(setupCtx(s), await setupReader(s), offer).catch(refusalOf);
    },

    // S2 (docs/sop-plan.md §6 "Ask"): the SOP tab's own view, for this client's agent only, read
    // as the asker would read it (what it learned only for a client admin).
    async sop(s, serviceId) {
      const [a] = await s.tx
        .select()
        .from(agent)
        .where(
          and(eq(agent.id, serviceId), eq(agent.tenantId, s.tenantId), eq(agent.kind, "client")),
        );
      if (!a || a.testCopy) throw notFound("service");
      return readSop(s.tx, platform, a, {
        userId: s.asker.userId,
        admin: s.asker.role === "client_admin",
      });
    },

    async services(s) {
      const rows = await controllableAgents(s.tx, s.tenantId);
      const out: AccountService[] = [];
      for (const a of rows) {
        const [current] = await runSummaries(
          s.tx,
          s.tenantId,
          [eq(run.agentId, a.id), inArray(run.status, [...ACTIVE_RUN])],
          1,
        );
        out.push({
          ...serviceControl(a),
          description: clientDescription(a),
          current: current ?? null,
        });
      }
      return out;
    },

    async runs(s, query) {
      const where: SQL[] = [];
      if (query.serviceId) where.push(eq(run.agentId, query.serviceId));
      if (query.status) where.push(eq(run.status, query.status));
      // R2: what runs were about, from the rows the client's timeline shows only (invariant 11).
      const words = { text: query.text, about: query.about };
      const refs = await aboutRefs(s.tx, [s.tenantId], query.about);
      where.push(...runFilterWhere(words, platform.ctx.tools.specs(), "portal", refs));
      return runSummaries(s.tx, s.tenantId, where, query.limit, platform);
    },

    run(s, runId) {
      return portalRunView(s.tx, s.tenantId, runId, platform);
    },

    async waiting(s, input) {
      const rows = await s.tx
        .select()
        .from(inboxItem)
        .where(
          and(
            eq(inboxItem.tenantId, s.tenantId),
            eq(inboxItem.status, "open"),
            deskFilter(s),
            snoozedNow(false),
          ),
        )
        .orderBy(desc(inboxItem.createdAt))
        .limit(input.limit);
      return portalItems(s.tx, rows, platform);
    },

    async explainWait(s, itemId) {
      const [item] = await s.tx
        .select()
        .from(inboxItem)
        .where(and(eq(inboxItem.id, itemId), eq(inboxItem.tenantId, s.tenantId), deskFilter(s)));
      if (!item) throw notFound("item");
      const [shown] = await portalItems(s.tx, [item], platform);
      const words = DESK_WORDS[await localeOf(s)];
      const why = readWhyApproval(
        isPlainObject(item.payload) ? item.payload.whyApproval : undefined,
      );
      return {
        item: { id: item.id, title: shown?.title ?? item.title, status: item.status },
        reasons: (why?.reasons ?? []).map((code) => ({
          code,
          words:
            code === "stage"
              ? why?.stage === "signoff"
                ? words.stage.signoff
                : words.stage.trial
              : words.why[code],
        })),
        stage: why?.stage ?? null,
        byRule:
          why?.route?.source === "rule" ? { ruleId: why.route.ruleId, words: words.byRule } : null,
      };
    },

    async pause(s, input) {
      const row = await controllable(s, input.serviceId);
      if (row.runStatus === "paused") {
        return { status: "already_paused", service: serviceControl(row) };
      }
      const updated = await pauseAgent(s.tx, {
        tenantId: s.tenantId,
        agentId: row.id,
        side: "client",
        by: s.asker.userId,
        reason: input.reason,
        until: input.until,
      }).catch(refusalOf);
      return { status: "paused", service: serviceControl(updated) };
    },

    async resume(s, input) {
      const row = await controllable(s, input.serviceId);
      if (row.runStatus !== "paused") return { status: "not_paused", service: serviceControl(row) };
      const updated = await resumeAgent(s.tx, {
        tenantId: s.tenantId,
        agentId: row.id,
        side: "client",
        by: s.asker.userId,
      }).catch(refusalOf);
      return { status: "resumed", service: serviceControl(updated) };
    },

    async draftChange(s, input) {
      return draftAccountChange(
        {
          tx: s.tx,
          tenantId: s.tenantId,
          asker: s.asker,
          agentId: s.call.agentId,
          agentVersionId: s.call.agentVersionId,
          runId: s.call.runId,
          locale: await localeOf(s),
          platform,
        },
        input,
      ).catch(refusalOf);
    },

    async passToLead(s, input) {
      // docs/plan.md §1.124: a request becomes an issue and an idea an ask, marked as Sloan's.
      const row = await raiseRequest(s.tx, s.tenantId, {
        text: input.text,
        subject: input.subject,
        serviceId: input.serviceId,
        raisedBy: s.asker.userId as string,
        kind: input.kind === "idea" ? "idea" : "problem",
        source: "sloan",
      }).catch(refusalOf);
      return { status: "passed", requestId: row.id };
    },
    // v0.19 (§10.15 "Talking to an owner"): an owner by its name, with its area's services.
    async owner(s, name) {
      // With no name: the owner this conversation is with (the account thread's subject).
      let subject: string | null = null;
      if (!name && s.asker.threadId) {
        const [t] = await s.tx
          .select({ subjectId: thread.subjectId })
          .from(thread)
          .where(and(eq(thread.id, s.asker.threadId), eq(thread.tenantId, s.tenantId)));
        subject = t?.subjectId ?? null;
        if (!subject) return null;
      }
      if (!name && !subject) return null;
      const [o] = await s.tx
        .select({ id: areaOwner.id, name: areaOwner.name, area: areaOwner.area })
        .from(areaOwner)
        .where(
          and(
            eq(areaOwner.tenantId, s.tenantId),
            subject
              ? eq(areaOwner.id, subject)
              : sql`lower(${areaOwner.name}) = ${(name ?? "").trim().replace(/^@/, "").toLowerCase()}`,
          ),
        );
      if (!o) return null;
      const locale = await tenantLocale(s.tx, s.tenantId);
      const mine = (await processesOf(s.tx, s.tenantId, platform)).filter((p) => p.area === o.area);
      const services = mine.map((p) => ({ id: p.agentId, name: p.name }));
      // What it did lately: its decisions on its processes' runs, in the portal's words.
      const ids = mine.map((p) => p.agentId);
      const since = new Date(Date.now() - 14 * 86_400_000);
      const decided = ids.length
        ? await s.tx
            .select({ action: oversightDecision.action, at: oversightDecision.createdAt })
            .from(oversightDecision)
            .innerJoin(
              run,
              and(
                eq(run.id, oversightDecision.runId),
                eq(run.tenantId, oversightDecision.tenantId),
              ),
            )
            .where(
              and(
                eq(oversightDecision.tenantId, s.tenantId),
                inArray(run.agentId, ids),
                eq(run.mode, "live"),
                // Its reviews only, not an agent's path choices (v0.17 §10.14).
                inArray(oversightDecision.cause, [...OVERSIGHT_CAUSES]),
                // Migration 0105: a decision that couldn't be used did nothing for the client.
                ne(oversightDecision.action, "not_used"),
                gte(oversightDecision.createdAt, since),
              ),
            )
            .orderBy(desc(oversightDecision.createdAt))
            .limit(10)
        : [];
      return {
        ...o,
        role: ownerRole(locale, o.area),
        services,
        recent: decided.map(
          (d) =>
            `${d.at.toISOString().slice(0, 10)}: ${ownerDid(locale, o.name, oversightLine(locale, { action: d.action as OversightAction }))}`,
        ),
      };
    },
  };
}
