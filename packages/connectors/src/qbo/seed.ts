// Test data for QuickBooks Online (docs/test-data-plan.md S4): the seed driver for the qbo
// connector. Scenarios build vendors, bills, customers and invoices in QuickBooks' own JSON;
// `mark` writes each record's reference where QuickBooks shows and searches it; both lanes put the
// records in through the connector's own calls:
//
//   Lane B, a simulated connection: ./fake.ts answers the connector's calls from a state kept as
//   JSON (`simulator`). Nothing leaves our storage.
//   Lane A, an Intuit sandbox company: the connector's `QboClient` (`createQboSeedDriver`), only
//   where the deployment and the connection are both the sandbox.
//
// A record names an earlier record of its set with `@record:N` (N is its place in the set, from 1),
// and the company's own accounts and items with `@expense`, `@bank` and `@item`; `resolve` turns
// them into ids just before a record is sent, so a bill is sent after the vendor it names.

import { dec, type JsonObject } from "@countersign/core";
import { z } from "zod";
import type { ConnectionContext } from "../connector";
import { formEncode } from "../http";
import {
  between,
  hasSeedReference,
  pick,
  type SeedBuildContext,
  type SeedDraft,
  type SeedDriver,
  type SeedMade,
  type SeedOutcome,
  type SeedRecord,
  type SeedScenario,
  type SimulatedAnswer,
  type Simulator,
  type VendorSeeder,
} from "../seed";
import {
  intuitTidOf,
  QBO_API_BASE,
  QBO_MINOR_VERSION,
  QBO_SCOPE,
  QboApiError,
  qboRequestId,
  readFault,
} from "./api";
import { FAKE_QBO_REALM, type FakeQbo, fakeQbo, QBO_FIXTURES } from "./fake";
import type { QboConnector } from "./index";

// ── Kinds ───────────────────────────────────────────────────────────────────────────────────────

const Ref = z.looseObject({ value: z.string().min(1) });
const Lines = z.array(z.looseObject({ Amount: z.number() })).min(1);

const asJson = (schema: z.ZodType) => schema as unknown as z.ZodType<JsonObject>;

/** QuickBooks' own shapes, with the fields it requires; anything more QuickBooks takes passes. */
export const QBO_SEED_KINDS = {
  vendor: asJson(z.looseObject({ DisplayName: z.string().trim().min(1) })),
  customer: asJson(z.looseObject({ DisplayName: z.string().trim().min(1) })),
  bill: asJson(z.looseObject({ VendorRef: Ref, Line: Lines })),
  invoice: asJson(z.looseObject({ CustomerRef: Ref, Line: Lines })),
  purchase: asJson(
    z.looseObject({
      PaymentType: z.enum(["Cash", "Check", "CreditCard"]),
      AccountRef: Ref,
      Line: Lines,
    }),
  ),
};

/** Each kind's QuickBooks path and entity name. */
const KINDS: Record<string, { path: string; entity: string; people?: true }> = {
  vendor: { path: "vendor", entity: "Vendor", people: true },
  customer: { path: "customer", entity: "Customer", people: true },
  bill: { path: "bill", entity: "Bill" },
  invoice: { path: "invoice", entity: "Invoice" },
  purchase: { path: "purchase", entity: "Purchase" },
};

function kindOf(kind: string) {
  const k = KINDS[kind];
  if (!k) throw new Error(`QuickBooks test data has no kind ${kind}`);
  return k;
}

// ── The reference ───────────────────────────────────────────────────────────────────────────────

// DECISION: every seeded record carries its reference where QuickBooks shows and searches it, and
// nothing here is checked against a live company (./NOTES.md): a transaction's DocNumber (21
// characters at most; the reference is 17) and the start of its PrivateNote (its memo); a vendor's
// DisplayName, which QuickBooks lists and searches and keeps unique across vendors, customers and
// employees (a vendor has no notes field that we know of, so there is nothing else to use); a
// customer's DisplayName and Notes. The suffix is always added to a name, not only when the name
// is taken: the sample company's own vendors may already be in the books, and a set must neither
// fail on them nor join its records to them.
export function qboMark(draft: SeedDraft, reference: string): JsonObject {
  const data = JSON.parse(JSON.stringify(draft.data)) as JsonObject;
  const k = kindOf(draft.kind);
  if (k.people) {
    data.DisplayName = `${String(data.DisplayName)} (${reference})`;
    if (draft.kind === "customer") {
      data.Notes = [reference, data.Notes].filter((x) => typeof x === "string" && x).join(" ");
    }
    return data;
  }
  data.DocNumber = reference;
  data.PrivateNote = [reference, data.PrivateNote]
    .filter((x) => typeof x === "string" && x)
    .join(" ");
  return data;
}

