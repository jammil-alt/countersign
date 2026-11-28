// Keeping a reconciliation (docs/plan.md §1.80; owner, 2026-11-28): one shape for every business
// area, each row owned by its `area`. What Bookkeeping's monthly run and the platform's
// `reconcile.keep` both save through, so the rules hold once for everyone: a new run for a pair and
// day supersedes the open one, items and matches are kept beside it, and the leftovers of the
// pair's last settled reconciliation are carried into the next. One client's transaction
// (invariant 1: RLS on the client, and every query filters by it too).

import { dec, toNumeric } from "@countersign/core";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import type { Tx } from "./client";
import {
  type ReconciliationLabel,
  type ReconciliationMatchMethod,
  type ReconciliationOutcome,
  type ReconciliationSide,
  reconciliation,
  reconciliationItem,
  reconciliationMatch,
} from "./schema";

export interface KeptItem {
  /** Its id where it came from (a bank_txn id, a statement line, a report's invoice). */
  ref: string;
  date: string | null;
  /** How much it moves its side (signed decimal string). */
  effect: string;
  description: string | null;
  reference: string | null;
  carried: boolean;
  /** Null when matched; its label when left over. */
  label: ReconciliationLabel | null;
}

export interface KeptMatch {
  method: ReconciliationMatchMethod;
  status: "accepted" | "proposed";
  /** Indexes into the kept items of side A and side B. */
  a: number[];
  b: number[];
  /** 0 to 1, as text ("1.000"). */
  confidence: string;
  reason: string | null;
}

export interface KeepReconciliation {
  tenantId: string;
  area: string;
  pairKey: string;
  aLabel: string;
  bLabel: string;
  periodStart: string | null;
  asOf: string;
  currency: string;
  aOpening: string | null;
  aClosing: string;
  bOpening: string | null;
  bClosing: string;
  difference: string;
  residual: string;
  outcome: ReconciliationOutcome;
  settings: Record<string, unknown>;
  carriedFromId: string | null;
  sources: string[];
  agentVersionId: string | null;
  runId: string | null;
  items: { a: KeptItem[]; b: KeptItem[] };
  matches: KeptMatch[];
}

/** Saves a reconciliation with its items and matches; an open one for the pair and day is superseded. */
export async function keepReconciliation(tx: Tx, r: KeepReconciliation): Promise<string> {
  await tx
    .update(reconciliation)
    .set({ status: "superseded" })
    .where(
      and(
        eq(reconciliation.tenantId, r.tenantId),
        eq(reconciliation.pairKey, r.pairKey),
        eq(reconciliation.asOf, r.asOf),
        eq(reconciliation.status, "open"),
      ),
    );
  const [row] = await tx
    .insert(reconciliation)
    .values({
      tenantId: r.tenantId,
      area: r.area,
      pairKey: r.pairKey,
      aLabel: r.aLabel,
      bLabel: r.bLabel,
      periodStart: r.periodStart,
      asOf: r.asOf,
      currency: r.currency,
      aOpening: r.aOpening,
      aClosing: r.aClosing,
      bOpening: r.bOpening,
      bClosing: r.bClosing,
      difference: r.difference,
      residual: r.residual,
      outcome: r.outcome,
      settings: r.settings,
      carriedFromId: r.carriedFromId,
      sources: r.sources,
      agentVersionId: r.agentVersionId,
      runId: r.runId,
    })
    .returning({ id: reconciliation.id });
  if (!row) throw new Error("reconciliation not stored");
  const ids: Record<"a" | "b", string[]> = { a: [], b: [] };
  for (const side of ["a", "b"] as const) {
    for (const it of r.items[side]) {
      const [made] = await tx
        .insert(reconciliationItem)
        .values({
          tenantId: r.tenantId,
          reconciliationId: row.id,
          side,
          ref: it.ref,
          txnDate: it.date,
          effect: it.effect,
          description: it.description,
          reference: it.reference,
          carried: it.carried,
          state: it.label === null ? "matched" : "unmatched",
          label: it.label,
        })
        .returning({ id: reconciliationItem.id });
      ids[side].push(made?.id ?? "");
    }
  }
  for (const m of r.matches) {
    await tx.insert(reconciliationMatch).values({
      tenantId: r.tenantId,
      reconciliationId: row.id,
      method: m.method,
      status: m.status,
      aItemIds: m.a.map((i) => ids.a[i] as string),
      bItemIds: m.b.map((j) => ids.b[j] as string),
      confidence: m.confidence,
      reason: m.reason,
      agentVersionId: r.agentVersionId,
      decidedAt: m.status === "accepted" ? new Date() : null,
    });
  }
  return row.id;
}

