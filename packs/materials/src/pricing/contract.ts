// The contract check (docs/plan.md §1.104): the price check's rules for a vendor with a contract,
// as pure functions beside OBSERVATION_RULES (./rules.ts). An invoice is checked against the
// contract that holds on its date: each priced line against the item's agreed price (in the
// item's standard unit, never across units without a conversion: invariant 7), each line's item
// against the contract's items, and the invoice's payment terms and freight against the
// contract's. Every alert carries its evidence (invariant 10) and, where money is at stake, its
// dollar impact; the same alert table, dedupe and test-run behaviour as the price rules.

import { Decimal, dec, toNumeric } from "@countersign/core";
import type { FreightTerm, RateRule, StandardUom } from "../schema";
import { moneyIn } from "./money";
import { namedRate, possibleRates, type RateOption, rateWords } from "./rates";
import type { AlertDraft, Names, Observation } from "./rules";

export const CONTRACT_ALERT_KINDS = [
  "above_contract",
  // Owner, 2026-11-15: every variance is noted.
  "below_contract",
  "within_tolerance",
  "not_on_contract",
  "contract_not_in_effect",
  "terms_mismatch",
  // 0110: spend under a contract with a not-to-exceed amount, near it (80%) and past it.
  "contract_cap",
  // §1.254: a price that fits rate rules the line doesn't name (a weekend rate, a state's uplift).
  "rate_unverified",
] as const;
export type ContractAlertKind = (typeof CONTRACT_ALERT_KINDS)[number];

/** A vendor's contract as the rules see it (`vendor_contract`). */
export interface ContractTerms {
  id: string;
  vendorId: string;
  name: string;
  /** yyyy-mm-dd */
  effectiveFrom: string;
  effectiveTo: string | null;
  paymentTerms: string | null;
  netDays: number | null;
  earlyPayDiscountPct: string | null;
  earlyPayDays: number | null;
  freight: FreightTerm;
  minOrderAmount: string | null;
  currency: string;
  documentId: string | null;
  sources: string[];
  // 0110: the rules read these four; the rest of the terms are shown, not checked.
  /** Every item from the vendor should have an agreed price: a line off it is flagged. */
  coversAllItems?: boolean | undefined;
  /** How agreed rates change (multipliers, premiums, uplifts by state), and the multipliers' cap. */
  rateRules?: readonly RateRule[] | undefined;
  multiplierCap?: string | null | undefined;
  /** The most the client pays under the contract over its term. */
  notToExceedAmount?: string | null | undefined;
}

/** One item's agreed price under a contract (a vendor item whose list price names it). */
export interface ContractPrice {
  vendorItemId: string;
  catalogItemId: string;
  /** The agreed price in the vendor's unit. */
  price: string;
  vendorUom: string | null;
  stdPerVendorUom: string | null;
  /** The client's tolerance on it (0052): an amount in the vendor's unit, a percent. */
  toleranceAmount?: string | null | undefined;
  tolerancePct?: string | null | undefined;
}

/** What an invoice says about its terms (its latest reading). */
export interface InvoiceTerms {
  documentId: string;
  extractionId: string;
  invoiceNumber: string | null;
  /** yyyy-mm-dd */
  invoiceDate: string;
  dueDate: string | null;
  paymentTerms: string | null;
  freight: string;
  currency: string;
}

/** The contract that holds on `day`: the latest to start on or before it, not yet ended. */
export function contractOn<T extends ContractTerms>(
  contracts: readonly T[],
  day: string,
): T | null {
  const holding = contracts
    .filter((c) => c.effectiveFrom <= day && (c.effectiveTo === null || c.effectiveTo >= day))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return holding[0] ?? null;
}

/**
 * The agreed price per standard unit: the price itself when the vendor prices in the item's
 * standard unit (or names no unit), else through the vendor item's `std_per_vendor_uom`; null
 * when no conversion is known (never guessed, invariant 7).
 */
export function agreedPriceStd(p: ContractPrice, standardUom: StandardUom): Decimal | null {
  const unit = p.vendorUom?.trim().toLowerCase() ?? null;
  if (unit === null || unit === "" || unit === standardUom) return dec(p.price);
  if (p.stdPerVendorUom && dec(p.stdPerVendorUom).greaterThan(0)) {
    return dec(p.price).dividedBy(p.stdPerVendorUom);
  }
  return null;
}