// ── Scenarios ───────────────────────────────────────────────────────────────────────────────────

const day = 86_400_000;
const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * day).toISOString().slice(0, 10);
/** Cents as QuickBooks' number, through decimal text so no float sum ever decides an amount. */
const money = (cents: number) => Number(dec(String(cents)).div(100).toFixed(2));

/** `k` of the list, in an order the random decides. */
function someOf<T>(random: () => number, items: readonly T[], k: number): T[] {
  const left = [...items];
  const out: T[] = [];
  while (out.length < k && left.length > 0) {
    out.push(...left.splice(Math.floor(random() * left.length), 1));
  }
  return out;
}

const invoiceNumber = (random: () => number) => `INV-${between(random, 10000, 99999)}`;

/**
 * The dates of one transaction. An overdue one is older than its 30-day terms (31 days and more,
 * spread over `days`); one that isn't overdue is newer than them.
 */
function dates(random: () => number, today: string, days: number, overdue: boolean) {
  const age = overdue ? between(random, 31, 30 + days) : between(random, 0, Math.min(days, 29));
  const txn = addDays(today, -age);
  return { TxnDate: txn, DueDate: addDays(txn, 30) };
}

const Window = {
  count: z.number().int().min(1).max(50).default(5),
  seed: z.number().int().default(1),
  days: z.number().int().min(1).max(365).default(30),
  overdue: z.number().int().min(0).max(50).default(1),
};
const enoughCount = (p: { count: number; overdue: number }) => p.overdue <= p.count;
const enoughMessage = { message: "overdue can't be more than count", path: ["overdue"] };

const ApParams = z.object({ ...Window, duplicates: z.number().int().min(0).max(3).default(0) });
const ArParams = z.object(Window);

const apBills: SeedScenario = {
  name: "qbo.ap_bills",
  title: "Bills to pay",
  description:
    "A series of vendor invoices pushed into QuickBooks as bills: the vendors first, then the bills, some overdue and, if asked, some that repeat another bill's vendor and amount.",
  params: asJson(ApParams.refine(enoughCount, enoughMessage)),
  build(params, ctx) {
    const p = ApParams.parse(params);
    const { random, business } = ctx;
    const vendors = someOf(random, business.vendors, Math.max(1, Math.ceil(p.count / 3)));
    if (vendors.length === 0) throw new Error("the sample business has no vendors");
    const drafts: SeedDraft[] = vendors.map((v) => ({
      kind: "vendor",
      data: {
        DisplayName: v.name,
        CompanyName: v.name,
        ...(v.email ? { PrimaryEmailAddr: { Address: v.email } } : {}),
      },
    }));
    const bills: SeedDraft[] = [];
    for (let i = 0; i < p.count; i++) {
      bills.push(billDraft(ctx, between(random, 0, vendors.length - 1), i < p.overdue, p.days));
    }
    // A repeat: another bill's vendor and amount, entered again under a new invoice number.
    for (let i = 0; i < p.duplicates; i++) {
      const original = pick(random, bills.slice(0, p.count));
      const copy = JSON.parse(JSON.stringify(original.data)) as JsonObject;
      copy.PrivateNote = `Vendor invoice ${invoiceNumber(random)}`;
      bills.push({ kind: "bill", data: copy });
    }
    return [...drafts, ...bills];
  },
};

