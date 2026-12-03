// Billing work orders to the client's own customers (docs/plan.md §1.256): each work order, its
// asset found in the client's asset list (Match to a table), priced by the asset's maintenance plan
// (owner, 2026-12-02: the asset register's terms): what the plan covers is $0, damage beyond normal
// wear is never covered, and everything else is its cost (what the vendor's contract allows, the
// corrected amount) plus a markup and the service fee. An asset list with no plans falls back to
// leased or owned: a leased asset's preventive maintenance covered. Each work order bills as a Parts line (parts and their handling) and a Service
// line (labor, flat rates, trips, fees, premiums, uplifts), ready for Write table, sorted by client.
// Pure; no model; the amounts are the step's settings.
//
// DECISION (owner, 2026-12-02): it lives beside the work-order check until a billing area exists;
// it reads only what the check and the match hand it.

import { type Decimal, dec, jsonText } from "@countersign/core";
import { z } from "zod";
import { defineTool, type PackTool } from "../tools";
import { billedBeforeIn } from "./history";

const Row = z.record(z.string(), z.unknown());

/** One line of a client's bill: a work order's parts, or its service. */
export interface BillingLine {
  clientId: string;
  clientName: string | null;
  assetId: string | null;
  serial: string | null;
  address: string;
  manufacturer: string | null;
  model: string;
  ownership: "leased" | "owned";
  /** The asset's maintenance plan, as the list names it; null with none. */
  plan: string | null;
  /** The plan (or the lease) covers this work: billed $0. */
  covered: boolean;
  workOrder: string;
  serviceDate: string | null;
  workKind: string;
  category: "Parts" | "Service";
  description: string;
  cost: string;
  markup: string;
  serviceFee: string;
  amount: string;
}

export interface BillingSettings {
  markupPct: string;
  serviceFee: string;
  leasedPmCovered: boolean;
  clientColumn: string;
  clientNameColumn: string;
  ownershipColumn: string;
  leasedWords: string[];
  assetIdColumn: string;
  serialColumn: string;
  manufacturerColumn: string;
  modelColumn: string;
  // The asset register's plans (owner, 2026-12-02).
  planColumn: string;
  /** Plan name (compared spacing and case aside) → what it covers. */
  plans: Map<string, PlanCover>;
  /** Whether covered work still carries the service fee (the register's terms: it doesn't). */
  feeOnCovered: boolean;
  statusColumn: string;
  removedWords: string[];
  removedDateColumn: string;
  leaseEndColumn: string;
}

/** What a plan covers: everything but damage, preventive maintenance only, or nothing. */
export type PlanCover = "all" | "pm" | "none";

/**
 * "Full-Service Lease = all; Plus = pm; Essential = pm; None = none" as plan → cover. A part
 * that isn't `name = all|pm|none` is skipped.
 */
export function readPlans(text: string): Map<string, PlanCover> {
  const out = new Map<string, PlanCover>();
  for (const part of text.split(/[;\n]/)) {
    const [name, cover] = part.split("=").map((x) => x?.trim() ?? "");
    const c = cover?.toLowerCase();
    if (name && (c === "all" || c === "pm" || c === "none")) out.set(compact(name), c);
  }
  return out;
}

const s = (v: unknown, d: string) => (typeof v === "string" && v.trim() ? v.trim() : d);

/** The step's settings, with the owner's prices as defaults. */
export function billingSettings(p: Readonly<Record<string, unknown>>): BillingSettings {
  return {
    markupPct: s(p.markup_pct, "35"),
    serviceFee: s(p.service_fee, "100"),
    leasedPmCovered: p.leased_pm_covered !== false,
    clientColumn: s(p.client_column, "Client ID"),
    clientNameColumn: s(p.client_name_column, "Client"),
    ownershipColumn: s(p.ownership_column, "Ownership"),
    leasedWords: s(p.leased_words, "leased, lease")
      .split(",")
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean),
    assetIdColumn: s(p.asset_id_column, "Asset ID"),
    serialColumn: s(p.serial_column, "Serial"),
    manufacturerColumn: s(p.manufacturer_column, "Manufacturer"),
    modelColumn: s(p.model_column, "Model"),
    planColumn: s(p.plan_column, "maintenance_plan"),
    plans: readPlans(
      s(p.plans, "Full-Service Lease = all; Plus = pm; Essential = pm; None = none"),
    ),
    feeOnCovered: p.fee_on_covered === true,
    statusColumn: s(p.status_column, "status"),
    removedWords: s(p.removed_words, "removed, inactive, retired")
      .split(",")
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean),
    removedDateColumn: s(p.removed_date_column, "removed_date"),
    leaseEndColumn: s(p.lease_end_column, "lease_end"),
  };
}

