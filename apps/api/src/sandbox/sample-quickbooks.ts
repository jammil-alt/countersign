// The sample company in the Sandbox's QuickBooks (owner, 2026-11-29; packages/core
// `opsSandboxSampleQuickBooks`). The Sandbox's QuickBooks is an Intuit sandbox company that holds
// Intuit's own sample business, while Mezonas' records hold Ridgeline Builders (./sample-company.ts),
// so a run reading both would mix two businesses. This puts Ridgeline into that company: its
// accounts (bank, card, income, cost and expense), vendors, customers with a job each, a product
// for each master item and two services, its bills and card purchases, invoices to its
// customers, three of them more than 30 days overdue, and two payments from them (half of one
// overdue invoice, and a check for another left unapplied on the customer's account).
//
// A preview reads the company and says, record by record, what it would make and what is already
// there (by name, a bill's or invoice's number, a purchase's or payment's mark). Apply makes what
// the preview named, in order (accounts, then vendors and customers, jobs, items, bills and
// purchases, invoices, payments), each one external action through its QuickBooks write tool,
// signed by the operator (signed-writes.ts): their confirmation of the preview, which Apply sends
// back as its token, is the approval (invariant 8). The connection's matrix still applies: a write it has off is
// refused. A second run finds everything there and makes nothing. Mezonas' sample vendors,
// organizations and bills are then tied to their QuickBooks ids, so a sync matches them.
//
// In the Sandbox only (403 `not_sandbox`), and only when its QuickBooks connection is to an Intuit
// sandbox company on this deployment's sandbox API (409 `not_intuit_sandbox`).

import { toConnectionRef } from "@countersign/agents";
import {
  BANKING_TOOLS,
  connectionLevel,
  credentialKeysFromEnv,
  invoiceMark,
  LEDGER_WRITE_TOOLS,
  noopLogger,
  normalizeQboName,
  paymentMark,
  QBO_CONNECTOR_ID,
  QBO_TOOLS,
  type QboClient,
  qboLiteral,
  referenceMark,
} from "@countersign/connectors";
import {
  addDays,
  dec,
  qboTransactionExternalId,
  type SampleQboKind,
  type SampleQboResult,
  type SampleQboRow,
} from "@countersign/core";
import {
  connection,
  organization,
  organizationChange,
  type Tx,
  tenant,
  transaction,
  vendor,
} from "@countersign/db";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { HttpError, type Services } from "../http";
import { qboConnectorOf } from "../qbo/sync";
import { isSandbox } from "../routes/ops-clients";
import { credentialsFor } from "../runs/execute";
import { type SignedWrite, signedWriteFor } from "../signed-writes";
import {
  ACCOUNTS,
  type AccountSpec,
  CUSTOMERS,
  ITEMS,
  sampleRecordId,
  TRANSACTIONS,
  type TxnSpec,
  VENDOR_ITEMS,
  VENDORS,
} from "./sample-company";

// ── What goes into QuickBooks beyond the Mezonas sample ─────────────────────────────────────────

/** Account kinds made in QuickBooks; the rest (A/R, A/P, sales tax, equity) are QuickBooks' own. */
// DECISION: QuickBooks keeps its own receivable, payable, sales tax and equity accounts, and a
// second of each would only confuse its own forms; the sample's bills and invoices use those.
const MADE_KINDS = new Set(["bank", "card", "fixed_asset", "income", "cost_of_goods", "expense"]);

/** The master items as QuickBooks products: a plain name (no inch marks) and their cost account. */
const ITEM_NAMES: Record<keyof typeof ITEMS, { name: string; expense: string }> = {
  bb34: { name: "Baltic birch 3/4 BB/BB 5x5", expense: "9212" },
  bb12: { name: "Baltic birch 1/2 BB/BB 5x5", expense: "9212" },
  mdf34: { name: "MDF 3/4 4x8", expense: "9212" },
  maple34: { name: "Maple plywood 3/4 4x8 prefinished", expense: "9212" },
  mel34: { name: "White melamine 3/4 4x8", expense: "9212" },
  oak44: { name: "Red oak 4/4 FAS rough", expense: "9212" },
  maple84: { name: "Hard maple 8/4 FAS rough", expense: "9212" },
  poplar44: { name: "Poplar 4/4 FAS S2S", expense: "9212" },
  casing: { name: "WM366 primed MDF casing 16 ft", expense: "9214" },
  base: { name: "WM623 primed MDF base 16 ft", expense: "9214" },
  edge: { name: "White PVC edgebanding 15/16 x .5mm", expense: "9212" },
  hinge: { name: "Blum clip top hinge 71B3550", expense: "9213" },
  tandem: { name: "Blum Tandem 21 in slide 563H5330B", expense: "9213" },
  accuride: { name: "Accuride 3832 22 in slide", expense: "9213" },
  glue: { name: "Titebond III wood glue 1 gal", expense: "9212" },
};