function billDraft(
  ctx: SeedBuildContext,
  vendor: number,
  overdue: boolean,
  days: number,
): SeedDraft {
  const { random, business, today } = ctx;
  const lines = Array.from({ length: between(random, 1, 3) }, () => ({
    Amount: money(between(random, 4_500, 450_000)),
    Description: pick(random, business.items).name,
    DetailType: "AccountBasedExpenseLineDetail",
    AccountBasedExpenseLineDetail: { AccountRef: { value: "@expense" } },
  }));
  return {
    kind: "bill",
    data: {
      VendorRef: { value: `@record:${vendor + 1}` },
      ...dates(random, today, days, overdue),
      PrivateNote: `Vendor invoice ${invoiceNumber(random)}`,
      Line: lines,
    },
  };
}

const arInvoices: SeedScenario = {
  name: "qbo.ar_invoices",
  title: "Invoices to collect",
  description:
    "Customers and the invoices sent to them in QuickBooks: the customers first, then the invoices, some overdue.",
  params: asJson(ArParams.refine(enoughCount, enoughMessage)),
  build(params, ctx) {
    const p = ArParams.parse(params);
    const { random, business, today } = ctx;
    const customers = someOf(random, business.customers, Math.max(1, Math.ceil(p.count / 3)));
    if (customers.length === 0) throw new Error("the sample business has no customers");
    const drafts: SeedDraft[] = customers.map((c) => ({
      kind: "customer",
      data: {
        DisplayName: c.name,
        CompanyName: c.name,
        ...(c.email ? { PrimaryEmailAddr: { Address: c.email } } : {}),
      },
    }));
    for (let i = 0; i < p.count; i++) {
      const lines = Array.from({ length: between(random, 1, 3) }, () => {
        const qty = between(random, 1, 10);
        const unit = between(random, 2_500, 90_000);
        return {
          Amount: Number(
            dec(String(qty))
              .times(dec(String(unit)).div(100))
              .toFixed(2),
          ),
          Description: pick(random, business.items).name,
          DetailType: "SalesItemLineDetail",
          SalesItemLineDetail: { ItemRef: { value: "@item" }, Qty: qty, UnitPrice: money(unit) },
        };
      });
      drafts.push({
        kind: "invoice",
        data: {
          CustomerRef: { value: `@record:${between(random, 0, customers.length - 1) + 1}` },
          ...dates(random, today, p.days, i < p.overdue),
          Line: lines,
        },
      });
    }
    return drafts;
  },
};

// ── Your own rows ────────────────────────────────────────────────────────────────────────────────

// DECISION: many records of a person's own (the back office pastes a sheet of them) are a scenario
// whose one parameter is `rows`, an array of plain columns, so the catalog's JSON Schema says how
// to fill it and the seed routes and MCP tools need nothing new. Each distinct name becomes one new
// vendor or customer in the set (the reference makes its name unique), and its rows its bills or
// invoices, so a set never joins records already in the books.
const Amount = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, "an amount like 768.01")
  .meta({ title: "Amount" });
const OptionalDay = (title: string) => z.iso.date().optional().meta({ title });
const Note = (title: string) => z.string().trim().max(400).optional().meta({ title });

const BillRow = z.object({
  vendor: z.string().trim().min(1).max(80).meta({ title: "Vendor" }),
  amount: Amount,
  description: Note("Description"),
  invoice: Note("Vendor invoice no."),
  date: OptionalDay("Bill date"),
  due: OptionalDay("Due date"),
});
const InvoiceRow = z.object({
  customer: z.string().trim().min(1).max(80).meta({ title: "Customer" }),
  amount: Amount,
  description: Note("Description"),
  date: OptionalDay("Invoice date"),
  due: OptionalDay("Due date"),
});
const rowsOf = <T extends z.ZodType>(row: T) =>
  z.object({ rows: z.array(row).min(1).max(200).meta({ title: "Rows" }) });
const BillRows = rowsOf(BillRow);
const InvoiceRows = rowsOf(InvoiceRow);

/** The people first, one per distinct name in the order met; each row's index into them. */
function peopleOf(names: readonly string[], kind: "vendor" | "customer") {
  const order: string[] = [];
  const at = names.map((n) => {
    const i = order.indexOf(n);
    if (i >= 0) return i;
    order.push(n);
    return order.length - 1;
  });
  const drafts: SeedDraft[] = order.map((n) => ({
    kind,
    data: { DisplayName: n, CompanyName: n },
  }));
  return { drafts, at };
}