/**
 * Why an asset's work isn't billed by rules: removed before the work, its lease ended before the
 * work, or a plan not listed.
 */
export function notBillable(
  item: Record<string, unknown>,
  row: Record<string, unknown>,
  st: BillingSettings,
): string | null {
  const status = (col(row, st.statusColumn) ?? "").toLowerCase();
  const removed = col(row, st.removedDateColumn);
  const date = typeof item.serviceDate === "string" ? item.serviceDate : null;
  if (st.removedWords.some((w) => status.includes(w)) || (removed && date && removed <= date)) {
    return `the asset list has ${col(row, st.assetIdColumn) ?? "this ATM"} as removed${removed ? ` on ${removed}` : ""}`;
  }
  // DECISION (owner's answer key, 2026-12-02): work after a lease's end goes to a person, whatever
  // the plan says: whether the lease, a renewal or the customer covers it isn't in the list.
  const leaseEnd = col(row, st.leaseEndColumn);
  if (leaseEnd && date && leaseEnd < date) {
    return `the lease on ${col(row, st.assetIdColumn) ?? "this ATM"} ended on ${leaseEnd}, before the work on ${date}: who covers it is for a person`;
  }
  const plan = col(row, st.planColumn);
  if (plan && !st.plans.has(compact(plan))) {
    return `its maintenance plan "${plan}" isn't one the step knows how to bill`;
  }
  return null;
}

const compact = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
/** A row's column by its header, case and spacing aside; null when empty. */
function col(row: Record<string, unknown>, header: string): string | null {
  const key = Object.keys(row).find((k) => compact(k) === compact(header));
  const v = key === undefined ? null : row[key];
  const t = v === null || v === undefined ? "" : String(v).trim();
  return t || null;
}
const money = (d: Decimal) => d.toDecimalPlaces(2, 4).toFixed(2);

const PARTS = new Set(["part", "handling"]);

interface CheckedLineIn {
  description?: unknown;
  charge?: unknown;
  allowed?: unknown;
  amount?: unknown;
}

