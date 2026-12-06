// The work-order check (docs/plan.md §1.255): a field-service invoice, read as its work orders,
// against the contract in effect. Each work order's facts come from what it states (its arrival
// and call times, its site's state and city, its model, its response level, its PO), and each
// line is held to the contract: labor at the agreed rate times the time multipliers its arrival
// earns (multiplied together, up to the cap) for the hours its times allow (the minimum, then the
// increment), a flat rate by the model's class, a trip by the site's zone (times the level's trip
// factor when the response window was met), the per-order fees once, a response premium only when
// its window was met, a prevailing wage uplift only in its states and on what it covers, and parts
// handling on the parts. Every line keeps the amount the contract allows (never more than billed);
// a work order over the per-order limit with no PO holds the part above it.
//
// Pure: no database, no model. Deterministic first: nothing is guessed. A fact the work order
// doesn't state (no times, a model in no class) is said, never assumed.

import { addressKey, aliasGroups, type Decimal, dec, usFederalHolidays } from "@countersign/core";
import { readTerms } from "../pricing/contract";
import type { RateRule, ServiceTerms } from "../schema";
import type { ServiceInvoiceReading, ServiceLine, ServiceTicket } from "./reading";

/** A contract item's agreed price, as the check finds it by name. */
export interface ServicePrice {
  vendorItemId: string;
  name: string;
  sku: string | null;
  price: string;
}

export interface ServiceContract {
  id: string;
  name: string;
  currency: string;
  netDays: number | null;
  terms: ServiceTerms;
  rateRules: readonly RateRule[];
  multiplierCap: string | null;
  prices: readonly ServicePrice[];
}

export const SERVICE_FINDINGS = [
  "labor_rate",
  "labor_hours",
  "flat_rate",
  "unknown_class",
  "trip_rate",
  "trip_extra",
  "fee_rate",
  "fee_extra",
  "premium_not_earned",
  "premium_rate",
  "uplift_not_allowed",
  "uplift_rate",
  "handling_rate",
  "cancelled_charge",
  "not_on_contract",
  "line_math",
  "ticket_total",
  "needs_po",
  "billed_below",
  "possible_repeat",
  "times_missing",
  "pm_outside_hours",
  "terms",
  "trip_in_flat",
  "area_fee",
  "serial_missing",
  "duplicate_ticket",
  "billed_before",
  "warranty_repeat",
] as const;
export type ServiceFindingCode = (typeof SERVICE_FINDINGS)[number];

export interface ServiceFinding {
  code: ServiceFindingCode;
  severity: "info" | "warning";
  ticket: string;
  /** The line's index in its work order, when the finding is about one line. */
  line: number | null;
  title: string;
  detail: string;
  /** Billed past what the contract allows (positive), or held (needs_po); "0.00" for a note. */
  dollars: string;
}

export interface CheckedLine extends ServiceLine {
  /** What the contract allows for the line, at most what was billed. */
  allowed: string;
  /** What the contract gives for it, when it gives one. */
  expected: string | null;
}

export interface CheckedTicket extends Omit<ServiceTicket, "lines"> {
  /** The day the work was done: the arrival's date, else the call's. */
  serviceDate: string | null;
  facts: {
    zone: string | null;
    equipmentClass: string | null;
    level: string | null;
    windowMet: boolean | null;
    afterHours: boolean | null;
    weekend: boolean | null;
    holiday: boolean | null;
    /** Hours the times allow (the minimum, then the increment), labor beyond a flat rate's. */
    billableHours: string | null;
    laborFactor: string | null;
  };
  lines: CheckedLine[];
  billed: string;
  /** What the contract allows: the corrected amount. */
  allowed: string;
  /** Payable now: the allowed amount less what waits for a PO. */
  payable: string;
  findings: ServiceFinding[];
}

export interface ServiceCheck {
  invoice: Omit<ServiceInvoiceReading, "tickets" | "sources"> & {
    billed: string;
    allowed: string;
    payable: string;
    /** Billed past what the contract allows. */
    overbilled: string;
    held: string;
  };
  contract: { id: string; name: string };
  tickets: CheckedTicket[];
  /** Findings about the invoice as a whole (its total, its terms). */
  findings: ServiceFinding[];
  counts: { tickets: number; withFindings: number; findings: number };
}