export interface CarriedIn {
  /** The pair's last settled reconciliation before the day. */
  fromId: string;
  items: {
    side: "a" | "b";
    ref: string;
    date: string | null;
    effect: string;
    reference: string | null;
    description: string | null;
  }[];
}

/**
 * The leftovers carried into a pair's next reconciliation: the unmatched items of its last settled
 * one before the day, in the same area. Settled is signed off, or balanced (nothing left, so it
 * needs no person); an open one with leftovers is never carried unchecked (§1.80).
 */
export async function carriedInto(
  tx: Tx,
  tenantId: string,
  area: string,
  pairKey: string,
  asOf: string,
): Promise<CarriedIn | null> {
  const [previous] = await tx
    .select({ id: reconciliation.id })
    .from(reconciliation)
    .where(
      and(
        eq(reconciliation.tenantId, tenantId),
        eq(reconciliation.area, area),
        eq(reconciliation.pairKey, pairKey),
        or(
          eq(reconciliation.status, "signed_off"),
          and(eq(reconciliation.status, "open"), eq(reconciliation.outcome, "balanced")),
        ),
        sql`${reconciliation.asOf} < ${asOf}`,
      ),
    )
    .orderBy(desc(reconciliation.asOf), desc(reconciliation.id))
    .limit(1);
  if (!previous) return null;
  const rows = await tx
    .select()
    .from(reconciliationItem)
    .where(
      and(
        eq(reconciliationItem.tenantId, tenantId),
        eq(reconciliationItem.reconciliationId, previous.id),
        eq(reconciliationItem.state, "unmatched"),
      ),
    )
    .orderBy(asc(reconciliationItem.id));
  return {
    fromId: previous.id,
    items: rows.map((c) => ({
      side: c.side,
      ref: c.ref,
      date: c.txnDate,
      effect: c.effect,
      reference: c.reference,
      description: c.description,
    })),
  };
}

// ── The card: a reconciliation as a person sees it, and what they decide ─────────────────────────
// Moved from the Bookkeeping pack (§1.80) so every area's reconciliations are signed off on one
// card with one set of rules: a match must add up within the tolerance, only an open one changes,
// the residual is worked out again after every decision, and sign-off needs it at 0.

/** A reconciliation can't take that decision: the card's 422, in plain words. */
export class ReconciliationRefusal extends Error {
  override name = "ReconciliationRefusal";
}

export const RECONCILIATION_LABEL_WORDS: Record<ReconciliationLabel, string> = {
  timing: "timing",
  missing: "only on one side",
  amount_differs: "amount differs",
  duplicate: "duplicate",
};

function fmt(amount: string, currency: string): string {
  const d = dec(amount);
  const abs = d
    .abs()
    .toFixed(2)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const sign = d.isNegative() ? "−" : "";
  return currency === "USD" ? `${sign}$${abs}` : `${sign}${abs} ${currency}`;
}

/** "Bank $1,000.00, QuickBooks $1,250.00, difference −$250.00: 1 item on QuickBooks (timing, …)". */
export function reconciliationSummary(r: {
  aLabel: string;
  bLabel: string;
  aClosing: string;
  bClosing: string;
  difference: string;
  residual: string;
  outcome: string;
  currency: string;
  leftovers: {
    side: "a" | "b";
    date: string | null;
    effect: string;
    label: ReconciliationLabel | null;
  }[];
  /** What the openings differ by that nothing carried explains. */
  startGap?: string | null | undefined;
}): string {
  const head = `${r.aLabel} ${fmt(r.aClosing, r.currency)}, ${r.bLabel} ${fmt(r.bClosing, r.currency)}, difference ${fmt(r.difference, r.currency)}`;
  if (r.outcome === "balanced") return `${head}: everything matches.`;
  const parts = r.leftovers
    .slice(0, 5)
    .map(
      (l) =>
        `${l.side === "a" ? r.aLabel : r.bLabel} ${fmt(l.effect, r.currency)}${l.date ? ` on ${l.date}` : ""} (${l.label ? RECONCILIATION_LABEL_WORDS[l.label] : "to explain"})`,
    );
  const more = r.leftovers.length > 5 ? `; ${r.leftovers.length - 5} more` : "";
  const gap =
    r.outcome === "unexplained" && r.startGap && !dec(r.startGap).isZero()
      ? ` The opening balances differ by ${fmt(r.startGap, r.currency)} and nothing carried from the last sign-off explains it: add what was outstanding at the start of the period, such as a check written before it that cleared during it.`
      : "";
  const unexplained =
    r.outcome === "unexplained"
      ? ` ${fmt(r.residual, r.currency)} isn't explained by the items we have.${gap}`
      : "";
  if (r.leftovers.length === 0) return `${head}: every item matches.${unexplained}`;
  return `${head}: ${r.leftovers.length} item${r.leftovers.length === 1 ? "" : "s"} left: ${parts.join("; ")}${more}.${unexplained}`;
}