/** One matched work order (a checked ticket and its asset row) as its bill lines. */
export function billWorkOrder(
  item: Record<string, unknown>,
  row: Record<string, unknown>,
  st: BillingSettings,
): BillingLine[] {
  const clientId = col(row, st.clientColumn);
  if (!clientId) throw new Error(`the asset row has no ${st.clientColumn}`);
  const ownership = (col(row, st.ownershipColumn) ?? "").toLowerCase();
  const leased = st.leasedWords.some((w) => ownership.includes(w));
  // A .json file read by Read table gives nested fields as JSON text.
  const listed = jsonText(item.lines);
  const lines = (Array.isArray(listed) ? listed : []) as CheckedLineIn[];
  // Cost: what the contract allows for each line (the corrected amount), else what was billed.
  const costOf = (l: CheckedLineIn) => dec(String(l.allowed ?? l.amount ?? "0"));
  const parts = lines.filter((l) => PARTS.has(String(l.charge)));
  const service = lines.filter((l) => !PARTS.has(String(l.charge)));
  const partsCost = parts.reduce((t, l) => t.plus(costOf(l)), dec("0"));
  const serviceCost = service.reduce((t, l) => t.plus(costOf(l)), dec("0"));
  const kind = String(item.kind ?? "repair");
  // Damage beyond normal wear (named at the start of the work description) is never covered.
  const damaged = typeof item.damage === "string" && item.damage.trim() !== "";
  const plan = col(row, st.planColumn);
  const cover = plan ? st.plans.get(compact(plan)) : undefined;
  // DECISION (owner, 2026-12-02): with a plan, the plan decides; with none in the list, leased or
  // owned does (a leased asset's PM covered).
  const covered =
    !damaged &&
    (cover !== undefined
      ? cover === "all" || (cover === "pm" && kind === "pm")
      : leased && kind === "pm" && st.leasedPmCovered);
  const rate = dec(st.markupPct).dividedBy(100);
  const fee = dec(st.serviceFee);
  const site = (jsonText(item.site) ?? {}) as Record<string, unknown>;
  const address = [site.street, site.city, [site.state, site.zip].filter(Boolean).join(" ")]
    .filter((x) => typeof x === "string" && x.trim())
    .join(", ");
  const base = {
    clientId,
    clientName: col(row, st.clientNameColumn),
    assetId: col(row, st.assetIdColumn),
    serial: col(row, st.serialColumn) ?? (typeof item.serial === "string" ? item.serial : null),
    address,
    manufacturer:
      col(row, st.manufacturerColumn) ??
      (typeof item.manufacturer === "string" ? item.manufacturer : null),
    model: col(row, st.modelColumn) ?? String(item.model ?? ""),
    ownership: (leased ? "leased" : "owned") as "leased" | "owned",
    plan,
    covered,
    workOrder: String(item.number ?? ""),
    serviceDate: typeof item.serviceDate === "string" ? item.serviceDate : null,
    workKind: kind,
  };
  const out: BillingLine[] = [];
  if (parts.length > 0) {
    const markup = covered ? dec("0") : partsCost.times(rate);
    out.push({
      ...base,
      category: "Parts",
      description: parts
        .filter((l) => l.charge === "part")
        .map((l) => String(l.description ?? ""))
        .join("; "),
      cost: money(partsCost),
      markup: money(markup),
      serviceFee: "0.00",
      amount: money(covered ? dec("0") : partsCost.plus(markup)),
    });
  }
  // DECISION (owner, 2026-12-02): billed work carries the service fee once, on its Service line.
  // The work order's total is rounded once (cost x markup + fee, as it is checked); the Service
  // line takes what is left after the Parts line, so the two lines never drift a cent from it.
  const partsAmount = out.length > 0 ? dec(out[0]?.amount ?? "0") : dec("0");
  const markup = covered
    ? dec("0")
    : dec(money(partsCost.plus(serviceCost).times(rate.plus(1))))
        .minus(partsAmount)
        .minus(serviceCost);
  // With a plan, the register's terms: covered work is $0, fee and all (unless the step says to
  // charge it). With none, the owner's first rule: every work order carries the fee.
  const charged = covered && cover !== undefined && !st.feeOnCovered ? dec("0") : fee;
  out.push({
    ...base,
    category: "Service",
    description: String(item.description ?? item.kindText ?? ""),
    cost: money(serviceCost),
    markup: money(markup),
    serviceFee: money(charged),
    amount: money((covered ? dec("0") : serviceCost.plus(markup)).plus(charged)),
  });
  return out;
}

/** A work order not billed by rules, and why: for a person. */
export interface BillingException {
  workOrder: string;
  reason: string;
  item: Record<string, unknown>;
  candidates: { rowNo: number; row: Record<string, unknown> }[];
}

/** A work order two or more ATMs could be (two of a model at one site): which one is asked. */
export interface BillingTwin {
  workOrder: string;
  reason: string;
  item: Record<string, unknown>;
  candidates: { rowNo: number; row: Record<string, unknown> }[];
  /** One line to ask about it: the work order, its date, site and model, and each ATM it could be. */
  question: string;
}