const ZERO = dec("0");
const cents = (d: Decimal) => d.toDecimalPlaces(2, 4);
const fmt = (d: Decimal) => cents(d).toFixed(2);
const usd = (d: Decimal | string, cur: string) =>
  `${cur === "USD" ? "$" : `${cur} `}${cents(dec(d))
    .toFixed(2)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
const norm = (v: string | null | undefined) =>
  (v ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const compact = (v: string | null | undefined) => norm(v).replace(/ /g, "");

/** Minutes since an epoch for a local "yyyy-mm-ddThh:mm" (no zone: both ends are the site's). */
function minutes(t: string | null | undefined): number | null {
  const m = t?.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  return Date.UTC(y, mo - 1, d, h, mi) / 60_000;
}

/** ISO weekday, 1 (Monday) to 7 (Sunday), of a yyyy-mm-dd. */
function weekday(day: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}

// DECISION: a contract's holidays by name are the US federal holidays of that name on their own
// date (a contract lists the day, "Veterans Day (Nov 11)"), or a date it gives.
function isHoliday(day: string, holidays: readonly string[]): boolean {
  if (holidays.includes(day)) return true;
  const names = holidays.map(norm).filter((h) => !/^\d/.test(h));
  if (names.length === 0) return false;
  const year = Number(day.slice(0, 4));
  return usFederalHolidays(year).some(
    (h) =>
      h.date === day && names.some((n) => norm(h.name).startsWith(n) || n.startsWith(norm(h.name))),
  );
}

const hhmm = (t: string) => {
  const [h, m] = t.split(":").map(Number) as [number, number];
  return h * 60 + m;
};

/** The contract's price for an item it names (by name or SKU, case and punctuation aside). */
function priceOf(c: ServiceContract, item: string | null | undefined): ServicePrice | null {
  if (!item) return null;
  const n = norm(item);
  return c.prices.find((p) => norm(p.name) === n || norm(p.sku) === n) ?? null;
}

/** A model's class: the class whose models (names and aliases) include it, spacing aside. */
function classOf(t: ServiceTerms, model: string) {
  const m = compact(model);
  return t.classes.find((c) => c.models.some((x) => compact(x) === m)) ?? null;
}

// DECISION (owner's test invoices, 2026-12-02): an invoice that prints no model (Cobalt's prints
// the serial and city only) still names the class on its flat-rate line ("Preventive maintenance
// flat rate - Retail class"): that class, when the model names none.
function classNamedIn(t: ServiceTerms, lines: readonly ServiceLine[]) {
  const said = lines
    .filter((l) => l.charge === "flat")
    .map((l) => ` ${norm(l.description)} `)
    .join(" ");
  if (!said.trim()) return null;
  const named = t.classes.filter((c) => said.includes(` ${norm(c.name)} class `));
  return named.length === 1 ? (named[0] ?? null) : null;
}

// DECISION (same): an area fee ("Extended service area fee") is a fee, whatever the reading called
// it; read as a trip, it was a "second trip charge".
function areaFeesAsFees(t: ServiceTerms, w: ServiceTicket): ServiceTicket {
  const areas = t.areaFees ?? [];
  if (areas.length === 0) return w;
  const names = (l: ServiceLine) =>
    areas.some((a) => ` ${norm(l.description)} `.includes(` ${norm(a.item)} `));
  return {
    ...w,
    lines: w.lines.map((l) => (l.charge === "trip" && names(l) ? { ...l, charge: "fee" } : l)),
  };
}

// DECISION: a site's zone is the zone listing its state and city; a city no zone lists is in the
// contract's default zone ("Sites in cities not listed are Zone 2").
function zoneOf(t: ServiceTerms, state: string, city: string) {
  const c = norm(city);
  return (
    t.zones.find((z) =>
      z.places.some((p) => p.state.toUpperCase() === state && p.cities.some((x) => norm(x) === c)),
    ) ??
    t.zones.find((z) => norm(z.name) === norm(t.defaultZone)) ??
    null
  );
}

/** The response level the work order names, by its name or words. */
function levelOf(t: ServiceTerms, text: string | null | undefined) {
  const s = ` ${norm(text)} `;
  return (
    t.responseLevels.find((l) =>
      [l.name, ...l.words].some((w) => norm(w) !== "" && s.includes(` ${norm(w)} `)),
    ) ?? null
  );
}

interface Facts {
  afterHours: boolean | null;
  weekend: boolean | null;
  holiday: boolean | null;
}

/** The time multipliers a work order's arrival earns, multiplied together and held to the cap. */
function laborFactor(c: ServiceContract, laborId: string | null, facts: Facts, wording: string) {
  const holds = (r: RateRule) => {
    if (r.kind !== "multiplier") return false;
    if (r.vendorItemIds.length > 0 && (!laborId || !r.vendorItemIds.includes(laborId)))
      return false;
    if (r.when) return facts[r.when === "after_hours" ? "afterHours" : r.when] === true;
    // A multiplier with no time condition holds when the line names it.
    const s = ` ${norm(wording)} `;
    return r.words.some((w) => norm(w) !== "" && s.includes(` ${norm(w)} `));
  };
  let applied = c.rateRules.filter(holds);
  // DECISION: a contract whose premiums "do not stack" applies the single highest one.
  if (c.terms.multipliers === "highest" && applied.length > 1) {
    const top = applied.reduce((a, b) => (dec(b.value).greaterThan(a.value) ? b : a));
    applied = [top];
  }
  const product = applied.reduce((f, r) => f.times(r.value), dec("1"));
  const cap = c.multiplierCap ? dec(c.multiplierCap) : null;
  const capped = cap !== null && product.greaterThan(cap);
  return { factor: capped ? (cap as Decimal) : product, applied, capped };
}

/**
 * Checks one invoice's work orders against a field-service contract. `earlier` are work orders
 * already paid under it (for the warranty's repeat failures); this invoice's own count too.
 */
export function checkServiceInvoice(
  reading: ServiceInvoiceReading,
  c: ServiceContract,
  earlier: readonly EarlierWorkOrder[] = [],
  /** Model names that are the same model ("DN200 = DN Series 200; SS84 = SelfServ 84"). */
  modelAliases = "",
): ServiceCheck {
  const t = c.terms;
  const cur = c.currency;
  const labor = priceOf(c, t.laborItem);
  const tickets: CheckedTicket[] = [];
  for (const w of reading.tickets) tickets.push(checkTicket(w, c, labor, cur));
  // A work order billed twice: the second time isn't payable.
  const seen = new Set<string>();
  for (const k of tickets) {
    const key = norm(k.number);
    if (!seen.has(key)) {
      seen.add(key);
      continue;
    }
    k.findings.push({
      code: "duplicate_ticket",
      severity: "warning",
      ticket: k.number,
      line: null,
      title: `${k.number} is billed twice on this invoice`,
      detail: "A work order may be billed only once.",
      dollars: k.billed,
    });
    k.allowed = "0.00";
    k.payable = "0.00";
    k.lines = k.lines.map((l) => ({ ...l, allowed: "0.00" }));
  }
  againstEarlier(tickets, earlier, t, cur, aliasGroups(modelAliases));
  const invoiceFindings: ServiceFinding[] = [];
  const billedLines = tickets.reduce((s, k) => s.plus(k.billed), ZERO);
  if (!billedLines.equals(dec(reading.total))) {
    invoiceFindings.push({
      code: "ticket_total",
      severity: "warning",
      ticket: reading.invoiceNumber,
      line: null,
      title: `The work orders add up to ${usd(billedLines, cur)}, not the invoice's ${usd(reading.total, cur)}`,
      detail: "The invoice's total differs from its work orders' lines.",
      dollars: fmt(dec(reading.total).minus(billedLines)),
    });
  }
  // The invoice's payment terms against the contract's net days.
  const net = readTerms(reading.paymentTerms).netDays;
  if (c.netDays !== null && net !== null && net !== c.netDays) {
    invoiceFindings.push({
      code: "terms",
      severity: net < c.netDays ? "warning" : "info",
      ticket: reading.invoiceNumber,
      line: null,
      title: `The invoice asks for payment in ${net} days, not the contract's ${c.netDays}`,
      detail: `It says "${reading.paymentTerms}".`,
      dollars: "0.00",
    });
  }
  const sum = (k: "allowed" | "payable") => tickets.reduce((s, x) => s.plus(x[k]), ZERO);
  const allowed = sum("allowed");
  const payable = sum("payable");
  const { tickets: _t, sources: _s, ...header } = reading;
  return {
    invoice: {
      ...header,
      billed: fmt(dec(reading.total)),
      allowed: fmt(allowed),
      payable: fmt(payable),
      overbilled: fmt(dec(reading.total).minus(allowed)),
      held: fmt(allowed.minus(payable)),
    },
    contract: { id: c.id, name: c.name },
    tickets,
    findings: invoiceFindings,
    counts: {
      tickets: tickets.length,
      withFindings: tickets.filter((k) => k.findings.some((f) => f.severity === "warning")).length,
      findings: invoiceFindings.length + tickets.reduce((s, k) => s + k.findings.length, 0),
    },
  };
}

