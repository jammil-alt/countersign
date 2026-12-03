// The Materials pack's report and review shapes, as the API answers them (packs/materials reports.ts
// and api.ts). The route contract types pack reports as objects (the platform names no pack); the
// pack's screens declare what they read here.
import type { PlainKey } from "../../i18n/catalog";

export interface PriceWatchRow {
  catalogItemId: string;
  item: string;
  category: string;
  standardUom: string;
  vendorId: string;
  vendor: string;
  /** The currency of the row's prices (US dollars when not given). */
  currency?: string;
  lastPrice: string;
  lastOn: string;
  previousPrice: string | null;
  changePct: string | null;
  series: { on: string; price: string }[];
  purchases90: number;
  qty90: string;
  openAlerts: number;
}

export interface PriceWatchAlert {
  id: string;
  kind: string;
  severity: string;
  status: string;
  title: string;
  body: string;
  dollarImpact: string | null;
  /** The currency of its dollar impact (US dollars when not given). */
  currency?: string;
  createdAt: string;
  catalogItemId: string | null;
  vendorId: string | null;
  evidence: string[];
  documents: { id: string; label: string }[];
}

/** Owner, 2026-12-02: one kind of charge across vendors, over the last 90 days. */
export interface ChargeKindRow {
  kind: string;
  name: string;
  currency: string;
  count: number;
  total: string;
  averageAmount: string;
  averagePct: string | null;
  medianPct: string | null;
  withPct: number;
}

export interface PriceWatchReport {
  asOf: string;
  rows: PriceWatchRow[];
  alerts: PriceWatchAlert[];
  /** Freight, fees, tax, discounts and credits: never compared like prices. */
  charges?: ChargeKindRow[];
  totals: {
    items: number;
    vendors: number;
    openAlerts: number;
    dollarImpact: string;
    /** The currency of `dollarImpact`; `atStake` has each currency's, never added together. */
    currency?: string;
    atStake?: { currency: string; amount: string }[];
  };
}

export interface CatalogRow {
  id: string;
  category: string;
  name: string;
  standardUom: string;
  attributes: Record<string, string>;
  vendors: number;
  aliases: number;
  purchases: number;
  lastPrice: string | null;
  lastOn: string | null;
}

export interface CatalogReport {
  items: CatalogRow[];
}

export interface ReviewLine {
  docLineId: string;
  lineNo: number;
  description: string;
  vendorSku: string | null;
  qty: string;
  uom: string | null;
  unitPrice: string;
  decision: "matched" | "new_item" | "unsure" | null;
  method: string | null;
  catalogItemId: string | null;
  catalogItemName: string | null;
  candidates: { catalogItemId: string; name: string; confidence: number; vetoed: boolean }[];
}

export interface MatchReviewData {
  documentId: string | null;
  lines: ReviewLine[];
}

/** The review key the match review's inbox items carry (`payload.review`). */
export const MATCH_REVIEW = "materials.match";

// Units, categories and alert kinds in the reader's words (../../i18n/messages); one the pack adds
// later shows as the pack names it until it has words here.
export const UNIT_LABEL: Record<string, PlainKey> = {
  sheet: "materials.unit.sheet",
  board_foot: "materials.unit.board_foot",
  linear_foot: "materials.unit.linear_foot",
  each: "materials.unit.each",
  gallon: "materials.unit.gallon",
  quart: "materials.unit.quart",
  day: "materials.unit.day",
  hour: "materials.unit.hour",
  month: "materials.unit.month",
  load: "materials.unit.load",
};

export const CATEGORY_LABEL: Record<string, PlainKey> = {
  sheet_goods: "materials.category.sheet_goods",
  hardwood: "materials.category.hardwood",
  mouldings: "materials.category.mouldings",
  hardware: "materials.category.hardware",
  finishes: "materials.category.finishes",
  other: "materials.category.other",
  charges: "materials.category.charges",
  supplies: "materials.category.supplies",
};

/** Owner, 2026-12-02: the fixed list of charge kinds (packs/materials/src/catalog/charges.ts). */
export const CHARGE_LABEL: Record<string, PlainKey> = {
  local_delivery: "materials.charge.local_delivery",
  carrier_shipment: "materials.charge.carrier_shipment",
  parcel: "materials.charge.parcel",
  fuel_surcharge: "materials.charge.fuel_surcharge",
  small_order_fee: "materials.charge.small_order_fee",
  pallet_fee: "materials.charge.pallet_fee",
  cutting_handling_fee: "materials.charge.cutting_handling_fee",
  restocking_fee: "materials.charge.restocking_fee",
  sales_tax: "materials.charge.sales_tax",
  early_pay_discount: "materials.charge.early_pay_discount",
  promotional_discount: "materials.charge.promotional_discount",
  credit_return: "materials.charge.credit_return",
  other_charge: "materials.charge.other_charge",
};