/** Payment terms as words: net days, and an early-pay discount (percent within days). */
export interface ReadTerms {
  netDays: number | null;
  discountPct: string | null;
  discountDays: number | null;
}

// DECISION: payment terms are read from their usual spellings only: "Net 30", "N30", "2% 10 net
// 30", "2/10 net 30", "due on receipt" (0 days). Anything else reads as unknown, and an unknown
// term is never a mismatch (deterministic first: nothing is guessed).
export function readTerms(text: string | null | undefined): ReadTerms {
  const out: ReadTerms = { netDays: null, discountPct: null, discountDays: null };
  // Terms are a short phrase; a longer text is cut so no pattern below meets a long input.
  const t = (text ?? "").slice(0, 200).toLowerCase();
  if (!t.trim()) return out;
  if (/due (on|upon) receipt|cash on delivery|\bcod\b/.test(t)) out.netDays = 0;
  const net = t.match(/\bn(?:et)?\s*(?:[-/]\s*)?(\d{1,3})\b/);
  if (net?.[1]) out.netDays = Number(net[1]);
  const discount =
    t.match(/(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(?:in\s*|within\s*)?(\d{1,3})\s*(?:days?)?/) ??
    t.match(/\b(\d{1,2}(?:\.\d{1,2})?)\s*\/\s*(\d{1,3})\b/);
  if (discount?.[1] && discount[2]) {
    out.discountPct = dec(discount[1]).toFixed(2);
    out.discountDays = Number(discount[2]);
  }
  return out;
}

/** Whole days from one yyyy-mm-dd to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// One money format with the rules' (./money.ts).
const money = moneyIn;
const contractEvidence = (c: ContractTerms) => [
  c.id,
  ...(c.documentId ? [c.documentId] : []),
  ...c.sources,
];
const lineEvidence = (o: Observation) => [o.id, ...(o.docLineId ? [o.docLineId] : [])];
const unique = (ids: string[]) => [...new Set(ids)];

/** `contract_not_in_effect`: the vendor has contracts, none holds on the invoice's date. */
export function contractNotInEffect(input: {
  vendorId: string;
  vendorName: string;
  contracts: readonly ContractTerms[];
  invoice: InvoiceTerms;
}): AlertDraft | null {
  const { contracts, invoice } = input;
  if (contracts.length === 0 || contractOn(contracts, invoice.invoiceDate)) return null;
  // The nearest: the last to end before the invoice, else the first to start after it.
  const before = contracts
    .filter((c) => c.effectiveTo !== null && c.effectiveTo < invoice.invoiceDate)
    .sort((a, b) => (b.effectiveTo ?? "").localeCompare(a.effectiveTo ?? ""))[0];
  const after = contracts
    .filter((c) => c.effectiveFrom > invoice.invoiceDate)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0];
  const near = (before ?? after) as ContractTerms;
  const expired = near === before;
  return {
    kind: "contract_not_in_effect",
    severity: "warning",
    catalogItemId: null,
    vendorId: input.vendorId,
    title: expired
      ? `${input.vendorName}'s contract had ended by this invoice`
      : `${input.vendorName}'s contract hadn't started by this invoice`,
    body: expired
      ? `The invoice is dated ${invoice.invoiceDate}; "${near.name}" ended on ${near.effectiveTo}. Its prices and terms were not checked.`
      : `The invoice is dated ${invoice.invoiceDate}; "${near.name}" starts on ${near.effectiveFrom}. Its prices and terms were not checked.`,
    evidence: unique([invoice.documentId, invoice.extractionId, ...contractEvidence(near)]),
    dollarImpact: null,
    facts: {
      contractId: near.id,
      invoiceDate: invoice.invoiceDate,
      effectiveFrom: near.effectiveFrom,
      effectiveTo: near.effectiveTo,
      expired,
    },
  };
}

// DECISION: a line varies from its agreed price when the difference on this invoice (per standard
// unit, times the line's quantity) is at least a cent either way, so a conversion's rounding never
// raises one. Its dollar impact is that amount: positive to claim back, negative a saving.
const MIN_VARIANCE = dec("0.01");

/**
 * The client's allowance per standard unit on an agreed price: its amount (in the vendor's unit,
 * converted as the price is) or its percent of the agreed price, whichever allows more. Zero when
 * the item has none.
 */