function checkTicket(
  read: ServiceTicket,
  c: ServiceContract,
  labor: ServicePrice | null,
  cur: string,
): CheckedTicket {
  const t = c.terms;
  const w = areaFeesAsFees(t, read);
  const findings: ServiceFinding[] = [];
  const add = (
    code: ServiceFindingCode,
    line: number | null,
    title: string,
    detail: string,
    dollars: Decimal = ZERO,
    severity: "info" | "warning" = "warning",
  ) =>
    findings.push({ code, severity, ticket: w.number, line, title, detail, dollars: fmt(dollars) });

  const arrived = minutes(w.arrived);
  const departed = minutes(w.departed);
  const called = minutes(w.callReceived);
  const day = (w.arrived ?? w.callReceived ?? "").slice(0, 10) || null;
  const level = levelOf(t, w.responseLevel);
  // Whether a level with a window was met: arrival within its hours of the call.
  const windowMet =
    level?.windowHours && arrived !== null && called !== null
      ? arrived - called <= Number(level.windowHours) * 60
      : null;
  const facts: Facts =
    day && arrived !== null && t.standardHours
      ? (() => {
          const at = Number(w.arrived?.slice(11, 13)) * 60 + Number(w.arrived?.slice(14, 16));
          const { from, to, days } = t.standardHours;
          return {
            afterHours: at < hhmm(from) || at >= hhmm(to),
            weekend: !days.includes(weekday(day)),
            holiday: isHoliday(day, t.holidays),
          };
        })()
      : { afterHours: null, weekend: null, holiday: null };
  if (t.serialRequired && !w.serial?.trim()) {
    add(
      "serial_missing",
      null,
      `${w.number} gives no ATM serial number`,
      "The contract lets a work order without the equipment's serial be rejected.",
      ZERO,
    );
  }
  if (arrived === null || departed === null) {
    add(
      "times_missing",
      null,
      `${w.number} doesn't state its arrival and departure`,
      "Its hours and time multipliers can't be checked.",
      ZERO,
      "info",
    );
  }
  const zone = zoneOf(t, w.site.state, w.site.city);
  const cls = classOf(t, w.model) ?? classNamedIn(t, w.lines);
  const factor = laborFactor(c, labor?.vendorItemId ?? null, facts, "");
  const cancelled = w.kind === "cancelled";

  // Hours the times allow: labor's minimum then its increment; beyond a flat rate's own hours.
  const flatTicket = w.lines.some((l) => l.charge === "flat");
  let billable: Decimal | null = null;
  if (arrived !== null && departed !== null) {
    const inc = t.laborIncrementMinutes ?? 1;
    const onSite = Math.max(0, departed - arrived);
    const included = flatTicket ? Number(t.flatIncludedHours ?? 0) * 60 : 0;
    const over = Math.max(0, onSite - included);
    const steps = Math.ceil(over / inc);
    billable = dec(String(steps * inc)).dividedBy(60);
    if (!flatTicket && t.laborMinimumHours && billable.lessThan(t.laborMinimumHours)) {
      billable = dec(t.laborMinimumHours);
    }
  }

  const checked: CheckedLine[] = [];
  const allowedOf: Decimal[] = [];
  let hoursLeft = billable;
  let tripSeen = false;
  const feesSeen = new Set<string>();
  const parts = w.lines.filter((l) => l.charge === "part").reduce((s, l) => s.plus(l.amount), ZERO);

  // Lines in order, premiums and uplifts after what they are a percent of.
  const order = w.lines
    .map((l, i) => ({ l, i }))
    .sort((a, b) => rank(a.l) - rank(b.l) || a.i - b.i);
  const allowedAt = new Map<number, Decimal>();
  const expectedAt = new Map<number, Decimal | null>();
  for (const { l, i } of order) {
    const billed = dec(l.amount);
    const math = dec(l.qty).times(l.rate);
    if (cents(math).minus(billed).abs().greaterThan("0.01")) {
      add(
        "line_math",
        i,
        `${w.number}: "${l.description}" is ${l.qty} × ${usd(l.rate, cur)}, not ${usd(billed, cur)}`,
        "The line's amount doesn't match its quantity and rate.",
        billed.minus(cents(math)).greaterThan(0) ? billed.minus(cents(math)) : ZERO,
      );
    }
    let expected: Decimal | null = null;
    const over = (code: ServiceFindingCode, title: string, detail: string, allowed: Decimal) => {
      const d = billed.minus(allowed);
      if (d.greaterThanOrEqualTo("0.01")) add(code, i, title, detail, d);
      return Decimal_min(billed, allowed);
    };
    let allowed = billed;
    const cancelledBills: string[] = t.cancelledCharges ?? ["trip", "fee"];
    if (cancelled && !cancelledBills.includes(l.charge)) {
      allowed = over(
        "cancelled_charge",
        `${w.number} was cancelled: "${l.description}" isn't billable`,
        `A dispatch cancelled after the technician set out is billed its ${cancelledBills.join(" and ")} only.`,
        ZERO,
      );
    } else if (l.charge === "trip" && t.tripInFlat && flatTicket) {
      allowed = over(
        "trip_in_flat",
        `${w.number} bills a ${usd(billed, cur)} trip on a flat-rate visit`,
        "The flat rate includes the trip.",
        ZERO,
      );
      tripSeen = true;
    } else if (l.charge === "labor") {
      if (!labor) {
        allowed = over(
          "not_on_contract",
          `${w.number}: the contract has no labor rate`,
          "No agreed hourly rate.",
          ZERO,
        );
      } else {
        const lf = laborFactor(c, labor.vendorItemId, facts, l.description);
        const rate = cents(dec(labor.price).times(lf.factor));
        expected = rate;
        const how = [
          usd(labor.price, cur),
          ...lf.applied.map((r) => `× ${dec(r.value).toString()} ${r.name}`),
        ].join(" ");
        let qty = dec(l.qty);
        if (hoursLeft !== null) {
          const take = Decimal_min(qty, hoursLeft);
          if (qty.greaterThan(take)) {
            add(
              "labor_hours",
              i,
              `${w.number} bills ${qty.toString()} hours; its times allow ${billable?.toString()}`,
              `Arrived ${w.arrived?.slice(11)}, departed ${w.departed?.slice(11)}: ${
                flatTicket ? `beyond the flat rate's ${t.flatIncludedHours} hours, ` : ""
              }in ${t.laborIncrementMinutes}-minute steps${
                !flatTicket && t.laborMinimumHours
                  ? ` with a ${t.laborMinimumHours}-hour minimum`
                  : ""
              }.`,
              cents(qty.minus(take).times(Decimal_min(dec(l.rate), rate))),
            );
          }
          qty = take;
          hoursLeft = hoursLeft.minus(take);
        }
        const rateOver = dec(l.rate).minus(rate);
        if (rateOver.greaterThanOrEqualTo("0.01")) {
          add(
            "labor_rate",
            i,
            `${w.number} bills labor at ${usd(l.rate, cur)} an hour; the contract gives ${usd(rate, cur)}`,
            `${how}${lf.capped ? `, multipliers held to ${dec(c.multiplierCap ?? "0").toString()}` : ""} = ${usd(rate, cur)} for an arrival ${describeTime(facts)}.`,
            cents(rateOver.times(qty)),
          );
        } else if (rateOver.lessThanOrEqualTo("-0.01")) {
          add(
            "billed_below",
            i,
            `${w.number} bills labor at ${usd(l.rate, cur)}, under the contract's ${usd(rate, cur)}`,
            `${how} = ${usd(rate, cur)}; nothing to dispute.`,
            ZERO,
            "info",
          );
        }
        allowed = Decimal_min(billed, cents(qty.times(Decimal_min(dec(l.rate), rate))));
      }
    } else if (l.charge === "flat") {
      const p = cls ? priceOf(c, cls.item) : null;
      if (!cls || !p) {
        add(
          "unknown_class",
          i,
          `${w.number}: model ${w.model} is in none of the contract's equipment classes`,
          "Its flat rate can't be checked: a person confirms the class.",
          ZERO,
        );
      } else {
        expected = dec(p.price);
        allowed = over(
          "flat_rate",
          `${w.number} bills ${usd(billed, cur)} for "${l.description}"; the ${cls.name} class is ${usd(p.price, cur)}`,
          `Model ${w.model} is in the ${cls.name} class.`,
          cents(dec(p.price).times(l.qty)),
        );
      }
      if (w.kind === "pm" && facts.afterHours === true) {
        add(
          "pm_outside_hours",
          i,
          `${w.number}: preventive maintenance outside standard hours`,
          "The contract schedules it during standard hours only.",
          ZERO,
          "info",
        );
      }
    } else if (l.charge === "trip") {
      const p = zone ? priceOf(c, zone.item) : null;
      if (tripSeen) {
        allowed = over(
          "trip_extra",
          `${w.number} bills a second trip charge`,
          "A work order has one trip.",
          ZERO,
        );
      } else if (!zone || !p) {
        allowed = over(
          "not_on_contract",
          `${w.number}: no trip zone for ${w.site.city}, ${w.site.state}`,
          "The contract names no zone or default.",
          ZERO,
        );
      } else {
        const tf = !cancelled && windowMet && level?.tripFactor ? dec(level.tripFactor) : dec("1");
        expected = cents(dec(p.price).times(tf));
        allowed = over(
          "trip_rate",
          `${w.number} bills a ${usd(billed, cur)} trip; ${w.site.city}, ${w.site.state} is ${zone.name} at ${usd(expected, cur)}`,
          `${zone.name}: ${usd(p.price, cur)}${tf.equals(1) ? "" : ` × ${tf.toString()} for a ${level?.name} response in its window`}.`,
          expected,
        );
      }
      tripSeen = true;
    } else if (l.charge === "fee") {
      const says = (x: string) => ` ${norm(l.description)} `.includes(` ${norm(x)} `);
      const area = (t.areaFees ?? []).find((a) => says(a.item));
      const item = t.perOrderItems.find(says) ?? area?.item;
      const p = priceOf(c, item);
      const inArea =
        !area ||
        area.places.some(
          (pl) =>
            pl.state.toUpperCase() === w.site.state &&
            pl.cities.some((x) => norm(x) === norm(w.site.city)),
        );
      if (area && !inArea) {
        allowed = over(
          "area_fee",
          `${w.number} bills ${usd(billed, cur)} ${area.item} in ${w.site.city}, ${w.site.state}, which isn't in its area`,
          `The fee is for sites in ${area.places.map((pl) => `${pl.cities.join(", ")} (${pl.state})`).join("; ")} only.`,
          ZERO,
        );
      } else if (!item || !p) {
        allowed = over(
          "not_on_contract",
          `${w.number}: "${l.description}" isn't on the contract`,
          "No agreed fee by that name.",
          ZERO,
        );
      } else if (feesSeen.has(item)) {
        allowed = over(
          "fee_extra",
          `${w.number} bills "${item}" twice`,
          "It is billed once per work order.",
          ZERO,
        );
      } else {
        expected = dec(p.price);
        allowed = over(
          "fee_rate",
          `${w.number} bills ${usd(billed, cur)} for ${item}; the contract gives ${usd(p.price, cur)}`,
          "Once per work order.",
          expected,
        );
      }
      if (item) feesSeen.add(item);
    } else if (l.charge === "premium") {
      const laborAllowed = w.lines.reduce(
        (s, x, j) => (x.charge === "labor" ? s.plus(allowedAt.get(j) ?? ZERO) : s),
        ZERO,
      );
      if (!level?.premiumPct && !level?.premiumAmount) {
        allowed = over(
          "not_on_contract",
          `${w.number}: a premium the contract doesn't give for "${w.responseLevel ?? "this level"}"`,
          "No premium for this response level.",
          ZERO,
        );
      } else if (windowMet === false) {
        const took = arrived !== null && called !== null ? arrived - called : 0;
        allowed = over(
          "premium_not_earned",
          `${w.number} bills a ${level.name} premium, but the technician arrived ${Math.floor(took / 60)}h ${String(took % 60).padStart(2, "0")}m after the call`,
          `The ${level.name} window is ${level.windowHours} hours; a premium is earned only when it is met, else the work order is Standard.`,
          ZERO,
        );
      } else if (level.premiumAmount) {
        expected = dec(level.premiumAmount);
        allowed = over(
          "premium_rate",
          `${w.number} bills a ${usd(billed, cur)} ${level.name} fee; the contract gives ${usd(expected, cur)}`,
          `A flat ${level.name} response fee, earned when the window is met.`,
          expected,
        );
      } else {
        expected = cents(laborAllowed.times(level.premiumPct as string).dividedBy(100));
        allowed = over(
          "premium_rate",
          `${w.number} bills a ${usd(billed, cur)} ${level.name} premium; ${level.premiumPct}% of its labor is ${usd(expected, cur)}`,
          `${level.premiumPct}% of ${usd(laborAllowed, cur)} labor after its multipliers.`,
          expected,
        );
      }
    } else if (l.charge === "uplift") {
      const rule = c.rateRules.find((r) => r.kind === "uplift" && r.states.includes(w.site.state));
      if (!rule) {
        allowed = over(
          "uplift_not_allowed",
          `${w.number} bills ${usd(billed, cur)} prevailing wage in ${w.site.state}, which has none`,
          `The contract's uplifts are for ${[...new Set(c.rateRules.filter((r) => r.kind === "uplift").flatMap((r) => r.states))].join(", ")} only.`,
          ZERO,
        );
      } else {
        const inScope = (x: ServiceLine) => {
          if (x.charge === "premium" && t.upliftOnPremiums === false) return false;
          const id =
            x.charge === "labor" || x.charge === "premium"
              ? labor?.vendorItemId
              : x.charge === "flat"
                ? (cls ? priceOf(c, cls.item) : null)?.vendorItemId
                : x.charge === "trip"
                  ? (zone ? priceOf(c, zone.item) : null)?.vendorItemId
                  : undefined;
          return (
            id !== undefined && (rule.vendorItemIds.length === 0 || rule.vendorItemIds.includes(id))
          );
        };
        const base = w.lines.reduce(
          (s, x, j) => (inScope(x) ? s.plus(allowedAt.get(j) ?? ZERO) : s),
          ZERO,
        );
        expected = cents(base.times(rule.value).dividedBy(100));
        allowed = over(
          "uplift_rate",
          `${w.number} bills ${usd(billed, cur)} ${rule.name} (${w.site.state}); ${rule.value}% is ${usd(expected, cur)}`,
          `${rule.value}% of ${usd(base, cur)}: what it covers, as the contract allows it.`,
          expected,
        );
      }
    } else if (l.charge === "handling") {
      if (!t.partsHandlingPct) {
        allowed = over(
          "not_on_contract",
          `${w.number}: the contract gives no parts handling`,
          "No handling percent.",
          ZERO,
        );
      } else {
        expected = cents(parts.times(t.partsHandlingPct).dividedBy(100));
        allowed = over(
          "handling_rate",
          `${w.number} bills ${usd(billed, cur)} parts handling; ${t.partsHandlingPct}% of ${usd(parts, cur)} parts is ${usd(expected, cur)}`,
          `Handling is ${t.partsHandlingPct}% of the parts' cost.`,
          expected,
        );
      }
    } else if (l.charge === "other") {
      allowed = over(
        "not_on_contract",
        `${w.number}: "${l.description}" isn't on the contract`,
        "A charge the contract doesn't name.",
        ZERO,
      );
    }
    // Parts: billed at the vendor's documented cost, which the invoice alone can't show; allowed as billed.
    allowedAt.set(i, allowed);
    expectedAt.set(i, expected);
    if (
      expected !== null &&
      dec(l.amount).lessThan(expected.minus("0.01")) &&
      l.charge !== "labor"
    ) {
      add(
        "billed_below",
        i,
        `${w.number}: "${l.description}" is billed under the contract's ${usd(expected, cur)}`,
        "Nothing to dispute.",
        ZERO,
        "info",
      );
    }
  }
  w.lines.forEach((l, i) => {
    const allowed = allowedAt.get(i) ?? dec(l.amount);
    allowedOf.push(allowed);
    const e = expectedAt.get(i) ?? null;
    checked.push({ ...l, allowed: fmt(allowed), expected: e === null ? null : fmt(e) });
  });
  const billed = w.lines.reduce((s, l) => s.plus(l.amount), ZERO);
  if (!billed.equals(dec(w.total))) {
    add(
      "ticket_total",
      null,
      `${w.number}'s lines add up to ${usd(billed, cur)}, not its ${usd(w.total, cur)} total`,
      "The work order's total differs from its lines.",
      Decimal_max(ZERO, dec(w.total).minus(billed)),
    );
  }
  const allowed = allowedOf.reduce((s, a) => s.plus(a), ZERO);
  let payable = allowed;
  if (t.perOrderLimit && !w.poNumber && allowed.greaterThan(t.perOrderLimit)) {
    payable = dec(t.perOrderLimit);
    add(
      "needs_po",
      null,
      `${w.number} comes to ${usd(allowed, cur)} with no PO number`,
      `Work orders over ${usd(t.perOrderLimit, cur)} need a PO before work proceeds; the part above it isn't payable until approved.`,
      allowed.minus(payable),
    );
  }
  const { lines: _l, ...rest } = w;
  return {
    ...rest,
    serviceDate: day,
    facts: {
      zone: zone?.name ?? null,
      equipmentClass: cls?.name ?? null,
      level: level?.name ?? null,
      windowMet,
      ...facts,
      billableHours: billable === null ? null : billable.toString(),
      laborFactor: factor.factor.toString(),
    },
    lines: checked,
    billed: fmt(dec(w.total)),
    allowed: fmt(allowed),
    payable: fmt(payable),
    findings,
  };
}

