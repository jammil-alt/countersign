// Keeping a reconciliation (docs/plan.md §1.80; owner, 2026-11-28): one shape for every business
// area, each row owned by its `area`. What Bookkeeping's monthly run and the platform's
// `reconcile.keep` both save through, so the rules hold once for everyone: a new run for a pair and
// day supersedes the open one, items and matches are kept beside it, and the leftovers of the
// pair's last settled reconciliation are carried into the next. One client's transaction
// (invariant 1: RLS on the client, and every query filters by it too).

import { and, asc, desc, eq, or, sql } from "drizzle-orm";
import type { Tx } from "./client";
import {
  type ReconciliationLabel,
  type ReconciliationMatchMethod,
  type ReconciliationOutcome,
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