/** What Ridgeline sells: its work, and changes to it, each booked to its income account. */
const SERVICES = [
  { key: "construction", name: "Construction", income: "9210", about: "Construction work" },
  { key: "change", name: "Change order", income: "9211", about: "Work added by a change order" },
] as const;
type ServiceKey = (typeof SERVICES)[number]["key"];

interface InvoiceSpec {
  docNumber: string;
  customer: string;
  daysAgo: number;
  termsDays: number;
  lines: { service: ServiceKey; text: string; qty: string; rate: string }[];
}

/** Invoices to the customers' jobs: RB-1001, 1002 and 1003 are more than 30 days overdue. */
const INVOICES: InvoiceSpec[] = [
  {
    docNumber: "RB-1001",
    customer: "hollis",
    daysAgo: 75,
    termsDays: 30,
    lines: [
      {
        service: "construction",
        text: "Kitchen remodel, 418 Birch Lane: deposit, 30%",
        qty: "1",
        rate: "8400.00",
      },
    ],
  },
  {
    docNumber: "RB-1002",
    customer: "maplecourt",
    daysAgo: 64,
    termsDays: 30,
    lines: [
      {
        service: "construction",
        text: "Kitchens and trim, units 1 to 4",
        qty: "4",
        rate: "6250.00",
      },
    ],
  },
  {
    docNumber: "RB-1003",
    customer: "lakeview",
    daysAgo: 50,
    termsDays: 15,
    lines: [
      {
        service: "construction",
        text: "Front office cabinets: progress billing",
        qty: "1",
        rate: "4800.00",
      },
      {
        service: "change",
        text: "Change order 1: two more file drawers",
        qty: "1",
        rate: "650.00",
      },
    ],
  },
  {
    docNumber: "RB-1004",
    customer: "hollis",
    daysAgo: 33,
    termsDays: 30,
    lines: [
      {
        service: "construction",
        text: "Kitchen remodel: cabinets installed",
        qty: "1",
        rate: "11200.00",
      },
    ],
  },
  {
    docNumber: "RB-1005",
    customer: "maplecourt",
    daysAgo: 20,
    termsDays: 30,
    lines: [
      {
        service: "construction",
        text: "Kitchens and trim, units 5 to 8",
        qty: "4",
        rate: "6250.00",
      },
    ],
  },
  {
    docNumber: "RB-1006",
    customer: "lakeview",
    daysAgo: 8,
    termsDays: 15,
    lines: [{ service: "construction", text: "Reception desk", qty: "1", rate: "3900.00" }],
  },
];

interface PaymentSpec {
  /** The invoice it goes with: paid on it, or (unapplied) the one the customer says it pays. */
  invoice: string;
  daysAgo: number;
  /** What was received; the invoice's whole amount when none is given. */
  amount?: string;
  method: string;
  referenceNumber: string;
  /** False: left on the customer's account as a credit, the invoice still open. */
  applied: boolean;
}

/**
 * Payments from the customers, made after the invoices: half of RB-1003, so it stays open and
 * overdue with a smaller balance; and check 4521 for all of RB-1002, received a week ago and not
 * applied, so RB-1002 stays open and overdue while the money sits on the customer's account (a
 * collections agent's "we paid last week, check 4521").
 */
const PAYMENTS: PaymentSpec[] = [
  {
    invoice: "RB-1003",
    daysAgo: 21,
    amount: "2725.00",
    method: "Check",
    referenceNumber: "2207",
    applied: true,
  },
  { invoice: "RB-1002", daysAgo: 7, method: "Check", referenceNumber: "4521", applied: false },
];

/** A purchase's reference, marked in its private note (banking.ts `referenceMark`). */
const purchaseReference = (t: TxnSpec) => `ridgeline-${t.id}`;
const invoiceReference = (i: InvoiceSpec) => `ridgeline-${i.docNumber}`;
const paymentReference = (p: PaymentSpec) => `ridgeline-payment-${p.referenceNumber}`;

/** How far back bills, purchases, invoices and payments are read for the sample's numbers, marks. */
// DECISION: three years, read in one paged query per kind rather than one per number, so a
// preview costs a handful of the company's 500 calls a minute (Apply's writes need most of them).
// The sample's records are at most 75 days old when made, so a run within three years finds them.
const BACK_DAYS = 3 * 365;

// ── The connection ──────────────────────────────────────────────────────────────────────────────

type InTx = <T>(work: (scoped: { tx: Tx }) => Promise<T>) => Promise<T>;
type ConnectionRow = typeof connection.$inferSelect;