/** A row's dates: today and 30 days on, unless it gives them. */
function rowDates(today: string, date?: string, due?: string) {
  const txn = date ?? today;
  return { TxnDate: txn, DueDate: due ?? addDays(txn, 30) };
}

const billRows: SeedScenario = {
  name: "qbo.bill_rows",
  title: "Your own bills",
  description:
    "Bills you type or paste, one a row: a new vendor for each vendor name, then its bills, each on the company's first expense account.",
  params: asJson(BillRows),
  build(params, { today }) {
    const { rows } = BillRows.parse(params);
    const people = peopleOf(
      rows.map((r) => r.vendor),
      "vendor",
    );
    const bills: SeedDraft[] = rows.map((r, i) => ({
      kind: "bill",
      data: {
        VendorRef: { value: `@record:${(people.at[i] ?? 0) + 1}` },
        ...rowDates(today, r.date, r.due),
        ...(r.invoice ? { PrivateNote: `Vendor invoice ${r.invoice}` } : {}),
        Line: [
          {
            Amount: Number(dec(r.amount).toFixed(2)),
            ...(r.description ? { Description: r.description } : {}),
            DetailType: "AccountBasedExpenseLineDetail",
            AccountBasedExpenseLineDetail: { AccountRef: { value: "@expense" } },
          },
        ],
      },
    }));
    return [...people.drafts, ...bills];
  },
};

const invoiceRows: SeedScenario = {
  name: "qbo.invoice_rows",
  title: "Your own invoices",
  description:
    "Invoices you type or paste, one a row: a new customer for each customer name, then its invoices, each one line on the company's first item.",
  params: asJson(InvoiceRows),
  build(params, { today }) {
    const { rows } = InvoiceRows.parse(params);
    const people = peopleOf(
      rows.map((r) => r.customer),
      "customer",
    );
    const invoices: SeedDraft[] = rows.map((r, i) => ({
      kind: "invoice",
      data: {
        CustomerRef: { value: `@record:${(people.at[i] ?? 0) + 1}` },
        ...rowDates(today, r.date, r.due),
        Line: [
          {
            Amount: Number(dec(r.amount).toFixed(2)),
            ...(r.description ? { Description: r.description } : {}),
            DetailType: "SalesItemLineDetail",
            SalesItemLineDetail: {
              ItemRef: { value: "@item" },
              Qty: 1,
              UnitPrice: Number(dec(r.amount).toFixed(2)),
            },
          },
        ],
      },
    }));
    return [...people.drafts, ...invoices];
  },
};

// ── Putting records in, both lanes ──────────────────────────────────────────────────────────────

/** What both lanes call QuickBooks with: the connector's `QboClient`, or the fake's own calls. */
type Api = {
  get(path: string, query?: Record<string, string>): Promise<unknown>;
  post(path: string, body: unknown, query?: Record<string, string>): Promise<unknown>;
  query(sql: string, entity: string): Promise<{ rows: unknown[] }>;
  read(entity: string, id: string): Promise<Record<string, unknown> | null>;
};

const LOOKUPS: Record<string, string> = {
  "@expense": "select * from Account where AccountType = 'Expense' maxresults 1",
  "@bank": "select * from Account where AccountType = 'Bank' maxresults 1",
  "@item": "select * from Item maxresults 1",
};

/** The record's data with `@record:N` and the company's `@…` names turned into ids. */
async function resolve(api: Api, value: unknown, made: readonly SeedMade[]): Promise<unknown> {
  if (typeof value === "string") {
    const rec = /^@record:(\d+)$/.exec(value);
    if (rec) {
      const id = made[Number(rec[1]) - 1]?.id;
      if (!id) throw new Error(`${value} is not made yet`);
      return id;
    }
    const sql = LOOKUPS[value];
    if (sql) {
      const entity = sql.split(" from ")[1]?.split(" ")[0] ?? "";
      const row = (await api.query(sql, entity)).rows[0] as { Id?: string } | undefined;
      if (!row?.Id) throw new Error(`the company has no ${value.slice(1)} to use`);
      return row.Id;
    }
    return value;
  }
  if (Array.isArray(value)) return Promise.all(value.map((v) => resolve(api, v, made)));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = await resolve(api, v, made);
    return out;
  }
  return value;
}

