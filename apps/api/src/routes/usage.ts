// Usage and reports (docs/plan.md §1.15). The back office reads usage per client, client agent and
// template, by month, with model cost (operator only, scoped to the clients the operator serves):
// the counts from the `usage_daily` rollup, cost and tokens from the call-level ledger
// (./usage-spend.ts, QA usage costs), so every table of the screen sums to the same total. The
// portal's activity report and service page count what the client's services
// did from the rows themselves: live runs, documents, changes made to its tools. They never carry
// cost, tokens or prompts (invariant 11): their contract schemas have no such fields.

import {
  type ActivityReport,
  type AnyStep,
  BACK_OFFICE_SPEND,
  type BackOfficeSpend,
  type BundleWorkflow,
  type ClientView,
  clientLabel,
  Decimal,
  MODEL_PROVIDER_NAMES,
  modelProvider,
  routes,
  type ServiceDetail,
  type ServiceNow,
  toNumeric,
  UNRECORDED_MODEL,
  USAGE_DAILY_MAX_DAYS,
  USAGE_MAX_DAYS,
  type UsageFigures,
  type UsageModelRow,
  type UsageReport,
  type UsageVendorRow,
} from "@countersign/core";
import {
  agent,
  agentVersion,
  billingUnitCost,
  connection,
  document,
  externalAction,
  inboxItem,
  narrowToTenant,
  run,
  stepRun,
  type Tx,
  tenant,
  tenantPack,
  usageDaily,
  usagePlatformDaily,
} from "@countersign/db";
import {
  and,
  type Column,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { Hono } from "hono";
import { ensureSeesAgent } from "../assigned";
import { type AppEnv, ensureClient, HttpError, mount, notFound } from "../http";
import {
  agentKpisNow,
  clientViewSql,
  parseClientView,
  readerLocale,
  readsDocumentsSql,
} from "../kpi/view";
import { tenantRow } from "../notify/people";
import type { Platform } from "../platform";
import { clientState, forClient, noRuns, OPEN_RUN, runCounts } from "../runs/client-status";
import { clientDescription, isLiveService } from "../weekly/stats";
import { runSummaries } from "./portal";
import {
  isBackOffice,
  providerFees,
  type ServiceLine,
  type ServiceMeasure,
  type SpendLine,
  serviceLines,
  servicePrice,
  spendLines,
} from "./usage-spend";
import { tokenReport } from "./usage-tokens";

// ── Days and months ──────────────────────────────────────────────────────────────────────────────

const DAY_MS = 86_400_000;
const dayMs = (day: string) => new Date(`${day}T00:00:00.000Z`).getTime();

/** `YYYY-MM-DD` of now in a time zone (UTC if the zone is unknown). */
export function todayIn(timezone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** The first day of the month `back` months before `day`'s month. */
export function monthStart(day: string, back = 0): string {
  const d = new Date(`${day.slice(0, 7)}-01T00:00:00.000Z`);
  d.setUTCMonth(d.getUTCMonth() - back);
  return d.toISOString().slice(0, 10);
}

/** Every `YYYY-MM` from `from`'s month to `to`'s, oldest first. */
export function monthsBetween(from: string, to: string): string[] {
  const months: string[] = [];
  for (let m = monthStart(from); m <= to; m = monthStart(m, -1)) months.push(m.slice(0, 7));
  return months;
}

/** A request's range: both ends inclusive, `from` not after `to`, at most USAGE_MAX_DAYS days. */
export function checkRange(from: string, to: string): void {
  if (from > to) throw new HttpError(422, "invalid_range", "from is after to");
  if ((dayMs(to) - dayMs(from)) / DAY_MS + 1 > USAGE_MAX_DAYS) {
    throw new HttpError(422, "invalid_range", `a range is at most ${USAGE_MAX_DAYS} days`);
  }
}

// ── Back office: usage and cost ──────────────────────────────────────────────────────────────────

interface Sum {
  runs: number;
  steps: number;
  documents: number;
  externalActions: number;
  tokensIn: number;
  tokensOut: number;
  cost: Decimal;
  /** §1.210: the vendors other than the models, at our unit costs. */
  services: Decimal;
}

const zero = (): Sum => ({
  runs: 0,
  steps: 0,
  documents: 0,
  externalActions: 0,
  tokensIn: 0,
  tokensOut: 0,
  cost: new Decimal(0),
  services: new Decimal(0),
});

function add(into: Sum, x: Sum): void {
  into.runs += x.runs;
  into.steps += x.steps;
  into.documents += x.documents;
  into.externalActions += x.externalActions;
  into.tokensIn += x.tokensIn;
  into.tokensOut += x.tokensOut;
  into.cost = into.cost.plus(x.cost);
  into.services = into.services.plus(x.services);
}

const figures = (s: Sum): UsageFigures => ({
  runs: s.runs,
  steps: s.steps,
  documents: s.documents,
  externalActions: s.externalActions,
  tokensIn: s.tokensIn,
  tokensOut: s.tokensOut,
  costUsd: toNumeric(s.cost),
  servicesUsd: toNumeric(s.services),
});

/** A row's total and its months, summed with decimal.js. */
class Series {
  readonly total = zero();
  readonly byMonth = new Map<string, Sum>();
  add(month: string, x: Sum): void {
    add(this.total, x);
    const m = this.byMonth.get(month) ?? zero();
    add(m, x);
    this.byMonth.set(month, m);
  }
  out(months: readonly string[]) {
    return {
      total: figures(this.total),
      byMonth: months.map((month) => ({
        month,
        figures: figures(this.byMonth.get(month) ?? zero()),
      })),
    };
  }
}

/** Highest cost first, then by name. */
const byCost = (a: { s: Series; name: string }, b: { s: Series; name: string }) =>
  b.s.total.cost.comparedTo(a.s.total.cost) || a.name.localeCompare(b.name);

const DAY = sql<string>`to_char(${usageDaily.day}, 'YYYY-MM-DD')`;
const PLATFORM_DAY = sql<string>`to_char(${usagePlatformDaily.day}, 'YYYY-MM-DD')`;

interface UsageQuery {
  client?: string | undefined;
  agent?: string | undefined;
  template?: string | undefined;
  from: string;
  to: string;
}

/** Every `YYYY-MM-DD` from `from` to `to`, inclusive. */
function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = dayMs(from); t <= dayMs(to); t += DAY_MS) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/** The usage_daily filters a report's query names (RLS holds the scope; the query says it too). */
function usageWhere(tenantIds: readonly string[], query: UsageQuery): SQL[] {
  const where: SQL[] = [
    inArray(usageDaily.tenantId, [...tenantIds]),
    gte(usageDaily.day, query.from),
    lte(usageDaily.day, query.to),
  ];
  if (query.client) where.push(eq(usageDaily.tenantId, query.client));
  if (query.agent) where.push(eq(usageDaily.agentId, query.agent));
  if (query.template) where.push(eq(agent.templateId, query.template));
  return where;
}

const VENDOR_NAME: Record<string, string> = { ...MODEL_PROVIDER_NAMES };

/** The vendor row of model spend no record names a model for. */
const UNRECORDED_VENDOR = "unrecorded";

/**
 * What the report counts from the usage_daily rollup: runs, steps, documents and changes, by
 * client, agent and day. Cost and tokens are never read from it (QA usage costs: they come from
 * `spendLines`, like every split of the report).
 */
async function countRows(tx: Tx, tenantIds: readonly string[], query: UsageQuery) {
  return tx
    .select({
      tenantId: usageDaily.tenantId,
      agentId: usageDaily.agentId,
      day: DAY,
      runs: sql<string>`sum(${usageDaily.runs})::text`,
      steps: sql<string>`sum(${usageDaily.steps})::text`,
      documents: sql<string>`sum(${usageDaily.documents})::text`,
      externalActions: sql<string>`sum(${usageDaily.externalActions})::text`,
    })
    .from(usageDaily)
    .innerJoin(
      agent,
      and(eq(agent.id, usageDaily.agentId), eq(agent.tenantId, usageDaily.tenantId)),
    )
    .where(and(...usageWhere(tenantIds, query)))
    .groupBy(usageDaily.tenantId, usageDaily.agentId, DAY);
}

/** v0.12 W1-H: the documents the clients read in the background (usage_platform_daily), by day. */
async function backgroundDocuments(tx: Tx, tenantIds: readonly string[], query: UsageQuery) {
  return tx
    .select({
      tenantId: usagePlatformDaily.tenantId,
      day: PLATFORM_DAY,
      documents: sql<string>`sum(${usagePlatformDaily.documents})::text`,
    })
    .from(usagePlatformDaily)
    .where(
      and(
        inArray(usagePlatformDaily.tenantId, [...tenantIds]),
        gte(usagePlatformDaily.day, query.from),
        lte(usagePlatformDaily.day, query.to),
        ...(query.client ? [eq(usagePlatformDaily.tenantId, query.client)] : []),
      ),
    )
    .groupBy(usagePlatformDaily.tenantId, PLATFORM_DAY);
}

/**
 * The report's splits by model and by vendor, from the same lines as its total: each model's
 * calls (the steps' usage no call record holds, and back-office answers that name no model, as
 * one line with no model), then each provider, the providers' fees passed on to the clients, and
 * Twilio's messages and the calls Twilio and ElevenLabs carry at our unit costs.
 */
// DECISION (QA usage costs): providers' fees (A2P registration) are not model cost: they are a
// vendor row of their own, never in the total, the clients' rows or the chart. Staging's
// "Twelve Thirty-Four" showed $35.50 of model cost for runs of $0.00 each: its texting
// registration fees ($4 brand + 2 × $15 vetting + $1.50 monthly), which usage_platform_daily sums
// into its cost.
async function usageSplits(
  tx: Tx,
  tenantIds: readonly string[],
  query: UsageQuery,
  lines: readonly SpendLine[],
  services: readonly ServiceLine[],
  price: ReturnType<typeof servicePrice>,
): Promise<Pick<UsageReport, "byModel" | "byVendor">> {
  const models = new Map<
    string,
    { provider: string; model: string; calls: number; unpriced: number; failed: number; s: Sum }
  >();
  for (const l of lines) {
    const provider = l.model === UNRECORDED_MODEL ? "" : modelProvider(l.model);
    const key = `${provider}\u0000${l.model}`;
    const m = models.get(key) ?? {
      provider,
      model: l.model,
      calls: 0,
      unpriced: 0,
      failed: 0,
      s: zero(),
    };
    m.calls += l.calls;
    m.unpriced += l.unpricedCalls;
    m.failed += l.failedCalls ?? 0;
    add(m.s, { ...zero(), tokensIn: l.tokensIn, tokensOut: l.tokensOut, cost: l.cost });
    models.set(key, m);
  }
  const byModel: UsageModelRow[] = [...models.values()]
    .sort((a, b) => b.s.cost.comparedTo(a.s.cost) || a.model.localeCompare(b.model))
    .map((m) => ({
      provider: m.provider,
      model: m.model,
      calls: m.calls,
      tokensIn: m.s.tokensIn,
      tokensOut: m.s.tokensOut,
      costUsd: toNumeric(m.s.cost),
      ...(m.unpriced > 0 ? { unpricedCalls: m.unpriced } : {}),
      ...(m.failed > 0 ? { failedCalls: m.failed } : {}),
    }));

  const providers = new Map<string, { calls: number; s: Sum }>();
  for (const m of models.values()) {
    const id = m.provider || UNRECORDED_VENDOR;
    const p = providers.get(id) ?? { calls: 0, s: zero() };
    p.calls += m.calls;
    add(p.s, m.s);
    providers.set(id, p);
  }
  const byVendor: UsageVendorRow[] = [...providers]
    .sort(([, a], [, b]) => b.s.cost.comparedTo(a.s.cost))
    .map(([id, p]) => ({
      id,
      name:
        id === UNRECORDED_VENDOR
          ? "Model calls not itemised"
          : (VENDOR_NAME[id] ?? id.charAt(0).toUpperCase() + id.slice(1)),
      costUsd: toNumeric(p.s.cost),
      estimated: false,
      calls: p.calls,
      tokensIn: p.s.tokensIn,
      tokensOut: p.s.tokensOut,
    }));

  const fees = await providerFees(tx, tenantIds, query);
  if (fees.length > 0) {
    byVendor.push({
      id: "provider_fees",
      name: "Twilio fees (texting registration)",
      costUsd: toNumeric(fees.reduce((sum, f) => sum.plus(f.cost), new Decimal(0))),
      estimated: false,
      fees: fees.reduce((sum, f) => sum + f.fees, 0),
    });
  }

  // §1.210: each vendor other than the models, from the same service lines as the rows' figures,
  // priced at our unit costs (an estimate; `costUsd` null when the measure has no unit cost).
  const quantities = new Map<ServiceMeasure, number>();
  for (const l of services)
    quantities.set(l.measure, (quantities.get(l.measure) ?? 0) + l.quantity);
  const priced = (measure: ServiceMeasure) => {
    const q = quantities.get(measure) ?? 0;
    const p = price(measure, q);
    return p ? toNumeric(p) : null;
  };
  const vendors: {
    id: string;
    name: string;
    measure: ServiceMeasure;
    field: keyof UsageVendorRow;
  }[] = [
    { id: "twilio", name: "Twilio (texts and WhatsApp)", measure: "messages", field: "messages" },
    {
      id: "calls",
      name: "Twilio and ElevenLabs (calls)",
      measure: "call_seconds",
      field: "callSeconds",
    },
    { id: "resend", name: "Resend (email)", measure: "emails", field: "emails" },
    {
      id: "browser_run",
      name: "Browser Run (website logins)",
      measure: "browser_seconds",
      field: "browserSeconds",
    },
    {
      id: "twilio_verify",
      name: "Twilio Verify (sign-in codes)",
      measure: "verifications",
      field: "verifications",
    },
    {
      id: "plaid",
      name: "Plaid (bank feeds)",
      measure: "bank_item_months",
      field: "bankItemMonths",
    },
  ];
  for (const v of vendors) {
    const q = quantities.get(v.measure) ?? 0;
    if (q > 0) {
      byVendor.push({
        id: v.id,
        name: v.name,
        costUsd: priced(v.measure),
        estimated: true,
        [v.field]: q,
      });
    }
  }
  return { byModel, byVendor };
}

async function usageReport(
  tx: Tx,
  tenantIds: readonly string[],
  query: UsageQuery,
): Promise<UsageReport> {
  const months = monthsBetween(query.from, query.to);
  const days = daysBetween(query.from, query.to);
  const daily = days.length <= USAGE_DAILY_MAX_DAYS;
  const narrowed = Boolean(query.agent || query.template);
  const all = new Series();
  const perDay = new Map<string, Sum>();
  const empty: UsageReport = {
    from: query.from,
    to: query.to,
    months,
    ...all.out(months),
    clients: [],
    agents: [],
    templates: [],
    ...(daily ? { byDay: days.map((day) => ({ day, figures: figures(zero()) })) } : {}),
    byModel: [],
    byVendor: [],
  };
  if (tenantIds.length === 0) return empty;

  // QA (usage costs): one source for cost and tokens (the lines), one for the counts (the
  // rollups), over the same UTC days and filters.
  const [lines, counts, platform, services, units] = await Promise.all([
    spendLines(tx, tenantIds, query),
    countRows(tx, tenantIds, query),
    narrowed ? Promise.resolve([]) : backgroundDocuments(tx, tenantIds, query),
    serviceLines(tx, tenantIds, query),
    tx.select().from(billingUnitCost),
  ]);
  const price = servicePrice(units);
  const splits = await usageSplits(tx, tenantIds, query, lines, services, price);

  const agentIds = [
    ...new Set([
      ...counts.map((r) => r.agentId),
      ...lines.flatMap((l) => l.agentId ?? []),
      ...services.flatMap((l) => (l.ours ? [] : (l.agentId ?? []))),
    ]),
  ];
  const agents =
    agentIds.length > 0
      ? await tx
          .select({
            id: agent.id,
            tenantId: agent.tenantId,
            slug: agent.slug,
            name: agent.name,
            templateId: agent.templateId,
            testCopy: agent.testCopy,
          })
          .from(agent)
          .where(and(inArray(agent.id, agentIds), inArray(agent.tenantId, [...tenantIds])))
      : [];
  const templateIds = [
    ...new Set(agents.map((a) => a.templateId).filter((v): v is string => v !== null)),
  ];
  // Templates have no client (tenant_id null): operator sessions see them (ARCHITECTURE §4).
  const templates =
    templateIds.length > 0
      ? await tx
          .select({ id: agent.id, slug: agent.slug, name: agent.name })
          .from(agent)
          .where(and(inArray(agent.id, templateIds), isNull(agent.tenantId)))
      : [];
  const clientIds = [
    ...new Set([
      ...counts.map((r) => r.tenantId),
      ...platform.map((r) => r.tenantId),
      ...lines.flatMap((l) => (isBackOffice(l) || !l.tenantId ? [] : [l.tenantId])),
      ...services.flatMap((l) => (l.ours || !l.tenantId ? [] : [l.tenantId])),
    ]),
  ];
  const clients =
    clientIds.length > 0
      ? await tx
          .select({ id: tenant.id, name: tenant.name })
          .from(tenant)
          .where(inArray(tenant.id, clientIds))
      : [];

  const clientSeries = new Map<string, Series>();
  const agentSeries = new Map<string, Series>();
  const templateSeries = new Map<
    string,
    { s: Series; clients: Set<string>; agents: Set<string> }
  >();
  const agentOf = new Map(agents.map((a) => [a.id, a]));
  const background = new Series();
  const backOffice = new Series();
  const backOfficeLines = new Map<BackOfficeSpend, { answers: number; cost: Decimal }>();

  /** Adds a cell to the total, the chart, and the rows it belongs to. */
  const put = (
    day: string,
    x: Sum,
    at: { tenantId: string | null; agentId: string | null; kind: "agent" | "client" | "office" },
  ) => {
    const month = day.slice(0, 7);
    all.add(month, x);
    const s = perDay.get(day) ?? zero();
    add(s, x);
    perDay.set(day, s);
    if (at.kind === "office") {
      backOffice.add(month, x);
      return;
    }
    if (at.tenantId) {
      const c = clientSeries.get(at.tenantId) ?? new Series();
      c.add(month, x);
      clientSeries.set(at.tenantId, c);
    }
    if (at.kind === "client") {
      background.add(month, x);
      return;
    }
    if (!at.agentId) return;
    const a = agentSeries.get(at.agentId) ?? new Series();
    a.add(month, x);
    agentSeries.set(at.agentId, a);
    const templateId = agentOf.get(at.agentId)?.templateId;
    if (templateId && at.tenantId) {
      const t = templateSeries.get(templateId) ?? {
        s: new Series(),
        clients: new Set<string>(),
        agents: new Set<string>(),
      };
      t.s.add(month, x);
      t.clients.add(at.tenantId);
      t.agents.add(at.agentId);
      templateSeries.set(templateId, t);
    }
  };

  for (const r of counts) {
    put(
      r.day,
      {
        ...zero(),
        runs: Number(r.runs),
        steps: Number(r.steps),
        documents: Number(r.documents),
        externalActions: Number(r.externalActions),
      },
      { tenantId: r.tenantId, agentId: r.agentId, kind: "agent" },
    );
  }
  for (const r of platform) {
    put(
      r.day,
      { ...zero(), documents: Number(r.documents) },
      { tenantId: r.tenantId, agentId: null, kind: "client" },
    );
  }
  for (const l of lines) {
    const x: Sum = { ...zero(), tokensIn: l.tokensIn, tokensOut: l.tokensOut, cost: l.cost };
    if (isBackOffice(l)) {
      put(l.day, x, { tenantId: null, agentId: null, kind: "office" });
      const id = l.source as BackOfficeSpend;
      const b = backOfficeLines.get(id) ?? { answers: 0, cost: new Decimal(0) };
      b.answers += l.calls;
      b.cost = b.cost.plus(l.cost);
      backOfficeLines.set(id, b);
    } else if (l.agentId) {
      put(l.day, x, { tenantId: l.tenantId, agentId: l.agentId, kind: "agent" });
    } else {
      put(l.day, x, { tenantId: l.tenantId, agentId: null, kind: "client" });
    }
  }

  // §1.210: what the other vendors cost, beside each row's model cost; ours is the back office's.
  for (const l of services) {
    const cost = price(l.measure, l.quantity);
    if (!cost || cost.isZero()) continue;
    const x: Sum = { ...zero(), services: cost };
    if (l.ours) {
      put(l.day, x, { tenantId: null, agentId: null, kind: "office" });
      const b = backOfficeLines.get("services") ?? { answers: 0, cost: new Decimal(0) };
      b.answers += l.measure === "browser_seconds" ? 0 : l.quantity;
      b.cost = b.cost.plus(cost);
      backOfficeLines.set("services", b);
    } else if (l.agentId) {
      put(l.day, x, { tenantId: l.tenantId, agentId: l.agentId, kind: "agent" });
    } else {
      put(l.day, x, { tenantId: l.tenantId, agentId: null, kind: "client" });
    }
  }

  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const template = new Map(templates.map((t) => [t.id, t]));
  return {
    from: query.from,
    to: query.to,
    months,
    ...all.out(months),
    ...(narrowed ? {} : { background: background.out(months) }),
    ...(narrowed
      ? {}
      : {
          backOffice: {
            ...backOffice.out(months),
            lines: BACK_OFFICE_SPEND.flatMap((id) => {
              const b = backOfficeLines.get(id);
              return b ? [{ id, answers: b.answers, costUsd: toNumeric(b.cost) }] : [];
            }),
          },
        }),
    ...(daily
      ? { byDay: days.map((day) => ({ day, figures: figures(perDay.get(day) ?? zero()) })) }
      : {}),
    byModel: splits.byModel ?? [],
    byVendor: splits.byVendor ?? [],
    clients: [...clientSeries]
      .map(([id, s]) => ({ id, name: clientName.get(id) ?? "", s }))
      .sort(byCost)
      .map(({ id, name, s }) => ({ id, name, ...s.out(months) })),
    agents: [...agentSeries]
      .flatMap(([id, s]) => {
        const a = agentOf.get(id);
        return a ? [{ a, name: a.name, s }] : [];
      })
      .sort(byCost)
      .map(({ a, s }) => {
        const t = a.templateId ? template.get(a.templateId) : undefined;
        return {
          id: a.id,
          slug: a.slug,
          name: a.name,
          client: { id: a.tenantId as string, name: clientName.get(a.tenantId as string) ?? "" },
          template: t ? { id: t.id, slug: t.slug, name: t.name } : null,
          testCopy: a.testCopy,
          ...s.out(months),
        };
      }),
    templates: [...templateSeries]
      .flatMap(([id, v]) => {
        const t = template.get(id);
        return t ? [{ t, name: t.name, ...v }] : [];
      })
      .sort(byCost)
      .map(({ t, s, clients, agents }) => ({
        id: t.id,
        slug: t.slug,
        name: t.name,
        clients: clients.size,
        agents: agents.size,
        ...s.out(months),
      })),
  };
}

// ── Portal: activity ─────────────────────────────────────────────────────────────────────────────

type Runs = ActivityReport["runs"];

const serviceName = (a: { serviceName: string | null; name: string }) => a.serviceName ?? a.name;

/**
 * A client's services: its client agents that have gone live (active or paused now, or retired
 * after), never drafts, agents in testing or a template's test copy.
 */
// DECISION: a retired service keeps its page, so links from old runs and reports still open.
export const isService = (tenantId: string) =>
  and(
    eq(agent.tenantId, tenantId),
    eq(agent.kind, "client"),
    eq(agent.testCopy, false),
    inArray(agent.runStatus, ["active", "paused", "retired"]),
  ) as SQL;

async function clientTimezone(tx: Tx, tenantId: string): Promise<string> {
  const [t] = await tx
    .select({ timezone: tenant.timezone })
    .from(tenant)
    .where(eq(tenant.id, tenantId));
  if (!t) throw notFound("client");
  return t.timezone;
}

// QA round 1: read = extracted (attributed to a service through the agent version that read it),
// or worked on by a live run started in the period (the document that started it, e.g. an invoice
// read on upload that the Bill clerk then matched). One definition for the total and each service,
// so a service's count is never above the total; the Table counts with it too.
/** The documents read in `[lo, hi)`: rows of `agent_id`, `document_id` and when (`at`). */
export function documentsReadSql(tenantId: string, lo: SQL, hi: SQL): SQL {
  return sql`
    select av.agent_id, de.document_id::text as document_id, de.created_at as at
      from doc_extraction de
      left join agent_version av on av.id = de.agent_version_id and av.tenant_id = de.tenant_id
     where de.tenant_id = ${tenantId} and de.created_at >= ${lo} and de.created_at < ${hi}
    union
    select r.agent_id, r.trigger->'payload'->>'documentId', r.created_at
      from run r
     where r.tenant_id = ${tenantId} and r.mode = 'live' and r.created_at >= ${lo} and r.created_at < ${hi}
       and jsonb_typeof(r.trigger->'payload'->'documentId') = 'string'
       and exists (select 1 from document d
                    where d.tenant_id = r.tenant_id
                      and d.id::text = r.trigger->'payload'->>'documentId')`;
}

/**
 * What a client's services did between two of its days (inclusive, in its time zone): live runs by
 * how they ended, documents received and read, changes made to its tools by connector.
 */
// DECISION: the portal's figures are counted from the rows, not from usage_daily: the rollup is the
// operator's ledger (UTC days, test runs included), while a client's report is its own days and
// live work only. Documents read by a test run still count as read: the document was read.
export async function activity(
  tx: Tx,
  platform: Platform,
  input: { tenantId: string; timezone: string; from: string; to: string; service?: string },
): Promise<ActivityReport> {
  const t = input.tenantId;
  const lo = sql`((${input.from})::date)::timestamp at time zone ${input.timezone}`;
  const hi = sql`((${input.to})::date + 1)::timestamp at time zone ${input.timezone}`;
  const inPeriod = (col: Column) => and(gte(col, lo), lt(col, hi)) as SQL;
  const svc = input.service;

  // audit-plan 6.1: the six reads are independent; they are asked together.
  const [counts, [received], readRows, actionRows, agents, packs] = await Promise.all([
    // QA round 1: runs started in the period by the client's states (waiting = on the client).
    runCounts(tx, t, { lo, hi }, svc ? [eq(run.agentId, svc)] : []),
    tx
      .select({ n: sql<string>`count(*)::text` })
      .from(document)
      .where(and(eq(document.tenantId, t), inPeriod(document.receivedAt))),
    tx.execute<{ agentId: string | null; documentId: string }>(sql`
      select read.agent_id as "agentId", read.document_id as "documentId"
        from (${documentsReadSql(t, lo, hi)}) read
       ${svc ? sql`where read.agent_id = ${svc}` : sql``}`),
    tx
      .select({
        agentId: run.agentId,
        connector: connection.connector,
        n: sql<string>`count(*)::text`,
      })
      .from(externalAction)
      .innerJoin(
        connection,
        and(
          eq(connection.id, externalAction.connectionId),
          eq(connection.tenantId, externalAction.tenantId),
        ),
      )
      .leftJoin(
        run,
        and(eq(run.id, externalAction.runId), eq(run.tenantId, externalAction.tenantId)),
      )
      .where(
        and(
          eq(externalAction.tenantId, t),
          eq(externalAction.status, "done"),
          inPeriod(externalAction.executedAt),
          or(isNull(run.mode), eq(run.mode, "live")),
          ...(svc ? [eq(run.agentId, svc)] : []),
        ),
      )
      .groupBy(run.agentId, connection.connector),
    tx
      .select({
        id: agent.id,
        name: agent.name,
        serviceName: agent.serviceName,
        runStatus: agent.runStatus,
      })
      .from(agent)
      .where(and(isService(t), ...(svc ? [eq(agent.id, svc)] : [])))
      .orderBy(agent.slug),
    tx
      .select({ pack: tenantPack.pack })
      .from(tenantPack)
      .where(eq(tenantPack.tenantId, t))
      .orderBy(tenantPack.pack),
  ]);
  const readList = [...readRows];
  const readTotal = new Set(readList.map((r) => r.documentId)).size;
  const readByAgent = new Map<string, Set<string>>();
  for (const r of readList) {
    if (!r.agentId) continue;
    const docs = readByAgent.get(r.agentId) ?? new Set<string>();
    docs.add(r.documentId);
    readByAgent.set(r.agentId, docs);
  }

  const runs = counts.all;
  const perService = new Map<string, { runs: Runs; documentsRead: number; actions: number }>();
  const entry = (id: string) => {
    const e = perService.get(id) ?? { runs: noRuns(), documentsRead: 0, actions: 0 };
    perService.set(id, e);
    return e;
  };
  for (const [agentId, r] of counts.byAgent) entry(agentId).runs = r;
  for (const [agentId, docs] of readByAgent) entry(agentId).documentsRead = docs.size;
  const byConnector = new Map<string, number>();
  let actions = 0;
  for (const r of actionRows) {
    const n = Number(r.n);
    actions += n;
    byConnector.set(r.connector, (byConnector.get(r.connector) ?? 0) + n);
    if (r.agentId) entry(r.agentId).actions += n;
  }

  // Services shown: those still offered (active or paused), and any other that worked this period.
  const services = agents
    .filter((a) => a.runStatus === "active" || a.runStatus === "paused" || perService.has(a.id))
    .map((a) => {
      const e = perService.get(a.id) ?? { runs: noRuns(), documentsRead: 0, actions: 0 };
      return { id: a.id, name: serviceName(a), ...e };
    });

  return {
    from: input.from,
    to: input.to,
    timezone: input.timezone,
    runs,
    documents: { received: Number(received?.n ?? "0"), read: readTotal },
    actions: {
      total: actions,
      byConnector: [...byConnector]
        .map(([connector, count]) => ({
          connector,
          name: platform.connectors.get(connector)?.manifest.name ?? connector,
          count,
        }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    },
    services,
    packs: packs.map((p) => p.pack),
  };
}

// ── What a service is doing now (audit-plan 6.1, 6.6) ──────────────────────────────────────────

type AnyWorkflow = BundleWorkflow["workflow"];
type AgentRow = typeof agent.$inferSelect;

/** A service's latest live run, its current step and what it has going: one row per service. */
export interface AgentNowRow {
  agentId: string;
  /** The agent's row. */
  agent: AgentRow;
  /** Its live version's client view (a path into the bundle, checked), null without one. */
  view: ClientView | null;
  /** Its live version starts from documents (`readsDocuments`, read in SQL). */
  readsDocuments: boolean;
  latest: {
    id: string;
    status: string;
    agentVersionId: string;
    workflowSlug: string;
    createdAt: Date;
    startedAt: Date | null;
    finishedAt: Date | null;
  } | null;
  step: { nodeId: string; startedAt: Date | null } | null;
  /** The top-level steps of the latest run's workflow, read only while it has a current step. */
  steps: readonly AnyStep[] | null;
  /** The oldest open Desk item of the latest run for the client: it waits on you since then. */
  waitingSince: Date | null;
  runsNow: { running: number; waitingOnYou: number };
}

/**
 * Every service's (or one's) latest live run, the run's current step, whether it waits on the
 * client and its open runs, in one statement whatever the number of services.
 */
// DECISION (audit-plan 6.1): lateral subqueries per service replace a loop of three or four reads
// per agent. The definitions are the ones the loop used: the latest live run by creation, its
// newest running or waiting step, "waits on you" as `clientWaits` and open runs as
// `openRunsByAgent` (runs/client-status.ts).
export async function agentsNow(
  tx: Tx,
  tenantId: string,
  /** Which agents: the Table's services (the default), or one service by id. */
  which: { service: string } | null = null,
): Promise<AgentNowRow[]> {
  const latest = tx
    .select({
      id: run.id,
      status: run.status,
      agentVersionId: run.agentVersionId,
      workflowSlug: run.workflowSlug,
      createdAt: run.createdAt,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
    })
    .from(run)
    .where(and(eq(run.tenantId, agent.tenantId), eq(run.agentId, agent.id), eq(run.mode, "live")))
    .orderBy(desc(run.createdAt))
    .limit(1)
    .as("latest");
  const current = tx
    .select({ nodeId: stepRun.nodeId, startedAt: stepRun.startedAt })
    .from(stepRun)
    .where(
      and(
        eq(stepRun.tenantId, agent.tenantId),
        sql`${stepRun.runId} = ${latest.id}`,
        inArray(latest.status, OPEN_RUN),
        inArray(stepRun.status, ["running", "waiting"]),
      ),
    )
    .orderBy(desc(stepRun.startedAt))
    .limit(1)
    .as("current");
  const waits = tx
    .select({
      since: sql<Date | null>`min(${inboxItem.createdAt})`.mapWith(inboxItem.createdAt).as("since"),
    })
    .from(inboxItem)
    .where(
      and(
        eq(inboxItem.tenantId, agent.tenantId),
        sql`${inboxItem.runId} = ${latest.id}`,
        inArray(latest.status, OPEN_RUN),
        eq(inboxItem.status, "open"),
        forClient(),
      ),
    )
    .as("waits");
  const going = tx
    .select({
      waiting: sql<number>`(count(*) filter (where ${clientState} = 'waiting'))::int`.as("waiting"),
      running: sql<number>`(count(*) filter (where ${clientState} <> 'waiting'))::int`.as(
        "running",
      ),
    })
    .from(run)
    .where(
      and(
        eq(run.tenantId, agent.tenantId),
        eq(run.agentId, agent.id),
        eq(run.mode, "live"),
        inArray(run.status, OPEN_RUN),
      ),
    )
    .as("going");
  const rows = await tx
    .select({
      agentId: agent.id,
      agent,
      view: clientViewSql,
      readsDocuments: readsDocumentsSql,
      latest: {
        id: latest.id,
        status: latest.status,
        agentVersionId: latest.agentVersionId,
        workflowSlug: latest.workflowSlug,
        createdAt: latest.createdAt,
        startedAt: latest.startedAt,
        finishedAt: latest.finishedAt,
      },
      step: { nodeId: current.nodeId, startedAt: current.startedAt },
      // The top-level steps of the run's workflow, only while it has a current step: a path into
      // its version's bundle, never the bundle.
      steps: sql<AnyStep[] | null>`(select w -> 'workflow' -> 'steps'
          from ${agentVersion} av cross join jsonb_array_elements(av.bundle -> 'workflows') w
         where av.id = ${latest.agentVersionId} and av.tenant_id = ${agent.tenantId}
           and w ->> 'slug' = ${latest.workflowSlug} and ${current.nodeId} is not null
         limit 1)`,
      waitingSince: waits.since,
      waiting: going.waiting,
      running: going.running,
    })
    .from(agent)
    // The live version, for its client view and documents flag only (JSON paths, not the bundle).
    .leftJoin(
      agentVersion,
      and(eq(agentVersion.id, agent.liveVersionId), eq(agentVersion.tenantId, agent.tenantId)),
    )
    .leftJoinLateral(latest, sql`true`)
    .leftJoinLateral(current, sql`true`)
    .leftJoinLateral(waits, sql`true`)
    .leftJoinLateral(going, sql`true`)
    .where(which ? and(isService(tenantId), eq(agent.id, which.service)) : isLiveService(tenantId))
    .orderBy(agent.slug);
  return rows.map((r) => ({
    agentId: r.agentId,
    agent: r.agent,
    view: r.agent.liveVersionId ? parseClientView(r.agent.liveVersionId, r.view) : null,
    readsDocuments: r.readsDocuments === true,
    latest: r.latest?.id ? (r.latest as NonNullable<AgentNowRow["latest"]>) : null,
    step: r.step?.nodeId ? (r.step as NonNullable<AgentNowRow["step"]>) : null,
    steps: Array.isArray(r.steps) ? r.steps : null,
    waitingSince: r.waitingSince ?? null,
    runsNow: { running: Number(r.running ?? 0), waitingOnYou: Number(r.waiting ?? 0) },
  }));
}

/** The workflows of the versions asked for, by version id and slug, in one read (no whole bundle). */
export async function workflowsOf(
  tx: Tx,
  tenantId: string,
  versionIds: Iterable<string>,
): Promise<Map<string, Map<string, AnyWorkflow>>> {
  const ids = [...new Set(versionIds)];
  if (ids.length === 0) return new Map();
  const rows = await tx
    .select({
      id: agentVersion.id,
      workflows: sql<BundleWorkflow[] | null>`${agentVersion.bundle} -> 'workflows'`,
    })
    .from(agentVersion)
    .where(and(eq(agentVersion.tenantId, tenantId), inArray(agentVersion.id, ids)));
  return new Map(
    rows.map((r) => [r.id, new Map((r.workflows ?? []).map((w) => [w.slug, w.workflow]))]),
  );
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** A service's `now` as the Table shows it, from its row. */
export function serviceNow(r: AgentNowRow): ServiceNow | null {
  const latest = r.latest;
  if (!latest) return null;
  const active = (OPEN_RUN as readonly string[]).includes(latest.status);
  let step: ServiceNow["step"] = null;
  let since = active ? iso(latest.startedAt ?? latest.createdAt) : iso(latest.finishedAt);
  if (active) {
    if (r.steps && r.step) {
      const top = r.step.nodeId.split(":")[0] ?? r.step.nodeId;
      // The workflow's top-level steps; its End cards are where it finishes, not steps to count.
      const work = r.steps.filter((s) => s.kind !== "end");
      const index = work.findIndex((s) => s.id === top);
      const s = work[index];
      if (s) step = { index: index + 1, total: work.length, label: clientLabel(s) };
      since = iso(r.step.startedAt) ?? since;
    }
    if (r.waitingSince) since = r.waitingSince.toISOString();
  }
  return {
    runId: latest.id,
    status: latest.status,
    step,
    since,
    waitingOnYou: active && r.waitingSince !== null,
  };
}

// ── Routes ───────────────────────────────────────────────────────────────────────────────────────

export function usageRouteHandlers(app: Hono<AppEnv>): void {
  mount(app, routes.opsUsage, async ({ tx, tenantIds, query }) => {
    // DECISION: the back office's default range is the last six months (this one and the five
    // before), in UTC days like the rollup; a range spans at most USAGE_MAX_DAYS days.
    const to = query.to ?? new Date().toISOString().slice(0, 10);
    const from = query.from ?? monthStart(to, 5);
    checkRange(from, to);
    return usageReport(tx, tenantIds, { ...query, from, to });
  });

  // Owner, 2026-11-06, kept 2026-11-16 (docs/plan.md §1.115): tokens by client, agent, model and
  // action, over the same period and client as the usage report.
  mount(app, routes.opsUsageTokens, async ({ tx, tenantIds, query }) => {
    // DECISION: this month so far by default (UTC), the period an operator checks spend in; the
    // Usage screen always sends its own period.
    const to = query.to ?? new Date().toISOString().slice(0, 10);
    const from = query.from ?? monthStart(to);
    checkRange(from, to);
    return tokenReport(tx, tenantIds, { ...query, from, to });
  });

  mount(app, routes.portalActivityReport, async ({ tx, tenantIds, query, services }) => {
    const tenantId = tenantIds[0] as string;
    const timezone = await clientTimezone(tx, tenantId);
    // DECISION: the portal's default period is this month so far, in the client's time zone.
    const to = query.to ?? todayIn(timezone);
    const from = query.from ?? monthStart(to);
    checkRange(from, to);
    if (query.service) {
      const [a] = await tx
        .select({ id: agent.id })
        .from(agent)
        .where(and(isService(tenantId), eq(agent.id, query.service)));
      if (!a) throw notFound("service");
    }
    return activity(tx, services.platform, {
      tenantId,
      timezone,
      from,
      to,
      ...(query.service ? { service: query.service } : {}),
    });
  });

  mount(app, routes.portalService, async ({ tx, tenantIds, params, services, session, agents }) => {
    // §1.122: an agent off a limited client user's list is "not found", as another client's.
    ensureSeesAgent(agents, params.id);
    return serviceDetail(tx, services.platform, {
      tenantId: tenantIds[0] as string,
      serviceId: params.id,
      readerId: session.user.id,
    });
  });

  // §1.163 (owner, 2026-11-20): what the client sees for one of its agents, opened in the back
  // office. The portal's own answer, read with withTenant's scope for that one client.
  // DECISION: the portal page's own function under narrowToTenant (the request already holds the
  // one pooled connection, so no withTenant beside it), for a client the operator serves (another
  // is "not found"). It only reads; its KPI labels are in the client's language (no reader), as
  // the client's people see them unless one chose another.
  mount(app, routes.opsClientAgentView, async (ctx) => {
    ensureClient(ctx, ctx.params.id);
    const { params, services } = ctx;
    return narrowToTenant(ctx.tx, params.id, (tx) =>
      serviceDetail(tx, services.platform, {
        tenantId: params.id,
        serviceId: params.agentId,
        readerId: null,
      }),
    );
  });
}

/**
 * The client's packs this agent works in, whose reports its page shows (staging, 2026-11-30: an
 * agent's page showed every report of every pack the client has on, Price watch and Website on an
 * expense agent). A pack counts when the agent is in the pack's area, or its live version names
 * one of the pack's tools (`"<pack>.`); an agent in no pack's area that uses none shows none.
 */
// DECISION: read from the live version in SQL (a text search per pack, the bundle never leaves
// the database); the area alone would miss an agent filed under another area that uses the pack.
export async function agentPacks(
  tx: Tx,
  platform: Pick<Platform, "packs">,
  a: { area: string | null; liveVersionId: string | null; tenantId: string | null },
  enabled: readonly string[],
): Promise<string[]> {
  if (enabled.length === 0) return [];
  const areaOf = (id: string) => platform.packs.find((p) => p.manifest.id === id)?.manifest.area;
  const byArea = enabled.filter((id) => a.area !== null && areaOf(id) === a.area);
  const rest = enabled.filter((id) => !byArea.includes(id));
  if (rest.length === 0 || !a.liveVersionId || !a.tenantId) return byArea;
  const [row] = await tx
    .select(
      Object.fromEntries(
        rest.map((id, i) => [
          `p${i}`,
          sql<boolean>`position(${`"${id}.`} in ${agentVersion.bundle}::text) > 0`,
        ]),
      ),
    )
    .from(agentVersion)
    .where(and(eq(agentVersion.id, a.liveVersionId), eq(agentVersion.tenantId, a.tenantId)));
  const used = rest.filter(
    (_, i) => (row as Record<string, unknown> | undefined)?.[`p${i}`] === true,
  );
  return enabled.filter((id) => byArea.includes(id) || used.includes(id));
}

/**
 * One service as the client's portal shows it (`portalService`): what it does, this month's
 * activity, its recent runs, what it is doing now and its KPIs; never its bundle, instructions,
 * prompts or cost (invariant 11). `tx` sees exactly the one client.
 */
export async function serviceDetail(
  tx: Tx,
  platform: Platform,
  input: { tenantId: string; serviceId: string; readerId: string | null },
): Promise<ServiceDetail> {
  const { tenantId } = input;
  // audit-plan 6.6: the agent with what it is doing now and one projection of its live bundle
  // (its client view and whether it reads documents), never the whole bundle; then the rest
  // asked together.
  const [[row], t] = await Promise.all([
    agentsNow(tx, tenantId, { service: input.serviceId }),
    tenantRow(tx, tenantId),
  ]);
  if (!row) throw notFound("service");
  if (!t) throw notFound("client");
  const a = row.agent;
  const timezone = t.timezone;
  const now = new Date();
  const to = todayIn(timezone, now);
  const from = monthStart(to);
  const view = row.view;
  const [report, recentRuns, kpis] = await Promise.all([
    activity(tx, platform, { tenantId, timezone, from, to, service: a.id }),
    runSummaries(tx, tenantId, [eq(run.agentId, a.id)], 10, platform),
    view && view.kpis.length > 0
      ? agentKpisNow(tx, a, view, { locale: readerLocale(t, input.readerId), timezone, now })
      : Promise.resolve([]),
  ]);
  const mine = report.services.find((s) => s.id === a.id);
  // UI cleanup: the template's slug (a name, never its bundle) keys the page's own view.
  // DECISION: it is the slug the client agent carries: a fork takes its template's slug unless
  // the operator names another (opsFork), and template rows are not readable under the client's
  // RLS (tenant_id null is the operator's alone), so no lookup of the template row is made.
  const template = a.templateId ? a.slug : null;
  return {
    service: {
      id: a.id,
      name: serviceName(a),
      description: clientDescription(a),
      status: a.runStatus ?? "draft",
    },
    thisMonth: {
      from,
      to,
      runs: mine?.runs ?? noRuns(),
      documentsRead: mine?.documentsRead ?? 0,
      actions: mine?.actions ?? 0,
    },
    recentRuns,
    packs: await agentPacks(tx, platform, a, report.packs),
    template,
    readsDocuments: row.readsDocuments,
    stage: a.stage,
    now: serviceNow(row),
    runsNow: row.runsNow,
    kpis,
  };
}
