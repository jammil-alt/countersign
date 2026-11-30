// Reconciliation's tie-out (docs/plan.md §1.80, lifted from the Bookkeeping pack for the platform's
// Reconcile tool): two sides, each a closing balance (its opening when known) and the items behind
// it, compared in decimal (invariant 6). Matching is the engine (./engine.ts) under whichever
// configuration the caller names; this file adds what a reconciliation needs around it:
//
//   - each side rolls forward: opening + its own items = closing, when both are known;
//   - the difference is explained by what is left: residual = (closing A − closing B) −
//     (Σ unmatched A − Σ unmatched B). Anything but 0 is "unexplained";
//   - what is left is labelled: timing, missing, amount_differs or duplicate.
//
// The start gap, (opening A − opening B) less what was carried from the pair's last sign-off, is
// part of the residual, never an explanation: a gap at the start waits for a person. A match within
// the tolerance (or a partial one) leaves its difference in the residual: it spares a person the
// matching, never the explaining. Pure: no database, no model.

import { z } from "zod";
import { DECIMAL_RE, type Decimal, dec, toNumeric } from "../money";
import type { MatchConfig, SavedMatchRule } from "./config";
import { type EngineMatch, type MatchItem, matchItems } from "./engine";
import { normalizeReference } from "./normalize";

export interface ReconcileItem extends MatchItem {
  /** Unmatched at the pair's last sign-off and carried here: not part of this period's roll. */
  carried?: boolean | undefined;
}

export interface ReconcileSide {
  label: string;
  /** Null when the source doesn't say (a bank feed's balance is today's only). */
  opening: string | null;
  /**
   * Null for a list with no balance of its own (an invoice report): its closing is then its
   * opening (0 when unknown) plus its own items.
   */
  closing: string | null;
  items: ReconcileItem[];
}

export const RECON_LABELS = ["timing", "missing", "amount_differs", "duplicate"] as const;
export type ReconLabel = (typeof RECON_LABELS)[number];

export const RECON_OUTCOMES = ["balanced", "explained", "unexplained"] as const;
export type ReconOutcome = (typeof RECON_OUTCOMES)[number];

export interface RollForward {
  /** opening + its own items − closing: 0 when the side adds up; null when it can't be told. */
  gap: string | null;
}

export interface ReconcileOptions {
  /** The day both sides are as of; an unmatched item within `timingDays` before it is `timing`. */
  asOf?: string | null | undefined;
  timingDays?: number | undefined;
  /** The client's live saved rules for the configuration (match_rule, §1.215). */
  rules?: readonly SavedMatchRule[] | undefined;
  /**
   * The fuzzy tier's matches as proposals for a person (their items stay unmatched in the tie-out)
   * rather than matches. Off: they count, as the engine gives them.
   */
  fuzzyAsProposals?: boolean | undefined;
}

export interface ReconcileResult {
  /** The closings compared: as given, or worked out for a list with none. */
  closing: { a: string; b: string };
  difference: string;
  /** (opening A − opening B) − carried net, or 0 when an opening isn't known. */
  startGap: string;
  /** Σ unmatched A − Σ unmatched B. */
  unmatchedNet: string;
  residual: string;
  outcome: ReconOutcome;
  matches: EngineMatch[];
  /** For a person: never counted in the tie-out. */
  proposals: EngineMatch[];
  /** Each side's unmatched items by index, with their label. */
  unmatched: { a: Map<number, ReconLabel>; b: Map<number, ReconLabel> };
  rollForward: { a: RollForward; b: RollForward };
}

export const DEFAULT_TIMING_DAYS = 7;

const DAY = 86_400_000;

function days(a: string | null | undefined, b: string | null | undefined): number {
  if (!a || !b) return 0;
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY;
}

function sum(values: readonly Decimal[]): Decimal {
  return values.reduce((s, v) => s.plus(v), dec("0"));
}

function ownTotal(side: ReconcileSide): Decimal {
  return sum(side.items.filter((i) => !i.carried).map((i) => dec(i.amount)));
}

/**
 * The side's closing: as given, else its opening (0 when unknown) plus its items, those carried in
 * from the pair's last sign-off included: a list with no balance of its own (an invoice report) is
 * the total of what is in play, so a carried item that clears this time explains nothing twice.
 */
// DECISION: a balance given (a bank's) already holds what was carried, so it is never added again.
export function sideClosing(side: ReconcileSide): string {
  if (side.closing !== null) return toNumeric(dec(side.closing));
  const all = sum(side.items.map((i) => dec(i.amount)));
  return toNumeric(dec(side.opening ?? "0").plus(all));
}

/** The side's roll-forward: opening + its own items (carried ones excluded) − closing. */
export function rollForward(side: ReconcileSide): RollForward {
  if (side.opening === null || side.closing === null) return { gap: null };
  return { gap: toNumeric(dec(side.opening).plus(ownTotal(side)).minus(dec(side.closing))) };
}