/**
 * The Sandbox's connection to an Intuit sandbox company: 403 for any other client, 409 when it has
 * no QuickBooks connected or the one it has is a real company (or this deployment calls Intuit's
 * production API).
 */
export async function sandboxQuickBooks(
  services: Services,
  inTx: InTx,
  tenantId: string,
): Promise<ConnectionRow> {
  const row = await inTx(async ({ tx }) => {
    const [t] = await tx.select().from(tenant).where(eq(tenant.id, tenantId));
    if (!t || !isSandbox(t.settings)) {
      throw new HttpError(
        403,
        "not_sandbox",
        "the sample company goes into QuickBooks in the Mezonas Lab client only",
      );
    }
    const rows = await tx
      .select()
      .from(connection)
      .where(
        and(
          eq(connection.tenantId, tenantId),
          eq(connection.connector, QBO_CONNECTOR_ID),
          eq(connection.status, "connected"),
        ),
      )
      .orderBy(desc(connection.createdAt));
    // The sample's own "Sample books" row is disconnected until a sign-in takes it over.
    return rows[0];
  });
  if (!row) {
    throw new HttpError(
      409,
      "no_quickbooks",
      "Mezonas Lab has no QuickBooks connected: connect an Intuit sandbox company first",
    );
  }
  const connector = qboConnectorOf(services.platform);
  const environment = (row.config as { environment?: unknown }).environment;
  if (connector?.environment !== "sandbox" || environment !== "sandbox") {
    throw new HttpError(
      409,
      "not_intuit_sandbox",
      "Mezonas Lab's QuickBooks isn't an Intuit sandbox company: the sample company goes into a sandbox company only",
    );
  }
  return row;
}

async function qboClientFor(services: Services, row: ConnectionRow): Promise<QboClient> {
  const connector = qboConnectorOf(services.platform);
  if (!connector) throw new HttpError(409, "no_quickbooks", "QuickBooks isn't available here");
  const ref = toConnectionRef(row);
  return connector.client({
    tenantId: row.tenantId,
    connection: ref,
    credentials: credentialsFor(services.db, credentialKeysFromEnv(services.env))(ref),
    logger: noopLogger,
    now: () => new Date(),
  });
}

// ── What the company has ────────────────────────────────────────────────────────────────────────

type Raw = Record<string, unknown>;

interface Company {
  accounts: Raw[];
  vendors: Raw[];
  customers: Raw[];
  items: Raw[];
  bills: Map<string, Raw[]>;
  invoices: Map<string, Raw[]>;
  purchases: Raw[];
  payments: Raw[];
}

async function every(client: QboClient, entity: string, where: string): Promise<Raw[]> {
  const out: Raw[] = [];
  for (let p = 0; p < 20; p++) {
    const { rows } = await client.query(
      `select * from ${entity} where ${where} orderby Id startposition ${p * 1000 + 1} maxresults 1000`,
      entity,
    );
    out.push(...(rows as Raw[]));
    if (rows.length < 1000) return out;
  }
  return out;
}

/** The rows with each of these numbers, compared on letters and digits (bill.create's rule). */
function byNumber(rows: Raw[], numbers: string[]): Map<string, Raw[]> {
  const key = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
  return new Map(numbers.map((n) => [n, rows.filter((r) => key(str(r.DocNumber)) === key(n))]));
}

async function readCompany(client: QboClient, today: string): Promise<Company> {
  const all = "Active in (true, false)";
  // UNCHECKED (NOTES.md): `TxnDate >=` on Invoice, as on Bill and Purchase.
  const since = `TxnDate >= ${qboLiteral(addDays(today, -BACK_DAYS))}`;
  return {
    accounts: await every(client, "Account", all),
    vendors: await every(client, "Vendor", all),
    customers: await every(client, "Customer", all),
    items: await every(client, "Item", all),
    bills: byNumber(
      await every(client, "Bill", since),
      TRANSACTIONS.filter((t) => t.kind === "bill").map((t) => t.docNumber),
    ),
    invoices: byNumber(
      await every(client, "Invoice", since),
      INVOICES.map((i) => i.docNumber),
    ),
    purchases: await every(client, "Purchase", since),
    // UNCHECKED (NOTES.md): `TxnDate >=` on Payment too.
    payments: await every(client, "Payment", since),
  };
}

const str = (v: unknown) =>
  typeof v === "string" ? v : v === undefined || v === null ? "" : String(v);
const refOf = (v: unknown) => str((v as { value?: unknown } | undefined)?.value);
const findName = (rows: Raw[], field: string, name: string, parent?: string | null) =>
  rows.find(
    (r) =>
      normalizeQboName(str(r[field])) === normalizeQboName(name) &&
      (parent === undefined || (refOf(r.ParentRef) || null) === parent),
  );