// DECISION (owner, 2026-11-15: "tolerance at an item level"): a vendor item may carry an amount, a
// percent, or both; with both, the larger allowance holds (each is something the client accepts).
// An amount with no conversion to the line's unit counts as none (invariant 7).
export function toleranceStd(
  p: ContractPrice,
  agreedStd: Decimal,
  standardUom: StandardUom,
): Decimal {
  const pct = p.tolerancePct ? agreedStd.abs().times(p.tolerancePct).dividedBy(100) : dec("0");
  const amount = p.toleranceAmount
    ? (agreedPriceStd({ ...p, price: p.toleranceAmount }, standardUom) ?? dec("0"))
    : dec("0");
  return Decimal.max(pct, amount);
}

/**
 * The agreed-price rule (owner, 2026-11-15: "all variances should be highlighted"): a priced line
 * above its agreed price is `above_contract` (a warning); below it, `below_contract` (info, a
 * saving); either within the item's tolerance, `within_tolerance` (info, noted, with its
 * direction). Nothing for a difference under a cent on the invoice.
 */
// DECISION: three kinds rather than one with a direction, so each keeps its own severity and its
// own open alert per (kind, item, vendor): a note within tolerance never swallows a later
// variance outside it, and a saving never hides an overcharge.
export function contractVariance(
  current: Observation,
  agreed: ContractPrice | null,
  contract: ContractTerms,
  names: Names,
  /** The line's wording, which names the rate rules that hold on it. */
  text = "",
): AlertDraft | null {
  if (!agreed) return null;
  const baseStd = agreedPriceStd(agreed, current.standardUom);
  if (baseStd === null) return null;
  // §1.254: the agreed rate as the line's wording names its rules (multipliers, premiums, a
  // state's uplift); with no rules, the agreed price itself.
  const rules = contract.rateRules ?? [];
  const rateLine = {
    vendorItemId: agreed.vendorItemId,
    perTime: current.standardUom === "hour" || current.standardUom === "day",
    text,
  };
  const rate = namedRate(rules, contract.multiplierCap, rateLine);
  const agreedStd = baseStd.times(rate.factor);
  const price = dec(current.unitPriceStd);
  const perUnit = price.minus(agreedStd);
  const variance = perUnit.times(current.qtyStd);
  if (variance.abs().lessThan(MIN_VARIANCE)) return null;
  if (rules.length > 0) {
    // Only a fit that adds a rule the line doesn't name: a price under the named rate is a
    // variance below it, not a question.
    const named = new Set(rate.applied.map(ruleKey));
    const fits = possibleRates(rules, contract.multiplierCap, rateLine).filter(
      (o) =>
        o.applied.some((a) => !named.has(ruleKey(a))) &&
        price.minus(baseStd.times(o.factor)).times(current.qtyStd).abs().lessThan(MIN_VARIANCE),
    );
    // The plainest fits (fewest rules), all of them: one price can fit two readings (the
    // weekend rate, or the plain rate with a 50% premium), and the person confirms which.
    const fewest = Math.min(...fits.map((o) => o.applied.length));
    const plainest = fits.filter((o) => o.applied.length === fewest);
    if (plainest.length > 0) {
      return rateUnverified({
        current,
        agreed,
        contract,
        names,
        baseStd,
        rate,
        fits: plainest,
        variance,
      });
    }
  }
  const allowance = toleranceStd(agreed, agreedStd, current.standardUom);
  const within = perUnit.abs().lessThanOrEqualTo(allowance);
  const above = variance.greaterThan(0);
  const pct = agreedStd.isZero()
    ? null
    : perUnit.dividedBy(agreedStd).times(100).toDecimalPlaces(2);
  const item = names.item;
  const at = names.vendor(current.vendorId);
  const cur = contract.currency;
  const how =
    rate.applied.length > 0
      ? ` (${money(baseStd, cur)} ${rateWords(rate, contract.multiplierCap)})`
      : "";
  const against = `${money(current.unitPriceStd, cur)} against ${money(agreedStd, cur)} agreed in "${contract.name}"${how}`;
  const amount = money(variance.abs(), cur);
  const toleranceWords = allowance.isZero() ? "" : ` (tolerance ${money(allowance, cur)})`;
  const kind = within ? "within_tolerance" : above ? "above_contract" : "below_contract";
  const what = rate.applied.length > 0 ? "rate" : "price";
  return {
    kind,
    severity: kind === "above_contract" ? "warning" : "info",
    catalogItemId: current.catalogItemId,
    vendorId: current.vendorId,
    title: within
      ? `${item} ${above ? "above" : "below"} the agreed ${what} at ${at}, within tolerance`
      : `${item} ${above ? "above" : "below"} the agreed ${what} at ${at}`,
    body: `${against}${toleranceWords}: ${amount} ${above ? "more" : "less"} on this invoice.`,
    evidence: unique([
      ...lineEvidence(current),
      agreed.vendorItemId,
      ...contractEvidence(contract),
    ]),
    dollarImpact: toNumeric(variance),
    facts: {
      contractId: contract.id,
      vendorItemId: agreed.vendorItemId,
      direction: above ? "above" : "below",
      withinTolerance: within,
      tolerance: toNumeric(allowance),
      agreed: toNumeric(agreedStd),
      current: current.unitPriceStd,
      changePct: pct?.toString() ?? null,
      ...(rate.applied.length > 0 ? { rate: rateFacts(baseStd, rate) } : {}),
      qtyStd: current.qtyStd,
      standardUom: current.standardUom,
      currency: cur,
      lines: 1,
    },
  };
}