const keyOf = (v: string | null | undefined) => (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Every string in an answer: a field's text, a list's items, nested lists. */
function answerLines(v: unknown): string[] {
  if (typeof v === "string")
    return v
      .split(/\n|;/)
      .map((x) => x.trim())
      .filter(Boolean);
  if (Array.isArray(v)) return v.flatMap(answerLines);
  return [];
}

/**
 * The ATM an answer names for a twin: the line naming its work order (or the only line, for the
 * only twin), and in it exactly one of its ATMs' asset IDs or serials. Null when none or both.
 */
export function pickTwin(
  t: { workOrder: string; candidates: { rowNo: number; row: Record<string, unknown> }[] },
  lines: readonly string[],
  st: BillingSettings,
  onlyOne: boolean,
): { rowNo: number; row: Record<string, unknown> } | null {
  const wo = keyOf(t.workOrder);
  const said = lines.filter((l) => wo && keyOf(l).includes(wo));
  const text = keyOf((said.length > 0 ? said : onlyOne ? lines : []).join(" "));
  if (!text) return null;
  const named = t.candidates.filter((c) =>
    [col(c.row, st.assetIdColumn), col(c.row, st.serialColumn)].some((id) => {
      const k = keyOf(id);
      return k.length >= 4 && text.includes(k);
    }),
  );
  return named.length === 1 ? (named[0] ?? null) : null;
}

/**
 * Bills the matched work orders: their lines, sorted by client, date and work order. A work order
 * Match to a table found two or more rows for (two of a model at one site) is a twin: without
 * answers it is held back and asked about; with answers (the vendor's, else a person's) it is
 * billed on the ATM the answer names, or left to a person when it names none. Any other unmatched
 * one, and a removed asset's work, is an exception for a person.
 */
// DECISION (owner, 2026-12-02): twins are never billed on a guess, even when both ATMs would bill
// alike: the vendor is asked which ATM it serviced (its owner if the vendor doesn't answer), and
// they are billed in a second file once answered; the rest is billed at once.
export function billWorkOrders(
  matched: readonly { item: Record<string, unknown>; row: Record<string, unknown> }[],
  st: BillingSettings,
  unmatched: readonly {
    item: Record<string, unknown>;
    reason: string;
    candidates: { rowNo: number; row: Record<string, unknown> }[];
  }[] = [],
  answers?: unknown,
): {
  lines: BillingLine[];
  clients: { clientId: string; clientName: string | null; workOrders: number; total: string }[];
  exceptions: BillingException[];
  twins: BillingTwin[];
} {
  const exceptions: BillingException[] = [];
  const twins: BillingTwin[] = [];
  const billable: { item: Record<string, unknown>; row: Record<string, unknown> }[] = [];
  const take = (item: Record<string, unknown>, row: Record<string, unknown>) => {
    const why = notBillable(item, row, st);
    if (why) {
      exceptions.push({ workOrder: String(item.number ?? ""), reason: why, item, candidates: [] });
    } else billable.push({ item, row });
  };
  for (const m of matched) take(m.item, m.row);
  const lines = answers === undefined ? null : answerLines(answers);
  const many = unmatched.filter((u) => u.candidates.length > 1);
  for (const u of unmatched) {
    const workOrder = String(u.item.number ?? "");
    if (u.candidates.length < 2) {
      exceptions.push({ workOrder, reason: u.reason, item: u.item, candidates: u.candidates });
      continue;
    }
    if (lines === null) {
      twins.push({
        workOrder,
        reason: u.reason,
        item: u.item,
        candidates: u.candidates,
        question: twinQuestion(u.item, u.candidates, st),
      });
      continue;
    }
    const picked = pickTwin({ workOrder, candidates: u.candidates }, lines, st, many.length === 1);
    if (picked) take(u.item, picked.row);
    else {
      exceptions.push({
        workOrder,
        reason: `${u.reason}; the answer didn't name one of its ATMs, so a person picks it`,
        item: u.item,
        candidates: u.candidates,
      });
    }
  }
  const billed = billable
    .flatMap((m) => billWorkOrder(m.item, m.row, st))
    .sort(
      (a, b) =>
        a.clientId.localeCompare(b.clientId, "en", { numeric: true }) ||
        (a.serviceDate ?? "").localeCompare(b.serviceDate ?? "") ||
        a.workOrder.localeCompare(b.workOrder) ||
        a.category.localeCompare(b.category),
    );
  return { lines: billed, clients: clientsOf(billed), exceptions, twins };
}

/** "RTS-WO-772100, 2026-11-03, 775 Maple Pkwy, Colorado Springs CO 80984, 2700CE: KAS-100123 (serial HC1), or KAS-100124 (serial HC2)" */
function twinQuestion(
  item: Record<string, unknown>,
  candidates: readonly { rowNo: number; row: Record<string, unknown> }[],
  st: BillingSettings,
): string {
  const site = (jsonText(item.site) ?? {}) as Record<string, unknown>;
  const where = [site.street, site.city, [site.state, site.zip].filter(Boolean).join(" ")]
    .filter((x) => typeof x === "string" && x.trim())
    .join(", ");
  const atms = candidates.map((c) => {
    const id = col(c.row, st.assetIdColumn) ?? `row ${c.rowNo}`;
    const serial = col(c.row, st.serialColumn);
    return serial ? `${id} (serial ${serial})` : id;
  });
  return [
    String(item.number ?? ""),
    typeof item.serviceDate === "string" ? item.serviceDate : null,
    where || null,
    typeof item.model === "string" && item.model ? item.model : null,
  ]
    .filter(Boolean)
    .join(", ")
    .concat(`: ${atms.join(", or ")}`);
}

/** Each client's work orders and total, in the lines' order. */
function clientsOf(lines: readonly BillingLine[]) {
  const byClient = new Map<
    string,
    { clientName: string | null; orders: Set<string>; total: Decimal }
  >();
  for (const l of lines) {
    const c = byClient.get(l.clientId) ?? {
      clientName: l.clientName,
      orders: new Set(),
      total: dec("0"),
    };
    c.orders.add(l.workOrder);
    c.total = c.total.plus(l.amount);
    byClient.set(l.clientId, c);
  }
  return [...byClient].map(([clientId, c]) => ({
    clientId,
    clientName: c.clientName,
    workOrders: c.orders.size,
    total: money(c.total),
  }));
}

/** $1,234.56 from a decimal, without floats. */
export function dollars(v: Decimal): string {
  const [whole = "0", cents = "00"] = v.toDecimalPlaces(2, 4).abs().toFixed(2).split(".");
  return `${v.isNegative() ? "-" : ""}$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

/**
 * Owner, 2026-12-03: the email to whoever sent the invoice: the bills to create by customer and
 * amount, the total, the work not billable (covered by a plan, at its cost), and what is held.
 * Plain text (agents never send HTML), laid out to read in any mail app.
 */
export function billingSummary(r: {
  lines: readonly BillingLine[];
  clients: readonly {
    clientId: string;
    clientName: string | null;
    workOrders: number;
    total: string;
  }[];
  exceptions: readonly { workOrder: string; reason: string; item?: Record<string, unknown> }[];
  twins: readonly { workOrder: string; item?: Record<string, unknown>; question?: string }[];
}): { text: string; billed: string; notBillableCost: string; notBillableWorkOrders: number } {
  const sum = (xs: readonly BillingLine[], f: (l: BillingLine) => string) =>
    xs.reduce((t, l) => t.plus(f(l)), dec("0"));
  const billed = r.clients.reduce((t, c) => t.plus(c.total), dec("0"));
  const covered = r.lines.filter((l) => l.covered);
  const coveredCost = sum(covered, (l) => l.cost);
  const coveredOrders = new Set(covered.map((l) => l.workOrder)).size;
  const charging = r.lines.filter((l) => !l.covered && dec(l.amount).greaterThan(0));
  const chargedOrders = new Set(charging.map((l) => l.workOrder)).size;
  // Each customer with something to bill, counting only the work orders it pays for.
  const paid = new Map<string, Set<string>>();
  for (const l of charging) {
    paid.set(l.clientId, (paid.get(l.clientId) ?? new Set()).add(l.workOrder));
  }
  const charged = r.clients
    .filter((c) => dec(c.total).greaterThan(0))
    .map((c) => ({ ...c, workOrders: paid.get(c.clientId)?.size ?? c.workOrders }));
  // What a work order not billed yet cost us: the amount the vendor's contract allows for it.
  const costOf = (items: readonly { item?: Record<string, unknown> }[]) =>
    items.reduce((t, x) => {
      const v = x.item?.allowed ?? x.item?.payable;
      return typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? t.plus(v.trim()) : t;
    }, dec("0"));
  const twinCost = costOf(r.twins);
  const heldCost = costOf(r.exceptions);
  const totalCost = sum(r.lines, (l) => l.cost)
    .plus(twinCost)
    .plus(heldCost);
  const totalOrders =
    new Set(r.lines.map((l) => l.workOrder)).size + r.twins.length + r.exceptions.length;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const text = [
    `Bills to create now: ${plural(charged.length, "customer")}, ${dollars(billed)} in all`,
    "",
    ...(charged.length === 0
      ? ["None."]
      : charged.map(
          (c) =>
            `- ${c.clientName ?? c.clientId} (${c.clientId}): ${dollars(dec(c.total))}, ${plural(c.workOrders, "work order")}`,
        )),
    "",
    "How the invoice adds up",
    `Our cost from the vendor: ${dollars(totalCost)} for ${plural(totalOrders, "work order")} (what the review approved).`,
    `- Billed now: ${plural(chargedOrders, "work order")}. Cost ${dollars(sum(charging, (l) => l.cost))} + markup ${dollars(sum(charging, (l) => l.markup))} + service fees ${dollars(sum(charging, (l) => l.serviceFee))} = ${dollars(billed)} to your customers.`,
    `- Covered by the customer's plan: ${plural(coveredOrders, "work order")}, costing ${dollars(coveredCost)}. Not billable: we absorb this cost.`,
    ...(r.twins.length > 0
      ? [
          `- Waiting on which ATM: ${plural(r.twins.length, "work order")}, costing ${dollars(twinCost)}. Not billed yet (see below).`,
        ]
      : []),
    ...(r.exceptions.length > 0
      ? [
          `- Held for a person: ${plural(r.exceptions.length, "work order")}${heldCost.greaterThan(0) ? `, costing ${dollars(heldCost)}` : ""}. Not billed yet (see below).`,
        ]
      : []),
    ...(r.twins.length > 0
      ? [
          "",
          `Waiting on which ATM (${r.twins.length})`,
          "Each of these was done at a site with two or more ATMs of the same model, and the invoice doesn't say which one was serviced. The ATMs can be on different customers or plans, so we don't bill them on a guess. We've asked the vendor which ATM it serviced; if the vendor doesn't answer, your process owner is asked. Once we know, we bill them in a second file and email it to you.",
          ...r.twins.map((t) => `- ${t.question ?? t.workOrder}`),
        ]
      : []),
    ...(r.exceptions.length > 0
      ? [
          "",
          `Held for a person (${r.exceptions.length})`,
          "The rules can't bill these on their own. Each is waiting in your inbox with the reason:",
          ...r.exceptions.map((e) => `- ${e.workOrder}: ${e.reason}`),
        ]
      : []),
  ].join("\n");
  return {
    text: text.slice(0, 9_000),
    billed: money(billed),
    notBillableCost: money(coveredCost),
    notBillableWorkOrders: coveredOrders,
  };
}

