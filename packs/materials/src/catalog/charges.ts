import { dec, toNumeric } from "@countersign/core";

// Charges on a bill (owner, 2026-12-02): freight, surcharges, fees, tax, discounts and credits are
// kept as master items of their own category, `charges`, under one fixed list of standard names, so
// they can be analysed by vendor and in aggregate. They are never price-compared like goods. A
// client's charge items are made on first use from this list; agents never invent another.

/** The fixed list. `credit`: kept as a negative amount, so totals net correctly. */
export const CHARGE_KINDS = [
  { kind: "local_delivery", name: "Local delivery", credit: false },
  { kind: "carrier_shipment", name: "Carrier or out-of-town shipment", credit: false },
  { kind: "parcel", name: "Parcel", credit: false },
  { kind: "fuel_surcharge", name: "Fuel surcharge", credit: false },
  { kind: "small_order_fee", name: "Small-order fee", credit: false },
  { kind: "pallet_fee", name: "Pallet or crating fee", credit: false },
  { kind: "cutting_handling_fee", name: "Cutting or handling fee", credit: false },
  { kind: "restocking_fee", name: "Restocking fee", credit: false },
  { kind: "sales_tax", name: "Sales tax", credit: false },
  { kind: "early_pay_discount", name: "Early-pay discount", credit: true },
  { kind: "promotional_discount", name: "Promotional or volume discount", credit: true },
  { kind: "credit_return", name: "Credit or return", credit: true },
  { kind: "other_charge", name: "Other charge", credit: false },
] as const;

export type ChargeKind = (typeof CHARGE_KINDS)[number]["kind"];

export const CHARGE_KIND_IDS = CHARGE_KINDS.map((c) => c.kind) as [ChargeKind, ...ChargeKind[]];

export function chargeSpec(kind: ChargeKind) {
  return CHARGE_KINDS.find((c) => c.kind === kind) as (typeof CHARGE_KINDS)[number];
}

// DECISION: the rules, first match wins, over the line's words (and, for a bill, its QuickBooks
// item and account names). The specific kinds come before the words any charge uses (fee,
// surcharge), which fall to `other_charge`.
const RULES: readonly (readonly [RegExp, ChargeKind])[] = [
  [/\brestock(?:ing)?\b/, "restocking_fee"],
  [/\bfuel\b/, "fuel_surcharge"],
  [/\b(?:sales\s+|use\s+)?tax(?:es)?\b|\b(?:gst|hst|pst|vat)\b/, "sales_tax"],
  [
    /\b(?:early|prompt)[\s-]*pay|\bcash\s+disc|\bterms?\s+disc|\bpay(?:ment)?\s+disc/,
    "early_pay_discount",
  ],
  [
    /\bdiscounts?\b|\bdisc\.|\brebates?\b|\bpromo(?:tion(?:al)?)?\b|\bvolume\s+(?:disc|rebate)/,
    "promotional_discount",
  ],
  [/\b(?:credit\s+)?card\s+(?:fee|surcharge)|\bcc\s+fee/, "other_charge"],
  [/\bcredits?\b|\breturns?\b|\brefunds?\b|\brma\b/, "credit_return"],
  [/\bsmall[\s-]*order\b|\bmin(?:imum)?\.?\s*order\b|\bunder[\s-]*min/, "small_order_fee"],
  [/\bpallets?\b|\bcrat(?:e|es|ing)\b|\bskids?\b/, "pallet_fee"],
  [/\bcut(?:ting)?\s+(?:fee|chg|charge)|\bhandling\b/, "cutting_handling_fee"],
  [/\bparcel\b|\bups\b|\bfed\s?ex\b|\busps\b|\bcourier\b/, "parcel"],
  [
    /\bfreight\b|\bltl\b|\bcarrier\b|\bout[\s-]*of[\s-]*town\b|\bshipping\b|\bshipment\b/,
    "carrier_shipment",
  ],
  [/\bdeliver(?:y|ies|ed)?\b|\bdel\.?\s*(?:chg|charge|fee)\b/, "local_delivery"],
  // A bare "charge" is no charge kind: a service vendor's "Trip charge" is a contracted rate,
  // checked against its contract like goods (contracts.test.ts).
  [/\bsurcharges?\b|\bfees?\b/, "other_charge"],
];

/**
 * The charge kind the rules read in these texts, or null when they read no charge. A line that
 * is a charge by its amount alone (negative, no word) is a `credit_return`: the caller decides.
 */
export function chargeKind(...texts: readonly (string | null | undefined)[]): ChargeKind | null {
  const text = texts.filter(Boolean).join(" ").toLowerCase();
  for (const [pattern, kind] of RULES) if (pattern.test(text)) return kind;
  return null;
}