const ruleKey = (a: { name: string; state?: string | undefined }) => `${a.name}|${a.state ?? ""}`;

/** What a rate came to, for an alert's facts. */
function rateFacts(baseStd: Decimal, o: RateOption) {
  return {
    base: toNumeric(baseStd),
    factor: o.factor.toDecimalPlaces(6).toString(),
    capped: o.capped,
    applied: o.applied,
  };
}

/**
 * `rate_unverified` (§1.254): the line's price is the agreed rate under rate rules its wording
 * doesn't name (a weekend multiplier on a line that doesn't say weekend, a state's uplift on a line
 * naming no state). Not an overcharge yet: a person confirms the condition held. Its dollar
 * impact is what the unnamed rules add on this invoice.
 */
// DECISION: a warning, not a pass: a multiplier or uplift that is charged but not shown to hold is
// money at stake until someone confirms it. Of the fits, the plainest (fewest rules) is named.
function rateUnverified(input: {
  current: Observation;
  agreed: ContractPrice;
  contract: ContractTerms;
  names: Names;
  baseStd: Decimal;
  rate: RateOption;
  /** The plainest ways the rules fit the price, at least one. */
  fits: readonly RateOption[];
  variance: Decimal;
}): AlertDraft {
  const { current, contract: c, names, rate, baseStd } = input;
  const unnamed = input.fits[0] as RateOption;
  const cur = c.currency;
  const named = new Set(rate.applied.map(ruleKey));
  const extraOf = (o: RateOption) => o.applied.filter((a) => !named.has(ruleKey(a)));
  const extra = extraOf(unnamed);
  const listOf = (o: RateOption) =>
    extraOf(o)
      .map((a) => `${a.name}${a.state ? ` (${a.state})` : ""}`)
      .join(" and ");
  const list = [...new Set(input.fits.map(listOf))].join(" or ");
  const fitted = baseStd.times(unnamed.factor);
  const how = input.fits
    .map((o) => `${money(baseStd, cur)} ${rateWords(o, c.multiplierCap)}`)
    .join(", or ");
  return {
    kind: "rate_unverified",
    severity: "warning",
    catalogItemId: current.catalogItemId,
    vendorId: current.vendorId,
    title: `${names.item} at ${names.vendor(current.vendorId)} billed with ${list}, which the line doesn't show`,
    body: `${money(current.unitPriceStd, cur)} is ${how} in "${c.name}" (${money(fitted, cur)}), but the line doesn't say ${list} applies. Confirm it did before paying: ${money(input.variance.abs(), cur)} on this invoice against the rate the line names (${money(baseStd.times(rate.factor), cur)}).`,
    evidence: unique([...lineEvidence(current), input.agreed.vendorItemId, ...contractEvidence(c)]),
    dollarImpact: toNumeric(input.variance),
    facts: {
      contractId: c.id,
      vendorItemId: input.agreed.vendorItemId,
      agreed: toNumeric(baseStd.times(rate.factor)),
      current: current.unitPriceStd,
      rate: rateFacts(baseStd, unnamed),
      named: rate.applied,
      unnamed: extra,
      alternatives: input.fits.slice(1).map(extraOf),
      direction: input.variance.greaterThan(0) ? "above" : "below",
      tolerance: "0.0000",
      qtyStd: current.qtyStd,
      standardUom: current.standardUom,
      currency: cur,
      lines: 1,
    },
  };
}

