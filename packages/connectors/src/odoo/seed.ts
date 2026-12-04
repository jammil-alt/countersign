// Test data for Odoo (docs/test-data-plan.md S4): partners, products, leads, quotations and
// purchase orders, invoices and bills, and receipts, as Odoo's own models and field names have them
// (the values `create` takes, links as ids), put in the simulator.
//
// Lane B is the connector's own fake Odoo (./fake.ts, `simulated`) as the simulated vendor: its
// state is the database's rows, kept between calls, so the connector's tools (`odoo.record.search`,
// `odoo.record.get`, ...) read what was seeded and what an agent's writes changed.
//
// There is no Lane A: Odoo has no sandbox the connection can be proven to be on. A client's Odoo is
// its own database on its own address (Odoo Online trials and test databases look exactly like a
// production one), and nothing in the connection says which it is. So `vendor` is left out and
// `isSandbox` is never asked: a real Odoo is never seeded.

import { dec, type JsonObject } from "@countersign/core";
import { z } from "zod";
import {
  between,
  hasSeedReference,
  pick,
  type SeedDraft,
  type SeedDriver,
  type SeedMade,
  type SeedOutcome,
  type SeedRecord,
  type SeedScenario,
  type SimulatedAnswer,
  type SimulatedRequest,
  type Simulator,
} from "../seed";
import { type FakeOdoo, type FakeOdooState, fakeOdoo, type Row } from "./fake";
import { ODOO_CONNECTOR_ID, OdooCredentials } from "./index";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

const Day = z.iso.date();
/** Odoo's datetime text, in UTC. */
const Datetime = z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
const Num = z.number().finite();
const Text = z.string().min(1).max(500);
/** The number of another record in the same set: a record never names anything outside its set. */
const Ref = z.number().int().min(1);

export const OdooPartnerData = z.strictObject({
  name: Text,
  is_company: z.boolean().optional(),
  email: z.string().includes("@").max(254).optional(),
  phone: z.string().min(1).max(40).optional(),
  city: z.string().min(1).max(100).optional(),
  ref: z.string().min(1).max(100).optional(),
});

export const OdooProductData = z.strictObject({
  name: Text,
  default_code: z.string().min(1).max(100).optional(),
  type: z.enum(["consu", "service", "product"]).optional(),
  list_price: Num.min(0),
  standard_price: Num.min(0).optional(),
});

export const OdooLeadData = z.strictObject({
  name: Text,
  type: z.enum(["lead", "opportunity"]).optional(),
  partnerRef: Ref.optional(),
  partner_name: Text.optional(),
  contact_name: Text.optional(),
  email_from: z.string().includes("@").max(254).optional(),
  phone: z.string().min(1).max(40).optional(),
  expected_revenue: Num.min(0).optional(),
  probability: Num.min(0).max(100).optional(),
  date_deadline: Day.optional(),
  description: z.string().min(1).max(2000).optional(),
});

const SaleLine = z.strictObject({
  productRef: Ref,
  name: Text.optional(),
  product_uom_qty: Num.positive(),
  price_unit: Num.min(0).optional(),
});
export const OdooSaleOrderData = z.strictObject({
  partnerRef: Ref,
  date_order: Datetime,
  state: z.enum(["draft", "sent", "sale"]).optional(),
  client_order_ref: z.string().min(1).max(100).optional(),
  note: z.string().min(1).max(2000).optional(),
  order_line: z.array(SaleLine).min(1).max(50),
});

const PurchaseLine = z.strictObject({
  productRef: Ref,
  name: Text.optional(),
  product_qty: Num.positive(),
  price_unit: Num.min(0).optional(),
});
export const OdooPurchaseOrderData = z.strictObject({
  partnerRef: Ref,
  date_order: Datetime,
  state: z.enum(["draft", "sent", "purchase"]).optional(),
  partner_ref: z.string().min(1).max(100).optional(),
  order_line: z.array(PurchaseLine).min(1).max(50),
});

