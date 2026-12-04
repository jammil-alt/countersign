// Reconciliations kept (docs/plan.md §1.80): each side built from its source (the bank feed, a
// step's figures such as QuickBooks' register or a statement read, or named bank transactions),
// the pair's last sign-off carried in, the engine run, and the result stored with its items and
// matches. Then the model's proposals and a person's decisions on the card, the residual worked
// out again after each, and the sign-off, only when explained.

import {
  BANK_TO_LEDGER,
  CurrencyCode,
  DECIMAL_RE,
  dec,
  isoToday,
  once,
  toNumeric,
} from "@countersign/core";
import {
  carriedInto,
  type KeptItem,
  keepReconciliation,
  liveMatchRules,
  decideReconciliation as platformDecideReconciliation,
  reconciliationOf as platformReconciliationOf,
  reconciliationView as platformReconciliationView,
  proposeReconciliationMatch,
  type ReconciliationDecisionInput,
  ReconciliationRefusal,
  reconciliationSummary,
  type Tx,
  tenant,
} from "@countersign/db";
import { and, asc, eq, gt, inArray, lte, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { PACK_ID } from "../ids";
import { PackRefusal } from "../pack";
import { bankAccountLink, bankTxn } from "../schema";
import {
  DEFAULT_RECON_SETTINGS,
  type EngineLabel,
  type ReconItem,
  type ReconSettings,
  type ReconSide,
  reconcile,
} from "./engine";

/** The area Bookkeeping's reconciliations are kept under (owner, 2026-11-28). */
export const BOOKKEEPING_AREA = PACK_ID;

// PLATFORM_QA INPUT-4: core's limit, what `numeric(14,4)` holds, refused plainly at the door.
export const ReconMoney = z
  .string()
  .regex(DECIMAL_RE, "an amount of at most 10 digits before the point and 4 after, like -12.50");
const Money = ReconMoney;
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date, yyyy-mm-dd");

export const GivenItem = z.object({
  id: z.string().min(1).max(200),
  date: Day.nullable().optional(),
  effect: Money,
  reference: z.string().max(200).nullable().optional(),
  description: z.string().max(500).nullable().optional(),
});

// The codes a given side's currency may name: ISO 4217's, as the runtime knows them (made on first
// use), else any three capital letters (CurrencyCode).
const knownCurrencies = once((): ReadonlySet<string> | null =>
  typeof Intl.supportedValuesOf === "function" ? new Set(Intl.supportedValuesOf("currency")) : null,
);

/**
 * A given side's currency as a code, or null. The statement reader gives free text ("cad", "CAD ",
 * "Canadian dollars"), so it is trimmed and upper-cased; anything that isn't then a known ISO 4217
 * code is no currency, and the side takes the other side's (PLATFORM_QA INPUT-2).
 */
// DECISION: normalised at `bookkeeping.reconcile`'s input, not by holding the read-statement skills'
// output to a code: a model that writes "cad" or "Canadian dollars" doesn't fail the run, the input
// is still checked (text or null, then a code or nothing), and the step template passes it as read.
// A code that names a different currency from the other side's is refused, as before.
export function givenCurrency(value: string | null | undefined): string | null {
  const code = value?.trim().toUpperCase() ?? "";
  if (!CurrencyCode.safeParse(code).success) return null;
  const known = knownCurrencies();
  return known && !known.has(code) ? null : code;
}

/** The fields of a `bankfeed.transactions.query` transaction a look-back reads. */
const FetchedTxn = z.object({
  id: z.string().min(1).max(200),
  account: z.object({ id: z.string() }),
  amount: z.object({ amount: Money, currency: z.string() }),
  direction: z.enum(["in", "out"]),
  date: Day,
  pending: z.boolean(),
  merchantName: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
});

/** Where a side's balance and items come from. */
export const SideInput = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("bank_feed"),
    accountLinkId: z.uuid(),
    /** `bankfeed.account.query`'s accounts: the account's current balance is read from them. */
    accounts: z.array(z.record(z.string(), z.unknown())).optional(),
    /** Or the account's balance today (`bookkeeping.reconcile.pairs` gives it). */
    current: Money.nullable().optional(),
    /** Or the balance as of the date, given. */
    balance: Money.optional(),
    /**
     * `bankfeed.transactions.query`'s transactions: Plaid's history for months older than the 90
     * days we keep, read when a reconciliation looks back. Only this account's posted ones count;
     * one we keep wins over the same one given.
     */
    transactions: z.array(z.record(z.string(), z.unknown())).max(2000).optional(),
    label: z.string().max(100).optional(),
  }),
  z.object({
    source: z.literal("given"),
    label: z.string().min(1).max(100),
    opening: Money.nullable().optional(),
    closing: Money,
    /** The figures' currency (a statement read gives it); absent or not a code: the other side's. */
    currency: z.string().nullable().optional().transform(givenCurrency),
    items: z.array(GivenItem).max(2000),
  }),
  z.object({
    source: z.literal("records"),
    label: z.string().max(100).optional(),
    bankTxnIds: z.array(z.uuid()).min(1).max(200),
  }),
]);
export type SideInput = z.infer<typeof SideInput>;