/**
 * One item's agreed-price alerts on one invoice, as one: the lines' variances added up (two lines
 * of one item are one overcharge to claim, not the first line's), their evidence together.
 */
// DECISION (audit 7.11): variances of one kind for one item are summed per invoice before the one
// open alert per (kind, item, vendor) stands; above and below the agreed price stay apart (their
// own kinds), so a saving never nets out an overcharge.
export function sumVariances(alerts: readonly AlertDraft[], contract: ContractTerms): AlertDraft {
  const [first] = alerts;
  if (!first) throw new Error("no alerts to add up");
  if (alerts.length === 1) return first;
  const cur = contract.currency;
  const total = alerts.reduce((s, a) => s.plus(a.dollarImpact ?? "0"), dec("0"));
  const qty = alerts.reduce((s, a) => s.plus(String(a.facts.qtyStd ?? "0")), dec("0"));
  const above = total.greaterThan(0);
  const direction = above ? "above" : "below";
  const prices = [...new Set(alerts.map((a) => money(String(a.facts.current), cur)))];
  const agreed = money(String(first.facts.agreed), cur);
  const tolerance = dec(String(first.facts.tolerance ?? "0"));
  const toleranceWords = tolerance.isZero() ? "" : ` (tolerance ${money(tolerance, cur)})`;
  const title =
    first.facts.direction === direction
      ? first.title
      : first.title.replace(String(first.facts.direction), direction);
  // §1.254: lines of one item at different agreed rates (a regular and a weekend hour) each say
  // their own price and rate.
  const rates = new Set(alerts.map((a) => String(a.facts.agreed)));
  const lines =
    rates.size === 1
      ? `${alerts.length} lines at ${prices.join(" and ")} against ${agreed} agreed in "${contract.name}"`
      : `${alerts.length} lines against their agreed rates in "${contract.name}" (${alerts
          .map(
            (a) =>
              `${money(String(a.facts.current), cur)} against ${money(String(a.facts.agreed), cur)}`,
          )
          .join("; ")})`;
  return {
    ...first,
    title,
    body: `${lines}${toleranceWords}: ${money(total.abs(), cur)} ${above ? "more" : "less"} on this invoice.`,
    evidence: unique(alerts.flatMap((a) => a.evidence)),
    dollarImpact: toNumeric(total),
    facts: { ...first.facts, direction, qtyStd: toNumeric(qty), lines: alerts.length },
  };
}

/** A priced line the contract check couldn't compare, and why (for the review's notes). */
export interface UncheckedLine {
  observationId: string;
  docLineId: string | null;
  catalogItemId: string;
  reason: string;
}

/**
 * `not_on_contract`: the contract covers every item from the vendor (`covers_all_items`), and this
 * line's item has no agreed price in it.
 */
export function notOnContract(
  current: Observation,
  agreed: ContractPrice | null,
  contract: ContractTerms,
  names: Names,
  contractHasPrices: boolean,
): AlertDraft | null {
  // DECISION (owner, 2026-12-01: "most of the vendor items will not be in the contract"): a
  // contract prices some items and the rest are checked against their history, so a line off it
  // is flagged only when the contract says it covers everything the vendor sells. A contract with
  // no item prices is terms only: its items are not checked.
  if (agreed || !contractHasPrices || contract.coversAllItems !== true) return null;
  return {
    kind: "not_on_contract",
    severity: "info",
    catalogItemId: current.catalogItemId,
    vendorId: current.vendorId,
    title: `${names.item} isn't on ${names.vendor(current.vendorId)}'s contract`,
    body: `Bought at ${money(current.unitPriceStd, current.currency ?? contract.currency)}; "${contract.name}" has no agreed price for it.`,
    evidence: unique([...lineEvidence(current), ...contractEvidence(contract)]),
    dollarImpact: null,
    facts: {
      contractId: contract.id,
      current: current.unitPriceStd,
      standardUom: current.standardUom,
    },
  };
}

/**
 * `terms_mismatch`: the invoice's payment terms (its net days, from its terms or its due date, or
 * its early-pay discount) differ from the contract's, or it charges freight the contract includes.
 * One alert per term that differs; a term either side doesn't state is never a mismatch.
 */