// ── The plan ────────────────────────────────────────────────────────────────────────────────────

/** Ids in QuickBooks by the sample's key, filled as records are found or made. */
type Ids = Map<string, string>;

interface Planned {
  row: SampleQboRow;
  tool: string | null;
  /** The keys whose QuickBooks ids the input needs. */
  needs: string[];
  input: ((ids: Ids) => Record<string, unknown>) | null;
}

/** The dates of Mezonas' own sample bills and purchases, so QuickBooks tells the same story. */
interface SampleTxn {
  txnDate: string;
  dueDate: string | null;
}

function row(
  kind: SampleQboKind,
  key: string,
  name: string,
  status: SampleQboRow["status"],
  qboId: string | null = null,
  note: string | null = null,
): SampleQboRow {
  return { kind, key, name, status, qboId, note, outcome: null, error: null };
}

function txnLines(t: TxnSpec) {
  return t.lines.map((line) => {
    if ("sku" in line) {
      const spec = VENDOR_ITEMS.find((v) => v.vendor === t.vendor && v.sku === line.sku);
      if (!spec) throw new Error(`sample company: vendor item ${line.sku} missing`);
      return {
        account: line.account,
        description: `${spec.sku} ${spec.name}`,
        amount: dec(spec.price).times(line.qty).toDecimalPlaces(2).toFixed(2),
      };
    }
    return { account: line.account, description: line.text, amount: dec(line.amount).toFixed(2) };
  });
}

const total = (amounts: string[]) => amounts.reduce((s, a) => s.plus(dec(a)), dec("0")).toFixed(2);

function need(ids: Ids, key: string): string {
  const id = ids.get(key);
  if (!id) throw new Error(`missing ${key}`);
  return id;
}