async function place(
  api: Api,
  record: SeedRecord,
  made: readonly SeedMade[],
  requestid: string,
): Promise<SeedMade> {
  const k = kindOf(record.kind);
  const body = await resolve(api, record.data, made);
  // A repeated call is one record. In an Intuit sandbox company shared by several clients the
  // reference alone isn't unique, so Lane A's request id also names the client and connection.
  const answer = (await api.post(`/${k.path}`, body, { requestid })) as Record<
    string,
    { Id?: unknown } | undefined
  >;
  const id = answer?.[k.entity]?.Id;
  if (typeof id !== "string") throw new Error(`QuickBooks made no ${k.entity}`);
  return { kind: record.kind, id };
}

async function takeOut(api: Api, made: SeedMade): Promise<SeedOutcome> {
  const k = kindOf(made.kind);
  const row = await api.read(k.entity, made.id);
  if (!row) return "removed";
  // Only a record that still carries the set's reference is ours to take out (the connection may
  // have been pointed at another company since).
  if (made.reference && !hasSeedReference(row, made.reference)) return "left";
  const target = { Id: made.id, SyncToken: String(row.SyncToken ?? "0") };
  if (k.people) {
    // QuickBooks keeps a vendor or customer for its history: it is made inactive.
    if (row.Active !== false)
      await api.post(`/${k.path}`, { ...target, sparse: true, Active: false });
    return "voided";
  }
  await api.post(`/${k.path}`, target, { operation: "delete" });
  return "removed";
}

// ── Lane B: the simulator ───────────────────────────────────────────────────────────────────────

