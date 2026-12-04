// A fake QuickBooks Online for tests (re-exported by @countersign/connectors/testing; never imported
// by the Worker): Intuit's token and revoke endpoints and one sandbox company that starts from
// fixtures/qbo. It answers queries, reads, sparse updates (SyncToken checked and bumped, totals
// recomputed, request ids replayed), CDC, attachment upload and download, and can be told to
// expire tokens or throttle. Shapes follow what we know of QBO (NOTES.md lists what is unchecked),
// so a mistake there is a mistake here too.

import { dec, type JsonObject } from "@countersign/core";
import companyInfo from "../../../../fixtures/qbo/company-info.json";
import faultStale from "../../../../fixtures/qbo/fault-stale.json";
import faultThrottle from "../../../../fixtures/qbo/fault-throttle.json";
import faultUnauthorized from "../../../../fixtures/qbo/fault-unauthorized.json";
import accounts from "../../../../fixtures/qbo/query-account.json";
import attachables from "../../../../fixtures/qbo/query-attachable.json";
import bills from "../../../../fixtures/qbo/query-bill.json";
import classes from "../../../../fixtures/qbo/query-class.json";
import customers from "../../../../fixtures/qbo/query-customer.json";
import invoices from "../../../../fixtures/qbo/query-invoice.json";
import items from "../../../../fixtures/qbo/query-item.json";
import payments from "../../../../fixtures/qbo/query-payment.json";
import purchases from "../../../../fixtures/qbo/query-purchase.json";
import purchaseOrders from "../../../../fixtures/qbo/query-purchaseorder.json";
import terms from "../../../../fixtures/qbo/query-term.json";
import vendors from "../../../../fixtures/qbo/query-vendor.json";
import credits from "../../../../fixtures/qbo/query-vendorcredit.json";
import agedReceivables from "../../../../fixtures/qbo/report-aged-receivable-detail.json";
import tokenCode from "../../../../fixtures/qbo/token-authorization-code.json";
import tokenInvalid from "../../../../fixtures/qbo/token-invalid-grant.json";
import tokenRefresh from "../../../../fixtures/qbo/token-refresh.json";
import type { HttpResponseLike } from "../http";
import { formDecode, parseUrl } from "../http";
import { fromBase64, fromUtf8, toBase64, utf8 } from "../runtime";
import {
  QBO_API_BASE,
  QBO_REVOKE_URL,
  QBO_TOKEN_URL,
  type QboFetch,
  type QboRequestInit,
} from "./api";

export const FAKE_QBO_REALM = "9130357766900456";
export const FAKE_QBO_CLIENT = { clientId: "ABfakeClientId", clientSecret: "fake-client-secret" };
const FILES = "https://qbo-files.fake.example";

export const QBO_FIXTURES = {
  tokenCode,
  tokenRefresh,
  tokenInvalid,
  companyInfo,
  bills,
  purchases,
  credits,
  vendors,
  items,
  attachables,
  // v0.12 W1-F
  customers,
  invoices,
  payments,
  accounts,
  agedReceivables,
  // P-2
  classes,
  purchaseOrders,
  terms,
  faultStale,
  faultUnauthorized,
  faultThrottle,
} as const;

type Entity = Record<string, unknown> & { Id: string; SyncToken?: string };

export interface FakeQboRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  /** Text bodies as they were; multipart bodies as their length. */
  body: string | null;
}

let tids = 0;

function response(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
  bytes?: Uint8Array,
): HttpResponseLike {
  const text = typeof body === "string" ? body : body === undefined ? "" : JSON.stringify(body);
  // Intuit names every response with an `intuit_tid` header, which its support asks for.
  const h = Object.fromEntries(
    Object.entries({ intuit_tid: `1-fake-${++tids}`, ...headers }).map(([k, v]) => [
      k.toLowerCase(),
      v,
    ]),
  );
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (n) => h[n.toLowerCase()] ?? null },
    text: async () => text,
    arrayBuffer: async () => {
      const b = bytes ?? utf8(text);
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    },
  };
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Resolves a QBO query field against a record: case-insensitive keys, any element of arrays. */
function values(record: unknown, path: string[]): unknown[] {
  if (path.length === 0) {
    if (record && typeof record === "object" && "value" in (record as object)) {
      return [(record as { value: unknown }).value];
    }
    return [record];
  }
  if (Array.isArray(record)) return record.flatMap((r) => values(r, path));
  if (!record || typeof record !== "object") return [];
  const [head, ...rest] = path as [string, ...string[]];
  const key = Object.keys(record).find((k) => k.toLowerCase() === head.toLowerCase());
  return key === undefined ? [] : values((record as Record<string, unknown>)[key], rest);
}

function compare(a: unknown, b: string): number {
  const s = String(a);
  if (/^\d{4}-\d{2}-\d{2}T/.test(s) && /^\d{4}-\d{2}-\d{2}T/.test(b)) {
    return Date.parse(s) - Date.parse(b);
  }
  if (/^-?\d+(\.\d+)?$/.test(s) && /^-?\d+(\.\d+)?$/.test(b) && !/^\d{4}-/.test(b)) {
    return Number(s) - Number(b);
  }
  return s < b ? -1 : s > b ? 1 : 0;
}