export function planSampleQuickBooks(
  company: Company,
  sample: { txns: Map<string, SampleTxn>; today: string },
): { planned: Planned[]; ids: Ids } {
  const ids: Ids = new Map();
  const planned: Planned[] = [];
  const { today } = sample;
  const add = (p: Planned) => {
    if (p.row.qboId) ids.set(p.row.key, p.row.qboId);
    planned.push(p);
  };
  /** Found: there, with its id (an inactive one says so); else to make. */
  const there = (kind: SampleQboKind, key: string, name: string, found: Raw | undefined) =>
    found
      ? row(
          kind,
          key,
          name,
          "there",
          str(found.Id),
          found.Active === false ? "Inactive in QuickBooks" : null,
        )
      : row(kind, key, name, "create");

  // Accounts: the sample's chart, but QuickBooks' own receivable, payable, tax and equity.
  for (const a of ACCOUNTS) {
    const key = `account:${a.id}`;
    const name = `${a.number} ${a.name}`;
    if (!MADE_KINDS.has(a.kind)) {
      add({
        row: row("account", key, name, "skip", null, `QuickBooks keeps its own ${a.type} account`),
        tool: null,
        needs: [],
        input: null,
      });
      continue;
    }
    const found = company.accounts.find(
      (r) => normalizeQboName(str(r.FullyQualifiedName ?? r.Name)) === normalizeQboName(a.name),
    );
    add({
      row: there("account", key, name, found),
      tool: found ? null : LEDGER_WRITE_TOOLS.accountCreate,
      needs: [],
      input: found ? null : () => accountInput(a),
    });
  }

  for (const v of VENDORS) {
    const found = findName(company.vendors, "DisplayName", v.name);
    add({
      row: there("vendor", `vendor:${v.key}`, v.name, found),
      tool: found ? null : QBO_TOOLS.vendorCreate,
      needs: [],
      input: found
        ? null
        : () => ({
            displayName: v.name,
            companyName: v.name,
            email: `ar@${v.domain}`,
            phone: v.phone,
          }),
    });
  }

  for (const c of CUSTOMERS) {
    const found = findName(company.customers, "DisplayName", c.name);
    add({
      row: there("customer", `customer:${c.key}`, c.name, found),
      tool: found ? null : QBO_TOOLS.customerCreate,
      needs: [],
      input: found
        ? null
        : () => ({
            displayName: c.name,
            // A household is billed by name; a business by its company name too.
            ...(c.key === "hollis" ? {} : { companyName: c.name }),
            email: c.person.email,
            phone: c.person.phone,
          }),
    });
  }
  // Each customer's project as a job under it (QuickBooks' sub-customer).
  for (const c of CUSTOMERS) {
    const found = findName(company.customers, "DisplayName", c.project);
    const parent = `customer:${c.key}`;
    add({
      row: there("job", `job:${c.key}`, c.project, found),
      tool: found ? null : QBO_TOOLS.customerCreate,
      needs: [parent],
      input: found
        ? null
        : (got) => ({
            displayName: c.project,
            email: c.person.email,
            phone: c.person.phone,
            parentId: need(got, parent),
          }),
    });
  }

  // A product for each master item, priced at what its first vendor last charged; two services.
  for (const [key, description] of Object.entries(ITEMS)) {
    const spec = ITEM_NAMES[key as keyof typeof ITEMS];
    const vi = VENDOR_ITEMS.find((v) => v.item === key);
    if (!spec || !vi) throw new Error(`sample company: item ${key} has no QuickBooks name`);
    const found = findName(company.items, "Name", spec.name);
    const needs = ["account:9210", `account:${spec.expense}`];
    add({
      row: there("item", `item:${key}`, spec.name, found),
      tool: found ? null : QBO_TOOLS.itemCreate,
      needs,
      input: found
        ? null
        : (got) => ({
            name: spec.name,
            type: "NonInventory",
            sku: `RB-${key.toUpperCase()}`,
            description,
            incomeAccountId: need(got, "account:9210"),
            purchaseDescription: `${vi.name}, per ${vi.uom}`,
            purchaseCost: dec(vi.price).toFixed(2),
            expenseAccountId: need(got, `account:${spec.expense}`),
          }),
    });
  }
  for (const s of SERVICES) {
    const found = findName(company.items, "Name", s.name);
    add({
      row: there("item", `item:service:${s.key}`, s.name, found),
      tool: found ? null : QBO_TOOLS.itemCreate,
      needs: [`account:${s.income}`],
      input: found
        ? null
        : (got) => ({
            name: s.name,
            type: "Service",
            description: s.about,
            incomeAccountId: need(got, `account:${s.income}`),
          }),
    });
  }

  // Bills by their number from the vendor; card purchases by the mark in their note.
  for (const t of TRANSACTIONS) {
    const vendorKey = `vendor:${t.vendor}`;
    const lines = txnLines(t);
    const amount = total(lines.map((l) => l.amount));
    const dates = sample.txns.get(t.id) ?? {
      txnDate: addDays(today, -t.daysAgo),
      dueDate: t.kind === "bill" ? addDays(today, 30 - t.daysAgo) : null,
    };
    const needs = [vendorKey, ...new Set(lines.map((l) => `account:${l.account}`))];
    const accountLines = (got: Ids) =>
      lines.map((l) => ({
        accountId: need(got, `account:${l.account}`),
        description: l.description,
        amount: l.amount,
      }));
    if (t.kind === "bill") {
      const vendorId = ids.get(vendorKey);
      const sameNumber = company.bills.get(t.docNumber) ?? [];
      const found = sameNumber.find(
        (b) => vendorId !== undefined && refOf(b.VendorRef) === vendorId,
      );
      add({
        row: there("bill", `bill:${t.id}`, `Bill ${t.docNumber} for ${amount}`, found),
        tool: found ? null : QBO_TOOLS.billCreate,
        needs,
        input: found
          ? null
          : (got) => ({
              vendorId: need(got, vendorKey),
              docNumber: t.docNumber,
              txnDate: dates.txnDate,
              ...(dates.dueDate ? { dueDate: dates.dueDate } : {}),
              currency: "USD",
              expectedTotal: amount,
              privateNote: t.memo,
              lines: accountLines(got),
            }),
      });
      continue;
    }
    const card = `account:${t.paidFrom}`;
    const mark = referenceMark(purchaseReference(t));
    const found = company.purchases.find((p) => str(p.PrivateNote).includes(mark));
    add({
      row: there(
        "purchase",
        `purchase:${t.id}`,
        `Card purchase ${t.docNumber} for ${amount}`,
        found,
      ),
      tool: found ? null : BANKING_TOOLS.purchaseCreate,
      needs: [...needs, card],
      input: found
        ? null
        : (got) => ({
            accountId: need(got, card),
            paymentType: "CreditCard",
            vendorId: need(got, vendorKey),
            txnDate: dates.txnDate,
            currency: "USD",
            expectedTotal: amount,
            privateNote: t.memo,
            reference: purchaseReference(t),
            lines: accountLines(got),
          }),
    });
  }

  // Invoices to the customers' jobs, by their number.
  for (const inv of INVOICES) {
    const job = `job:${inv.customer}`;
    const lines = inv.lines.map((l) => ({
      ...l,
      amount: dec(l.qty).times(l.rate).toDecimalPlaces(2).toFixed(2),
    }));
    const amount = total(lines.map((l) => l.amount));
    const txnDate = addDays(today, -inv.daysAgo);
    const found = (company.invoices.get(inv.docNumber) ?? [])[0];
    const mine = found ? str(found.PrivateNote).includes(invoiceMark(invoiceReference(inv))) : true;
    const needs = [job, ...new Set(lines.map((l) => `item:service:${l.service}`))];
    const name = `Invoice ${inv.docNumber} for ${amount}`;
    add({
      // DECISION: an invoice with the number but without the sample's mark is someone else's: left
      // as it is and never taken for the sample's.
      row: mine
        ? there("invoice", `invoice:${inv.docNumber}`, name, found)
        : row(
            "invoice",
            `invoice:${inv.docNumber}`,
            name,
            "skip",
            null,
            "Another invoice in QuickBooks has this number",
          ),
      tool: found ? null : QBO_TOOLS.invoiceCreate,
      needs,
      input: found
        ? null
        : (got) => ({
            customerId: need(got, job),
            docNumber: inv.docNumber,
            txnDate,
            dueDate: addDays(txnDate, inv.termsDays),
            currency: "USD",
            expectedTotal: amount,
            customerMemo: "Thank you for choosing Ridgeline Builders.",
            privateNote: "Sample company",
            reference: invoiceReference(inv),
            lines: lines.map((l) => ({
              itemId: need(got, `item:service:${l.service}`),
              description: l.text,
              qty: l.qty,
              unitPrice: l.rate,
              amount: l.amount,
            })),
          }),
    });
  }

  // Payments, after the invoices: found by the mark in their note.
  for (const pay of PAYMENTS) {
    const inv = INVOICES.find((i) => i.docNumber === pay.invoice);
    if (!inv) throw new Error(`sample company: payment for ${pay.invoice} has no invoice`);
    const invoiceKey = `invoice:${inv.docNumber}`;
    // DECISION: a payment is from the customer the invoice is to, the job: QuickBooks applies a
    // payment only to its own customer's invoices, and the job's credit sits beside its invoice.
    const job = `job:${inv.customer}`;
    const amount =
      pay.amount ??
      total(inv.lines.map((l) => dec(l.qty).times(l.rate).toDecimalPlaces(2).toFixed(2)));
    const key = `payment:${inv.docNumber}`;
    const name = pay.applied
      ? `Payment of ${amount} on ${inv.docNumber}, check ${pay.referenceNumber}`
      : `Check ${pay.referenceNumber} for ${amount}, not applied (${inv.docNumber} stays open)`;
    const invoiceRow = planned.find((p) => p.row.key === invoiceKey)?.row;
    if (invoiceRow?.status === "skip") {
      add({
        row: row(
          "payment",
          key,
          name,
          "skip",
          null,
          `${inv.docNumber} in QuickBooks isn't the sample's`,
        ),
        tool: null,
        needs: [],
        input: null,
      });
      continue;
    }
    const mark = paymentMark(paymentReference(pay));
    const found = company.payments.find((p) => str(p.PrivateNote).includes(mark));
    add({
      row: there("payment", key, name, found),
      tool: found ? null : QBO_TOOLS.paymentCreate,
      needs: [job, invoiceKey],
      input: found
        ? null
        : (got) => ({
            customerId: need(got, job),
            txnDate: addDays(today, -pay.daysAgo),
            currency: "USD",
            totalAmount: amount,
            paymentMethod: pay.method,
            referenceNumber: pay.referenceNumber,
            privateNote: pay.applied
              ? "Sample company"
              : `Sample company: the customer's payment for ${inv.docNumber}, not applied`,
            reference: paymentReference(pay),
            lines: pay.applied ? [{ invoiceId: need(got, invoiceKey), amount }] : [],
          }),
    });
  }
  return { planned, ids };
}