export const ReconcileInput = z.object({
  a: SideInput,
  b: SideInput,
  /** The day both balances are as of; absent: the latest item's date. */
  asOf: Day.optional(),
  periodStart: Day.optional(),
  /** The same two sources over time; absent: worked out from the sides. */
  pairKey: z.string().min(1).max(300).optional(),
});
export type ReconcileInput = z.infer<typeof ReconcileInput>;

export interface Built {
  side: ReconSide;
  key: string;
  sources: string[];
  /** Null when the side doesn't say (figures given without one, or a feed with nothing posted). */
  currency: string | null;
}

/** The one currency of a side's transactions; two are refused (PLATFORM_QA INPUT-1). */
function oneCurrency(label: string, currencies: readonly string[]): string | null {
  const set = new Set(currencies);
  if (set.size > 1) {
    throw new PackRefusal(
      `${label} holds transactions in more than one currency (${[...set].sort().join(", ")}); reconcile each currency's account on its own`,
    );
  }
  return currencies[0] ?? null;
}

type LinkRow = typeof bankAccountLink.$inferSelect;
type TxnRow = typeof bankTxn.$inferSelect;

/** A bank transaction's effect on its account's balance: a card's balance is what it owes. */
function effectOf(t: Pick<TxnRow, "amount" | "direction">, link: Pick<LinkRow, "kind">): string {
  const a = dec(t.amount);
  const raises = link.kind === "card" ? t.direction === "out" : t.direction === "in";
  return toNumeric(raises ? a : a.negated());
}

const NOT_BOOKED: TxnRow["status"][] = ["pending", "removed"];

async function linkOf(tx: Tx, tenantId: string, id: string): Promise<LinkRow> {
  const [l] = await tx
    .select()
    .from(bankAccountLink)
    .where(and(eq(bankAccountLink.tenantId, tenantId), eq(bankAccountLink.id, id)));
  if (!l) throw new PackRefusal(`account ${id} isn't on this client's bank feed`);
  return l;
}

function asItem(t: TxnRow, link: LinkRow): ReconItem {
  return {
    ref: t.id,
    date: t.txnDate,
    effect: effectOf(t, link),
    reference: null,
    description: t.payee ?? t.description,
  };
}