/** One of the client's reconciliations, in the area named (any area when none is). */
export async function reconciliationOf(tx: Tx, tenantId: string, id: string, area?: string) {
  const [r] = await tx
    .select()
    .from(reconciliation)
    .where(
      and(
        eq(reconciliation.tenantId, tenantId),
        ...(area ? [eq(reconciliation.area, area)] : []),
        eq(reconciliation.id, id),
      ),
    );
  if (!r) throw new ReconciliationRefusal(`reconciliation ${id} isn't one of this client's`);
  return r;
}

/** What the openings differ by that nothing carried explains, as the run kept it. */
function startGapOf(r: { settings: unknown }): string {
  const v = (r.settings as { startGap?: unknown } | null)?.startGap;
  return toNumeric(dec(typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? v : "0"));
}

/** The card's view: the two numbers, every item and match, and the summary in words. */
export async function reconciliationView(tx: Tx, tenantId: string, id: string, area?: string) {
  const r = await reconciliationOf(tx, tenantId, id, area);
  const items = await tx
    .select()
    .from(reconciliationItem)
    .where(
      and(eq(reconciliationItem.tenantId, tenantId), eq(reconciliationItem.reconciliationId, id)),
    )
    .orderBy(
      asc(reconciliationItem.side),
      asc(reconciliationItem.txnDate),
      asc(reconciliationItem.id),
    );
  const matches = await tx
    .select()
    .from(reconciliationMatch)
    .where(
      and(eq(reconciliationMatch.tenantId, tenantId), eq(reconciliationMatch.reconciliationId, id)),
    )
    .orderBy(asc(reconciliationMatch.createdAt), asc(reconciliationMatch.id));
  const leftovers = items.filter((i) => i.state === "unmatched");
  return {
    id: r.id,
    area: r.area,
    pairKey: r.pairKey,
    aLabel: r.aLabel,
    bLabel: r.bLabel,
    periodStart: r.periodStart,
    asOf: r.asOf,
    currency: r.currency,
    aOpening: r.aOpening,
    aClosing: r.aClosing,
    bOpening: r.bOpening,
    bClosing: r.bClosing,
    difference: r.difference,
    residual: r.residual,
    outcome: r.outcome,
    status: r.status,
    signedOffAt: r.signedOffAt?.toISOString() ?? null,
    note: r.note,
    startGap: startGapOf(r),
    summary: reconciliationSummary({
      aLabel: r.aLabel,
      bLabel: r.bLabel,
      aClosing: r.aClosing,
      bClosing: r.bClosing,
      difference: r.difference,
      residual: r.residual,
      outcome: r.outcome,
      currency: r.currency,
      startGap: startGapOf(r),
      leftovers: leftovers.map((i) => ({
        side: i.side,
        date: i.txnDate,
        effect: i.effect,
        label: i.label,
      })),
    }),
    items: items.map((i) => ({
      id: i.id,
      side: i.side,
      ref: i.ref,
      date: i.txnDate,
      effect: i.effect,
      description: i.description,
      reference: i.reference,
      carried: i.carried,
      addedByPerson: i.addedBy !== null,
      state: i.state,
      label: i.label,
    })),
    matches: matches.map((m) => ({
      id: m.id,
      method: m.method,
      status: m.status,
      aItemIds: m.aItemIds,
      bItemIds: m.bItemIds,
      confidence: m.confidence,
      reason: m.reason,
    })),
  };
}

function open(r: { status: string }) {
  if (r.status !== "open") {
    throw new ReconciliationRefusal(
      `this reconciliation is ${r.status.replace("_", " ")} and can't change`,
    );
  }
}