export function termsMismatch(input: {
  vendorId: string;
  vendorName: string;
  contract: ContractTerms;
  invoice: InvoiceTerms;
}): AlertDraft[] {
  const { contract: c, invoice } = input;
  const out: AlertDraft[] = [];
  const evidence = unique([invoice.documentId, invoice.extractionId, ...contractEvidence(c)]);
  const which = invoice.invoiceNumber ? `invoice ${invoice.invoiceNumber}` : "the invoice";
  const read = readTerms(invoice.paymentTerms);
  // DECISION: the invoice's net days are its printed terms', else its due date less its date.
  const invoiceNet =
    read.netDays ?? (invoice.dueDate ? daysBetween(invoice.invoiceDate, invoice.dueDate) : null);
  if (c.netDays !== null && invoiceNet !== null && invoiceNet !== c.netDays) {
    const sooner = invoiceNet < c.netDays;
    out.push({
      kind: "terms_mismatch",
      // Asking to be paid sooner costs the client; later is in its favour.
      severity: sooner ? "warning" : "info",
      catalogItemId: null,
      vendorId: input.vendorId,
      title: `${input.vendorName}'s invoice asks for payment in ${invoiceNet} days, not ${c.netDays}`,
      body: `"${c.name}" gives ${c.netDays} days${c.paymentTerms ? ` (${c.paymentTerms})` : ""}; ${which} ${read.netDays !== null ? `says "${invoice.paymentTerms}"` : `is due ${invoice.dueDate}`}.`,
      evidence,
      dollarImpact: null,
      facts: {
        term: "payment",
        contractId: c.id,
        contractNetDays: c.netDays,
        invoiceNetDays: invoiceNet,
        invoiceTerms: invoice.paymentTerms,
        dueDate: invoice.dueDate,
      },
    });
  }
  if (c.earlyPayDiscountPct !== null && read.discountPct !== null) {
    const same =
      dec(read.discountPct).equals(c.earlyPayDiscountPct) && read.discountDays === c.earlyPayDays;
    if (!same) {
      out.push({
        kind: "terms_mismatch",
        severity: "warning",
        catalogItemId: null,
        vendorId: input.vendorId,
        title: `${input.vendorName}'s invoice offers a different early-pay discount`,
        body: `"${c.name}" gives ${dec(c.earlyPayDiscountPct).toString()}% within ${c.earlyPayDays} days; the invoice says "${invoice.paymentTerms}".`,
        evidence,
        dollarImpact: null,
        facts: {
          term: "discount",
          contractId: c.id,
          contractDiscountPct: c.earlyPayDiscountPct,
          contractDiscountDays: c.earlyPayDays,
          invoiceDiscountPct: read.discountPct,
          invoiceDiscountDays: read.discountDays,
        },
      });
    }
  }
  // DECISION (review of fix/materials, finding 8): an invoice in another currency than its contract
  // is a terms mismatch of its own (its prices aren't checked against the contract's, which
  // `checkContract` lists as unchecked).
  if (c.currency !== invoice.currency) {
    out.push({
      kind: "terms_mismatch",
      severity: "warning",
      catalogItemId: null,
      vendorId: input.vendorId,
      title: `${input.vendorName}'s invoice is in ${invoice.currency}, not ${c.currency}`,
      body: `"${c.name}" agrees prices in ${c.currency}; ${which} bills in ${invoice.currency}, so its prices weren't checked against the contract.`,
      evidence,
      dollarImpact: null,
      facts: {
        term: "currency",
        contractId: c.id,
        contractCurrency: c.currency,
        invoiceCurrency: invoice.currency,
      },
    });
  }
  if (c.freight === "included" && dec(invoice.freight).greaterThan(0)) {
    out.push({
      kind: "terms_mismatch",
      severity: "warning",
      catalogItemId: null,
      vendorId: input.vendorId,
      title: `${input.vendorName} charged ${money(invoice.freight, invoice.currency)} freight the contract includes`,
      body: `"${c.name}" includes freight in its prices; ${which} charges ${money(invoice.freight, invoice.currency)} for it.`,
      evidence,
      dollarImpact: toNumeric(invoice.freight),
      facts: {
        term: "freight",
        contractId: c.id,
        documentId: invoice.documentId,
        freight: toNumeric(invoice.freight),
        currency: invoice.currency,
      },
    });
  }
  return out;
}

// DECISION: spend under a not-to-exceed amount is noted once it reaches 80% of it (a warning, so
// the client can renegotiate in time) and again once past it (critical, the amount over at stake).
const CAP_NEAR = dec("0.8");

/**
 * `contract_cap` (0110): the contract has a not-to-exceed amount over its whole term (owner,
 * 2026-12-01: "per contract"), and spend under it, this invoice included, reached 80% of it or went
 * past it. One alert per level per contract.
 */
