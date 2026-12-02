// Billing work orders to the client's own customers (docs/plan.md §1.256): each work order, its
// asset found in the client's asset list (Match to a table), priced by the asset's class and the
// work's: a leased asset's preventive maintenance is covered, everything else is its cost (what
// the vendor's contract allows, the corrected amount) plus a markup, and every work order carries
// the service fee. Each work order bills as a Parts line (parts and their handling) and a Service
// line (labor, flat rates, trips, fees, premiums, uplifts), ready for Write table, sorted by client.
// Pure; no model; the amounts are the step's settings.
//
// DECISION (owner, 2026-12-02): it lives beside the work-order check until a billing area exists;
// it reads only what the check and the match hand it.

import { type Decimal, dec, jsonText } from "@countersign/core";
import { z } from "zod";
import { defineTool, type PackTool } from "../tools";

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
  };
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
  const covered = leased && kind === "pm" && st.leasedPmCovered;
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
  // DECISION (owner, 2026-12-02): the service fee is charged on every work order, whatever the
  // asset or the work; a leased asset's PM is otherwise covered ($0).
  const markup = covered ? dec("0") : serviceCost.times(rate);
  out.push({
    ...base,
    category: "Service",
    description: String(item.description ?? item.kindText ?? ""),
    cost: money(serviceCost),
    markup: money(markup),
    serviceFee: money(fee),
    amount: money((covered ? dec("0") : serviceCost.plus(markup)).plus(fee)),
  });
  return out;
}

/** Bills the matched work orders: their lines, sorted by client, date and work order. */
export function billWorkOrders(
  matched: readonly { item: Record<string, unknown>; row: Record<string, unknown> }[],
  st: BillingSettings,
): {
  lines: BillingLine[];
  clients: { clientId: string; clientName: string | null; workOrders: number; total: string }[];
} {
  const lines = matched
    .flatMap((m) => billWorkOrder(m.item, m.row, st))
    .sort(
      (a, b) =>
        a.clientId.localeCompare(b.clientId, "en", { numeric: true }) ||
        (a.serviceDate ?? "").localeCompare(b.serviceDate ?? "") ||
        a.workOrder.localeCompare(b.workOrder) ||
        a.category.localeCompare(b.category),
    );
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
  return {
    lines,
    clients: [...byClient].map(([clientId, c]) => ({
      clientId,
      clientName: c.clientName,
      workOrders: c.orders.size,
      total: money(c.total),
    })),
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

export const billWorkOrdersTool = defineTool({
  id: "materials.work-orders.bill",
  entity: "contract",
  description:
    "Prices matched work orders for billing the client's customers: each work order (from Check a service invoice) with its asset's row (from Match to a table). A leased asset's preventive maintenance is covered; everything else is its cost (the amount the vendor's contract allows) plus the markup; every work order carries the service fee. Answers one Parts and one Service line per work order with the customer, asset, address, manufacturer, model, date, description, cost, markup, fee and amount, sorted by client, and each client's total. Writes nothing.",
  sideEffect: "none",
  summary: "{{lines.length}} lines for {{clients.length}} clients",
  input: z.object({
    matched: z
      .array(z.object({ item: Row, row: Row }))
      .max(10_000)
      .describe("Match to a table's matched: each work order and its asset row"),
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
  }),
  run: async (input, ctx) => billWorkOrders(input.matched, billingSettings(ctx.settings ?? {})),
});

export const BILLING_TOOLS: readonly PackTool[] = [billWorkOrdersTool];