function unquote(v: string): string {
  return v.trim().replace(/^'|'$/g, "").replace(/\\'/g, "'").replace(/\\\\/g, "\\");
}

/** Splits on ` and ` outside quotes. */
function splitAnd(where: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < where.length; i++) {
    const ch = where[i] as string;
    if (ch === "\\" && quoted) {
      cur += ch + (where[i + 1] ?? "");
      i++;
      continue;
    }
    if (ch === "'") quoted = !quoted;
    if (!quoted && where.slice(i, i + 5).toLowerCase() === " and ") {
      out.push(cur);
      cur = "";
      i += 4;
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

function matches(record: Entity, cond: string): boolean {
  const m = /^([\w.]+)\s+(=|>=|<=|>|<|like|in)\s+(.+)$/i.exec(cond);
  if (!m) throw new Error(`fake QBO can't read the condition: ${cond}`);
  const [, field, opRaw, rhs] = m as unknown as [string, string, string, string];
  const op = opRaw.toLowerCase();
  const have = values(record, field.split("."));
  if (op === "in") {
    const list = rhs
      .replace(/^\(|\)$/g, "")
      .split(",")
      .map(unquote);
    return have.some((h) => list.includes(String(h)));
  }
  const want = unquote(rhs);
  // Intuit's query times have whole seconds; anything finer is refused (error 300).
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\./.test(want)) {
    throw new FakeFault(400, "300", "Time value is incorrect");
  }
  return have.some((h) => {
    if (op === "like") {
      const re = new RegExp(
        `^${want.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*")}$`,
        "i",
      );
      return re.test(String(h));
    }
    const c = compare(h, want);
    return op === "="
      ? c === 0 || String(h).toLowerCase() === want.toLowerCase()
      : op === ">="
        ? c >= 0
        : op === "<="
          ? c <= 0
          : op === ">"
            ? c > 0
            : c < 0;
  });
}

const ENTITY_PATHS: Record<string, string> = {
  bill: "Bill",
  purchase: "Purchase",
  vendorcredit: "VendorCredit",
  vendor: "Vendor",
  item: "Item",
  attachable: "Attachable",
  invoice: "Invoice",
  customer: "Customer",
  payment: "Payment",
  account: "Account",
  // P-2
  class: "Class",
  purchaseorder: "PurchaseOrder",
  term: "Term",
  // B-4 (docs/plan.md §1.79)
  deposit: "Deposit",
  transfer: "Transfer",
  department: "Department",
  // docs/plan.md §1.232
  journalentry: "JournalEntry",
  // Owner, 2026-11-29: a payment's method.
  paymentmethod: "PaymentMethod",
};

/** Objects in one CDC answer at most. */
const CDC_CAP = 1000;

export interface FakeQboOptions {
  /** Authorization codes the token endpoint accepts. */
  codes?: string[];
  /** The fake's clock (MetaData times, CDC). */
  now?: () => Date;
  /**
   * MetaData times in whole seconds, as QuickBooks keeps them, so changes in one second tie.
   * Without it each change gets its own millisecond.
   */
  wholeSeconds?: boolean;
  /**
   * As a simulated QuickBooks (./seed.ts): no fixture records (the company's info, payment
   * methods and the few accounts and the item a bill or an invoice needs stay), any bearer token
   * works, and Intuit's token and revoke endpoints answer any simulated token without app keys.
   * Without it nothing here changes.
   */
  simulated?: boolean;
  /** A `snapshot()` to start from, instead of the fixtures or an empty company. */
  state?: JsonObject;
}

/** One sandbox company and Intuit's OAuth endpoints, from fixtures. */
export function fakeQbo(opts: FakeQboOptions = {}) {
  const now = opts.now ?? (() => new Date());
  const codes = new Set(opts.codes ?? ["fixture-code"]);
  const requests: FakeQboRequest[] = [];
  const store = new Map<string, Map<string, Entity>>();
  const deleted: { entity: string; id: string; at: string }[] = [];
  const files = new Map<string, Uint8Array>();
  const replies = new Map<string, unknown>();
  let validAccess = new Set<string>();
  let refreshToken: string | null = null;
  const revoked: string[] = [];
  let tokenSerial = 1;
  let refreshOutage: { status: number; body: unknown } | null = null;
  let throttle = 0;
  let nextId = 1000;
  let nextBillId = 900;
  let lastModified = "";

  function table(entity: string): Map<string, Entity> {
    let t = store.get(entity);
    if (!t) {
      t = new Map();
      store.set(entity, t);
    }
    return t;
  }
  function seed(entity: string, rows: unknown[]) {
    for (const r of rows) table(entity).set(String((r as Entity).Id), clone(r) as Entity);
  }
  if (!opts.simulated) {
    seed("Bill", bills.QueryResponse.Bill);
    seed("Purchase", purchases.QueryResponse.Purchase);
    seed("VendorCredit", credits.QueryResponse.VendorCredit);
    seed("Vendor", vendors.QueryResponse.Vendor);
    seed("Item", items.QueryResponse.Item);
    seed("Attachable", attachables.QueryResponse.Attachable);
    seed("Customer", customers.QueryResponse.Customer);
    seed("Invoice", invoices.QueryResponse.Invoice);
    seed("Payment", payments.QueryResponse.Payment);
    seed("Account", accounts.QueryResponse.Account);
    // P-2
    seed("Class", classes.QueryResponse.Class);
    seed("PurchaseOrder", purchaseOrders.QueryResponse.PurchaseOrder);
    seed("Term", terms.QueryResponse.Term);
  }
  // The payment methods an Intuit sandbox company starts with (owner, 2026-11-29: payments).
  seed(
    "PaymentMethod",
    ["Cash", "Check", "Visa", "MasterCard", "Discover", "American Express"].map((Name, i) => ({
      Id: String(i + 1),
      SyncToken: "0",
      Name,
      Active: true,
      Type: i < 2 ? "NON_CREDIT_CARD" : "CREDIT_CARD",
    })),
  );
  let nextVendorId = 700;
  let nextPoId = 800;
  // B-4: purchases, deposits and transfers made from bank transactions.
  let nextBankId = 600;
  // The ledger's set-up: new accounts, classes and locations.
  let nextLedgerId = 500;
  if (opts.simulated) {
    // A new company's own: a bank, the payable and receivable, an expense, an income and an item.
    seed(
      "Account",
      [
        {
          Id: "33",
          SyncToken: "0",
          Name: "Accounts Payable (A/P)",
          AccountType: "Accounts Payable",
        },
        {
          Id: "34",
          SyncToken: "0",
          Name: "Accounts Receivable (A/R)",
          AccountType: "Accounts Receivable",
        },
        { Id: "35", SyncToken: "0", Name: "Checking", AccountType: "Bank" },
        { Id: "84", SyncToken: "0", Name: "Shop Supplies", AccountType: "Expense" },
        { Id: "79", SyncToken: "0", Name: "Sales of Product Income", AccountType: "Income" },
      ].map((a) => ({
        ...a,
        Active: true,
        FullyQualifiedName: a.Name,
        domain: "QBO",
        sparse: false,
      })),
    );
    seed("Item", [
      {
        Id: "1",
        SyncToken: "0",
        Name: "Services",
        Type: "Service",
        Active: true,
        IncomeAccountRef: { value: "79", name: "Sales of Product Income" },
        domain: "QBO",
        sparse: false,
      },
    ]);
  } else {
    files.set("5000000000000401", utf8("%PDF-1.4\n% Cascade Hardwoods invoice 77812\n%%EOF\n"));
  }

  const stamp = () => {
    if (opts.wholeSeconds) {
      const t = new Date(Math.floor(now().getTime() / 1000) * 1000).toISOString();
      lastModified = t > lastModified ? t : lastModified;
      return lastModified.replace(".000Z", "Z");
    }
    // Strictly increasing, so CDC sees every change.
    let t = now().toISOString();
    if (t <= lastModified) t = new Date(Date.parse(lastModified) + 1).toISOString();
    lastModified = t;
    return t;
  };
  /** Everything that changes, as JSON: the records, the deleted list, the counters, the files. */
  function snapshot(): JsonObject {
    return {
      records: Object.fromEntries(
        [...store].map(([entity, rows]) => [entity, [...rows.values()].map(clone)]),
      ),
      deleted: clone(deleted),
      files: Object.fromEntries([...files].map(([id, bytes]) => [id, toBase64(bytes)])),
      counters: {
        nextId,
        nextBillId,
        nextVendorId,
        nextPoId,
        nextBankId,
        nextLedgerId,
        nextSalesId,
      },
      lastModified,
    } as unknown as JsonObject;
  }
  function restore(state: JsonObject) {
    const s = state as unknown as {
      records: Record<string, Entity[]>;
      deleted: typeof deleted;
      files: Record<string, string>;
      counters: Record<string, number>;
      lastModified: string;
    };
    store.clear();
    for (const [entity, rows] of Object.entries(s.records)) seed(entity, rows);
    deleted.splice(0, deleted.length, ...s.deleted);
    files.clear();
    for (const [id, b64] of Object.entries(s.files)) files.set(id, fromBase64(b64));
    const c = s.counters as Record<string, number>;
    nextId = c.nextId ?? nextId;
    nextBillId = c.nextBillId ?? nextBillId;
    nextVendorId = c.nextVendorId ?? nextVendorId;
    nextPoId = c.nextPoId ?? nextPoId;
    nextBankId = c.nextBankId ?? nextBankId;
    nextLedgerId = c.nextLedgerId ?? nextLedgerId;
    nextSalesId = c.nextSalesId ?? nextSalesId;
    lastModified = s.lastModified;
  }
  /** Attachment files whose download fails (500), and how many more times. */
  const failing = new Map<string, number>();

  function touch(entity: string, row: Entity, created = false) {
    const t = stamp();
    const meta = (row.MetaData ?? {}) as Record<string, unknown>;
    row.MetaData = { ...meta, ...(created ? { CreateTime: t } : {}), LastUpdatedTime: t };
    table(entity).set(row.Id, row);
  }

  function linesTotal(row: Entity): string {
    const lines = Array.isArray(row.Line) ? (row.Line as { Amount?: number }[]) : [];
    return lines.reduce((s, l) => s.plus(dec(String(l.Amount ?? 0))), dec("0")).toString();
  }

  function runQuery(sql: string): Record<string, unknown> {
    const m = /^select \* from (\w+)(.*)$/is.exec(sql.trim());
    if (!m) throw new Error(`fake QBO can't read the query: ${sql}`);
    const entity = m[1] as string;
    let rest = (m[2] as string).trim();
    const take = (re: RegExp) => {
      const hit = re.exec(rest);
      if (!hit) return null;
      rest = rest.replace(hit[0], " ").trim();
      return hit[1] as string;
    };
    const max = Number(take(/maxresults\s+(\d+)/i) ?? "100");
    // QBO answers at most 1,000 rows to a query.
    if (max > 1000) throw new FakeFault(400, "4001", "maxresults is at most 1000");
    const start = Number(take(/startposition\s+(\d+)/i) ?? "1");
    // ORDERBY and WHERE run to the end of what's left: sliced by hand, as a regex over the
    // query's tail is slow on a long run of spaces (CodeQL js/polynomial-redos).
    const tail = (word: string, at: number): string | null => {
      if (at < 0 || !/\s/.test(rest.charAt(at + word.length))) return null;
      const clause = rest.slice(at + word.length).trim();
      rest = rest.slice(0, at).trim();
      return clause || null;
    };
    const order = tail("orderby", rest.toLowerCase().indexOf("orderby"));
    const where = rest.toLowerCase().startsWith("where") ? tail("where", 0) : null;
    let rows = [...table(entity).values()];
    if (where) {
      for (const c of splitAnd(where)) {
        // As QuickBooks answers (staging, 2026-11-27): a Purchase's payee isn't queryable.
        if (entity === "Purchase" && /^EntityRef\b/i.test(c.trim())) {
          throw new FakeFault(
            400,
            "4000",
            "QueryValidationError: property 'EntityRef' is not queryable",
          );
        }
        rows = rows.filter((r) => matches(r, c));
      }
    }
    if (order) {
      const [field = "", dir] = order.trim().split(/\s+/);
      rows.sort((a, b) => {
        const av = String(values(a, field.split("."))[0] ?? "");
        const bv = String(values(b, field.split("."))[0] ?? "");
        const c = compare(av, bv);
        return dir?.toLowerCase() === "desc" ? -c : c;
      });
    }
    const page = rows.slice(start - 1, start - 1 + max).map((r) => clone(r));
    return {
      QueryResponse: page.length
        ? { [entity]: page, startPosition: start, maxResults: page.length }
        : {},
      time: now().toISOString(),
    };
  }

  function update(entity: string, body: Entity): HttpResponseLike {
    const current = table(entity).get(String(body.Id));
    if (!current) {
      return response(400, {
        Fault: { Error: [{ Message: "Object Not Found", code: "610" }], type: "ValidationFault" },
      });
    }
    if (String(body.SyncToken) !== String(current.SyncToken)) return response(400, faultStale);
    if (body.sparse !== true) throw new Error("the fake only takes sparse updates");
    // v0.12 W1-F: the only invoice write is the private note; the fake refuses anything more, so
    // a test proves nothing else is ever sent.
    if (entity === "Invoice") {
      const extra = Object.keys(body).filter(
        (k) => !["Id", "SyncToken", "sparse", "PrivateNote"].includes(k),
      );
      if (extra.length > 0) throw new Error(`an invoice update carried ${extra.join(", ")}`);
    }
    const next: Entity = clone(current);
    for (const [k, v] of Object.entries(body)) {
      if (k === "sparse" || k === "SyncToken" || k === "Id") continue;
      next[k] = clone(v);
    }
    if (Array.isArray(body.Line)) {
      checkLineRefs(body.Line as Record<string, unknown>[]);
      const used = new Set(
        (body.Line as { Id?: string }[]).map((l) => l.Id).filter((x): x is string => Boolean(x)),
      );
      let n = Math.max(0, ...[...used].map(Number)) + 1;
      next.Line = (body.Line as Record<string, unknown>[]).map((l, i) => {
        const line: Record<string, unknown> = { ...l, LineNum: i + 1 };
        if (!line.Id) {
          line.Id = String(n);
          n += 1;
        }
        const d = line.ItemBasedExpenseLineDetail as
          | { Qty?: number; UnitPrice?: number }
          | undefined;
        if (d && d.Qty !== undefined && d.UnitPrice !== undefined) {
          const product = dec(String(d.Qty))
            .times(dec(String(d.UnitPrice)))
            .toDecimalPlaces(2);
          if (!product.equals(dec(String(line.Amount)))) {
            throw new FakeFault(400, "6070", "Amount is not equal to UnitPrice * Qty");
          }
        }
        return line;
      });
      if (entity === "Bill" || entity === "Purchase" || entity === "VendorCredit") {
        next.TotalAmt = Number(linesTotal(next));
        if (entity === "Bill") next.Balance = next.TotalAmt;
      }
    }
    // The ledger's set-up: a name or parent change moves the full name, and a sub-account made
    // top level has no parent.
    if (["Account", "Class", "Department"].includes(entity)) {
      if (body.SubAccount === false || body.SubClass === false || body.SubDepartment === false) {
        delete next.ParentRef;
      }
      next.FullyQualifiedName = fullName(entity, next);
    }
    next.SyncToken = String(Number(current.SyncToken ?? "0") + 1);
    touch(entity, next);
    return response(200, { [entity]: clone(next), time: now().toISOString() });
  }

  // v0.12 W1-F: a new bill (POST /bill without an Id): lines checked like an update's, the total
  // and balance computed, the vendor named, a new id and SyncToken 0.
  // A new vendor credit (POST /vendorcredit) is made the same way (owner, 2026-12-04).
  function createBill(
    body: Entity & { VendorRef?: { value?: string } },
    entity: "Bill" | "VendorCredit" = "Bill",
  ): HttpResponseLike {
    const vendor = table("Vendor").get(String(body.VendorRef?.value ?? ""));
    if (!vendor) {
      return response(400, {
        Fault: {
          Error: [{ Message: "Invalid Reference Id", code: "2500" }],
          type: "ValidationFault",
        },
      });
    }
    const lines = (Array.isArray(body.Line) ? body.Line : []) as Record<string, unknown>[];
    checkLineRefs(lines);
    const row: Entity = {
      ...clone(body),
      Id: String(nextBillId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      VendorRef: { value: vendor.Id, name: vendor.DisplayName },
      CurrencyRef: (body.CurrencyRef as object | undefined) ?? { value: "USD" },
      Line: lines.map((l, i) => {
        const d = l.ItemBasedExpenseLineDetail as { Qty?: number; UnitPrice?: number } | undefined;
        if (d && d.Qty !== undefined && d.UnitPrice !== undefined) {
          const product = dec(String(d.Qty))
            .times(dec(String(d.UnitPrice)))
            .toDecimalPlaces(2);
          if (!product.equals(dec(String(l.Amount)))) {
            throw new FakeFault(400, "6070", "Amount is not equal to UnitPrice * Qty");
          }
        }
        return { ...l, Id: String(i + 1), LineNum: i + 1 };
      }),
    };
    row.TotalAmt = Number(linesTotal(row));
    row.Balance = row.TotalAmt;
    touch(entity, row, true);
    return response(200, { [entity]: clone(row), time: now().toISOString() });
  }

  // ── P-2: QuickBooks ingredients (docs/plan.md §1.64) ─────────────────────────────────────────

  const invalidRef = () => new FakeFault(400, "2500", "Invalid Reference Id");

  /** A line's class and customer must be the company's (QuickBooks answers 2500 otherwise). */
  function checkLineRefs(lines: Record<string, unknown>[]) {
    for (const l of lines) {
      const d = (l.AccountBasedExpenseLineDetail ?? l.ItemBasedExpenseLineDetail) as
        | {
            ClassRef?: { value?: string };
            CustomerRef?: { value?: string };
            ItemRef?: { value?: string };
          }
        | undefined;
      // C2.4: an item line names one of the company's items.
      if (d?.ItemRef && !table("Item").has(String(d.ItemRef.value))) throw invalidRef();
      if (d?.ClassRef && !table("Class").has(String(d.ClassRef.value))) throw invalidRef();
      if (d?.CustomerRef && !table("Customer").has(String(d.CustomerRef.value))) {
        throw invalidRef();
      }
    }
  }

  /** Display names are unique across vendors, customers and employees (6240 otherwise). */
  function nameTaken(name: string): boolean {
    const want = name.trim().toLowerCase();
    return ["Vendor", "Customer", "Employee"].some((e) =>
      [...table(e).values()].some(
        (r) =>
          String(r.DisplayName ?? "")
            .trim()
            .toLowerCase() === want,
      ),
    );
  }

  /** A new vendor (POST /vendor without an Id): a new id, SyncToken 0, active. */
  function createVendor(body: Entity): HttpResponseLike {
    if (typeof body.DisplayName !== "string" || body.DisplayName.trim() === "") {
      throw new FakeFault(400, "2020", "Required param missing, need to supply the required value");
    }
    if (nameTaken(body.DisplayName)) {
      throw new FakeFault(400, "6240", "Duplicate Name Exists Error");
    }
    const terms = body.TermRef as { value?: string } | undefined;
    if (terms && !table("Term").has(String(terms.value))) throw invalidRef();
    const row: Entity = {
      ...clone(body),
      Id: String(nextVendorId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      Active: true,
      Balance: 0,
    };
    touch("Vendor", row, true);
    return response(200, { Vendor: clone(row), time: now().toISOString() });
  }

  /** A new purchase order (POST /purchaseorder without an Id): open, its total from its lines. */
  function createPurchaseOrder(body: Entity & { VendorRef?: { value?: string } }) {
    const vendor = table("Vendor").get(String(body.VendorRef?.value ?? ""));
    if (!vendor) throw invalidRef();
    const ap = body.APAccountRef as { value?: string } | undefined;
    if (ap && !table("Account").has(String(ap.value))) throw invalidRef();
    const lines = (Array.isArray(body.Line) ? body.Line : []) as Record<string, unknown>[];
    checkLineRefs(lines);
    const row: Entity = {
      ...clone(body),
      Id: String(nextPoId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      POStatus: "Open",
      VendorRef: { value: vendor.Id, name: vendor.DisplayName },
      CurrencyRef: (body.CurrencyRef as object | undefined) ?? { value: "USD" },
      Line: lines.map((l, i) => {
        const d = l.ItemBasedExpenseLineDetail as { Qty?: number; UnitPrice?: number } | undefined;
        if (d && d.Qty !== undefined && d.UnitPrice !== undefined) {
          const product = dec(String(d.Qty))
            .times(dec(String(d.UnitPrice)))
            .toDecimalPlaces(2);
          if (!product.equals(dec(String(l.Amount)))) {
            throw new FakeFault(400, "6070", "Amount is not equal to UnitPrice * Qty");
          }
        }
        return { ...l, Id: String(i + 1), LineNum: i + 1 };
      }),
    };
    row.TotalAmt = Number(linesTotal(row));
    touch("PurchaseOrder", row, true);
    return response(200, { PurchaseOrder: clone(row), time: now().toISOString() });
  }

  // ── B-4: bank transactions booked (docs/plan.md §1.79) ───────────────────────────────────────

  /** An account of the company, active (QuickBooks answers 2500 for an unknown one). */
  function liveAccount(ref: unknown): Entity {
    const id = String((ref as { value?: string } | undefined)?.value ?? "");
    const a = table("Account").get(id);
    if (!a || a.Active === false) throw invalidRef();
    return a;
  }

  /** A new expense, check or card charge (POST /purchase without an Id). */
  function createPurchase(body: Entity): HttpResponseLike {
    const account = liveAccount(body.AccountRef);
    const entity = body.EntityRef as { value?: string } | undefined;
    if (entity && !table("Vendor").has(String(entity.value))) throw invalidRef();
    const lines = (Array.isArray(body.Line) ? body.Line : []) as Record<string, unknown>[];
    checkLineRefs(lines);
    for (const l of lines) {
      liveAccount(
        (l.AccountBasedExpenseLineDetail as { AccountRef?: unknown } | undefined)?.AccountRef,
      );
    }
    const row: Entity = {
      ...clone(body),
      Id: String(nextBankId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      AccountRef: { value: account.Id, name: account.Name },
      CurrencyRef: (body.CurrencyRef as object | undefined) ?? { value: "USD" },
      Line: lines.map((l, i) => ({ ...l, Id: String(i + 1), LineNum: i + 1 })),
    };
    row.TotalAmt = Number(linesTotal(row));
    touch("Purchase", row, true);
    return response(200, { Purchase: clone(row), time: now().toISOString() });
  }

  /** A new deposit (POST /deposit without an Id). */
  function createDeposit(body: Entity): HttpResponseLike {
    const account = liveAccount(body.DepositToAccountRef);
    const lines = (Array.isArray(body.Line) ? body.Line : []) as Record<string, unknown>[];
    for (const l of lines) {
      liveAccount((l.DepositLineDetail as { AccountRef?: unknown } | undefined)?.AccountRef);
    }
    const row: Entity = {
      ...clone(body),
      Id: String(nextBankId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      DepositToAccountRef: { value: account.Id, name: account.Name },
      CurrencyRef: (body.CurrencyRef as object | undefined) ?? { value: "USD" },
      Line: lines.map((l, i) => ({ ...l, Id: String(i + 1), LineNum: i + 1 })),
    };
    row.TotalAmt = Number(linesTotal(row));
    touch("Deposit", row, true);
    return response(200, { Deposit: clone(row), time: now().toISOString() });
  }

  /** A new transfer between two of the company's accounts (POST /transfer without an Id). */
  function createTransfer(body: Entity): HttpResponseLike {
    const from = liveAccount(body.FromAccountRef);
    const to = liveAccount(body.ToAccountRef);
    if (from.Id === to.Id) throw new FakeFault(400, "6000", "Transfer accounts must differ");
    const row: Entity = {
      ...clone(body),
      Id: String(nextBankId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      FromAccountRef: { value: from.Id, name: from.Name },
      ToAccountRef: { value: to.Id, name: to.Name },
    };
    touch("Transfer", row, true);
    return response(200, { Transfer: clone(row), time: now().toISOString() });
  }

  /** A new journal entry (POST /journalentry without an Id): its debits must equal its credits. */
  function createJournalEntry(body: Entity): HttpResponseLike {
    const lines = (Array.isArray(body.Line) ? body.Line : []) as Record<string, unknown>[];
    let debits = dec("0");
    let credits = dec("0");
    for (const l of lines) {
      const d = l.JournalEntryLineDetail as { PostingType?: string; AccountRef?: unknown };
      liveAccount(d?.AccountRef);
      const amount = dec(String(l.Amount ?? 0));
      if (d?.PostingType === "Debit") debits = debits.plus(amount);
      else credits = credits.plus(amount);
    }
    if (!debits.equals(credits)) {
      throw new FakeFault(400, "6060", "Transaction must balance: debits and credits differ");
    }
    const row: Entity = {
      ...clone(body),
      Id: String(nextBankId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      CurrencyRef: (body.CurrencyRef as object | undefined) ?? { value: "USD" },
      Line: lines.map((l, i) => ({ ...l, Id: String(i), LineNum: i + 1 })),
    };
    touch("JournalEntry", row, true);
    return response(200, { JournalEntry: clone(row), time: now().toISOString() });
  }

  // ── The ledger's set-up: accounts, classes and locations ──────────────────────────────────

  /** QuickBooks' full name: the parent's, a colon, then the name. */
  function fullName(entity: string, row: Entity): string {
    const parent = row.ParentRef as { value?: string } | undefined;
    const p = parent?.value ? table(entity).get(String(parent.value)) : undefined;
    return p ? `${String(p.FullyQualifiedName ?? p.Name)}:${String(row.Name)}` : String(row.Name);
  }

  /** A new account, class or department: a name unique under its parent (6240 otherwise). */
  function createLedger(entity: string, body: Entity): HttpResponseLike {
    if (typeof body.Name !== "string" || body.Name.trim() === "") {
      throw new FakeFault(400, "2020", "Required param missing, need to supply the required value");
    }
    if (entity === "Account" && typeof body.AccountType !== "string") {
      throw new FakeFault(400, "2020", "Required param missing, need to supply the required value");
    }
    const parent = body.ParentRef as { value?: string } | undefined;
    if (parent && !table(entity).has(String(parent.value))) throw invalidRef();
    const name = String(body.Name).trim().toLowerCase();
    const taken = [...table(entity).values()].some(
      (r) =>
        String(r.Name).trim().toLowerCase() === name &&
        ((r.ParentRef as { value?: string } | undefined)?.value ?? null) ===
          (parent?.value ?? null),
    );
    if (taken) throw new FakeFault(400, "6240", "Duplicate Name Exists Error");
    const row: Entity = {
      ...clone(body),
      Id: String(nextLedgerId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      Active: true,
    };
    row.FullyQualifiedName = fullName(entity, row);
    touch(entity, row, true);
    return response(200, { [entity]: clone(row), time: now().toISOString() });
  }

  // ── The sales writes (owner, 2026-11-29) ──────────────────────────────────────────────────

  let nextSalesId = 400;

  /** A new customer, or a job under one (POST /customer without an Id). */
  function createCustomer(body: Entity): HttpResponseLike {
    if (typeof body.DisplayName !== "string" || body.DisplayName.trim() === "") {
      throw new FakeFault(400, "2020", "Required param missing, need to supply the required value");
    }
    if (nameTaken(body.DisplayName))
      throw new FakeFault(400, "6240", "Duplicate Name Exists Error");
    const parent = body.ParentRef as { value?: string } | undefined;
    const p = parent ? table("Customer").get(String(parent.value)) : undefined;
    if (parent && !p) throw invalidRef();
    const row: Entity = {
      ...clone(body),
      Id: String(nextSalesId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      Active: true,
      Balance: 0,
      FullyQualifiedName: p
        ? `${String(p.FullyQualifiedName ?? p.DisplayName)}:${body.DisplayName}`
        : body.DisplayName,
      ...(p ? { Job: true, Level: Number(p.Level ?? 0) + 1 } : { Job: false }),
    };
    touch("Customer", row, true);
    return response(200, { Customer: clone(row), time: now().toISOString() });
  }

  /** A new product or service (POST /item without an Id): a name unique among items. */
  function createItem(body: Entity): HttpResponseLike {
    if (typeof body.Name !== "string" || body.Name.trim() === "" || !body.Type) {
      throw new FakeFault(400, "2020", "Required param missing, need to supply the required value");
    }
    const name = body.Name.trim().toLowerCase();
    if ([...table("Item").values()].some((r) => String(r.Name).trim().toLowerCase() === name)) {
      throw new FakeFault(400, "6240", "Duplicate Name Exists Error");
    }
    // As we built it (NOTES.md): a non-inventory item or a service needs its income account.
    if (!body.IncomeAccountRef) {
      throw new FakeFault(400, "2020", "Required param missing, need to supply the required value");
    }
    const income = liveAccount(body.IncomeAccountRef);
    const expense = body.ExpenseAccountRef ? liveAccount(body.ExpenseAccountRef) : null;
    const row: Entity = {
      ...clone(body),
      Id: String(nextSalesId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      Active: true,
      FullyQualifiedName: body.Name,
      IncomeAccountRef: { value: income.Id, name: income.Name },
      ...(expense ? { ExpenseAccountRef: { value: expense.Id, name: expense.Name } } : {}),
    };
    touch("Item", row, true);
    return response(200, { Item: clone(row), time: now().toISOString() });
  }

  /** A new invoice (POST /invoice without an Id): its total and balance from its lines. */
  function createInvoice(body: Entity & { CustomerRef?: { value?: string } }): HttpResponseLike {
    const customer = table("Customer").get(String(body.CustomerRef?.value ?? ""));
    if (!customer || customer.Active === false) throw invalidRef();
    const lines = (Array.isArray(body.Line) ? body.Line : []) as Record<string, unknown>[];
    for (const l of lines) {
      const d = l.SalesItemLineDetail as
        | { ItemRef?: { value?: string }; Qty?: number; UnitPrice?: number }
        | undefined;
      if (!d?.ItemRef || !table("Item").has(String(d.ItemRef.value))) throw invalidRef();
      if (d.Qty !== undefined && d.UnitPrice !== undefined) {
        const product = dec(String(d.Qty))
          .times(dec(String(d.UnitPrice)))
          .toDecimalPlaces(2);
        if (!product.equals(dec(String(l.Amount)))) {
          throw new FakeFault(400, "6070", "Amount is not equal to UnitPrice * Qty");
        }
      }
    }
    const row: Entity = {
      ...clone(body),
      Id: String(nextSalesId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      CustomerRef: { value: customer.Id, name: customer.DisplayName },
      CurrencyRef: (body.CurrencyRef as object | undefined) ?? { value: "USD" },
      Line: [
        ...lines.map((l, i) => ({ ...l, Id: String(i + 1), LineNum: i + 1 })),
        { Amount: Number(linesTotal({ ...body, Id: "" })), DetailType: "SubTotalLineDetail" },
      ],
    };
    row.TotalAmt = Number(linesTotal({ ...body, Id: "" }));
    row.Balance = row.TotalAmt;
    touch("Invoice", row, true);
    return response(200, { Invoice: clone(row), time: now().toISOString() });
  }

  /**
   * A payment received (POST /payment without an Id): each line pays one of the customer's
   * invoices, at most its open balance, and the invoice's balance goes down by it (a new
   * SyncToken); what the lines don't take is the payment's UnappliedAmt.
   */
  function createPayment(body: Entity & { CustomerRef?: { value?: string } }): HttpResponseLike {
    const customer = table("Customer").get(String(body.CustomerRef?.value ?? ""));
    if (!customer || customer.Active === false) throw invalidRef();
    const method = body.PaymentMethodRef as { value?: string } | undefined;
    if (method && !table("PaymentMethod").has(String(method.value))) throw invalidRef();
    if (body.DepositToAccountRef) liveAccount(body.DepositToAccountRef);
    const total = dec(String(body.TotalAmt ?? 0));
    if (!total.greaterThan(0)) {
      throw new FakeFault(400, "2020", "Required param missing, need to supply the required value");
    }
    const lines = (Array.isArray(body.Line) ? body.Line : []) as Record<string, unknown>[];
    const paid: { invoice: Entity; amount: string }[] = [];
    for (const l of lines) {
      const linked = (l.LinkedTxn as { TxnId?: string; TxnType?: string }[] | undefined)?.[0];
      const inv = linked?.TxnType === "Invoice" ? table("Invoice").get(String(linked.TxnId)) : null;
      if (!inv) throw invalidRef();
      if (String((inv.CustomerRef as { value?: string } | undefined)?.value) !== customer.Id) {
        throw invalidRef();
      }
      const amount = String(l.Amount ?? 0);
      if (dec(amount).greaterThan(dec(String(inv.Balance ?? 0)))) {
        throw new FakeFault(400, "6000", "A business validation error has occurred");
      }
      paid.push({ invoice: inv, amount });
    }
    const applied = paid.reduce((s, p) => s.plus(dec(p.amount)), dec("0"));
    if (applied.greaterThan(total)) {
      throw new FakeFault(400, "6000", "A business validation error has occurred");
    }
    const row: Entity = {
      ...clone(body),
      Id: String(nextSalesId++),
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      CustomerRef: { value: customer.Id, name: customer.DisplayName },
      CurrencyRef: (body.CurrencyRef as object | undefined) ?? { value: "USD" },
      TotalAmt: Number(total.toString()),
      UnappliedAmt: Number(total.minus(applied).toString()),
      Line: lines.map((l) => clone(l)),
    };
    touch("Payment", row, true);
    for (const p of paid) {
      const next = clone(p.invoice);
      next.Balance = Number(
        dec(String(p.invoice.Balance ?? 0))
          .minus(dec(p.amount))
          .toString(),
      );
      next.SyncToken = String(Number(p.invoice.SyncToken ?? "0") + 1);
      touch("Invoice", next);
    }
    return response(200, { Payment: clone(row), time: now().toISOString() });
  }

  /** POST /<entity>?operation=delete with the record's Id and SyncToken: as QuickBooks answers. */
  function deleteEntity(entity: string, body: Entity): HttpResponseLike {
    const current = table(entity).get(String(body.Id));
    if (!current) {
      return response(400, {
        Fault: { Error: [{ Message: "Object Not Found", code: "610" }], type: "ValidationFault" },
      });
    }
    if (String(body.SyncToken) !== String(current.SyncToken)) return response(400, faultStale);
    table(entity).delete(current.Id);
    deleted.push({ entity, id: current.Id, at: stamp() });
    return response(200, {
      [entity]: { status: "Deleted", domain: "QBO", Id: current.Id },
      time: now().toISOString(),
    });
  }

  /** POST /<entity> without an Id: the entities the fake can create. */
  function create(first: string, body: Entity): HttpResponseLike | null {
    if (first === "customer") return createCustomer(body);
    if (first === "payment") return createPayment(body);
    if (first === "item") return createItem(body);
    if (first === "invoice") return createInvoice(body);
    if (first === "account") return createLedger("Account", body);
    if (first === "class") return createLedger("Class", body);
    if (first === "department") return createLedger("Department", body);
    if (first === "purchase") return createPurchase(body);
    if (first === "deposit") return createDeposit(body);
    if (first === "transfer") return createTransfer(body);
    if (first === "journalentry") return createJournalEntry(body);
    if (first === "bill") return createBill(body);
    if (first === "vendorcredit") return createBill(body, "VendorCredit");
    if (first === "vendor") return createVendor(body);
    if (first === "purchaseorder") return createPurchaseOrder(body);
    return null;
  }

  // R-1 (docs/plan.md §1.80): QuickBooks' GeneralLedger for one account between two dates, built
  // from the fake's purchases, deposits and transfers on it: a Beginning Balance row, a row per
  // posting signed as the account's own balance, and the running balance.
  function generalLedger(query: Record<string, string>): HttpResponseLike {
    const id = query.account ?? "";
    const account = table("Account").get(id);
    if (!account) throw invalidRef();
    const liability = [
      "Credit Card",
      "Accounts Payable",
      "Other Current Liability",
      "Long Term Liability",
    ].includes(String(account.AccountType ?? ""));
    // Money into the account raises an asset's balance and lowers what a liability owes.
    const into = (amount: string) => (liability ? dec(amount).negated() : dec(amount));
    const postings: {
      date: string;
      type: string;
      id: string;
      doc: string;
      name: string;
      memo: string;
      effect: ReturnType<typeof dec>;
    }[] = [];
    const ref = (v: unknown) => String((v as { value?: unknown } | undefined)?.value ?? "");
    for (const p of table("Purchase").values()) {
      if (ref(p.AccountRef) !== id) continue;
      const amount = String(p.TotalAmt ?? 0);
      postings.push({
        date: String(p.TxnDate ?? ""),
        type: p.Credit === true ? "Credit Card Credit" : "Expense",
        id: p.Id,
        doc: String(p.DocNumber ?? ""),
        name: String((p.EntityRef as { name?: string } | undefined)?.name ?? ""),
        memo: String(p.PrivateNote ?? ""),
        effect: p.Credit === true ? into(amount) : into(amount).negated(),
      });
    }
    for (const d of table("Deposit").values()) {
      if (ref(d.DepositToAccountRef) !== id) continue;
      postings.push({
        date: String(d.TxnDate ?? ""),
        type: "Deposit",
        id: d.Id,
        doc: "",
        name: "",
        memo: String(d.PrivateNote ?? ""),
        effect: into(String(d.TotalAmt ?? 0)),
      });
    }
    for (const t of table("Transfer").values()) {
      const amount = String(t.Amount ?? 0);
      const memo = String(t.PrivateNote ?? "");
      if (ref(t.FromAccountRef) === id) {
        postings.push({
          date: String(t.TxnDate ?? ""),
          type: "Transfer",
          id: t.Id,
          doc: "",
          name: "",
          memo,
          effect: into(amount).negated(),
        });
      }
      if (ref(t.ToAccountRef) === id) {
        postings.push({
          date: String(t.TxnDate ?? ""),
          type: "Transfer",
          id: t.Id,
          doc: "",
          name: "",
          memo,
          effect: into(amount),
        });
      }
    }
    postings.sort((a, b) =>
      a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date),
    );
    const start = query.start_date ?? "0000-01-01";
    const end = query.end_date ?? "9999-12-31";
    let balance = dec(String(account.OpeningBalance ?? 0));
    for (const p of postings) if (p.date < start) balance = balance.plus(p.effect);
    const cell = (value: string, id?: string) => (id ? { value, id } : { value });
    const keys = [
      "tx_date",
      "txn_type",
      "doc_num",
      "name",
      "memo",
      "subt_nat_amount",
      "rbal_nat_amount",
    ];
    const rowsOut: unknown[] = [
      {
        type: "Data",
        ColData: [
          cell("Beginning Balance"),
          cell(""),
          cell(""),
          cell(""),
          cell(""),
          cell(""),
          cell(balance.toFixed(2)),
        ],
      },
    ];
    for (const p of postings) {
      if (p.date < start || p.date > end) continue;
      balance = balance.plus(p.effect);
      rowsOut.push({
        type: "Data",
        ColData: [
          cell(p.date),
          cell(p.type, p.id),
          cell(p.doc),
          cell(p.name),
          cell(p.memo),
          cell(p.effect.toFixed(2)),
          cell(balance.toFixed(2)),
        ],
      });
    }
    return response(200, {
      Header: { ReportName: "GeneralLedger", StartPeriod: start, EndPeriod: end },
      Columns: {
        Column: keys.map((k) => ({ ColTitle: k, MetaData: [{ Name: "ColKey", Value: k }] })),
      },
      Rows: {
        Row: [
          {
            type: "Section",
            Header: { ColData: [cell(String(account.Name))] },
            Rows: { Row: rowsOut },
          },
        ],
      },
    });
  }

  // v0.12 W1-F: QuickBooks' AgedReceivableDetail, built from the company's invoices in the shape
  // of fixtures/qbo/report-aged-receivable-detail.json (sections by how far past due).
  function agedReceivableDetail(query: Record<string, string>): HttpResponseLike {
    const asOf = query.report_date ?? now().toISOString().slice(0, 10);
    const sections: [string, (days: number) => boolean][] = [
      ["Current", (d) => d <= 0],
      ["1 - 30 days past due", (d) => d >= 1 && d <= 30],
      ["31 - 60 days past due", (d) => d >= 31 && d <= 60],
      ["61 - 90 days past due", (d) => d >= 61 && d <= 90],
      ["91 or more days past due", (d) => d >= 91],
    ];
    const open = [...table("Invoice").values()].filter((inv) => {
      const balance = dec(String(inv.Balance ?? 0));
      const customer = (inv.CustomerRef as { value?: string } | undefined)?.value;
      return (
        balance.greaterThan(0) &&
        String(inv.TxnDate ?? "") <= asOf &&
        (!query.customer || customer === query.customer)
      );
    });
    const money = (v: unknown) => dec(String(v ?? 0)).toFixed(2);
    const blank = (title: string) => [
      { value: title },
      ...Array.from({ length: 6 }, () => ({ value: "" })),
    ];
    const rows = sections.flatMap(([title, inBucket]) => {
      const here = open.filter((inv) => {
        const due = String(inv.DueDate ?? inv.TxnDate ?? asOf);
        return inBucket(Math.round((Date.parse(asOf) - Date.parse(due)) / 86_400_000));
      });
      if (here.length === 0) return [];
      return [
        {
          Header: { ColData: blank(title) },
          Rows: {
            Row: here.map((inv) => {
              const c = inv.CustomerRef as { value: string; name?: string };
              return {
                ColData: [
                  { value: String(inv.TxnDate ?? "") },
                  { value: "Invoice", id: inv.Id },
                  { value: String(inv.DocNumber ?? "") },
                  { value: c.name ?? "", id: c.value },
                  { value: String(inv.DueDate ?? "") },
                  { value: money(inv.TotalAmt) },
                  { value: money(inv.Balance) },
                ],
                type: "Data",
              };
            }),
          },
          Summary: { ColData: blank(`Total for ${title}`) },
          type: "Section",
        },
      ];
    });
    return response(200, {
      Header: { ...agedReceivables.Header, StartPeriod: asOf, EndPeriod: asOf },
      Columns: agedReceivables.Columns,
      Rows: {
        Row: [
          ...rows,
          { Summary: { ColData: blank("TOTAL") }, type: "Section", group: "GrandTotal" },
        ],
      },
    });
  }

  function upload(contentType: string, body: Uint8Array): HttpResponseLike {
    const boundary = /boundary=([^;]+)/.exec(contentType)?.[1];
    if (!boundary)
      return response(400, { Fault: { Error: [{ Message: "no boundary", code: "2" }] } });
    const latin = Array.from(body, (b) => String.fromCharCode(b)).join("");
    const parts = latin.split(`--${boundary}`).slice(1, -1);
    let metadata: Record<string, unknown> | null = null;
    let file: Uint8Array | null = null;
    let fileName = "";
    let fileType = "";
    for (const part of parts) {
      const split = part.indexOf("\r\n\r\n");
      const head = part.slice(0, split);
      const content = part.slice(split + 4, part.length - 2);
      if (/name="file_metadata_0"/.test(head)) {
        metadata = JSON.parse(fromUtf8(Uint8Array.from(content, (c) => c.charCodeAt(0))));
      } else if (/name="file_content_0"/.test(head)) {
        file = Uint8Array.from(content, (c) => c.charCodeAt(0));
        fileName = /filename="([^"]*)"/.exec(head)?.[1] ?? "";
        fileType = /Content-Type:\s*(.+)/i.exec(head)?.[1]?.trim() ?? "";
      }
    }
    if (!metadata || !file) {
      return response(400, { Fault: { Error: [{ Message: "missing parts", code: "2" }] } });
    }
    const id = `50000000000${String(nextId++).padStart(5, "0")}`;
    const row: Entity = {
      Id: id,
      SyncToken: "0",
      domain: "QBO",
      sparse: false,
      FileName: (metadata.FileName as string | undefined) ?? fileName,
      ContentType: (metadata.ContentType as string | undefined) ?? fileType,
      Size: file.length,
      AttachableRef: metadata.AttachableRef,
      ...(metadata.Note ? { Note: metadata.Note } : {}),
    };
    touch("Attachable", row, true);
    files.set(id, file);
    return response(200, {
      AttachableResponse: [{ Attachable: clone(row) }],
      time: now().toISOString(),
    });
  }

  // Intuit's docs: a CDC answer carries at most 1,000 objects in all, the deleted ones after the
  // others; past that it is cut off, with nothing to say so (audit 2.5).
  function cdc(query: Record<string, string>): HttpResponseLike {
    const since = query.changedSince ?? "";
    const entities = (query.entities ?? "").split(",").filter(Boolean);
    const byTime = (a: Entity, b: Entity) =>
      compare(
        values(a, ["MetaData", "LastUpdatedTime"])[0],
        String(values(b, ["MetaData", "LastUpdatedTime"])[0]),
      );
    const changed = entities.map((entity) =>
      [...table(entity).values()]
        .filter((r) => compare(values(r, ["MetaData", "LastUpdatedTime"])[0], since) >= 0)
        .sort(byTime)
        .map(clone),
    );
    const gone = entities.map((entity) =>
      deleted
        .filter((d) => d.entity === entity && compare(d.at, since) >= 0)
        .map(
          (d): Entity => ({
            domain: "QBO",
            status: "Deleted",
            Id: d.id,
            MetaData: { LastUpdatedTime: d.at },
          }),
        ),
    );
    let room = CDC_CAP;
    const take = (rows: Entity[]) => {
      const kept = rows.slice(0, Math.max(0, room));
      room -= kept.length;
      return kept;
    };
    const active = changed.map(take);
    const removed = gone.map(take);
    const blocks = entities.map((entity, i) => {
      const rows = [...(active[i] ?? []), ...(removed[i] ?? [])];
      return rows.length ? { [entity]: rows, startPosition: 1, maxResults: rows.length } : {};
    });
    return response(200, { CDCResponse: [{ QueryResponse: blocks }], time: now().toISOString() });
  }

  function issue(answer: { access_token: string; refresh_token: string }): unknown {
    validAccess.add(answer.access_token);
    refreshToken = answer.refresh_token;
    return answer;
  }

  function basicOk(headers: Record<string, string>): boolean {
    const auth = headers.authorization ?? "";
    if (!auth.startsWith("Basic ")) return false;
    const [id, secret] = fromUtf8(fromBase64(auth.slice(6))).split(":");
    return id === FAKE_QBO_CLIENT.clientId && secret === FAKE_QBO_CLIENT.clientSecret;
  }

  const doFetch: QboFetch = async (rawUrl: string, init: QboRequestInit = {}) => {
    const method = (init.method ?? "GET").toUpperCase();
    const headers = Object.fromEntries(
      Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
    );
    requests.push({
      url: rawUrl,
      method,
      headers,
      body:
        init.body === undefined
          ? null
          : typeof init.body === "string"
            ? init.body
            : `<${init.body.length} bytes>`,
    });
    try {
      if (rawUrl === QBO_TOKEN_URL) {
        const form = formDecode(typeof init.body === "string" ? init.body : "");
        // A simulated token's refresh: the same token again, valid for a long time.
        if (opts.simulated && form.grant_type === "refresh_token" && form.refresh_token) {
          return response(200, {
            access_token: form.refresh_token,
            refresh_token: form.refresh_token,
            token_type: "bearer",
            expires_in: 3600,
            x_refresh_token_expires_in: 8_726_400,
          });
        }
        if (!basicOk(headers)) return response(401, { error: "invalid_client" });
        if (form.grant_type === "authorization_code") {
          if (!form.code || !codes.has(form.code) || !form.redirect_uri) {
            return response(400, tokenInvalid);
          }
          codes.delete(form.code);
          return response(200, issue(tokenCode));
        }
        if (form.grant_type === "refresh_token") {
          if (refreshOutage) return response(refreshOutage.status, refreshOutage.body);
          if (
            !refreshToken ||
            form.refresh_token !== refreshToken ||
            revoked.includes(form.refresh_token)
          ) {
            return response(400, tokenInvalid);
          }
          tokenSerial += 1;
          const answer =
            tokenSerial === 2
              ? tokenRefresh
              : {
                  ...tokenRefresh,
                  access_token: `${tokenRefresh.access_token}-${tokenSerial}`,
                  refresh_token: `${tokenRefresh.refresh_token}-${tokenSerial}`,
                };
          return response(200, issue(answer));
        }
        return response(400, { error: "unsupported_grant_type" });
      }
      if (rawUrl === QBO_REVOKE_URL) {
        if (opts.simulated) return response(200, "");
        if (!basicOk(headers)) return response(401, { error: "invalid_client" });
        const { token } = JSON.parse(typeof init.body === "string" ? init.body : "{}") as {
          token?: string;
        };
        if (token) revoked.push(token);
        if (token === refreshToken) {
          refreshToken = null;
          validAccess = new Set();
        }
        return response(200, "");
      }
      if (rawUrl.startsWith(`${FILES}/`)) {
        const id = rawUrl.slice(FILES.length + 1).split("?")[0] ?? "";
        const bytes = files.get(id);
        if (!bytes) return response(404, "not found");
        const fails = failing.get(id) ?? 0;
        if (fails > 0) {
          failing.set(id, fails - 1);
          return response(500, "storage is having a moment");
        }
        const row = table("Attachable").get(id);
        return response(
          200,
          "",
          { "content-type": String(row?.ContentType ?? "application/pdf") },
          bytes,
        );
      }
      const url = parseUrl(rawUrl);
      const base = `${QBO_API_BASE.sandbox}/v3/company/`;
      if (!url || !rawUrl.startsWith(base)) return response(404, "unknown host");
      const token = (headers.authorization ?? "").replace(/^Bearer /, "");
      if (opts.simulated ? !token : !validAccess.has(token)) {
        return response(401, faultUnauthorized);
      }
      if (throttle > 0) {
        throttle -= 1;
        return response(429, faultThrottle, { "retry-after": "1" });
      }
      const [realm, ...segments] = url.pathname.slice("/v3/company/".length).split("/");
      if (realm !== FAKE_QBO_REALM) return response(403, { Fault: { Error: [{ code: "100" }] } });
      const query = formDecode(rawUrl.split("?")[1] ?? "");
      if (!query.minorversion) throw new Error("every call sends a minor version");
      const [first = "", second] = segments.map(decodeURIComponent);
      const requestId = query.requestid;
      if (requestId && replies.has(requestId)) {
        return replies.get(requestId) as HttpResponseLike;
      }
      let res: HttpResponseLike;
      if (method === "GET" && first === "companyinfo") res = response(200, companyInfo);
      else if (method === "GET" && first === "query")
        res = response(200, runQuery(query.query ?? ""));
      else if (method === "GET" && first === "cdc") res = cdc(query);
      else if (method === "GET" && first === "reports" && second === "AgedReceivableDetail") {
        res = agedReceivableDetail(query);
      } else if (method === "GET" && first === "reports" && second === "GeneralLedger") {
        res = generalLedger(query);
      } else if (method === "GET" && first === "download" && second) {
        res = files.has(second)
          ? response(200, `${FILES}/${second}?X-Amz-Signature=fake`, {
              "content-type": "text/plain",
            })
          : response(400, { Fault: { Error: [{ Message: "Object Not Found", code: "610" }] } });
      } else if (method === "GET" && ENTITY_PATHS[first] && second) {
        const entity = ENTITY_PATHS[first] as string;
        const row = table(entity).get(second);
        res = row
          ? response(200, { [entity]: clone(row), time: now().toISOString() })
          : response(400, { Fault: { Error: [{ Message: "Object Not Found", code: "610" }] } });
      } else if (method === "POST" && first === "upload") {
        res = upload(headers["content-type"] ?? "", init.body as Uint8Array);
      } else if (
        method === "POST" &&
        ENTITY_PATHS[first] &&
        !second &&
        query.operation === "delete"
      ) {
        res = deleteEntity(
          ENTITY_PATHS[first] as string,
          JSON.parse(init.body as string) as Entity,
        );
      } else if (method === "POST" && ENTITY_PATHS[first] && !second) {
        const body = JSON.parse(init.body as string) as Entity;
        res =
          (body.Id === undefined ? create(first, body) : null) ??
          update(ENTITY_PATHS[first] as string, body);
      } else {
        res = response(404, { Fault: { Error: [{ Message: `no route ${method} ${first}` }] } });
      }
      if (requestId && res.ok) replies.set(requestId, res);
      return res;
    } catch (error) {
      if (error instanceof FakeFault) {
        // Intuit names each request with an `intuit_tid` header, which support asks for.
        return response(
          error.status,
          {
            Fault: {
              Error: [{ Message: error.message, code: error.code }],
              type: "ValidationFault",
            },
          },
          { intuit_tid: `1-fake-${requests.length}` },
        );
      }
      throw error;
    }
  };

  if (opts.state) restore(opts.state);

  return {
    fetch: doFetch,
    requests,
    snapshot,
    /** Calls to the company API (not OAuth), optionally by method and path segment. */
    apiCalls(method?: string, segment?: string) {
      return requests.filter(
        (r) =>
          r.url.startsWith(QBO_API_BASE.sandbox) &&
          (method === undefined || r.method === method) &&
          (segment === undefined || r.url.includes(`/${segment}`)),
      );
    },
    get(entity: string, id: string): Entity | undefined {
      const r = table(entity).get(id);
      return r ? clone(r) : undefined;
    },
    /** Someone changes a record in QuickBooks (its SyncToken moves on). */
    put(entity: string, row: Entity, created = !table(entity).has(row.Id)) {
      touch(entity, clone(row), created);
    },
    /**
     * A customer pays an invoice in QuickBooks (v0.12 W1-F): a new Payment linked to it, and the
     * invoice's balance goes down by the amount (a new SyncToken), as QuickBooks does.
     */
    receivePayment(invoiceId: string, amount: string): string {
      const inv = table("Invoice").get(invoiceId);
      if (!inv) throw new Error(`no invoice ${invoiceId}`);
      const paymentId = String(600 + table("Payment").size);
      touch(
        "Payment",
        {
          Id: paymentId,
          SyncToken: "0",
          domain: "QBO",
          sparse: false,
          TxnDate: now().toISOString().slice(0, 10),
          CustomerRef: clone(inv.CustomerRef),
          CurrencyRef: clone(inv.CurrencyRef ?? { value: "USD" }),
          TotalAmt: Number(amount),
          UnappliedAmt: 0,
          Line: [{ Amount: Number(amount), LinkedTxn: [{ TxnId: invoiceId, TxnType: "Invoice" }] }],
        },
        true,
      );
      const next = clone(inv);
      next.Balance = Number(
        dec(String(inv.Balance ?? 0))
          .minus(dec(amount))
          .toString(),
      );
      next.SyncToken = String(Number(inv.SyncToken ?? "0") + 1);
      touch("Invoice", next);
      return paymentId;
    },
    remove(entity: string, id: string) {
      table(entity).delete(id);
      deleted.push({ entity, id, at: stamp() });
    },
    /** Someone attaches a file to a record in QuickBooks; answers the attachable's id. */
    attachFile(
      entity: string,
      id: string,
      file: { fileName: string; bytes: Uint8Array; contentType: string },
    ) {
      const attachableId = `50000000000${String(nextId++).padStart(5, "0")}`;
      touch(
        "Attachable",
        {
          Id: attachableId,
          SyncToken: "0",
          domain: "QBO",
          sparse: false,
          FileName: file.fileName,
          ContentType: file.contentType,
          Size: file.bytes.length,
          AttachableRef: [{ EntityRef: { type: entity, value: id }, IncludeOnSend: false }],
        },
        true,
      );
      files.set(attachableId, file.bytes);
      return attachableId;
    },
    /** The file's download fails `times` more times (500). */
    failFile(attachableId: string, times = Number.POSITIVE_INFINITY) {
      failing.set(attachableId, times);
    },
    fileOf(attachableId: string): Uint8Array | undefined {
      return files.get(attachableId);
    },
    /** The access tokens stop working (they expired); a refresh brings a new one. */
    expireAccessTokens() {
      validAccess = new Set();
    },
    /**
     * Until cleared (null), every refresh is answered with this error and changes nothing: an
     * outage at Intuit's token endpoint, or our app's keys refused.
     */
    failRefreshes(answer: { status: number; body: unknown } | null) {
      refreshOutage = answer;
    },
    /** The next `n` company API calls answer 429. */
    throttleNext(n: number) {
      throttle = n;
    },
    revoked,
    get refreshToken() {
      return refreshToken;
    },
  };
}

class FakeFault extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export type FakeQbo = ReturnType<typeof fakeQbo>;