export function contractCap(input: {
  vendorId: string;
  vendorName: string;
  contract: ContractTerms;
  invoice: InvoiceTerms & { total: string };
  /** Spend under the contract before this invoice, in its currency (bills less credits). */
  spentBefore: string;
}): AlertDraft | null {
  const { contract: c, invoice } = input;
  if (!c.notToExceedAmount || c.currency !== invoice.currency) return null;
  const cap = dec(c.notToExceedAmount);
  if (!cap.greaterThan(0)) return null;
  const before = dec(input.spentBefore);
  const after = before.plus(invoice.total);
  const over = after.greaterThan(cap);
  if (!over && after.lessThan(cap.times(CAP_NEAR))) return null;
  const cur = c.currency;
  const pct = after.dividedBy(cap).times(100).toDecimalPlaces(0);
  const which = invoice.invoiceNumber ? `invoice ${invoice.invoiceNumber}` : "this invoice";
  // The amount over the cap that this invoice adds (an earlier invoice's overage isn't counted again).
  const overBy = Decimal.min(after.minus(cap), dec(invoice.total));
  return {
    kind: "contract_cap",
    severity: over ? "critical" : "warning",
    catalogItemId: null,
    vendorId: input.vendorId,
    title: over
      ? `${input.vendorName} is past the not-to-exceed amount in "${c.name}"`
      : `${input.vendorName} is at ${pct.toString()}% of the not-to-exceed amount in "${c.name}"`,
    body: `${money(after, cur)} billed under "${c.name}" with ${which}, against a cap of ${money(cap, cur)}${over ? `: ${money(after.minus(cap), cur)} over.` : "."}`,
    evidence: unique([invoice.documentId, invoice.extractionId, ...contractEvidence(c)]),
    dollarImpact: over ? toNumeric(overBy) : null,
    facts: {
      contractId: c.id,
      level: over ? "over" : "near",
      cap: toNumeric(cap),
      spent: toNumeric(after),
      spentBefore: toNumeric(before),
      pct: pct.toString(),
      currency: cur,
    },
  };
}

/**
 * Of an item's agreed prices, the one to check a line against: the first whose rate explains the
 * line's price (no variance), else the first a rate the line doesn't name explains, else the
 * first that converts to the line's unit (invariant 7), else the first.
 */
// DECISION: with several agreed prices for one item and no SKU to choose by (a trip charge by zone,
// PM by equipment class), the price that fits is taken: a line is never called an overcharge
// against the wrong one of its own contract's prices.
function pickAgreed(
  found: ContractPrice | readonly ContractPrice[] | null,
  o: Observation,
  contract: ContractTerms,
  names: Names,
  text: string,
): ContractPrice | null {
  const list: readonly ContractPrice[] = found === null ? [] : "price" in found ? [found] : found;
  if (list.length <= 1) return list[0] ?? null;
  const converts = list.filter((p) => agreedPriceStd(p, o.standardUom) !== null);
  const result = (p: ContractPrice) => contractVariance(o, p, contract, names, text);
  return (
    converts.find((p) => result(p) === null) ??
    converts.find((p) => result(p)?.kind === "rate_unverified") ??
    converts[0] ??
    list[0] ??
    null
  );
}

/**
 * Every contract alert for one invoice: whether a contract holds on its date, then each priced
 * line against it, then its terms. Lines whose item has no agreed price in a contract that lists
 * prices are named once each.
 */