const BillingLineOut = z.object({
  clientId: z.string(),
  clientName: z.string().nullable(),
  assetId: z.string().nullable(),
  serial: z.string().nullable(),
  address: z.string(),
  manufacturer: z.string().nullable(),
  model: z.string(),
  ownership: z.enum(["leased", "owned"]),
  plan: z.string().nullable(),
  covered: z.boolean(),
  workOrder: z.string(),
  serviceDate: z.string().nullable(),
  workKind: z.string(),
  category: z.enum(["Parts", "Service"]),
  description: z.string(),
  cost: z.string(),
  markup: z.string(),
  serviceFee: z.string(),
  amount: z.string(),
});

/** Takes out the work orders already billed: each goes to a person, with when and where. */
export function alreadyBilled(
  r: ReturnType<typeof billWorkOrders>,
  done: ReadonlyMap<string, { invoiceNumber: string; at: string }>,
): ReturnType<typeof billWorkOrders> {
  const key = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const lines = r.lines.filter((l) => !done.has(key(l.workOrder)));
  const exceptions = [...r.exceptions];
  const seen = new Set<string>();
  for (const l of r.lines) {
    const d = done.get(key(l.workOrder));
    if (!d || seen.has(l.workOrder)) continue;
    seen.add(l.workOrder);
    exceptions.push({
      workOrder: l.workOrder,
      reason: `already billed to ${l.clientId} on ${d.at.slice(0, 10)}, from invoice ${d.invoiceNumber}`,
      item: {
        number: l.workOrder,
        allowed: money(
          r.lines
            .filter((x) => x.workOrder === l.workOrder)
            .reduce((t, x) => t.plus(x.cost), dec("0")),
        ),
      },
      candidates: [],
    });
  }
  return { lines, clients: clientsOf(lines), exceptions, twins: r.twins };
}