export async function buildSide(
  tx: Tx,
  tenantId: string,
  input: SideInput,
  period: { start: string | null; asOf: string | null },
): Promise<Built> {
  if (input.source === "given") {
    const side: ReconSide = {
      label: input.label,
      opening: input.opening ?? null,
      closing: input.closing,
      items: input.items.map((i) => ({
        ref: i.id,
        date: i.date ?? null,
        effect: i.effect,
        reference: i.reference ?? null,
        description: i.description ?? null,
      })),
    };
    return {
      side,
      key: `given:${input.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      sources: input.items.map((i) => i.id),
      currency: input.currency ?? null,
    };
  }
  if (input.source === "records") {
    const rows = await tx
      .select({ t: bankTxn, l: bankAccountLink })
      .from(bankTxn)
      .innerJoin(
        bankAccountLink,
        and(
          eq(bankAccountLink.id, bankTxn.accountLinkId),
          eq(bankAccountLink.tenantId, bankTxn.tenantId),
        ),
      )
      .where(and(eq(bankTxn.tenantId, tenantId), inArray(bankTxn.id, input.bankTxnIds)));
    if (rows.length !== new Set(input.bankTxnIds).size) {
      throw new PackRefusal("a bank transaction named isn't one of this client's");
    }
    const items = rows.map(({ t, l }) => asItem(t, l));
    const closing = toNumeric(items.reduce((s, i) => s.plus(dec(i.effect)), dec("0")));
    return {
      side: { label: input.label ?? "Bank transactions", opening: null, closing, items },
      key: `records:${[...input.bankTxnIds].sort().join(",")}`,
      sources: rows.map(({ t }) => t.rawRecordId),
      currency: oneCurrency(
        input.label ?? "Bank transactions",
        rows.map(({ t }) => t.currency),
      ),
    };
  }
  // The bank feed: the account's posted transactions in the period, and its balance as of the day.
  const link = await linkOf(tx, tenantId, input.accountLinkId);
  const asOf = period.asOf;
  if (!asOf) throw new PackRefusal("say the day the bank's balance is as of (asOf)");
  const inPeriod = await tx
    .select()
    .from(bankTxn)
    .where(
      and(
        eq(bankTxn.tenantId, tenantId),
        eq(bankTxn.accountLinkId, link.id),
        notInArray(bankTxn.status, NOT_BOOKED),
        lte(bankTxn.txnDate, asOf),
        ...(period.start ? [sql`${bankTxn.txnDate} >= ${period.start}`] : []),
      ),
    )
    .orderBy(asc(bankTxn.txnDate), asc(bankTxn.id));
  let closing: string;
  if (input.balance !== undefined) {
    closing = input.balance;
  } else {
    const account = (input.accounts ?? []).find((a) => a.id === link.externalAccountId) as
      | { balances?: { current?: string | null } }
      | undefined;
    const current = input.current ?? account?.balances?.current;
    if (current === undefined || current === null) {
      throw new PackRefusal(
        `the bank feed gave no balance for ${link.name ?? "this account"}: pass bankfeed.account.query's accounts or a balance`,
      );
    }
    // DECISION (docs/plan.md §1.80): Plaid's balance is today's; what posted after the day is
    // taken off, so the balance is as of the day.
    const after = await tx
      .select()
      .from(bankTxn)
      .where(
        and(
          eq(bankTxn.tenantId, tenantId),
          eq(bankTxn.accountLinkId, link.id),
          notInArray(bankTxn.status, NOT_BOOKED),
          gt(bankTxn.txnDate, asOf),
        ),
      );
    closing = toNumeric(after.reduce((s, t) => s.minus(dec(effectOf(t, link))), dec(current)));
  }
  const items = inPeriod.map((t) => asItem(t, link));
  const sources = inPeriod.map((t) => t.rawRecordId);
  const currencies = inPeriod.map((t) => t.currency);
  const kept = new Set(inPeriod.map((t) => t.externalId));
  for (const raw of input.transactions ?? []) {
    const t = FetchedTxn.safeParse(raw);
    if (!t.success) throw new PackRefusal("a transaction given isn't one of the bank feed's");
    const f = t.data;
    if (f.account.id !== link.externalAccountId || f.pending || kept.has(f.id)) continue;
    if (f.date > asOf || (period.start && f.date < period.start)) continue;
    kept.add(f.id);
    items.push({
      ref: `bankfeed:${f.id}`,
      date: f.date,
      effect: effectOf({ amount: f.amount.amount, direction: f.direction }, link),
      reference: null,
      description: f.merchantName ?? f.description,
    });
    sources.push(`bankfeed:${f.id}`);
    currencies.push(f.amount.currency);
  }
  items.sort((x, y) => (x.date ?? "").localeCompare(y.date ?? "") || x.ref.localeCompare(y.ref));
  // DECISION: the feed's opening is its closing less the period's transactions (the feed is what
  // moved the balance); an item missing from the feed then shows in the residual.
  const opening = period.start
    ? toNumeric(items.reduce((s, i) => s.minus(dec(i.effect)), dec(closing)))
    : null;
  return {
    side: {
      label:
        input.label ?? [link.name, link.mask ? `…${link.mask}` : null].filter(Boolean).join(" "),
      opening,
      closing,
      items,
    },
    key: `bank:${link.id}`,
    sources,
    currency: oneCurrency(link.name ?? "The bank account", currencies),
  };
}

