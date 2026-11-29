// The reconciliation engine (docs/plan.md §1.80): two sides, each a closing balance (and its opening
// when known) with the items behind it, compared in decimal. Pure: no database, no model. The
// tie-out (roll-forward, residual, labels) is core's `reconcilePair`, the platform's Reconcile tool
// uses too; matching is the platform's matching engine (§1.215) under its `bank_to_ledger`
// configuration, in invariant 7's order (the client's saved rules, exact by reference, then amount
// and date with one candidate only, then groups); the model's proposals and a person's decisions
// come after, outside this file. This file keeps the pack's own shape: items with an `effect`, a
// closing always given, and the methods §1.80's tables store.

import {
  alnumReference,
  BANK_TO_LEDGER,
  rollForward as coreRollForward,
  type MatchConfig,
  type ReconcileSide,
  reconcilePair,
  type SavedMatchRule,
} from "@countersign/core";

export interface ReconItem {
  /** Its id where it came from. */
  ref: string;
  /** yyyy-mm-dd, or null when the source gives none. */
  date: string | null;
  /** How much it moves its side's balance (signed decimal string). */
  effect: string;
  reference?: string | null | undefined;
  description?: string | null | undefined;
  /** Unmatched at the pair's last sign-off, carried here. */
  carried?: boolean | undefined;
}

export interface ReconSide {
  label: string;
  /** Null when the source doesn't say (a bank feed's balance is today's only). */
  opening: string | null;
  closing: string;
  items: ReconItem[];
}

export interface ReconSettings {
  /** How many days apart the two sides' dates of one payment may be. */
  windowDays: number;
  /** The most an effect may differ by and still match; "0" unless a setting says (currency). */
  tolerance: string;
  /** The most items one item may be the sum of. */
  maxGroup: number;
  /** An unmatched item dated within this many days of the end is `timing` (likely to clear). */
  timingDays: number;
}

export const DEFAULT_RECON_SETTINGS: ReconSettings = {
  windowDays: 5,
  tolerance: "0",
  maxGroup: 6,
  timingDays: 7,
};

export type EngineMethod = "exact" | "amount_date" | "group";
export type EngineLabel = "timing" | "missing" | "amount_differs" | "duplicate";

export interface EngineMatch {
  method: EngineMethod;
  /** The engine's rule: `reference`, `amount_date`, `group`, or `client_rule:<id>`. */
  rule: string;
  /** Indexes into side A's and side B's items. */
  a: number[];
  b: number[];
}

export interface RollForward {
  /** opening + items − closing: 0 when the side adds up; null when the opening isn't known. */
  gap: string | null;
}

export interface EngineResult {
  difference: string;
  /**
   * (opening A − opening B) − carried net, or 0 when an opening isn't known: what the openings
   * differ by that nothing carried explains. It shows in the residual.
   */
  startGap: string;
  /** Σ unmatched A − Σ unmatched B. */
  unmatchedNet: string;
  residual: string;
  outcome: "balanced" | "explained" | "unexplained";
  matches: EngineMatch[];
  /** Each side's unmatched items by index, with their label. */
  unmatched: { a: Map<number, EngineLabel>; b: Map<number, EngineLabel> };
  rollForward: { a: RollForward; b: RollForward };
}

/** Candidate pools larger than this aren't searched for groups (the search stays bounded). */
export const GROUP_POOL_MAX = 18;

/** A reference compared on its letters and digits, lower case: "CHK #1042" is "chk1042". */
export function normalizeReference(v: string | null | undefined): string | null {
  return alnumReference(v);
}

/** The engine's `bank_to_ledger` configuration with a pair's own settings. */
export function bankToLedger(settings: ReconSettings): MatchConfig {
  return {
    ...BANK_TO_LEDGER,
    windowDays: settings.windowDays,
    tolerance: settings.tolerance,
    maxGroup: settings.maxGroup,
    groupPoolMax: GROUP_POOL_MAX,
  };
}

function toSide(side: ReconSide): ReconcileSide {
  return {
    label: side.label,
    opening: side.opening,
    closing: side.closing,
    items: side.items.map((i) => ({
      amount: i.effect,
      date: i.date,
      reference: i.reference ?? null,
      description: i.description ?? null,
      carried: i.carried,
    })),
  };
}

/** The side's roll-forward: opening + its own period items (carried ones excluded) − closing. */
export function rollForward(side: ReconSide): RollForward {
  return coreRollForward(toSide(side));
}

// DECISION: a match by a client's saved rule is kept as `exact` (the method's list is §1.80's);
// the rule that made it is kept beside it (`rule`, and the match row's reason).
const METHOD: Record<string, EngineMethod> = {
  reference: "exact",
  amount_date: "amount_date",
  group: "group",
};

export function reconcile(
  a: ReconSide,
  b: ReconSide,
  settings: ReconSettings = DEFAULT_RECON_SETTINGS,
  asOf: string | null = null,
  /** The client's live saved rules for `bank_to_ledger` (match_rule, §1.215). */
  rules: readonly SavedMatchRule[] = [],
): EngineResult {
  const r = reconcilePair(toSide(a), toSide(b), bankToLedger(settings), {
    asOf,
    timingDays: settings.timingDays,
    rules,
  });
  return {
    difference: r.difference,
    startGap: r.startGap,
    unmatchedNet: r.unmatchedNet,
    residual: r.residual,
    outcome: r.outcome,
    matches: r.matches.map((m) => ({
      method: METHOD[m.rule] ?? "exact",
      rule: m.rule,
      a: m.a,
      b: m.b,
    })),
    unmatched: r.unmatched,
    rollForward: r.rollForward,
  };
}