// Lines are checked base first: labor, flat, trip, fees, parts, then what is a percent of them.
function rank(l: ServiceLine): number {
  return {
    labor: 0,
    flat: 1,
    trip: 2,
    fee: 3,
    part: 4,
    other: 5,
    premium: 6,
    handling: 7,
    uplift: 8,
  }[l.charge];
}

function describeTime(f: Facts): string {
  const parts = [
    f.holiday ? "on a holiday" : null,
    f.weekend ? "on a weekend" : null,
    f.afterHours ? "after hours" : null,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "in standard hours";
}

/** A work order the vendor billed on an earlier invoice (the record, `./history.ts`). */
export interface EarlierWorkOrder {
  workOrder: string;
  invoiceNumber: string;
  serviceDate: string | null;
  kind: string;
  serial: string | null;
  site: {
    street?: string | null;
    city?: string | null;
    state?: string | null;
    zip?: string | null;
  };
  model: string | null;
  /** The part numbers it replaced, as keys (`partKeys`). */
  parts: string[];
}

// DECISION (owner's test invoices, 2026-12-02): the same ATM is the same serial when the work
// orders print serials, else the same street, ZIP and model; a work order with neither is never
// compared (Cobalt's print no street or model: every one looked like the same ATM).
export function atmKeyOf(
  k: {
    serial?: string | null | undefined;
    site: {
      street?: string | null | undefined;
      city?: string | null | undefined;
      state?: string | null | undefined;
      zip?: string | null | undefined;
    };
    model?: string | null | undefined;
  },
  aliases: readonly (readonly string[])[] = [],
): string | null {
  const serial = compact(k.serial);
  if (serial) return `serial|${serial}`;
  // DECISION (owner's answer key, 2026-12-02): the site as Billing's matching keys it (USPS
  // abbreviations: "S Mill Rd" is "South Mill Road"), and the model by the agent's alias groups
  // ("DN200" is "DN Series 200").
  const street = norm(k.site.street);
  const m = compact(k.model);
  if (!street || !m) return null;
  const a = addressKey({
    street: k.site.street ?? "",
    city: k.site.city ?? null,
    state: k.site.state ?? null,
    zip: k.site.zip ?? null,
  });
  const group = aliases.find((g) => g.some((x) => compact(x) === m));
  const model = group ? compact(group[0]) : m;
  return `site|${a.number ?? ""}|${a.street}|${a.zip ?? norm(k.site.city)}|${model}`;
}

/** The part numbers a work order replaced, as keys. */
export function partKeys(k: {
  lines: readonly { charge: string; partNumber?: string | null | undefined }[];
}) {
  return [
    ...new Set(
      k.lines.filter((l) => l.charge === "part" && l.partNumber).map((l) => compact(l.partNumber)),
    ),
  ].filter(Boolean);
}

/**
 * Against the vendor's earlier work orders, this invoice's own included (owner, 2026-12-02): a work
 * order billed on an earlier invoice is not payable again, and a repair replacing the same part on
 * the same ATM within the warranty's days of an earlier one is corrected at no charge. Both are
 * disputed at $0, naming the earlier work order.
 */
// DECISION (owner's answer key): a repeat is the same part replaced (RP-THM-80, then RP-THM-80
// again), not any repair on the ATM: paper replenished after a printer head isn't one.
function againstEarlier(
  tickets: CheckedTicket[],
  earlier: readonly EarlierWorkOrder[],
  t: ServiceTerms,
  cur: string,
  aliases: readonly (readonly string[])[],
) {
  const zero = (k: CheckedTicket, code: ServiceFindingCode, title: string, detail: string) => {
    if (dec(k.allowed).isZero()) return;
    k.findings.push({
      code,
      severity: "warning",
      ticket: k.number,
      line: null,
      title,
      detail,
      dollars: k.allowed,
    });
    k.allowed = "0.00";
    k.payable = "0.00";
    k.lines = k.lines.map((l) => ({ ...l, allowed: "0.00" }));
  };
  const billedOn = new Map(earlier.map((e) => [compact(e.workOrder), e]));
  for (const k of tickets) {
    const e = billedOn.get(compact(k.number));
    if (e) {
      zero(
        k,
        "billed_before",
        `${k.number} was billed before, on invoice ${e.invoiceNumber}`,
        "A work order is billed once.",
      );
    }
  }
  if (!t.warrantyDays) return;
  const days = t.warrantyDays;
  // Every repair with its ATM and parts: the earlier invoices', then this one's.
  const repairs = [
    ...earlier
      .filter((e) => e.kind === "repair" && e.serviceDate)
      .map((e) => ({
        number: e.workOrder,
        invoice: e.invoiceNumber,
        date: e.serviceDate as string,
        atm: atmKeyOf(e, aliases),
        parts: e.parts,
      })),
    ...tickets
      .filter((k) => k.kind === "repair" && k.serviceDate)
      .map((k) => ({
        number: k.number,
        invoice: null,
        date: k.serviceDate as string,
        atm: atmKeyOf(k, aliases),
        parts: partKeys(k),
      })),
  ];
  for (const k of tickets) {
    if (k.kind !== "repair" || !k.serviceDate) continue;
    const atm = atmKeyOf(k, aliases);
    const parts = partKeys(k);
    if (atm === null || parts.length === 0) continue;
    const before = repairs
      .filter(
        (p) =>
          p.number !== k.number &&
          p.atm === atm &&
          p.date <= (k.serviceDate as string) &&
          daysBetween(p.date, k.serviceDate as string) <= days &&
          p.parts.some((x) => parts.includes(x)),
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!before) continue;
    const part = k.lines.find(
      (l) => l.charge === "part" && before.parts.includes(compact(l.partNumber)),
    );
    zero(
      k,
      "warranty_repeat",
      `${k.number} replaces ${part?.partNumber ?? "the same part"} on the same ATM as ${before.number}${before.invoice ? ` (invoice ${before.invoice})` : ""}, ${daysBetween(before.date, k.serviceDate)} days earlier`,
      `A repeat failure of the same part within ${days} days is corrected at no charge (${usd(k.billed, cur)} billed).`,
    );
  }
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

function Decimal_min(a: Decimal, b: Decimal): Decimal {
  return a.lessThan(b) ? a : b;
}
function Decimal_max(a: Decimal, b: Decimal): Decimal {
  return a.greaterThan(b) ? a : b;
}