export function checkContract(input: {
  vendorId: string;
  vendorName: string;
  contracts: readonly ContractTerms[];
  /** The agreed price of a priced line's item under the contract in effect, if it has one. */
  /**
   * The agreed prices a priced line's item has under the contract in effect, the likeliest first
   * (one, a list, or none). With several (a Zone 1 and a Zone 2 trip), the one whose rate fits the
   * line's price is used.
   */
  agreedFor: (
    line: Observation,
    contract: ContractTerms,
  ) => ContractPrice | readonly ContractPrice[] | null;
  /** Whether the contract lists any agreed prices (else it is terms only). */
  hasPrices: (contract: ContractTerms) => boolean;
  invoice: InvoiceTerms & { total?: string | undefined };
  lines: readonly Observation[];
  names: (catalogItemId: string) => Names;
  /** A line's wording (its doc line's description): it names the rate rules that hold on it. */
  describe?: ((line: Observation) => string | null) | undefined;
  /** Spend under the contract in effect before this invoice, when it has a not-to-exceed amount. */
  spentBefore?: string | null | undefined;
}): {
  contract: ContractTerms | null;
  alerts: AlertDraft[];
  unchecked: UncheckedLine[];
  /** The lines compared with an agreed price: the history rules leave them out. */
  priced: Set<string>;
} {
  const priced = new Set<string>();
  if (input.contracts.length === 0) return { contract: null, alerts: [], unchecked: [], priced };
  const contract = contractOn(input.contracts, input.invoice.invoiceDate);
  if (!contract) {
    const off = contractNotInEffect(input);
    return { contract: null, alerts: off ? [off] : [], unchecked: [], priced };
  }
  const alerts: AlertDraft[] = [];
  const variances = new Map<string, AlertDraft[]>();
  const unchecked: UncheckedLine[] = [];
  const skip = (o: Observation, reason: string) =>
    unchecked.push({
      observationId: o.id,
      docLineId: o.docLineId,
      catalogItemId: o.catalogItemId,
      reason,
    });
  const hasPrices = input.hasPrices(contract);
  // DECISION (audit 7.11): a contract in another currency than the invoice checks none of its
  // lines' prices (no exchange rate is kept); each line is listed as unchecked, with why.
  const otherCurrency = contract.currency !== input.invoice.currency;
  for (const o of input.lines) {
    if (otherCurrency) {
      skip(
        o,
        `the contract's prices are in ${contract.currency} and the invoice is in ${input.invoice.currency}`,
      );
      continue;
    }
    const text = input.describe?.(o) ?? "";
    const names = input.names(o.catalogItemId);
    const agreed = pickAgreed(input.agreedFor(o, contract), o, contract, names, text);
    // An agreed price with no conversion to the line's unit is on the contract but can't be
    // compared (invariant 7): listed as unchecked, never "not on contract".
    if (agreed && agreedPriceStd(agreed, o.standardUom) === null) {
      skip(
        o,
        `its agreed price is per ${agreed.vendorUom ?? "unit"}, with no conversion to ${o.standardUom.replace(/_/g, " ")}`,
      );
      continue;
    }
    if (agreed) priced.add(o.id);
    const variance = contractVariance(o, agreed, contract, names, text);
    if (variance) {
      const key = contractDedupeKey(variance);
      variances.set(key, [...(variances.get(key) ?? []), variance]);
    }
    const missing = notOnContract(o, agreed, contract, names, hasPrices);
    if (missing) alerts.push(missing);
  }
  alerts.unshift(...[...variances.values()].map((group) => sumVariances(group, contract)));
  alerts.push(...termsMismatch({ ...input, contract }));
  if (input.spentBefore != null && input.invoice.total != null) {
    const cap = contractCap({
      ...input,
      contract,
      invoice: { ...input.invoice, total: input.invoice.total },
      spentBefore: input.spentBefore,
    });
    if (cap) alerts.push(cap);
  }
  return { contract, alerts, unchecked, priced };
}

/** The dedupe key of a contract alert (`dedupeKey` in ./rules.ts calls it). */
// DECISION: one open alert per (kind, item, vendor) for a line's, as the price rules; per (vendor,
// contract) for a contract not in effect; per (vendor, term) for payment terms and the discount,
// which stand until the contract or the vendor changes; and per invoice for freight, since each
// invoice's freight is its own money to claim back.
export function contractDedupeKey(a: AlertDraft): string {
  switch (a.kind as ContractAlertKind) {
    case "contract_not_in_effect":
      return `materials:contract_not_in_effect:${a.vendorId}:${String(a.facts.contractId)}`;
    case "contract_cap":
      return `materials:contract_cap:${a.vendorId}:${String(a.facts.contractId)}:${String(a.facts.level)}`;
    case "terms_mismatch":
      return a.facts.term === "freight"
        ? `materials:terms_mismatch:${a.vendorId}:freight:${String(a.facts.documentId)}`
        : `materials:terms_mismatch:${a.vendorId}:${String(a.facts.term)}`;
    default: {
      // As the price rules' (./rules.ts): another currency than US dollars ends the key.
      const cur = typeof a.facts.currency === "string" ? a.facts.currency : "USD";
      return `materials:${a.kind}:${a.catalogItemId}:${a.vendorId}${cur === "USD" ? "" : `:${cur}`}`;
    }
  }
}