function settingsFrom(settings: Readonly<Record<string, unknown>>): ReconSettings {
  const n = (k: string, d: number, max: number) => {
    const v = Number(settings[k]);
    return Number.isFinite(v) && v >= 0 && v <= max ? Math.floor(v) : d;
  };
  const tol =
    typeof settings.tolerance === "string" && /^\d+(\.\d{1,4})?$/.test(settings.tolerance)
      ? settings.tolerance
      : DEFAULT_RECON_SETTINGS.tolerance;
  return {
    windowDays: n("window_days", DEFAULT_RECON_SETTINGS.windowDays, 60),
    tolerance: tol,
    maxGroup: Math.max(2, n("max_group", DEFAULT_RECON_SETTINGS.maxGroup, 10)),
    timingDays: n("timing_days", DEFAULT_RECON_SETTINGS.timingDays, 60),
  };
}

export interface Decider {
  tenantId: string;
  agentVersionId: string;
  runId: string | null;
}

/** "Bank $1,000.00, QuickBooks $1,250.00, difference −$250.00: …" (the platform's words). */
export const summaryOf = reconciliationSummary;

export interface ReconcileOutput {
  recorded: boolean;
  reconciliationId: string | null;
  outcome: "balanced" | "explained" | "unexplained";
  summary: string;
  aLabel: string;
  bLabel: string;
  aClosing: string;
  bClosing: string;
  difference: string;
  residual: string;
  matched: number;
  leftovers: number;
  needsPerson: boolean;
  sources: string[];
}