const InvoiceLine = z.strictObject({
  productRef: Ref,
  name: Text.optional(),
  quantity: Num.positive(),
  price_unit: Num.min(0).optional(),
});
export const OdooInvoiceData = z.strictObject({
  move_type: z.enum(["out_invoice", "in_invoice"]),
  partnerRef: Ref,
  ref: z.string().min(1).max(100).optional(),
  invoice_date: Day.optional(),
  invoice_date_due: Day.optional(),
  state: z.enum(["draft", "posted"]).optional(),
  payment_state: z.enum(["not_paid", "paid"]).optional(),
  invoice_line_ids: z.array(InvoiceLine).min(1).max(50),
});

export const OdooReceiptData = z.strictObject({
  partnerRef: Ref,
  origin: z.string().min(1).max(100).optional(),
  scheduled_date: Datetime,
  state: z.enum(["assigned", "done"]).optional(),
  moves: z
    .array(
      z.strictObject({
        productRef: Ref,
        product_uom_qty: Num.positive(),
        quantity: Num.min(0).optional(),
      }),
    )
    .min(1)
    .max(50),
});

const SCHEMAS = {
  partner: OdooPartnerData,
  product: OdooProductData,
  lead: OdooLeadData,
  sale_order: OdooSaleOrderData,
  purchase_order: OdooPurchaseOrderData,
  invoice: OdooInvoiceData,
  receipt: OdooReceiptData,
} as const;
type Kind = keyof typeof SCHEMAS;
const isKind = (k: string): k is Kind => k in SCHEMAS;

/** The Odoo model each kind is made in. */
const MODEL: Record<Kind, string> = {
  partner: "res.partner",
  product: "product.product",
  lead: "crm.lead",
  sale_order: "sale.order",
  purchase_order: "purchase.order",
  invoice: "account.move",
  receipt: "stock.picking",
};
/** The line model each kind keeps its lines in, and the field that links a line to its parent. */
const LINES: Partial<Record<Kind, { model: string; key: string }>> = {
  sale_order: { model: "sale.order.line", key: "order_id" },
  purchase_order: { model: "purchase.order.line", key: "order_id" },
  invoice: { model: "account.move.line", key: "move_id" },
  receipt: { model: "stock.move", key: "picking_id" },
};