export const ALERT_LABEL: Record<string, PlainKey> = {
  price_jump: "materials.alert.kind.price_jump",
  price_vs_avg: "materials.alert.kind.price_vs_avg",
  vendor_spread: "materials.alert.kind.vendor_spread",
  price_creep: "materials.alert.kind.price_creep",
  new_fee: "materials.alert.kind.new_fee",
  outlier: "materials.alert.kind.outlier",
  // §1.104: the contract check.
  above_contract: "materials.alert.kind.above_contract",
  not_on_contract: "materials.alert.kind.not_on_contract",
  contract_not_in_effect: "materials.alert.kind.contract_not_in_effect",
  terms_mismatch: "materials.alert.kind.terms_mismatch",
  below_contract: "materials.alert.kind.below_contract",
  within_tolerance: "materials.alert.kind.within_tolerance",
  contract_cap: "materials.alert.kind.contract_cap",
  rate_unverified: "materials.alert.kind.rate_unverified",
};

// ── P-9: purchase requests (docs/plan.md §1.71) ─────────────────────────────────────────────────

export const REQUEST_LINES_REVIEW = "materials.request-lines";
export const VENDOR_CHOICE_REVIEW = "materials.vendor-choice";

export type RequestStatus = "open" | "quoting" | "quoted" | "ordered" | "cancelled" | "closed";
export type QuoteStatus = "draft" | "sent" | "received" | "declined" | "expired";

export interface RequestsReportRow {
  id: string;
  createdAt: string;
  status: RequestStatus;
  channel: string;
  neededBy: string | null;
  fulfillment: string | null;
  lines: { description: string; qty: string | null; unit: string | null; matched: boolean }[];
  quotes: { vendor: string; status: QuoteStatus; receivedAt: string | null }[];
  order: string | null;
}

export interface Offer {
  quoteRequestId: string;
  vendorId: string;
  vendorName: string;
  unitPrice: string | null;
  unit: string | null;
  currency: string;
  /** What the line would cost from this vendor (decimal). */
  lineTotal: string | null;
  leadTimeDays: number | null;
  available: boolean;
  comparable: boolean;
  /** Why the offer isn't compared (or how it was), in the pack's words. */
  note?: string | null;
}

export interface Comparison {
  requestId: string;
  neededBy: string | null;
  lines: {
    requestLineId: string;
    lineNo: number;
    description: string;
    qty: string;
    unit: string | null;
    offers: Offer[];
    best: { quoteRequestId: string; vendorId: string } | null;
    /** Why the line wasn't compared, when it wasn't. */
    note?: string | null;
  }[];
  vendors: {
    quoteRequestId: string;
    vendorId: string;
    vendorName: string;
    total: string;
    currency: string | null;
    complete: boolean;
    late: boolean;
    maxLeadTimeDays: number | null;
    /** Lines of the request this is the client's preferred vendor for (§1.189). */
    preferredLines?: number;
  }[];
  suggestion: {
    kind: "single" | "split" | "none";
    quoteRequestId: string | null;
    total: string | null;
    currency: string | null;
    split: { quoteRequestId: string; vendorId: string; requestLineIds: string[]; total: string }[];
    reasons: string[];
  };
}

export interface Choice {
  kind: "single" | "split";
  quoteRequestId: string | null;
  split: { quoteRequestId: string; requestLineIds: string[] }[];
  at: string;
}

export interface RequestPage {
  id: string;
  status: RequestStatus;
  channel: string;
  neededBy: string | null;
  fulfillment: "delivery" | "pickup" | null;
  deliverTo: string | null;
  notes: string | null;
  createdAt: string;
  orders: { connector: string; externalId: string; quoteRequestId: string | null; at: string }[];
  lines: {
    id: string;
    lineNo: number;
    description: string;
    qty: string | null;
    unit: string | null;
    catalogItemName: string | null;
    matched: boolean;
  }[];
  quotes: {
    id: string;
    vendorId: string;
    vendorName: string;
    status: QuoteStatus;
    sentAt: string | null;
    receivedAt: string | null;
    lines: {
      requestLineId: string;
      unitPrice: string | null;
      unit: string | null;
      currency: string;
      leadTimeDays: number | null;
      available: boolean;
    }[];
  }[];
  comparison: Comparison | null;
  choice: Choice | null;
  documents: { id: string; filename: string; kind: string }[];
}

export interface RequestLinesData {
  requestId: string;
  status: RequestStatus;
  lines: {
    id: string;
    lineNo: number;
    description: string;
    qty: string | null;
    unit: string | null;
    catalogItemId: string | null;
    catalogItemName: string | null;
    matchMethod: string | null;
    candidates: { catalogItemId: string; name: string; confidence: number }[];
    settled: boolean;
  }[];
  catalog: { id: string; name: string; standardUom: string }[];
}

export interface VendorChoiceData {
  requestId: string;
  status: RequestStatus;
  comparison: Comparison;
  choice: Choice | null;
}

export const REQUEST_STATUS_LABEL: Record<RequestStatus, PlainKey> = {
  open: "materials.requests.status.open",
  quoting: "materials.requests.status.quoting",
  quoted: "materials.requests.status.quoted",
  ordered: "materials.requests.status.ordered",
  cancelled: "materials.requests.status.cancelled",
  closed: "materials.requests.status.closed",
};

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, PlainKey> = {
  draft: "materials.request.quote.draft",
  sent: "materials.request.quote.sent",
  received: "materials.request.quote.received",
  declined: "materials.request.quote.declined",
  expired: "materials.request.quote.expired",
};