function accountInput(a: AccountSpec): Record<string, unknown> {
  return { name: a.name, accountType: a.type, accountSubType: a.subType, number: a.number };
}

/** What Apply confirms: the rows and what was found for each. */
async function tokenOf(planned: Planned[]): Promise<string> {
  const text = JSON.stringify(planned.map((p) => [p.row.key, p.row.status, p.row.qboId]));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}

const WORDS: Record<string, string> = {
  [LEDGER_WRITE_TOOLS.accountCreate]: "creating accounts",
  [QBO_TOOLS.vendorCreate]: "creating vendors",
  [QBO_TOOLS.customerCreate]: "creating customers",
  [QBO_TOOLS.itemCreate]: "creating products and services",
  [QBO_TOOLS.billCreate]: "creating bills",
  [BANKING_TOOLS.purchaseCreate]: "creating purchases",
  [QBO_TOOLS.invoiceCreate]: "creating invoices",
  [QBO_TOOLS.paymentCreate]: "creating payments",
};

/** The tools the connection's matrix has off, with the words for each. */
function blockedTools(
  services: Services,
  row: ConnectionRow,
  planned: Planned[],
): Map<string, string> {
  const connector = qboConnectorOf(services.platform);
  const out = new Map<string, string>();
  if (!connector) return out;
  for (const tool of new Set(planned.flatMap((p) => (p.tool ? [p.tool] : [])))) {
    const spec = connector.manifest.tools.find((t) => t.id === tool);
    if (!spec || connectionLevel(connector.manifest, spec, row.permissions) === "off") {
      out.set(
        tool,
        `Mezonas Lab's QuickBooks connection has ${WORDS[tool] ?? tool} off; allow it on the connection's access first`,
      );
    }
  }
  return out;
}