/** A charge that is really nothing: free, included, no charge. Such a line is dropped. */
export function emptyCharge(text: string): boolean {
  return /\b(?:free|included|incl\.?|no\s+charge|n\/c|waived)\b/i.test(text);
}

/**
 * A charge's amount as stored: a credit kind (a discount, a credit or return) is negative whatever
 * sign its source printed, so totals net; any other kind keeps its sign.
 */
export function signedAmount(kind: ChargeKind, amount: string): string {
  const a = dec(amount);
  return toNumeric(chargeSpec(kind).credit ? a.abs().negated() : a);
}

/**
 * The charge as a percentage of the goods subtotal: amount ÷ subtotal × 100, to 4 places. Null
 * when the subtotal is unknown or not above zero (coordinator, 2026-12-02: never 0%, never ÷ 0).
 */
export function subtotalPct(amount: string, goodsSubtotal: string | null): string | null {
  if (goodsSubtotal === null || !dec(goodsSubtotal).greaterThan(0)) return null;
  return toNumeric(dec(amount).dividedBy(goodsSubtotal).times(100));
}

/** One recorded charge, as the summary reads it. */
export interface ChargeRow {
  vendorId: string;
  vendor: string | null;
  kind: ChargeKind;
  amount: string;
  currency: string;
  subtotalPct: string | null;
}

export interface ChargeStats {
  count: number;
  total: string;
  averageAmount: string;
  /** Over the charges with a percentage only; null when none has one. */
  averagePct: string | null;
  medianPct: string | null;
  /** How many of `count` had a goods subtotal to take a percentage of. */
  withPct: number;
}

/** Count, total, average amount, and average and median percentage, in decimal (invariant 6). */
export function chargeStats(
  rows: readonly Pick<ChargeRow, "amount" | "subtotalPct">[],
): ChargeStats {
  const total = rows.reduce((t, r) => t.plus(r.amount), dec("0"));
  const pcts = rows
    .flatMap((r) => (r.subtotalPct === null ? [] : [dec(r.subtotalPct)]))
    .sort((a, b) => a.comparedTo(b));
  const mid = Math.floor(pcts.length / 2);
  const median =
    pcts.length === 0
      ? null
      : pcts.length % 2 === 1
        ? pcts[mid]
        : pcts[mid - 1]?.plus(pcts[mid] ?? "0").dividedBy(2);
  return {
    count: rows.length,
    total: toNumeric(total),
    averageAmount: toNumeric(rows.length === 0 ? total : total.dividedBy(rows.length)),
    averagePct:
      pcts.length === 0
        ? null
        : toNumeric(pcts.reduce((t, p) => t.plus(p), dec("0")).dividedBy(pcts.length)),
    medianPct: median ? toNumeric(median) : null,
    withPct: pcts.length,
  };
}

export interface ChargeSummary {
  /** Each vendor's charges of each kind, in each currency. */
  byVendor: ({
    vendorId: string;
    vendor: string | null;
    kind: ChargeKind;
    currency: string;
  } & ChargeStats)[];
  /** Each kind across all vendors, in each currency. */
  allVendors: ({ kind: ChargeKind; currency: string } & ChargeStats)[];
}

/**
 * The rows grouped by vendor and kind, and by kind across vendors, in the list's order; each
 * currency apart (invariant 6: amounts in two currencies are never added).
 */
export function summarizeCharges(rows: readonly ChargeRow[]): ChargeSummary {
  const order = (k: ChargeKind) => CHARGE_KIND_IDS.indexOf(k);
  const byVendor = new Map<string, ChargeRow[]>();
  const byKind = new Map<string, ChargeRow[]>();
  for (const r of rows) {
    const key = `${r.vendorId}|${r.kind}|${r.currency}`;
    byVendor.set(key, [...(byVendor.get(key) ?? []), r]);
    const kindKey = `${r.kind}|${r.currency}`;
    byKind.set(kindKey, [...(byKind.get(kindKey) ?? []), r]);
  }
  return {
    byVendor: [...byVendor.values()]
      .map((g) => {
        const f = g[0] as ChargeRow;
        return {
          vendorId: f.vendorId,
          vendor: f.vendor,
          kind: f.kind,
          currency: f.currency,
          ...chargeStats(g),
        };
      })
      .sort(
        (a, b) =>
          (a.vendor ?? "").localeCompare(b.vendor ?? "") ||
          a.vendorId.localeCompare(b.vendorId) ||
          order(a.kind) - order(b.kind) ||
          a.currency.localeCompare(b.currency),
      ),
    allVendors: [...byKind.values()]
      .map((g) => {
        const f = g[0] as ChargeRow;
        return { kind: f.kind, currency: f.currency, ...chargeStats(g) };
      })
      .sort((a, b) => order(a.kind) - order(b.kind) || a.currency.localeCompare(b.currency)),
  };
}