/** The residual and outcome again, after the items' states changed. */
async function refresh(tx: Tx, tenantId: string, id: string): Promise<void> {
  const r = await reconciliationOf(tx, tenantId, id);
  const items = await tx
    .select()
    .from(reconciliationItem)
    .where(
      and(eq(reconciliationItem.tenantId, tenantId), eq(reconciliationItem.reconciliationId, id)),
    );
  const unmatched = items.filter((i) => i.state === "unmatched");
  const net = unmatched.reduce(
    (s, i) => (i.side === "a" ? s.plus(dec(i.effect)) : s.minus(dec(i.effect))),
    dec("0"),
  );
  // The start gap stays in the residual: only items, a person's among them, explain.
  const residual = dec(r.difference).minus(net);
  const outcome = !residual.isZero()
    ? "unexplained"
    : dec(r.difference).isZero() && unmatched.length === 0
      ? "balanced"
      : "explained";
  await tx
    .update(reconciliation)
    .set({ residual: toNumeric(residual), outcome })
    .where(and(eq(reconciliation.tenantId, tenantId), eq(reconciliation.id, id)));
}

async function itemsIn(tx: Tx, tenantId: string, recId: string, ids: readonly string[]) {
  const rows = ids.length
    ? await tx
        .select()
        .from(reconciliationItem)
        .where(
          and(
            eq(reconciliationItem.tenantId, tenantId),
            eq(reconciliationItem.reconciliationId, recId),
            inArray(reconciliationItem.id, [...ids]),
          ),
        )
    : [];
  if (rows.length !== new Set(ids).size) {
    throw new ReconciliationRefusal("an item named isn't part of this reconciliation");
  }
  return rows;
}

/** The items each way add up to the same, within the reconciliation's tolerance; all unmatched. */
async function checkPair(
  tx: Tx,
  tenantId: string,
  r: typeof reconciliation.$inferSelect,
  aIds: readonly string[],
  bIds: readonly string[],
) {
  const a = await itemsIn(tx, tenantId, r.id, aIds);
  const b = await itemsIn(tx, tenantId, r.id, bIds);
  if (a.some((i) => i.side !== "a") || b.some((i) => i.side !== "b")) {
    throw new ReconciliationRefusal("name side A's items in aItemIds and side B's in bItemIds");
  }
  if ([...a, ...b].some((i) => i.state !== "unmatched")) {
    throw new ReconciliationRefusal("an item named is already matched");
  }
  const sa = a.reduce((s, i) => s.plus(dec(i.effect)), dec("0"));
  const sb = b.reduce((s, i) => s.plus(dec(i.effect)), dec("0"));
  const tol = dec(String((r.settings as { tolerance?: unknown }).tolerance ?? "0"));
  if (sa.minus(sb).abs().gt(tol)) {
    throw new ReconciliationRefusal(
      `these add up to ${toNumeric(sa)} and ${toNumeric(sb)}: not the same money`,
    );
  }
  return [...a, ...b];
}

async function setState(
  tx: Tx,
  tenantId: string,
  ids: readonly string[],
  state: "matched" | "unmatched",
) {
  if (ids.length === 0) return;
  await tx
    .update(reconciliationItem)
    .set({ state, ...(state === "matched" ? { label: null } : {}) })
    .where(
      and(eq(reconciliationItem.tenantId, tenantId), inArray(reconciliationItem.id, [...ids])),
    );
}

/** A model's proposed match for leftovers: kept as a proposal for a person, never accepted. */
export async function proposeReconciliationMatch(
  tx: Tx,
  who: { tenantId: string; agentVersionId: string | null },
  input: {
    reconciliationId: string;
    aItemIds: string[];
    bItemIds: string[];
    reason: string;
    confidence: number;
  },
  area?: string,
): Promise<string> {
  const r = await reconciliationOf(tx, who.tenantId, input.reconciliationId, area);
  open(r);
  await checkPair(tx, who.tenantId, r, input.aItemIds, input.bItemIds);
  const [m] = await tx
    .insert(reconciliationMatch)
    .values({
      tenantId: who.tenantId,
      reconciliationId: r.id,
      method: "model",
      status: "proposed",
      aItemIds: input.aItemIds,
      bItemIds: input.bItemIds,
      confidence: Math.min(1, Math.max(0, input.confidence)).toFixed(3),
      reason: input.reason.slice(0, 500),
      agentVersionId: who.agentVersionId,
    })
    .returning({ id: reconciliationMatch.id });
  return m?.id ?? "";
}

export type ReconciliationDecisionInput =
  | { action: "accept"; input: { matchId: string } }
  | { action: "reject"; input: { matchId: string } }
  | {
      action: "match";
      input: { aItemIds: string[]; bItemIds: string[]; reason?: string | null | undefined };
    }
  | { action: "unmatch"; input: { matchId: string } }
  | { action: "label"; input: { itemId: string; label: ReconciliationLabel | null } }
  | {
      action: "add_item";
      input: {
        side: ReconciliationSide;
        date?: string | null | undefined;
        effect: string;
        description: string;
      };
    }
  | { action: "sign_off"; input: { note?: string | null | undefined } };