// ── Preview and Apply ───────────────────────────────────────────────────────────────────────────

export interface SampleQboRequest {
  tenantId: string;
  userId: string;
  apply: boolean;
  confirm?: string | undefined;
  requestId?: string | undefined;
  now?: Date;
}

async function sampleTxns(inTx: InTx, tenantId: string): Promise<Map<string, SampleTxn>> {
  const byId = new Map<string, string>();
  for (const t of TRANSACTIONS)
    byId.set(await sampleRecordId(tenantId, `transaction:${t.id}`), t.id);
  const rows = await inTx(({ tx }) =>
    tx
      .select({ id: transaction.id, txnDate: transaction.txnDate, ext: transaction.ext })
      .from(transaction)
      .where(and(eq(transaction.tenantId, tenantId), inArray(transaction.id, [...byId.keys()]))),
  );
  const out = new Map<string, SampleTxn>();
  for (const r of rows) {
    const key = byId.get(r.id);
    if (!key || !r.txnDate) continue;
    const due = (r.ext as { qbo?: { dueDate?: unknown } }).qbo?.dueDate;
    out.set(key, { txnDate: r.txnDate, dueDate: typeof due === "string" ? due : null });
  }
  return out;
}

export async function sampleQuickBooks(
  services: Services,
  inTx: InTx,
  req: SampleQboRequest,
  signed: SignedWrite = signedWriteFor(services, { tenantId: req.tenantId, userId: req.userId }),
): Promise<SampleQboResult> {
  const conn = await sandboxQuickBooks(services, inTx, req.tenantId);
  const client = await qboClientFor(services, conn);
  const today = (req.now ?? new Date()).toISOString().slice(0, 10);
  const company = await readCompany(client, today);
  const { planned, ids } = planSampleQuickBooks(company, {
    txns: await sampleTxns(inTx, req.tenantId),
    today,
  });
  const token = await tokenOf(planned);
  const blocked = blockedTools(services, conn, planned);
  for (const p of planned) {
    const why = p.tool ? blocked.get(p.tool) : undefined;
    if (p.row.status === "create" && why) p.row.note = why;
  }
  const notes = [
    ...new Set([
      ...blocked.values(),
      "RB-1002 stays open and overdue while check 4521 for all of it sits unapplied on the customer's account: the customer says they paid last week",
      "QuickBooks keeps its own receivable, payable, sales tax and equity accounts; the sample uses those",
    ]),
  ];
  const result = (applied: boolean, linked = { vendors: 0, organizations: 0, transactions: 0 }) => {
    const rows = planned.map((p) => p.row);
    const count = (f: (r: SampleQboRow) => boolean) => rows.filter(f).length;
    return {
      connection: {
        id: conn.id,
        accountName: str((conn.config as { accountName?: unknown }).accountName) || null,
      },
      applied,
      token,
      rows,
      counts: {
        create: count((r) => r.status === "create"),
        there: count((r) => r.status === "there"),
        skip: count((r) => r.status === "skip"),
        created: count((r) => r.outcome === "created"),
        failed: count((r) => r.outcome === "failed"),
      },
      linked,
      notes,
    };
  };
  if (!req.apply) return result(false);
  if (req.confirm !== token) {
    throw new HttpError(
      409,
      "preview_changed",
      "QuickBooks changed since the preview: look at the preview again before applying it",
    );
  }

  // In order: each write sees the ids of what came before it.
  for (const p of planned) {
    const r = p.row;
    if (r.status === "there") {
      r.outcome = "there";
      continue;
    }
    if (r.status === "skip" || !p.tool || !p.input) {
      r.outcome = "skipped";
      continue;
    }
    const why = blocked.get(p.tool);
    const missing = p.needs.filter((k) => !ids.has(k));
    if (why || missing.length > 0) {
      r.outcome = "failed";
      r.error =
        why ??
        `Needs ${missing.map((k) => planned.find((x) => x.row.key === k)?.row.name ?? k).join(", ")} in QuickBooks first`;
      continue;
    }
    const outcome = await signed({
      connectionId: conn.id,
      tool: p.tool,
      input: p.input(ids),
      idempotencyKey: `sample-qbo:${req.requestId}:${r.key}`,
      title: `Sample company: ${r.name}`,
    });
    if (outcome.status === "failed") {
      r.outcome = "failed";
      r.error = outcome.error;
      continue;
    }
    const out = (outcome.output ?? {}) as { id?: unknown; alreadyDone?: unknown };
    if (typeof out.id === "string") {
      r.qboId = out.id;
      ids.set(r.key, out.id);
    }
    r.outcome = out.alreadyDone === true ? "there" : "created";
  }
  const linked = await inTx(({ tx }) => linkSample(tx, req.tenantId, req.userId, planned));
  return result(true, linked);
}