export function reconcilePair(
  a: ReconcileSide,
  b: ReconcileSide,
  config: MatchConfig,
  options: ReconcileOptions = {},
): ReconcileResult {
  const asOf = options.asOf ?? null;
  const timingDays = options.timingDays ?? DEFAULT_TIMING_DAYS;
  const ea = a.items.map((i) => dec(i.amount));
  const eb = b.items.map((i) => dec(i.amount));
  const outcome = matchItems(a.items, b.items, config, { rules: options.rules ?? [] });
  const asProposal = (m: EngineMatch) => options.fuzzyAsProposals === true && m.tier === "fuzzy";
  const matches = outcome.matches.filter((m) => !asProposal(m));
  const proposals = [...outcome.matches.filter(asProposal), ...outcome.proposals];
  const freeA = new Set(outcome.unmatched.a);
  const freeB = new Set(outcome.unmatched.b);
  for (const p of proposals) {
    if (!asProposal(p)) continue;
    for (const i of p.a) freeA.add(i);
    for (const j of p.b) freeB.add(j);
  }
  const refA = a.items.map((i) => normalizeReference(config.reference, i.reference));
  const refB = b.items.map((i) => normalizeReference(config.reference, i.reference));

  const label = (
    side: ReconcileSide,
    refs: (string | null)[],
    otherRefs: (string | null)[],
    effects: Decimal[],
    otherEffects: Decimal[],
    free: Set<number>,
  ): Map<number, ReconLabel> => {
    const out = new Map<number, ReconLabel>();
    const sorted = [...free].sort((x, y) => x - y);
    for (const i of sorted) {
      const item = side.items[i] as ReconcileItem;
      const r = refs[i];
      const dup = sorted.some(
        (k) =>
          k < i &&
          (effects[k] as Decimal).equals(effects[i] as Decimal) &&
          refs[k] === r &&
          (side.items[k]?.date ?? null) === (item.date ?? null),
      );
      if (dup) out.set(i, "duplicate");
      else if (
        r &&
        otherRefs.some(
          (o, j) => o === r && !(otherEffects[j] as Decimal).equals(effects[i] as Decimal),
        )
      ) {
        out.set(i, "amount_differs");
      } else if (
        item.carried ||
        (asOf && item.date && days(item.date, asOf) <= timingDays && item.date <= asOf)
      ) {
        out.set(i, "timing");
      } else out.set(i, "missing");
    }
    return out;
  };
  const unmatched = {
    a: label(a, refA, refB, ea, eb, freeA),
    b: label(b, refB, refA, eb, ea, freeB),
  };

  const closing = { a: sideClosing(a), b: sideClosing(b) };
  const difference = dec(closing.a).minus(dec(closing.b));
  const carriedNet = sum(a.items.filter((i) => i.carried).map((i) => dec(i.amount))).minus(
    sum(b.items.filter((i) => i.carried).map((i) => dec(i.amount))),
  );
  // DECISION: with an opening unknown, the start is taken as what was carried (start gap 0).
  const startGap =
    a.opening === null || b.opening === null
      ? dec("0")
      : dec(a.opening).minus(dec(b.opening)).minus(carriedNet);
  const unmatchedNet = sum([...freeA].map((i) => ea[i] as Decimal)).minus(
    sum([...freeB].map((j) => eb[j] as Decimal)),
  );
  // DECISION: the start gap is never taken off the residual. With both sides rolling forward,
  // taking it off would leave the residual 0 whatever the openings were, so a gap at the start
  // (on a pair's first reconciliation too, where nothing is carried) waits for a person.
  const residual = difference.minus(unmatchedNet);
  const result: ReconOutcome = !residual.isZero()
    ? "unexplained"
    : difference.isZero() && freeA.size === 0 && freeB.size === 0
      ? "balanced"
      : "explained";
  return {
    closing,
    difference: toNumeric(difference),
    startGap: toNumeric(startGap),
    unmatchedNet: toNumeric(unmatchedNet),
    residual: toNumeric(residual),
    outcome: result,
    matches,
    proposals,
    unmatched,
    rollForward: { a: rollForward(a), b: rollForward(b) },
  };
}

// ── The reconciliation card (owner, 2026-11-28): one card for every area's reconciliations ──────

/** The platform's card for a kept reconciliation, any area (its payload names the reconciliation). */
export const RECONCILIATION_CARD = "reconcile.reconciliation";

const CardId = z.uuid();

/** The card's payload: the reconciliation, and the area it must belong to when the step says. */
export const ReconciliationCardPayload = z.object({
  reconciliationId: CardId,
  area: z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,39}$/)
    .optional(),
});

/** A person's decision on the card, as the route takes it. */
export const ReconciliationDecision = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("accept"), input: z.strictObject({ matchId: CardId }) }),
  z.strictObject({ action: z.literal("reject"), input: z.strictObject({ matchId: CardId }) }),
  z.strictObject({
    action: z.literal("match"),
    input: z.strictObject({
      aItemIds: z.array(CardId).min(1).max(50),
      bItemIds: z.array(CardId).min(1).max(50),
      reason: z.string().max(500).nullable().optional(),
    }),
  }),
  z.strictObject({ action: z.literal("unmatch"), input: z.strictObject({ matchId: CardId }) }),
  z.strictObject({
    action: z.literal("label"),
    input: z.strictObject({ itemId: CardId, label: z.enum(RECON_LABELS).nullable() }),
  }),
  z.strictObject({
    action: z.literal("add_item"),
    input: z.strictObject({
      side: z.enum(["a", "b"]),
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "a date, yyyy-mm-dd")
        .nullable()
        .optional(),
      // What `numeric(14,4)` holds.
      effect: z.string().regex(DECIMAL_RE, "an amount of at most 10 digits before the point"),
      description: z.string().min(1).max(500),
    }),
  }),
  z.strictObject({
    action: z.literal("sign_off"),
    input: z.strictObject({ note: z.string().max(500).nullable().optional() }),
  }),
]);
export type ReconciliationDecision = z.infer<typeof ReconciliationDecision>;