export const billWorkOrdersTool = defineTool({
  id: "materials.work-orders.bill",
  entity: "contract",
  description:
    "Prices matched work orders for billing the client's customers: each work order (from Check a service invoice) with its asset's row (from Match to a table). The asset's maintenance plan decides what is covered ($0): all work but damage, preventive maintenance only, or nothing; damage beyond normal wear is never covered; with no plan, a leased asset's PM is covered. Everything else is its cost (the amount the vendor's contract allows) plus the markup and the service fee. A work order two ATMs of a model at one site could be (twins) is never billed on a guess: without answers it is held back in twins, each with a question naming the ATMs it could be; given answers (the vendor's or a person's words naming an asset ID or serial per work order), it is billed on the ATM named. Answers one Parts and one Service line per work order, sorted by client, each client's total, the twins, the work orders a person must look at (an ATM removed, a lease ended before the work, a plan not listed, a twin the answer didn't settle). Writes nothing.",
  sideEffect: "none",
  summary: "{{lines.length}} lines for {{clients.length}} clients",
  input: z.object({
    matched: z
      .array(z.object({ item: Row, row: Row }))
      .max(10_000)
      .describe("Match to a table's matched: each work order and its asset row"),
    unmatched: z
      .array(
        z.object({
          item: Row,
          reason: z.string(),
          candidates: z.array(z.object({ rowNo: z.number().int(), row: Row })),
        }),
      )
      .max(10_000)
      .default([])
      .describe(
        "Match to a table's unmatched, or an earlier run's twins: those with two or more rows are twins",
      ),
    /** Who said which ATM each twin was (text naming the work order and an asset ID or serial). */
    answers: z
      .array(z.unknown())
      .max(100)
      .optional()
      .describe("The answers about the twins: given, the twins are billed on the ATMs they name"),
    /** The vendor: its work orders already billed to a customer are left to a person. */
    vendorId: z.uuid().nullable().optional(),
  }),
  output: z.object({
    lines: z.array(BillingLineOut),
    clients: z.array(
      z.object({
        clientId: z.string(),
        clientName: z.string().nullable(),
        workOrders: z.number().int(),
        total: z.string(),
      }),
    ),
    exceptions: z.array(
      z.object({
        workOrder: z.string(),
        reason: z.string(),
        item: Row,
        candidates: z.array(z.object({ rowNo: z.number().int(), row: Row })),
      }),
    ),
    twins: z.array(
      z.object({
        workOrder: z.string(),
        reason: z.string(),
        item: Row,
        candidates: z.array(z.object({ rowNo: z.number().int(), row: Row })),
        question: z.string(),
      }),
    ),
    /** The twins' questions, one per line: what the vendor is asked. */
    twinQuestions: z.string(),
    /** The bills by customer, the total, the work not billable and what is held, as email text. */
    summary: z.string(),
    /** What the bills come to. */
    billed: z.string(),
    /** The cost of the work a plan covers (not billable), and how many work orders. */
    notBillableCost: z.string(),
    notBillableWorkOrders: z.number().int(),
  }),
  run: async (input, ctx) => {
    const r = billWorkOrders(
      input.matched,
      billingSettings(ctx.settings ?? {}),
      input.unmatched,
      input.answers,
    );
    // Owner, 2026-12-02: a work order is billed to a customer once.
    const done = input.vendorId
      ? await billedBeforeIn(
          ctx,
          input.vendorId,
          r.lines.map((l) => l.workOrder),
        )
      : new Map();
    const out = done.size === 0 ? r : alreadyBilled(r, done);
    const { text, ...totals } = billingSummary(out);
    return {
      ...out,
      twinQuestions: out.twins.map((t) => t.question).join("\n"),
      summary: text,
      ...totals,
    };
  },
});

export const BILLING_TOOLS: readonly PackTool[] = [billWorkOrdersTool];