// ── Mezonas' sample records, tied to QuickBooks ─────────────────────────────────────────────────

/**
 * Ties the sample's vendors, organizations and bills and purchases to their QuickBooks ids, so a
 * sync of the connection matches them instead of adding them again. A record the operator already
 * tied elsewhere, or a transaction a sync already brought in under that id, is left as it is.
 */
// DECISION: the sample's ledger accounts keep their made-up ids (9201 on) and their notes: the
// connection's sync brings QuickBooks' own accounts beside them, with QuickBooks' ids.
async function linkSample(
  tx: Tx,
  tenantId: string,
  userId: string,
  planned: Planned[],
): Promise<SampleQboResult["linked"]> {
  const idOf = (key: string) => planned.find((p) => p.row.key === key)?.row.qboId ?? null;
  const linked = { vendors: 0, organizations: 0, transactions: 0 };
  for (const v of VENDORS) {
    const qbo = idOf(`vendor:${v.key}`);
    if (!qbo) continue;
    const id = await sampleRecordId(tenantId, `vendor:${v.key}`);
    const [r] = await tx
      .select({ refs: vendor.externalRefs })
      .from(vendor)
      .where(and(eq(vendor.tenantId, tenantId), eq(vendor.id, id)));
    if (r && r.refs.qbo !== qbo) {
      await tx
        .update(vendor)
        .set({ externalRefs: { ...r.refs, qbo } })
        .where(and(eq(vendor.tenantId, tenantId), eq(vendor.id, id)));
      linked.vendors += 1;
    }
  }
  const orgs = [
    ...VENDORS.map((v) => ({ key: v.key, qbo: idOf(`vendor:${v.key}`) })),
    ...CUSTOMERS.map((c) => ({ key: c.key, qbo: idOf(`customer:${c.key}`) })),
  ];
  for (const o of orgs) {
    if (!o.qbo) continue;
    const id = await sampleRecordId(tenantId, `organization:${o.key}`);
    const [r] = await tx
      .select({ refs: organization.externalRefs })
      .from(organization)
      .where(and(eq(organization.tenantId, tenantId), eq(organization.id, id)));
    if (!r || r.refs.qbo === o.qbo) continue;
    await tx
      .update(organization)
      .set({ externalRefs: { ...r.refs, qbo: o.qbo } })
      .where(and(eq(organization.tenantId, tenantId), eq(organization.id, id)));
    await tx.insert(organizationChange).values({
      tenantId,
      organizationId: id,
      actorId: userId,
      change: { kind: "edited", fields: ["externalRefs"], qbo: o.qbo, sample: true },
    });
    linked.organizations += 1;
  }
  for (const t of TRANSACTIONS) {
    const qbo = idOf(`${t.kind}:${t.id}`);
    if (!qbo) continue;
    const entity = t.kind === "bill" ? "Bill" : "Purchase";
    const externalId = qboTransactionExternalId(entity, qbo);
    const id = await sampleRecordId(tenantId, `transaction:${t.id}`);
    const [r] = await tx
      .select({ externalId: transaction.externalId, ext: transaction.ext })
      .from(transaction)
      .where(and(eq(transaction.tenantId, tenantId), eq(transaction.id, id)));
    if (!r || r.externalId === externalId) continue;
    const [taken] = await tx
      .select({ id: transaction.id })
      .from(transaction)
      .where(
        and(
          eq(transaction.tenantId, tenantId),
          eq(transaction.connector, QBO_CONNECTOR_ID),
          eq(transaction.externalId, externalId),
          ne(transaction.id, id),
        ),
      );
    if (taken) continue;
    const ext = r.ext as Record<string, unknown> & { qbo?: Record<string, unknown> };
    await tx
      .update(transaction)
      .set({
        externalId,
        ext: { ...ext, qbo: { ...(ext.qbo ?? {}), entity, id: qbo, syncToken: null } },
      })
      .where(and(eq(transaction.tenantId, tenantId), eq(transaction.id, id)));
    linked.transactions += 1;
  }
  return linked;
}
