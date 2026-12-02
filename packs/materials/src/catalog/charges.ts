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
// surcharge, charge), which fall to `other_charge`.
const RULES: readonly (readonly [RegExp, ChargeKind])[] = [
  [/\brestock(?:ing)?\b/, "restocking_fee"],
  [/\bfuel\b/, "fuel_surcharge"],
  [/\b(?:sales\s+|use\s+)?tax(?:es)?\b|\b(?:gst|hst|pst|vat)\b/, "sales_tax"],
  [
    /\b(?:early|prompt)[\s-]*pay|\bcash\s+disc|\bterms?\s+disc|\bpay(?:ment)?\s+disc/,
    "early_pay_discount",
  ],
  [
    /\bdisc(?:ount)?s?\b|\brebates?\b|\bpromo(?:tion(?:al)?)?\b|\bvolume\s+(?:disc|rebate)/,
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
  [/\bsurcharges?\b|\bfees?\b|\b(?:chg|charge)\b/, "other_charge"],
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