// DECISION: the reference goes in the field Odoo shows as the record's own reference and the
// connector's `query` searches: a partner's `ref` (Internal Reference), a product's `default_code`
// (after its SKU), a lead's `name` (a suffix), a quotation's `client_order_ref` (Customer
// Reference), a purchase order's `partner_ref` (Vendor Reference), an invoice's or bill's `ref`
// (Reference) and a receipt's `origin` (Source Document). QUERY_FIELDS (records.ts) lists each.
function mark(draft: SeedDraft, reference: string): JsonObject {
  if (!isKind(draft.kind)) throw new Error(`Odoo has no seed record kind "${draft.kind}"`);
  const data = SCHEMAS[draft.kind].parse(draft.data) as Record<string, unknown>;
  const after = (v: unknown) => (typeof v === "string" && v ? `${v} ${reference}` : reference);
  switch (draft.kind) {
    case "partner":
      return { ...data, ref: after(data.ref) } as JsonObject;
    case "product":
      return { ...data, default_code: after(data.default_code) } as JsonObject;
    case "lead":
      return { ...data, name: `${String(data.name)} ${reference}` } as JsonObject;
    case "sale_order":
      return { ...data, client_order_ref: after(data.client_order_ref) } as JsonObject;
    case "purchase_order":
      return { ...data, partner_ref: after(data.partner_ref) } as JsonObject;
    case "invoice":
      return { ...data, ref: after(data.ref) } as JsonObject;
    case "receipt":
      return { ...data, origin: after(data.origin) } as JsonObject;
  }
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

type Ctx = Parameters<SeedScenario["build"]>[1];

const dayOffset = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const at = (day: string) => `${day} 10:00:00`;
/** A decimal text to Odoo's JSON number, without float arithmetic on money. */
const money = (text: string, times = "1") => Number(dec(text).times(times).toFixed(2));

const FALLBACK_ITEMS = [
  { name: "2x4 stud, 8 ft", sku: "STUD-8", price: "4.25" },
  { name: "Deck screws, 1 lb", sku: "SCR-1", price: "9.99" },
  { name: "Plywood sheet, 3/4 in", sku: "PLY-34", price: "58.00" },
];

/** Products from Ridgeline's items, as drafts numbered from `first`. */
function productDrafts(ctx: Ctx): SeedDraft[] {
  const items = (ctx.business.items.length > 0 ? ctx.business.items : FALLBACK_ITEMS).slice(0, 5);
  return items.map((i) => {
    const data: z.infer<typeof OdooProductData> = {
      name: i.name,
      ...(i.sku ? { default_code: i.sku } : {}),
      type: "consu",
      list_price: money(i.price),
      standard_price: money(i.price, "0.7"),
    };
    return { kind: "product", data: data as JsonObject };
  });
}

function partnerDrafts(
  people: readonly { name: string; email?: string }[],
  count: number,
  domain: string,
): SeedDraft[] {
  return people.slice(0, Math.max(1, count)).map((p) => {
    const data: z.infer<typeof OdooPartnerData> = {
      name: p.name,
      is_company: true,
      // The sample business may give only the part before the @.
      ...(p.email ? { email: p.email.includes("@") ? p.email : `${p.email}@${domain}` } : {}),
      city: "Portland",
    };
    return { kind: "partner", data: data as JsonObject };
  });
}

const purchasing: SeedScenario = {
  name: "odoo.purchasing",
  title: "Purchase orders, receipts and vendor bills",
  description:
    "Ridgeline's vendors and products in Odoo, with purchase orders (half confirmed, half drafts), a receipt for each confirmed one (some done) and vendor bills (one with a unit price 8 percent above its order).",
  params: z.object({
    count: z.number().int().min(1).max(60).default(6),
    seed: z.number().int().default(1),
    vendors: z.number().int().min(1).max(10).default(3),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const count = Number(params.count);
    const vendors = partnerDrafts(
      ctx.business.vendors,
      Number(params.vendors),
      ctx.business.domain,
    );
    const products = productDrafts(ctx);
    const v = vendors.length;
    const p = products.length;
    const drafts: SeedDraft[] = [...vendors, ...products];
    const orders: {
      at: number;
      confirmed: boolean;
      vendor: number;
      lines: [number, number, number][];
    }[] = [];
    const confirmedCount = Math.ceil(count / 2);
    for (let i = 0; i < count; i++) {
      const lines = Array.from(
        { length: between(ctx.random, 1, 3) },
        (): [number, number, number] => {
          const product = v + 1 + (between(ctx.random, 0, p - 1) % p);
          const item = (products[product - v - 1]?.data ?? {}) as { standard_price?: number };
          return [product, between(ctx.random, 5, 200), item.standard_price ?? 10];
        },
      );
      orders.push({ at: i, confirmed: i < confirmedCount, vendor: (i % v) + 1, lines });
    }
    for (const o of orders) {
      const day = dayOffset(ctx.today, -between(ctx.random, 3, 40));
      const data: z.infer<typeof OdooPurchaseOrderData> = {
        partnerRef: o.vendor,
        date_order: at(day),
        state: o.confirmed ? "purchase" : "draft",
        order_line: o.lines.map(([productRef, qty, price]) => ({
          productRef,
          product_qty: qty,
          price_unit: price,
        })),
      };
      drafts.push({ kind: "purchase_order", data: data as JsonObject });
    }
    const confirmed = orders.filter((o) => o.confirmed);
    confirmed.forEach((o, i) => {
      const data: z.infer<typeof OdooReceiptData> = {
        partnerRef: o.vendor,
        scheduled_date: at(dayOffset(ctx.today, between(ctx.random, -5, 7))),
        state: i % 3 === 0 ? "done" : "assigned",
        moves: o.lines.map(([productRef, qty]) => ({ productRef, product_uom_qty: qty })),
      };
      drafts.push({ kind: "receipt", data: data as JsonObject });
    });
    confirmed.forEach((o, i) => {
      if (i % 2 !== 0) return;
      // With enough orders the third bill is dearer than its order: a price the agent should catch.
      const dearer = i === 2;
      const day = dayOffset(ctx.today, -between(ctx.random, 0, 20));
      const data: z.infer<typeof OdooInvoiceData> = {
        move_type: "in_invoice",
        partnerRef: o.vendor,
        ref: `VB-${between(ctx.random, 10_000, 99_999)}`,
        invoice_date: day,
        invoice_date_due: dayOffset(day, 30),
        state: dearer ? "draft" : "posted",
        invoice_line_ids: o.lines.map(([productRef, qty, price]) => ({
          productRef,
          quantity: qty,
          price_unit: dearer ? money(String(price), "1.08") : price,
        })),
      };
      drafts.push({ kind: "invoice", data: data as JsonObject });
    });
    return drafts;
  },
};

const salesPipeline: SeedScenario = {
  name: "odoo.sales_pipeline",
  title: "Leads, quotations and customer invoices",
  description:
    "Ridgeline's customers in Odoo with open opportunities, quotations (some confirmed) and customer invoices (one paid, one overdue).",
  params: z.object({
    count: z.number().int().min(1).max(60).default(6),
    seed: z.number().int().default(1),
    customers: z.number().int().min(1).max(10).default(3),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const count = Number(params.count);
    const customers = partnerDrafts(
      ctx.business.customers,
      Number(params.customers),
      ctx.business.domain,
    );
    const products = productDrafts(ctx);
    const c = customers.length;
    const drafts: SeedDraft[] = [...customers, ...products];
    const productAt = () => c + 1 + between(ctx.random, 0, products.length - 1);
    const priceOf = (ref: number) =>
      ((products[ref - c - 1]?.data ?? {}) as { list_price?: number }).list_price ?? 10;
    for (let i = 0; i < count; i++) {
      const who = (ctx.business.customers[i % c]?.name ?? "Customer") as string;
      const data: z.infer<typeof OdooLeadData> = {
        name: `${who}: ${pick(ctx.random, ["deck", "kitchen remodel", "addition", "roof repair"])}`,
        type: "opportunity",
        partnerRef: (i % c) + 1,
        partner_name: who,
        expected_revenue: money(`${between(ctx.random, 2000, 60_000)}.00`),
        probability: pick(ctx.random, [10, 20, 40, 60]),
        date_deadline: dayOffset(ctx.today, between(ctx.random, 5, 60)),
      };
      drafts.push({ kind: "lead", data: data as JsonObject });
    }
    const quotes = Math.max(1, Math.ceil(count / 2));
    const sold: { vendor: number; lines: [number, number, number][] }[] = [];
    for (let i = 0; i < quotes; i++) {
      const lines = Array.from(
        { length: between(ctx.random, 1, 3) },
        (): [number, number, number] => {
          const ref = productAt();
          return [ref, between(ctx.random, 2, 80), priceOf(ref)];
        },
      );
      const confirmed = i % 2 === 0;
      if (confirmed) sold.push({ vendor: (i % c) + 1, lines });
      const data: z.infer<typeof OdooSaleOrderData> = {
        partnerRef: (i % c) + 1,
        date_order: at(dayOffset(ctx.today, -between(ctx.random, 1, 30))),
        state: confirmed ? "sale" : "draft",
        order_line: lines.map(([productRef, qty, price]) => ({
          productRef,
          product_uom_qty: qty,
          price_unit: price,
        })),
      };
      drafts.push({ kind: "sale_order", data: data as JsonObject });
    }
    sold.forEach((s, i) => {
      // The first is paid, the second long overdue, the rest still open.
      const day = dayOffset(ctx.today, i === 1 ? -75 : -between(ctx.random, 1, 25));
      const data: z.infer<typeof OdooInvoiceData> = {
        move_type: "out_invoice",
        partnerRef: s.vendor,
        invoice_date: day,
        invoice_date_due: dayOffset(day, 30),
        state: "posted",
        payment_state: i === 0 ? "paid" : "not_paid",
        invoice_line_ids: s.lines.map(([productRef, qty, price]) => ({
          productRef,
          quantity: qty,
          price_unit: price,
        })),
      };
      drafts.push({ kind: "invoice", data: data as JsonObject });
    });
    return drafts;
  },
};

// ── Lane B: the simulated Odoo ───────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(5, "0");

function seedOne(odoo: FakeOdoo, r: SeedRecord, idOf: Map<number, number>): number {
  if (!isKind(r.kind)) throw new Error(`Odoo has no seed record kind "${r.kind}"`);
  const id = (ref: number): number => {
    const found = idOf.get(ref);
    if (found === undefined)
      throw new Error(`record ${r.n} names record ${ref}, which isn't earlier in this set`);
    return found;
  };
  const productOf = (ref: number) => {
    const p = odoo.row("product.product", id(ref));
    if (!p) throw new Error(`record ${r.n} names record ${ref}, which isn't a product`);
    return p;
  };
  const patch = (model: string, rowId: number, values: Record<string, unknown>) =>
    Object.assign(odoo.row(model, rowId) as Row, values);
  const d = r.data as Record<string, unknown>;

  switch (r.kind as Kind) {
    case "partner": {
      const row = odoo.insert("res.partner", d);
      return row;
    }
    case "product": {
      const row = odoo.insert("product.product", d);
      patch("product.product", row, { uom_id: [1, "Units"], qty_available: 0 });
      return row;
    }
    case "lead": {
      const { partnerRef, ...rest } = d as { partnerRef?: number };
      const row = odoo.insert("crm.lead", {
        type: "opportunity",
        ...rest,
        ...(partnerRef === undefined ? {} : { partner_id: id(partnerRef) }),
      });
      patch("crm.lead", row, { stage_id: [1, "New"] });
      return row;
    }
    case "sale_order": {
      const o = r.data as z.infer<typeof OdooSaleOrderData>;
      const { partnerRef, order_line, state, ...rest } = o;
      const row = odoo.insert("sale.order", {
        ...rest,
        partner_id: id(partnerRef),
        order_line: order_line.map((l) => [
          0,
          0,
          {
            product_id: id(l.productRef),
            name: l.name ?? productOf(l.productRef).name,
            product_uom_qty: l.product_uom_qty,
            ...(l.price_unit === undefined ? {} : { price_unit: l.price_unit }),
          },
        ]),
      });
      patch("sale.order", row, { state: state ?? "draft" });
      return row;
    }
    case "purchase_order": {
      const o = r.data as z.infer<typeof OdooPurchaseOrderData>;
      const { partnerRef, order_line, state, ...rest } = o;
      const row = odoo.insert("purchase.order", {
        ...rest,
        partner_id: id(partnerRef),
        order_line: order_line.map((l) => [
          0,
          0,
          {
            product_id: id(l.productRef),
            name: l.name ?? productOf(l.productRef).name,
            product_qty: l.product_qty,
            ...(l.price_unit === undefined ? {} : { price_unit: l.price_unit }),
          },
        ]),
      });
      patch("purchase.order", row, { state: state ?? "draft" });
      return row;
    }
    case "invoice": {
      const o = r.data as z.infer<typeof OdooInvoiceData>;
      const { partnerRef, invoice_line_ids, state, payment_state, ...rest } = o;
      const row = odoo.insert("account.move", {
        ...rest,
        partner_id: id(partnerRef),
        invoice_line_ids: invoice_line_ids.map((l) => [
          0,
          0,
          {
            product_id: id(l.productRef),
            name: l.name ?? productOf(l.productRef).name,
            quantity: l.quantity,
            ...(l.price_unit === undefined ? {} : { price_unit: l.price_unit }),
          },
        ]),
      });
      const total = odoo.row("account.move", row)?.amount_total as number;
      const posted = state === "posted";
      const paid = posted && payment_state === "paid";
      patch("account.move", row, {
        state: posted ? "posted" : "draft",
        ...(posted
          ? { name: `${o.move_type === "in_invoice" ? "BILL" : "INV"}/2026/${pad(row)}` }
          : {}),
        payment_state: paid ? "paid" : "not_paid",
        amount_residual: paid ? 0 : total,
      });
      return row;
    }
    case "receipt": {
      const o = r.data as z.infer<typeof OdooReceiptData>;
      const state = o.state ?? "assigned";
      const row = odoo.insert("stock.picking", {
        name: "/",
        picking_type_code: "incoming",
        partner_id: id(o.partnerRef),
        ...(o.origin ? { origin: o.origin } : {}),
        scheduled_date: o.scheduled_date,
        state,
      });
      patch("stock.picking", row, { name: `WH/IN/${pad(row)}` });
      for (const m of o.moves) {
        odoo.insert("stock.move", {
          picking_id: row,
          product_id: id(m.productRef),
          product_uom_qty: m.product_uom_qty,
          quantity: m.quantity ?? m.product_uom_qty,
          state,
        });
      }
      return row;
    }
  }
}

/** Takes one record out of the simulated database as Odoo would let a person. */
function takeOut(odoo: FakeOdoo, made: SeedMade): SeedOutcome {
  if (!isKind(made.kind)) return "left";
  const kind: Kind = made.kind;
  const model = MODEL[kind];
  const rows = odoo.rows(model);
  const row = rows.find((x) => x.id === Number(made.id));
  // Only a record that still carries the set's reference is ours to take out.
  if (!row || !made.reference || !hasSeedReference(row, made.reference)) return "left";
  const drop = () => {
    rows.splice(rows.indexOf(row), 1);
    const lines = LINES[kind];
    if (lines) {
      const table = odoo.rows(lines.model);
      for (let i = table.length - 1; i >= 0; i--) {
        if ((table[i]?.[lines.key] as unknown[] | undefined)?.[0] === row.id) table.splice(i, 1);
      }
    }
    return "removed" as const;
  };
  const cancel = () => {
    row.state = "cancel";
    const lines = LINES[kind];
    if (lines) {
      for (const l of odoo.rows(lines.model)) {
        if ((l[lines.key] as unknown[] | undefined)?.[0] === row.id) l.state = "cancel";
      }
    }
    return "voided" as const;
  };
  switch (kind) {
    // Odoo keeps a partner or product that records name: it is archived.
    case "partner":
    case "product":
      row.active = false;
      return "voided";
    case "lead":
      return drop();
    case "sale_order":
    case "purchase_order":
    case "invoice":
      return row.state === "draft" || row.state === "sent" ? drop() : cancel();
    case "receipt":
      // A done transfer can't be undone in Odoo.
      return row.state === "done" ? "left" : cancel();
  }
}

const simulator: Simulator = {
  // The token goes where the API key goes: every call carries it in its arguments.
  credentials: (token) =>
    OdooCredentials.parse({
      url: "https://simulated.odoo.example.com",
      database: "simulated",
      login: "simulated@mezonas.example",
      apiKey: token,
    }) as unknown as JsonObject,
  account: (connectionId) => ({ externalAccountId: `odoo-sim-${connectionId}`, config: {} }),
  initial: () => fakeOdoo({ simulated: true }).snapshot() as unknown as JsonObject,

  async handle(state: JsonObject, req: SimulatedRequest): Promise<SimulatedAnswer> {
    const odoo = fakeOdoo({ simulated: true, now: () => req.now });
    odoo.restore(state as unknown as FakeOdooState);
    const before = JSON.stringify(odoo.snapshot());
    const res = await odoo.fetch(req.url, {
      method: req.method,
      headers: req.headers,
      ...(req.body !== undefined ? { body: req.body } : {}),
    });
    const text = await res.text();
    const after = odoo.snapshot();
    return {
      status: res.status,
      body: text ? (JSON.parse(text) as unknown) : undefined,
      ...(JSON.stringify(after) !== before ? { state: after as unknown as JsonObject } : {}),
    };
  },

  seed(state, records: readonly SeedRecord[]) {
    const odoo = fakeOdoo({ simulated: true });
    odoo.restore(state as unknown as FakeOdooState);
    const idOf = new Map<number, number>();
    const made: SeedMade[] = [];
    for (const r of records) {
      const id = seedOne(odoo, r, idOf);
      idOf.set(r.n, id);
      made.push({ kind: r.kind, id: String(id) });
    }
    return { state: odoo.snapshot() as unknown as JsonObject, made };
  },

  // Newest first, so an order goes before the partner it names.
  remove(state, made) {
    const odoo = fakeOdoo({ simulated: true });
    odoo.restore(state as unknown as FakeOdooState);
    const outcomes: SeedOutcome[] = made.map(() => "left");
    for (let i = made.length - 1; i >= 0; i--) outcomes[i] = takeOut(odoo, made[i] as SeedMade);
    return { state: odoo.snapshot() as unknown as JsonObject, outcomes };
  },
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

/** Odoo's seed driver: a simulated connection only (see the top of this file for why). */
export const odooSeedDriver: SeedDriver = {
  connector: ODOO_CONNECTOR_ID,
  scenarios: [purchasing, salesPipeline],
  kinds: Object.fromEntries(
    Object.entries(SCHEMAS).map(([k, schema]) => [k, schema as unknown as z.ZodType<JsonObject>]),
  ),
  mark,
  simulator,
};