/** The fake's HTTP, as the `QboClient`'s: ids, faults and all. */
function fakeApi(fake: FakeQbo): Api {
  const base = `${QBO_API_BASE.sandbox}/v3/company/${FAKE_QBO_REALM}`;
  async function call(
    method: "GET" | "POST",
    path: string,
    query: Record<string, string>,
    body?: unknown,
  ): Promise<unknown> {
    const res = await fake.fetch(
      `${base}${path}?${formEncode({ ...query, minorversion: QBO_MINOR_VERSION })}`,
      {
        method,
        headers: {
          authorization: "Bearer mzsim",
          accept: "application/json",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
    );
    const text = await res.text();
    const json = text ? (JSON.parse(text) as unknown) : null;
    const fault = readFault(json);
    if (!res.ok || fault) {
      throw new QboApiError(
        res.status,
        fault?.code ?? `HTTP_${res.status}`,
        fault?.message ?? `QuickBooks answered ${res.status}`,
        false,
        intuitTidOf(res),
      );
    }
    return json;
  }
  const api: Api = {
    get: (path, query = {}) => call("GET", path, query),
    post: (path, body, query = {}) => call("POST", path, query, body),
    async query(sql, entity) {
      const body = (await api.get("/query", { query: sql })) as {
        QueryResponse?: Record<string, unknown>;
      };
      const rows = body?.QueryResponse?.[entity];
      return { rows: Array.isArray(rows) ? rows : [] };
    },
    async read(entity, id) {
      try {
        const body = (await api.get(
          `/${entity.toLowerCase()}/${encodeURIComponent(id)}`,
        )) as Record<string, Record<string, unknown> | undefined>;
        return body?.[entity] ?? null;
      } catch (error) {
        if (error instanceof QboApiError && error.code === "610") return null;
        throw error;
      }
    },
  };
  return api;
}

/** A simulated company: the fake with no records but the few a bill or invoice needs. */
function simulatedFake(state: JsonObject | null, now: () => Date): FakeQbo {
  return fakeQbo({ simulated: true, now, ...(state ? { state } : {}) });
}

const FOREVER = "2099-01-01T00:00:00.000Z";

// DECISION: the simulator is the connector's own fake (./fake.ts), started empty, answering any
// simulated token. Its state is the fake's snapshot; a call that changed it hands the new
// snapshot back. Not kept between calls: the fake's replay of a repeated `requestid`, and its
// request log. Not answered: attachment uploads (the simulated fetch passes text bodies only).
const simulator: Simulator = {
  credentials: (token) => ({
    accessToken: token,
    refreshToken: token,
    expiresAt: FOREVER,
    refreshTokenExpiresAt: FOREVER,
    tokenType: "bearer",
    scope: QBO_SCOPE,
    realmId: FAKE_QBO_REALM,
    environment: "sandbox",
  }),
  account: () => ({
    externalAccountId: FAKE_QBO_REALM,
    config: {
      accountName: QBO_FIXTURES.companyInfo.CompanyInfo.CompanyName,
      environment: "sandbox",
    },
  }),
  initial: () => simulatedFake(null, () => new Date()).snapshot(),

  async handle(state, req): Promise<SimulatedAnswer> {
    if (req.url.includes("/upload")) {
      return {
        status: 501,
        body: { Fault: { Error: [{ Message: "uploads are not simulated" }] } },
      };
    }
    const fake = simulatedFake(state, () => req.now);
    const res = await fake.fetch(req.url, {
      method: req.method,
      headers: req.headers,
      ...(req.body === undefined ? {} : { body: req.body }),
    });
    const text = await res.text();
    const type = res.headers.get("content-type") ?? "";
    const headers: Record<string, string> = {};
    for (const name of ["content-type", "intuit_tid", "retry-after"]) {
      const v = res.headers.get(name);
      if (v) headers[name] = v;
    }
    const next = req.method === "GET" ? null : fake.snapshot();
    return {
      status: res.status,
      body: type.includes("json") && text ? JSON.parse(text) : text,
      headers,
      ...(next && JSON.stringify(next) !== JSON.stringify(state) ? { state: next } : {}),
    };
  },

  async seed(state, records) {
    const fake = simulatedFake(state, () => new Date());
    const api = fakeApi(fake);
    const made: SeedMade[] = [];
    for (const record of records) made.push(await place(api, record, made, record.reference));
    return { state: fake.snapshot(), made };
  },

  async remove(state, made) {
    const fake = simulatedFake(state, () => new Date());
    const api = fakeApi(fake);
    const outcomes: SeedOutcome[] = made.map(() => "left");
    // Newest first, so a bill goes before the vendor it names.
    for (let i = made.length - 1; i >= 0; i--) {
      try {
        outcomes[i] = await takeOut(api, made[i] as SeedMade);
      } catch {
        outcomes[i] = "left";
      }
    }
    return { state: fake.snapshot(), outcomes };
  },
};

// ── Lane A: an Intuit sandbox company ───────────────────────────────────────────────────────────

/** The vendor lane over the deployment's own QuickBooks connector (its keys refresh the tokens). */
export function qboVendorSeeder(connector: QboConnector): VendorSeeder {
  const apiOf = (ctx: ConnectionContext) => connector.client(ctx) as Promise<Api>;
  return {
    // The same rule as the sample company's: the deployment and the connection are both sandbox.
    async isSandbox(ctx) {
      return connector.environment === "sandbox" && ctx.connection.config.environment === "sandbox";
    },
    async put(ctx, record, made) {
      const requestid = await qboRequestId(
        `seed:${ctx.tenantId}:${ctx.connection.id}:${record.reference}`,
      );
      return place(await apiOf(ctx), record, made, requestid);
    },
    async remove(ctx, made) {
      return takeOut(await apiOf(ctx), made);
    },
  };
}

// ── The driver ──────────────────────────────────────────────────────────────────────────────────

/** QuickBooks' driver without Lane A: simulated connections only. */
export const qboSeedDriver: SeedDriver = {
  connector: "qbo",
  scenarios: [apBills, arInvoices, billRows, invoiceRows],
  kinds: QBO_SEED_KINDS,
  mark: qboMark,
  simulator,
};

/** With Lane A too, through this deployment's QuickBooks connector. */
export function createQboSeedDriver(connector: QboConnector): SeedDriver {
  return { ...qboSeedDriver, vendor: qboVendorSeeder(connector) };
}