/** Builds both sides, carries the pair's last sign-off in, runs the engine and keeps the result. */
export async function runReconciliation(
  tx: Tx,
  who: Decider,
  input: ReconcileInput,
  rawSettings: Readonly<Record<string, unknown>> = {},
  opts: { testRun?: boolean } = {},
): Promise<ReconcileOutput> {
  const settings = settingsFrom(rawSettings);
  const period = { start: input.periodStart ?? null, asOf: input.asOf ?? null };
  if (period.start && period.asOf && period.start > period.asOf) {
    throw new PackRefusal("the period starts after the day it is as of");
  }
  const a = await buildSide(tx, who.tenantId, input.a, period);
  const b = await buildSide(tx, who.tenantId, input.b, period);
  const asOf =
    period.asOf ??
    [...a.side.items, ...b.side.items]
      .map((i) => i.date)
      .filter((d): d is string => !!d)
      .sort()
      .at(-1) ??
    new Date().toISOString().slice(0, 10);
  // PLATFORM_QA INPUT-1, INPUT-2: both sides in one currency, taken from whichever says it.
  // DECISION: a side that names no currency (figures given without one, a feed with nothing
  // posted) takes the other side's; neither saying is USD, as before. Two that differ are refused.
  if (a.currency && b.currency && a.currency !== b.currency) {
    throw new PackRefusal(
      `${a.side.label} is in ${a.currency} and ${b.side.label} in ${b.currency}; we only reconcile two sides in the same currency`,
    );
  }
  const currency = a.currency ?? b.currency ?? "USD";
  // Each side adds up before anything is compared (docs/plan.md §1.80).
  for (const [s, label] of [
    [a.side, "A"],
    [b.side, "B"],
  ] as const) {
    if (s.opening === null) continue;
    const gap = s.items
      .reduce((t, i) => t.plus(dec(i.effect)), dec(s.opening))
      .minus(dec(s.closing));
    if (!gap.isZero()) {
      throw new PackRefusal(
        `${s.label} doesn't add up: opening ${s.opening} and its items make ${toNumeric(dec(s.closing).plus(gap))}, not ${s.closing} (side ${label}); read it again or enter it by hand`,
      );
    }
  }
  const pairKey = input.pairKey ?? `${a.key}|${b.key}`;
  // The pair's last settled reconciliation before this day: its leftovers are carried in
  // (`carriedInto`, the platform's, so every area carries the same way).
  const carried = await carriedInto(tx, who.tenantId, BOOKKEEPING_AREA, pairKey, asOf);
  const previous = carried ? { id: carried.fromId } : null;
  for (const c of carried?.items ?? []) {
    const item: ReconItem = {
      ref: c.ref,
      date: c.date,
      effect: c.effect,
      reference: c.reference,
      description: c.description,
      carried: true,
    };
    (c.side === "a" ? a.side : b.side).items.push(item);
  }
  // §1.215: the client's saved corrections for bank lines to the ledger.
  const rules = await liveMatchRules(tx, who.tenantId, BANK_TO_LEDGER.id);
  const result = reconcile(a.side, b.side, settings, asOf, rules);
  // PLATFORM_QA INPUT-4: every amount kept fits `numeric(14,4)`; a sum or a difference can grow
  // past what each figure given could.
  for (const [what, v] of [
    [`${a.side.label}'s opening`, a.side.opening],
    [`${a.side.label}'s closing`, a.side.closing],
    [`${b.side.label}'s opening`, b.side.opening],
    [`${b.side.label}'s closing`, b.side.closing],
    ["The difference", result.difference],
    ["The residual", result.residual],
  ] as const) {
    if (v !== null && !DECIMAL_RE.test(toNumeric(dec(v)))) {
      throw new PackRefusal(
        `${what} is ${v}: amounts are at most 10 digits before the decimal point; check the figures`,
      );
    }
  }
  const leftovers = [
    ...[...result.unmatched.a].map(([i, label]) => ({ side: "a" as const, i, label })),
    ...[...result.unmatched.b].map(([i, label]) => ({ side: "b" as const, i, label })),
  ];
  const itemOf = (side: "a" | "b", i: number) =>
    (side === "a" ? a.side : b.side).items[i] as ReconItem;
  const sources = [...a.sources, ...b.sources, ...(previous ? [previous.id] : [])];
  const summary = summaryOf({
    aLabel: a.side.label,
    bLabel: b.side.label,
    aClosing: a.side.closing,
    bClosing: b.side.closing,
    difference: result.difference,
    residual: result.residual,
    outcome: result.outcome,
    currency,
    startGap: result.startGap,
    leftovers: leftovers.map(({ side, i, label }) => ({
      side,
      date: itemOf(side, i).date,
      effect: itemOf(side, i).effect,
      label,
    })),
  });
  const out: Omit<ReconcileOutput, "recorded" | "reconciliationId"> = {
    outcome: result.outcome,
    summary,
    aLabel: a.side.label,
    bLabel: b.side.label,
    aClosing: toNumeric(dec(a.side.closing)),
    bClosing: toNumeric(dec(b.side.closing)),
    difference: result.difference,
    residual: result.residual,
    matched: result.matches.length,
    leftovers: leftovers.length,
    needsPerson: result.outcome !== "balanced",
    sources,
  };
  if (opts.testRun) return { ...out, recorded: false, reconciliationId: null };

  // A new run for the pair and day supersedes an open one (`keepReconciliation`, the platform's).
  const kept = (side: ReconSide, labels: Map<number, EngineLabel>): KeptItem[] =>
    side.items.map((it, i) => ({
      ref: it.ref,
      date: it.date,
      effect: toNumeric(dec(it.effect)),
      description: it.description ?? null,
      reference: it.reference ?? null,
      carried: it.carried === true,
      label: labels.get(i) ?? null,
    }));
  const id = await keepReconciliation(tx, {
    tenantId: who.tenantId,
    area: BOOKKEEPING_AREA,
    pairKey,
    aLabel: a.side.label,
    bLabel: b.side.label,
    periodStart: period.start,
    asOf,
    currency,
    aOpening: a.side.opening,
    aClosing: a.side.closing,
    bOpening: b.side.opening,
    bClosing: b.side.closing,
    difference: result.difference,
    residual: result.residual,
    outcome: result.outcome,
    settings: { ...settings, startGap: result.startGap },
    carriedFromId: previous?.id ?? null,
    sources,
    agentVersionId: who.agentVersionId,
    runId: who.runId,
    items: { a: kept(a.side, result.unmatched.a), b: kept(b.side, result.unmatched.b) },
    matches: result.matches.map((m) => ({
      method: m.method,
      status: "accepted" as const,
      a: m.a,
      b: m.b,
      confidence: "1.000",
      // The saved rule that made it, when one did (§1.215).
      reason: m.rule.startsWith("client_rule:") ? `Saved rule ${m.rule.slice(12)}` : null,
    })),
  });
  return { ...out, recorded: true, reconciliationId: id };
}