/** A person's decision on the card; the residual is worked out again after each. */
export async function decideReconciliation(
  tx: Tx,
  who: { tenantId: string; userId: string },
  reconciliationId: string,
  d: ReconciliationDecisionInput,
  area?: string,
): Promise<void> {
  const r = await reconciliationOf(tx, who.tenantId, reconciliationId, area);
  open(r);
  const now = new Date();
  const matchOf = async (id: string) => {
    const [m] = await tx
      .select()
      .from(reconciliationMatch)
      .where(
        and(
          eq(reconciliationMatch.tenantId, who.tenantId),
          eq(reconciliationMatch.reconciliationId, r.id),
          eq(reconciliationMatch.id, id),
        ),
      );
    if (!m) throw new ReconciliationRefusal("that match isn't part of this reconciliation");
    return m;
  };
  const decided = (id: string, status: "accepted" | "rejected") =>
    tx
      .update(reconciliationMatch)
      .set({ status, userId: who.userId, decidedAt: now })
      .where(and(eq(reconciliationMatch.tenantId, who.tenantId), eq(reconciliationMatch.id, id)));
  if (d.action === "accept") {
    const m = await matchOf(d.input.matchId);
    if (m.status !== "proposed") throw new ReconciliationRefusal(`that match is ${m.status}`);
    await checkPair(tx, who.tenantId, r, m.aItemIds, m.bItemIds);
    await decided(m.id, "accepted");
    await setState(tx, who.tenantId, [...m.aItemIds, ...m.bItemIds], "matched");
  } else if (d.action === "reject") {
    const m = await matchOf(d.input.matchId);
    if (m.status !== "proposed") throw new ReconciliationRefusal(`that match is ${m.status}`);
    await decided(m.id, "rejected");
  } else if (d.action === "match") {
    await checkPair(tx, who.tenantId, r, d.input.aItemIds, d.input.bItemIds);
    await tx.insert(reconciliationMatch).values({
      tenantId: who.tenantId,
      reconciliationId: r.id,
      method: "person",
      status: "accepted",
      aItemIds: d.input.aItemIds,
      bItemIds: d.input.bItemIds,
      reason: d.input.reason?.slice(0, 500) ?? null,
      userId: who.userId,
      decidedAt: now,
    });
    await setState(tx, who.tenantId, [...d.input.aItemIds, ...d.input.bItemIds], "matched");
  } else if (d.action === "unmatch") {
    const m = await matchOf(d.input.matchId);
    if (m.status !== "accepted") throw new ReconciliationRefusal(`that match is ${m.status}`);
    await decided(m.id, "rejected");
    await setState(tx, who.tenantId, [...m.aItemIds, ...m.bItemIds], "unmatched");
  } else if (d.action === "label") {
    const [item] = await itemsIn(tx, who.tenantId, r.id, [d.input.itemId]);
    if (item?.state !== "unmatched") {
      throw new ReconciliationRefusal("only an unmatched item is labelled");
    }
    await tx
      .update(reconciliationItem)
      .set({ label: d.input.label })
      .where(
        and(
          eq(reconciliationItem.tenantId, who.tenantId),
          eq(reconciliationItem.id, d.input.itemId),
        ),
      );
  } else if (d.action === "add_item") {
    // A person's own item: what one side is missing (a fee not yet in the books), in their words.
    await tx.insert(reconciliationItem).values({
      tenantId: who.tenantId,
      reconciliationId: r.id,
      side: d.input.side,
      ref: `person:${now.getTime()}`,
      txnDate: d.input.date ?? null,
      effect: toNumeric(dec(d.input.effect)),
      description: d.input.description.slice(0, 500),
      addedBy: who.userId,
      state: "unmatched",
      label: "missing",
    });
  } else {
    if (!dec(r.residual).isZero()) {
      throw new ReconciliationRefusal(
        `${r.residual} isn't explained yet: match the items, or add what one side is missing, before signing off`,
      );
    }
    await tx
      .update(reconciliation)
      .set({
        status: "signed_off",
        signedOffBy: who.userId,
        signedOffAt: now,
        note: d.input.note ?? null,
      })
      .where(and(eq(reconciliation.tenantId, who.tenantId), eq(reconciliation.id, r.id)));
    return;
  }
  await refresh(tx, who.tenantId, r.id);
}