// ── Reading one, and what the model and a person do with it ─────────────────────────────────────

// The card's reads and decisions are the platform's (packages/db, owner 2026-11-28), held here to
// Bookkeeping's own reconciliations; a refusal is the pack's, as its tools and card expect.
async function refused<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ReconciliationRefusal) throw new PackRefusal(error.message);
    throw error;
  }
}

export function reconciliationOf(tx: Tx, tenantId: string, id: string) {
  return refused(() => platformReconciliationOf(tx, tenantId, id, BOOKKEEPING_AREA));
}

export function reconciliationView(tx: Tx, tenantId: string, id: string) {
  return refused(() => platformReconciliationView(tx, tenantId, id, BOOKKEEPING_AREA));
}

/** The model's proposed match for leftovers: kept as a proposal for a person, never accepted. */
export function proposeMatch(
  tx: Tx,
  who: Decider,
  input: {
    reconciliationId: string;
    aItemIds: string[];
    bItemIds: string[];
    reason: string;
    confidence: number;
  },
): Promise<string> {
  return refused(() => proposeReconciliationMatch(tx, who, input, BOOKKEEPING_AREA));
}

export type PersonDecision = ReconciliationDecisionInput;

/** A person's decision on the card; the residual is worked out again after each. */
export function decideReconciliation(
  tx: Tx,
  who: { tenantId: string; userId: string },
  reconciliationId: string,
  d: PersonDecision,
): Promise<void> {
  return refused(() =>
    platformDecideReconciliation(tx, who, reconciliationId, d, BOOKKEEPING_AREA),
  );
}

/**
 * Last month on the client's calendar (the period a monthly run reconciles; UTC's when the zone is
 * absent or unknown), or the month `month` (yyyy-mm). PLATFORM_QA INPUT-3.
 */
export function monthPeriod(
  today: Date,
  month?: string,
  timezone?: string | null,
): { periodStart: string; asOf: string } {
  const named = month ?? isoToday(today, timezone ?? undefined).slice(0, 7);
  const [y, m] = named.split("-").map(Number) as [number, number];
  // The month named, or the one before the client's own (Date.UTC carries month 0 back a year).
  const start = new Date(Date.UTC(y, month ? m - 1 : m - 2, 1));
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
  return { periodStart: start.toISOString().slice(0, 10), asOf: end.toISOString().slice(0, 10) };
}

/** The client's time zone (`tenant.timezone`), for its own calendar. */
export async function clientTimezone(tx: Tx, tenantId: string): Promise<string | null> {
  const [row] = await tx
    .select({ timezone: tenant.timezone })
    .from(tenant)
    .where(eq(tenant.id, tenantId))
    .limit(1);
  return row?.timezone ?? null;
}
