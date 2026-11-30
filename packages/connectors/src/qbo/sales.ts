// The sales side of QuickBooks (owner, 2026-11-29, docs/plan.md §1 "Sample company in QuickBooks"):
// a new customer (or a job under one), a new product or service, a new invoice to a customer, and a
// payment received from one (applied to its invoices, or left as a credit on its account).
// Each is a write behind approval like every other (invariant 8), with no prior state; each is
// refused when proposed, and again right before writing, if the same record is already there.
// QuickBooks' `requestid` comes from the action's key, so a retried write is answered, not repeated.
//
// An invoice carries a `reference` in its private note, as a booked bank transaction does
// (./banking.ts): an invoice with the same number and that mark is this action's own earlier write
// (reported done, never made again); any other invoice with the number is a duplicate. Nothing
// here sends anything to a customer: the invoice is made, not emailed.

import {
  CurrencyCode,
  DecimalString,
  dec,
  type LocalizedText,
  type ToolDisplay,
} from "@countersign/core";
import { z } from "zod";
import { defineWriteTool, type ToolDefinition } from "../connector";
import { QboApiError, type QboClient, qboLiteral, qboRequestId } from "./api";
import { QboId, toAccount, toCustomer, toInvoice, toItem, toPayment, wire } from "./records";
import {
  addressLine,
  type ClientFor,
  IsoDate,
  QBO_STAND_IN,
  QBO_TOOLS,
  QboAddressInput,
  QboTotalWouldChangeError,
  sum,
  wireAddress,
} from "./tool-kit";

// ── Shared ──────────────────────────────────────────────────────────────────────────────────────

/** A record refused because one like it is already in QuickBooks. */
export class QboDuplicateSalesError extends QboApiError {
  constructor(code: string, message: string) {
    super(409, code, message, false);
    this.name = "QboDuplicateSalesError";
  }
}

/** Case and spacing don't make a name new: "Hollis  family " is "Hollis Family". */
export function normalizeQboName(v: string): string {
  return v.trim().replace(/\s+/g, " ").toLowerCase();
}

const PAGE = 1000;
const PAGES = 20;

/** Every row of a name list, active or not, whose `field` is this name (normalized). */
// DECISION: as vendor.create does, the list is read whole (1,000 a page, inactive ones too) and
// compared here, rather than trusting a name filter to match case and spacing the way we do. A
// company with more than 20,000 of them is refused rather than half checked.
async function named(
  client: QboClient,
  entity: "Customer" | "Item",
  field: "DisplayName" | "Name",
  name: string,
): Promise<Record<string, unknown>[]> {
  const want = normalizeQboName(name);
  const found: Record<string, unknown>[] = [];
  for (let p = 0; p < PAGES; p++) {
    const { rows } = await client.query(
      `select * from ${entity} where Active in (true, false) orderby Id startposition ${p * PAGE + 1} maxresults ${PAGE}`,
      entity,
    );
    for (const row of rows) {
      const r = row as Record<string, unknown>;
      if (typeof r[field] === "string" && normalizeQboName(r[field] as string) === want) {
        found.push(r);
      }
    }
    if (rows.length < PAGE) return found;
  }
  throw new QboApiError(
    422,
    "TOO_MANY_RECORDS",
    `this company has too many ${entity === "Item" ? "items" : "customers"} to check for a duplicate`,
    false,
  );
}

/** QuickBooks' "Duplicate Name Exists" (names are unique across customers, vendors, employees). */
// UNCHECKED (NOTES.md): 6240 is the code for a name in use on Customer and Item too.
const isDuplicateName = (error: unknown) => error instanceof QboApiError && error.code === "6240";

const Named = z.object({ id: z.string(), name: z.string() });

const L = (en: string, es: string, fr: string, pt: string, it: string, de: string) =>
  ({ en, es, fr, "pt-BR": pt, it, de }) satisfies LocalizedText;

const W = {
  customer: L(
    "QuickBooks customer",
    "Cliente de QuickBooks",
    "Client QuickBooks",
    "Cliente do QuickBooks",
    "Cliente QuickBooks",
    "QuickBooks-Kunde",
  ),
  item: L(
    "QuickBooks product or service",
    "Producto o servicio de QuickBooks",
    "Produit ou service QuickBooks",
    "Produto ou serviço do QuickBooks",
    "Prodotto o servizio QuickBooks",
    "QuickBooks-Produkt oder -Leistung",
  ),
  invoice: L(
    "QuickBooks invoice",
    "Factura de cliente de QuickBooks",
    "Facture client QuickBooks",
    "Fatura do QuickBooks",
    "Fattura cliente QuickBooks",
    "QuickBooks-Ausgangsrechnung",
  ),
  name: L("Name", "Nombre", "Nom", "Nome", "Nome", "Name"),
  companyName: L(
    "Company name",
    "Razón social",
    "Raison sociale",
    "Razão social",
    "Ragione sociale",
    "Firmenname",
  ),
  email: L("Email", "Correo electrónico", "E-mail", "E-mail", "E-mail", "E-Mail"),
  phone: L("Phone", "Teléfono", "Téléphone", "Telefone", "Telefono", "Telefon"),
  billingAddress: L(
    "Billing address",
    "Dirección de facturación",
    "Adresse de facturation",
    "Endereço de cobrança",
    "Indirizzo di fatturazione",
    "Rechnungsadresse",
  ),
  parent: L("Job of", "Trabajo de", "Projet de", "Projeto de", "Lavoro di", "Auftrag von"),
  type: L("Type", "Tipo", "Type", "Tipo", "Tipo", "Typ"),
  sku: L("SKU", "SKU", "SKU", "SKU", "SKU", "SKU"),
  description: L(
    "Description",
    "Descripción",
    "Description",
    "Descrição",
    "Descrizione",
    "Beschreibung",
  ),
  price: L("Sales price", "Precio de venta", "Prix de vente", "Preço de venda", "Prezzo", "Preis"),
  cost: L(
    "Purchase cost",
    "Costo de compra",
    "Coût d'achat",
    "Custo de compra",
    "Costo d'acquisto",
    "Einkaufspreis",
  ),
  income: L(
    "Income account",
    "Cuenta de ingresos",
    "Compte de produits",
    "Conta de receita",
    "Conto ricavi",
    "Erlöskonto",
  ),
  expense: L(
    "Expense account",
    "Cuenta de gastos",
    "Compte de charges",
    "Conta de despesa",
    "Conto costi",
    "Aufwandskonto",
  ),
  date: L("Date", "Fecha", "Date", "Data", "Data", "Datum"),
  dueDate: L("Due date", "Vencimiento", "Échéance", "Vencimento", "Scadenza", "Fällig am"),
  lines: L("Lines", "Líneas", "Lignes", "Linhas", "Righe", "Positionen"),
  total: L("Total", "Total", "Total", "Total", "Totale", "Gesamt"),
  message: L(
    "Message on the invoice",
    "Mensaje en la factura",
    "Message sur la facture",
    "Mensagem na fatura",
    "Messaggio in fattura",
    "Nachricht auf der Rechnung",
  ),
  memo: L(
    "Private note",
    "Nota privada",
    "Note privée",
    "Observação privada",
    "Nota privata",
    "Private Notiz",
  ),
};

// ── qbo.customer.create ─────────────────────────────────────────────────────────────────────────

export const CustomerCreateInput = z.object({
  /** The name QuickBooks lists the customer by; new across its customers, vendors and employees. */
  displayName: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine((v) => !v.includes(":"), "a customer's name can't contain a colon"),
  companyName: z.string().trim().min(1).max(100).optional(),
  email: z.email().max(100).optional(),
  phone: z.string().trim().min(1).max(30).optional(),
  billingAddress: QboAddressInput.optional(),
  /** A job (sub-customer): the customer it is under, by its QuickBooks id. */
  parentId: QboId.optional(),
});
export type CustomerCreateInput = z.infer<typeof CustomerCreateInput>;

const customerCreateDisplay: ToolDisplay = {
  name: W.customer,
  description: L(
    "Add this customer to QuickBooks. Nothing else changes, and nothing is sent to them.",
    "Añade este cliente a QuickBooks. Nada más cambia y no se le envía nada.",
    "Ajoute ce client dans QuickBooks. Rien d'autre ne change et rien ne lui est envoyé.",
    "Adiciona este cliente ao QuickBooks. Nada mais muda e nada é enviado a ele.",
    "Aggiunge questo cliente a QuickBooks. Nient'altro cambia e non gli viene inviato nulla.",
    "Legt diesen Kunden in QuickBooks an. Sonst ändert sich nichts, und ihm wird nichts gesendet.",
  ),
  subject: "input.displayName",
  fields: [
    { label: W.name, kind: "text", after: "input.displayName" },
    { label: W.parent, kind: "ref", after: "before.parent" },
    { label: W.companyName, kind: "text", after: "input.companyName" },
    { label: W.email, kind: "text", after: "input.email" },
    { label: W.phone, kind: "text", after: "input.phone" },
    { label: W.billingAddress, kind: "text", after: "before.billingAddress" },
  ],
};

/** The customer as QuickBooks has it, active, or a refusal. */
async function companyCustomer(
  client: QboClient,
  id: string,
): Promise<{ id: string; name: string }> {
  const raw = await client.read("Customer", id);
  const c = raw ? toCustomer(raw) : null;
  if (!c?.active) {
    throw new QboApiError(
      422,
      "UNKNOWN_CUSTOMER",
      `customer ${id} isn't one of this company's active customers in QuickBooks`,
      false,
    );
  }
  return { id: c.id, name: c.name };
}

const parentOf = (r: Record<string, unknown>) =>
  String((r.ParentRef as { value?: unknown } | undefined)?.value ?? "") || null;

/** The customer this change would make is the one there: same name, parent and email. */
// DECISION: as for a new vendor, right before writing (the action's key is known) a customer with
// the same name, under the same parent and with the email asked for, is this action's own earlier
// write whose answer was lost: reported done with its id, not created again. Any other is a
// duplicate.
function sameCustomer(r: Record<string, unknown>, input: CustomerCreateInput): boolean {
  const c = toCustomer(r);
  return (
    c.active &&
    parentOf(r) === (input.parentId ?? null) &&
    (input.email === undefined || c.email?.toLowerCase() === input.email.toLowerCase())
  );
}

function duplicateCustomer(r: Record<string, unknown>): QboDuplicateSalesError {
  const c = toCustomer(r);
  return new QboDuplicateSalesError(
    "DUPLICATE_CUSTOMER",
    `QuickBooks already has ${c.active ? "a" : "an inactive"} customer named "${c.name}" (id ${c.id})`,
  );
}

export function customerCreateTool(clientFor: ClientFor): ToolDefinition {
  return defineWriteTool({
    id: QBO_TOOLS.customerCreate,
    entity: "customer",
    description:
      "Add a customer to QuickBooks, or a job under one (parentId): its display name (new to the company), company name, email, phone and billing address. Refused if a customer with the same name is there. Sends nothing to the customer. The output's id is the new customer's, for a later step.",
    verb: "create",
    // R5: no archive tool yet, and delete stays off (docs/plan.md §9 follow-ups).
    undo: { kind: "none" },
    summary: "Added customer {{displayName}} to QuickBooks",
    display: customerCreateDisplay,
    input: CustomerCreateInput,
    output: z.object({
      id: z.string(),
      syncToken: z.string(),
      displayName: z.string(),
      alreadyDone: z.boolean(),
    }),
    testOutput: (input) => ({ ...QBO_STAND_IN, displayName: input.displayName }),
    // DECISION: a new customer has no prior state; `before` says no customer had the name
    // (`existing` null) and keeps what the card names: the parent's name and the address on one line.
    beforeSchema: z.object({
      existing: Named.nullable(),
      parent: Named.nullable(),
      billingAddress: z.string().nullable(),
    }),
    async before(input, ctx) {
      const client = await clientFor(ctx);
      const parent = input.parentId ? await companyCustomer(client, input.parentId) : null;
      const same = await named(client, "Customer", "DisplayName", input.displayName);
      const before = (existing: { id: string; name: string } | null) => ({
        existing,
        parent,
        billingAddress: addressLine(input.billingAddress),
      });
      // As for a new bill: only right before writing can a customer like this be our own write.
      const ours = "idempotencyKey" in ctx ? same.find((r) => sameCustomer(r, input)) : undefined;
      if (ours) return before({ id: String(ours.Id), name: String(ours.DisplayName) });
      const first = same[0];
      if (first) throw duplicateCustomer(first);
      return before(null);
    },
    async run(input, ctx) {
      const client = await clientFor(ctx);
      const same = await named(client, "Customer", "DisplayName", input.displayName);
      const ours = same.find((r) => sameCustomer(r, input));
      if (ours) {
        const c = toCustomer(ours);
        ctx.logger.info("customer already created", { id: c.id });
        return { id: c.id, syncToken: c.syncToken, displayName: c.name, alreadyDone: true };
      }
      const first = same[0];
      if (first) throw duplicateCustomer(first);
      if (input.parentId) await companyCustomer(client, input.parentId);
      const body = {
        DisplayName: input.displayName,
        ...(input.companyName === undefined ? {} : { CompanyName: input.companyName }),
        ...(input.email === undefined ? {} : { PrimaryEmailAddr: { Address: input.email } }),
        ...(input.phone === undefined ? {} : { PrimaryPhone: { FreeFormNumber: input.phone } }),
        ...(input.billingAddress === undefined
          ? {}
          : { BillAddr: wireAddress(input.billingAddress) }),
        // UNCHECKED (NOTES.md): a job is `Job: true` with `ParentRef`; it bills to itself.
        ...(input.parentId === undefined
          ? {}
          : { Job: true, ParentRef: { value: input.parentId }, BillWithParent: false }),
      };
      ctx.logger.info("creating a customer", { job: input.parentId !== undefined });
      let answer: Record<string, unknown>;
      try {
        answer = (await client.post("/customer", body, {
          requestid: await qboRequestId(ctx.idempotencyKey),
        })) as Record<string, unknown>;
      } catch (error) {
        if (isDuplicateName(error)) {
          throw new QboDuplicateSalesError(
            "DUPLICATE_CUSTOMER",
            `QuickBooks already has a customer, vendor or employee named "${input.displayName}"`,
          );
        }
        throw error;
      }
      const c = toCustomer(answer.Customer);
      return { id: c.id, syncToken: c.syncToken, displayName: c.name, alreadyDone: false };
    },
  });
}

// ── qbo.item.create ─────────────────────────────────────────────────────────────────────────────

const Price = DecimalString.refine((v) => !dec(v).isNegative(), "a price can't be negative").refine(
  (v) => dec(v).equals(dec(v).toDecimalPlaces(4)),
  "a price has at most 4 decimals",
);

export const ItemCreateInput = z
  .object({
    // UNCHECKED (NOTES.md): an item's name is at most 100 characters, with no colon.
    name: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((v) => !v.includes(":"), "an item's name can't contain a colon"),
    /** A product bought and sold but not tracked in stock, or a service. */
    type: z.enum(["NonInventory", "Service"]),
    sku: z.string().trim().min(1).max(100).optional(),
    /** What a sale's line says. */
    description: z.string().trim().min(1).max(4000).optional(),
    /** The price on a sale. */
    unitPrice: Price.optional(),
    /** The account a sale of it is booked to (an Income account), by its QuickBooks id. */
    incomeAccountId: QboId,
    /** What a purchase's line says. */
    purchaseDescription: z.string().trim().min(1).max(4000).optional(),
    /** What it usually costs to buy. */
    purchaseCost: Price.optional(),
    /** The account a purchase of it is booked to, by its QuickBooks id. */
    expenseAccountId: QboId.optional(),
  })
  .superRefine((i, ctx) => {
    // QuickBooks books a purchase of the item to its expense account, so buying it needs one.
    if (
      (i.purchaseCost !== undefined || i.purchaseDescription !== undefined) &&
      i.expenseAccountId === undefined
    ) {
      ctx.addIssue({ code: "custom", message: "a purchase cost needs an expenseAccountId" });
    }
  });
export type ItemCreateInput = z.infer<typeof ItemCreateInput>;

const itemCreateDisplay: ToolDisplay = {
  name: W.item,
  description: L(
    "Add this product or service to QuickBooks. Nothing else changes.",
    "Añade este producto o servicio a QuickBooks. Nada más cambia.",
    "Ajoute ce produit ou service dans QuickBooks. Rien d'autre ne change.",
    "Adiciona este produto ou serviço ao QuickBooks. Nada mais muda.",
    "Aggiunge questo prodotto o servizio a QuickBooks. Nient'altro cambia.",
    "Legt dieses Produkt oder diese Leistung in QuickBooks an. Sonst ändert sich nichts.",
  ),
  subject: "input.name",
  fields: [
    { label: W.name, kind: "text", after: "input.name" },
    { label: W.type, kind: "text", after: "input.type" },
    { label: W.sku, kind: "text", after: "input.sku" },
    { label: W.description, kind: "text", after: "input.description" },
    { label: W.price, kind: "money", after: "input.unitPrice", currency: "USD" },
    { label: W.income, kind: "ref", after: "before.incomeAccount" },
    { label: W.cost, kind: "money", after: "input.purchaseCost", currency: "USD" },
    { label: W.expense, kind: "ref", after: "before.expenseAccount" },
  ],
};

const INCOME_TYPES = new Set(["Income", "Other Income"]);
const EXPENSE_TYPES = new Set(["Expense", "Other Expense", "Cost of Goods Sold"]);

/** An active account of the company of one of these types, or a refusal. */
async function accountOfType(
  client: QboClient,
  id: string,
  types: Set<string>,
  what: string,
): Promise<{ id: string; name: string }> {
  const raw = await client.read("Account", id);
  const a = raw ? toAccount(raw) : null;
  if (!a?.active) {
    throw new QboApiError(
      422,
      "UNKNOWN_ACCOUNT",
      `account ${id} isn't one of this company's active accounts`,
      false,
    );
  }
  if (!types.has(a.accountType ?? "")) {
    throw new QboApiError(
      422,
      "WRONG_ACCOUNT_TYPE",
      `${a.fullyQualifiedName} isn't ${what} (it is ${a.accountType ?? "untyped"})`,
      false,
    );
  }
  return { id: a.id, name: a.fullyQualifiedName };
}

async function itemAccounts(client: QboClient, input: ItemCreateInput) {
  const incomeAccount = await accountOfType(
    client,
    input.incomeAccountId,
    INCOME_TYPES,
    "an income account",
  );
  const expenseAccount = input.expenseAccountId
    ? await accountOfType(client, input.expenseAccountId, EXPENSE_TYPES, "an expense account")
    : null;
  return { incomeAccount, expenseAccount };
}

/** The item this change would make is the one there: same name, type and SKU. */
// DECISION: right before writing, an active item with the same name, type and SKU is this
// action's own earlier write whose answer was lost: reported done, not created again.
function sameItem(r: Record<string, unknown>, input: ItemCreateInput): boolean {
  const i = toItem(r);
  return i.active && i.type === input.type && (input.sku === undefined || i.sku === input.sku);
}

function duplicateItem(r: Record<string, unknown>): QboDuplicateSalesError {
  const i = toItem(r);
  return new QboDuplicateSalesError(
    "DUPLICATE_ITEM",
    `QuickBooks already has ${i.active ? "a" : "an inactive"} product or service named "${i.name}" (id ${i.id})`,
  );
}

const ItemCreated = z.object({
  id: z.string(),
  syncToken: z.string(),
  name: z.string(),
  alreadyDone: z.boolean(),
});

export function itemCreateTool(clientFor: ClientFor): ToolDefinition {
  return defineWriteTool({
    id: QBO_TOOLS.itemCreate,
    entity: "item",
    description:
      "Add a product (non-inventory) or a service to QuickBooks: its name (new to the company), SKU, what a sale says and its price with the income account, and what a purchase says and costs with the expense account. Refused if an item with the same name is there. The output's id is the new item's, for a later step.",
    verb: "create",
    // R5: no archive tool yet, and delete stays off (docs/plan.md §9 follow-ups).
    undo: { kind: "none" },
    summary: "Added {{name}} to QuickBooks' products and services",
    display: itemCreateDisplay,
    input: ItemCreateInput,
    output: ItemCreated,
    testOutput: (input) => ({ ...QBO_STAND_IN, name: input.name }),
    beforeSchema: z.object({
      existing: Named.nullable(),
      incomeAccount: Named,
      expenseAccount: Named.nullable(),
    }),
    async before(input, ctx) {
      const client = await clientFor(ctx);
      const accounts = await itemAccounts(client, input);
      const same = await named(client, "Item", "Name", input.name);
      const ours = "idempotencyKey" in ctx ? same.find((r) => sameItem(r, input)) : undefined;
      if (ours) return { existing: { id: String(ours.Id), name: String(ours.Name) }, ...accounts };
      const first = same[0];
      if (first) throw duplicateItem(first);
      return { existing: null, ...accounts };
    },
    async run(input, ctx) {
      const client = await clientFor(ctx);
      const same = await named(client, "Item", "Name", input.name);
      const ours = same.find((r) => sameItem(r, input));
      if (ours) {
        const i = toItem(ours);
        ctx.logger.info("item already created", { id: i.id });
        return { id: i.id, syncToken: i.syncToken, name: i.name, alreadyDone: true };
      }
      const first = same[0];
      if (first) throw duplicateItem(first);
      await itemAccounts(client, input);
      const body = {
        Name: input.name,
        Type: input.type,
        ...(input.sku === undefined ? {} : { Sku: input.sku }),
        ...(input.description === undefined ? {} : { Description: input.description }),
        ...(input.unitPrice === undefined ? {} : { UnitPrice: wire(input.unitPrice) }),
        IncomeAccountRef: { value: input.incomeAccountId },
        ...(input.purchaseDescription === undefined
          ? {}
          : { PurchaseDesc: input.purchaseDescription }),
        ...(input.purchaseCost === undefined ? {} : { PurchaseCost: wire(input.purchaseCost) }),
        ...(input.expenseAccountId === undefined
          ? {}
          : { ExpenseAccountRef: { value: input.expenseAccountId } }),
      };
      ctx.logger.info("creating an item", { type: input.type });
      let answer: Record<string, unknown>;
      try {
        answer = (await client.post("/item", body, {
          requestid: await qboRequestId(ctx.idempotencyKey),
        })) as Record<string, unknown>;
      } catch (error) {
        if (isDuplicateName(error)) {
          throw new QboDuplicateSalesError(
            "DUPLICATE_ITEM",
            `QuickBooks already has a product or service named "${input.name}"`,
          );
        }
        throw error;
      }
      const i = toItem(answer.Item);
      return { id: i.id, syncToken: i.syncToken, name: i.name, alreadyDone: false };
    },
  });
}

// ── qbo.invoice.create ──────────────────────────────────────────────────────────────────────────

/** The marker in an invoice's private note that names the change it was written for. */
export function invoiceMark(reference: string): string {
  return `[Mezonas ${reference}]`;
}

const Reference = z
  .string()
  .regex(/^[A-Za-z0-9-]{4,40}$/, "a reference: 4 to 40 letters, digits or dashes");

/** A line of a sale: one of the company's products or services, and what it comes to. */
export const SaleLine = z
  .object({
    itemId: QboId,
    description: z.string().max(4000).optional(),
    qty: DecimalString.optional(),
    unitPrice: DecimalString.optional(),
    amount: DecimalString,
  })
  .superRefine((l, ctx) => {
    if (dec(l.amount).isNegative()) {
      ctx.addIssue({ code: "custom", message: "a line's amount can't be negative" });
    }
    if (!dec(l.amount).equals(dec(l.amount).toDecimalPlaces(2))) {
      ctx.addIssue({ code: "custom", message: "a line's amount has at most 2 decimals" });
    }
    if ((l.qty === undefined) !== (l.unitPrice === undefined)) {
      ctx.addIssue({ code: "custom", message: "give qty and unitPrice together, or neither" });
      return;
    }
    if (l.qty !== undefined && l.unitPrice !== undefined) {
      // DECISION: as on a bill's item line, the amount must be qty × unit price rounded half up
      // to cents, as QuickBooks computes it; a mismatch is refused here, never adjusted.
      const product = dec(l.qty).times(dec(l.unitPrice)).toDecimalPlaces(2);
      if (!product.equals(dec(l.amount))) {
        ctx.addIssue({
          code: "custom",
          message: `amount ${l.amount} is not qty × unitPrice (${product.toFixed(2)})`,
        });
      }
    }
  });
export type SaleLine = z.infer<typeof SaleLine>;

export const InvoiceCreateInput = z.object({
  /** The customer (or job) billed, by its QuickBooks id. */
  customerId: QboId,
  /** The invoice's number; new for the company. */
  docNumber: z.string().trim().min(1).max(21),
  txnDate: IsoDate,
  dueDate: IsoDate.optional(),
  currency: CurrencyCode.optional(),
  /** What the lines add up to; the invoice is refused if they don't. */
  expectedTotal: DecimalString,
  /** The message printed on the invoice, for the customer. */
  customerMemo: z.string().max(1000).optional(),
  /** The private note, before the reference mark. */
  privateNote: z.string().max(3900).optional(),
  reference: Reference,
  lines: z.array(SaleLine).min(1).max(250),
});
export type InvoiceCreateInput = z.infer<typeof InvoiceCreateInput>;

const invoiceCreateDisplay: ToolDisplay = {
  name: W.invoice,
  description: L(
    "Create this invoice in QuickBooks. It is not sent to the customer, and nothing else changes.",
    "Crea esta factura en QuickBooks. No se envía al cliente y nada más cambia.",
    "Crée cette facture dans QuickBooks. Elle n'est pas envoyée au client et rien d'autre ne change.",
    "Cria esta fatura no QuickBooks. Ela não é enviada ao cliente e nada mais muda.",
    "Crea questa fattura in QuickBooks. Non viene inviata al cliente e nient'altro cambia.",
    "Legt diese Rechnung in QuickBooks an. Sie wird dem Kunden nicht gesendet, und sonst ändert sich nichts.",
  ),
  number: "input.docNumber",
  subject: "before.customer",
  names: "before.names",
  fields: [
    { label: W.date, kind: "date", after: "input.txnDate" },
    { label: W.dueDate, kind: "date", after: "input.dueDate" },
    {
      label: W.lines,
      kind: "lines",
      after: "input.lines",
      currencyPath: "input.currency",
      columns: {
        description: "description",
        qty: "qty",
        unitPrice: "unitPrice",
        amount: "amount",
        refs: [{ key: "itemId", names: "items" }],
      },
    },
    {
      label: W.total,
      kind: "money",
      after: "input.expectedTotal",
      currencyPath: "input.currency",
      currency: "USD",
    },
    { label: W.message, kind: "text", after: "input.customerMemo" },
    { label: W.memo, kind: "text", after: "input.privateNote" },
  ],
};

function invoiceTotalProblem(input: InvoiceCreateInput): QboApiError | null {
  const total = sum(input.lines.map((l) => l.amount));
  if (!dec(total).equals(dec(input.expectedTotal))) {
    return new QboTotalWouldChangeError(
      `the lines add up to ${total}, not the ${input.expectedTotal} expected`,
    );
  }
  if (!dec(input.expectedTotal).greaterThan(0)) {
    return new QboApiError(
      422,
      "EMPTY_INVOICE",
      "an invoice's total must be more than zero",
      false,
    );
  }
  return null;
}

/** The lines' items by name, each the company's and active, or a refusal naming the first that isn't. */
async function saleItems(client: QboClient, lines: SaleLine[]): Promise<Record<string, string>> {
  const ids = [...new Set(lines.map((l) => l.itemId))];
  // UNCHECKED (NOTES.md): `Active in (true, false)` brings inactive items too (purchase orders'
  // item lines read the same way).
  const { rows } = await client.query(
    `select * from Item where Id in (${ids.map(qboLiteral).join(", ")}) and Active in (true, false) maxresults 1000`,
    "Item",
  );
  const found = new Map(rows.map((r) => toItem(r)).map((i) => [i.id, i]));
  const names: Record<string, string> = {};
  for (const id of ids) {
    const item = found.get(id);
    if (!item) {
      throw new QboApiError(
        422,
        "UNKNOWN_ITEM",
        `item ${id} isn't one of this company's products or services`,
        false,
      );
    }
    if (!item.active) {
      throw new QboApiError(422, "INACTIVE_ITEM", `${item.name} is inactive in QuickBooks`, false);
    }
    if (item.type === "Category") {
      throw new QboApiError(422, "CATEGORY_ITEM", `${item.name} is a category, not an item`, false);
    }
    names[id] = item.name;
  }
  return names;
}

/** Invoices in QuickBooks now with this number (compared on letters and digits). */
async function liveInvoices(client: QboClient, docNumber: string) {
  // UNCHECKED (NOTES.md): `DocNumber =` on Invoice matches exactly; the number is compared here.
  const { rows } = await client.query(
    `select * from Invoice where DocNumber = ${qboLiteral(docNumber)} maxresults 100`,
    "Invoice",
  );
  const want = docNumber.toLowerCase().replace(/[^a-z0-9]/g, "");
  return rows
    .map((r) => toInvoice(r))
    .filter((i) => (i.docNumber ?? "").toLowerCase().replace(/[^a-z0-9]/g, "") === want);
}

/** Whether one with this number is this change's own (its mark, customer and total). */
function ourInvoice(i: ReturnType<typeof toInvoice>, input: InvoiceCreateInput): boolean {
  return (
    (i.privateNote ?? "").includes(invoiceMark(input.reference)) &&
    i.customer.id === input.customerId &&
    dec(i.total).equals(dec(input.expectedTotal))
  );
}

function duplicateInvoice(input: InvoiceCreateInput, id: string): QboDuplicateSalesError {
  return new QboDuplicateSalesError(
    "DUPLICATE_INVOICE",
    `an invoice ${input.docNumber} is already in QuickBooks (${id})`,
  );
}

function invoiceNote(memo: string | undefined, reference: string): string {
  return [memo?.trim(), invoiceMark(reference)].filter(Boolean).join(" ").slice(0, 4000);
}

export function invoiceCreateTool(clientFor: ClientFor): ToolDefinition {
  const check = async (client: QboClient, input: InvoiceCreateInput) => {
    const problem = invoiceTotalProblem(input);
    if (problem) throw problem;
    if (input.dueDate && input.dueDate < input.txnDate) {
      throw new QboApiError(
        422,
        "DUE_BEFORE_DATE",
        "the due date is before the invoice's date",
        false,
      );
    }
    const customer = await companyCustomer(client, input.customerId);
    const items = await saleItems(client, input.lines);
    return { customer, items, live: await liveInvoices(client, input.docNumber) };
  };
  return defineWriteTool({
    id: QBO_TOOLS.invoiceCreate,
    entity: "invoice",
    description:
      "Create an invoice to a customer in QuickBooks: the customer or job, number, date, due date, lines (a product or service, with qty and rate or an amount) and the expected total, with a reference marked in its private note. Refused if the lines don't add up, the customer or an item isn't the company's, or an invoice with the number is there. It is not sent to the customer.",
    verb: "create",
    // R5: none until a qbo.invoice.void tool is registered; delete stays off (docs/plan.md §9).
    undo: { kind: "none" },
    summary: "Created invoice {{docNumber}} for {{total}}",
    amount: { path: "expectedTotal", currencyPath: "currency", currency: "USD" },
    display: invoiceCreateDisplay,
    counterparty: { kind: "customer", path: "before.customer" },
    input: InvoiceCreateInput,
    output: z.object({
      id: z.string(),
      syncToken: z.string(),
      docNumber: z.string().nullable(),
      total: DecimalString,
      balance: DecimalString,
      alreadyDone: z.boolean(),
    }),
    testOutput: (input) => ({
      ...QBO_STAND_IN,
      docNumber: input.docNumber,
      total: input.expectedTotal,
      balance: input.expectedTotal,
    }),
    beforeSchema: z.object({
      customer: Named,
      names: z.object({ items: z.record(z.string(), z.string()) }),
    }),
    async before(input, ctx) {
      const { customer, items, live } = await check(await clientFor(ctx), input);
      // As for a new bill: only right before writing (the action's key) can an invoice with the
      // number be this change's own earlier write; when proposed it is a duplicate like any other.
      const ours = "idempotencyKey" in ctx && live.some((i) => ourInvoice(i, input));
      const first = live[0];
      if (!ours && first) throw duplicateInvoice(input, first.id);
      return { customer, names: { items } };
    },
    async run(input, ctx) {
      const client = await clientFor(ctx);
      const { live } = await check(client, input);
      const out = (i: ReturnType<typeof toInvoice>, alreadyDone: boolean) => ({
        id: i.id,
        syncToken: i.syncToken,
        docNumber: i.docNumber,
        total: i.total,
        balance: i.balance,
        alreadyDone,
      });
      const ours = live.find((i) => ourInvoice(i, input));
      if (ours) {
        ctx.logger.info("invoice already created", { id: ours.id });
        return out(ours, true);
      }
      const first = live[0];
      if (first) throw duplicateInvoice(input, first.id);
      const body = {
        CustomerRef: { value: input.customerId },
        DocNumber: input.docNumber,
        TxnDate: input.txnDate,
        ...(input.dueDate ? { DueDate: input.dueDate } : {}),
        ...(input.currency ? { CurrencyRef: { value: input.currency } } : {}),
        ...(input.customerMemo ? { CustomerMemo: { value: input.customerMemo } } : {}),
        PrivateNote: invoiceNote(input.privateNote, input.reference),
        // DECISION: never emailed from here; QuickBooks is told not to send it.
        // UNCHECKED (NOTES.md): `EmailStatus: "NotSet"` on a new invoice sends nothing.
        EmailStatus: "NotSet",
        Line: input.lines.map((l) => ({
          ...(l.description === undefined ? {} : { Description: l.description }),
          Amount: wire(l.amount),
          DetailType: "SalesItemLineDetail",
          SalesItemLineDetail: {
            ItemRef: { value: l.itemId },
            ...(l.qty === undefined ? {} : { Qty: wire(l.qty) }),
            ...(l.unitPrice === undefined ? {} : { UnitPrice: wire(l.unitPrice) }),
          },
        })),
      };
      ctx.logger.info("creating an invoice", { lines: input.lines.length });
      const answer = (await client.post("/invoice", body, {
        requestid: await qboRequestId(ctx.idempotencyKey),
      })) as Record<string, unknown>;
      const invoice = toInvoice(answer.Invoice);
      if (!dec(invoice.total).equals(dec(input.expectedTotal))) {
        // QuickBooks added something (sales tax) to the invoice: a person looks at it.
        // UNCHECKED (NOTES.md): whether automated sales tax adds tax to an invoice made this way.
        throw new QboApiError(
          502,
          "TOTAL_CHANGED",
          `QuickBooks made invoice ${invoice.id} total ${invoice.total}, not ${input.expectedTotal}; check it`,
          false,
        );
      }
      return out(invoice, false);
    },
  });
}

// ── qbo.payment.create ──────────────────────────────────────────────────────────────────────────
//
// A payment received from a customer (owner, 2026-11-29): money in, applied to the customer's open
// invoices line by line, and what isn't applied left on the customer's account as a credit (a
// payment with no lines is all credit). Its private note carries the change's mark, as an
// invoice's does: a payment of the customer's with the mark is this change's own earlier write
// (reported done); any other with the mark, or with the same reference number (a check's number)
// from the same customer, is a duplicate.

/** The marker in a payment's private note that names the change it was written for. */
export function paymentMark(reference: string): string {
  return `[Mezonas ${reference}]`;
}

const Cents = (what: string) =>
  DecimalString.refine((v) => dec(v).greaterThan(0), `${what} must be more than zero`).refine(
    (v) => dec(v).equals(dec(v).toDecimalPlaces(2)),
    `${what} has at most 2 decimals`,
  );

/** An invoice the payment pays, and how much of it. */
export const PaymentLine = z.object({
  /** One of the customer's open invoices, by its QuickBooks id. */
  invoiceId: QboId,
  /** What the payment pays on it: at most its open balance. */
  amount: Cents("an amount applied"),
});
export type PaymentLine = z.infer<typeof PaymentLine>;

export const PaymentCreateInput = z
  .object({
    /** The customer (or job) who paid, by its QuickBooks id: the one its invoices are to. */
    customerId: QboId,
    txnDate: IsoDate,
    currency: CurrencyCode.optional(),
    /** What was received. What the lines don't take stays a credit on the customer's account. */
    totalAmount: Cents("a payment's total"),
    /** How it was paid, by the name QuickBooks has for it ("Check", "Cash", "Visa"). */
    paymentMethod: z.string().trim().min(1).max(31).optional(),
    /** The payment's reference number, e.g. the check's number. */
    referenceNumber: z.string().trim().min(1).max(21).optional(),
    /** The bank or other current asset account it went to; QuickBooks' Undeposited Funds if none. */
    depositToAccountId: QboId.optional(),
    /** The private note, before the reference mark. */
    privateNote: z.string().max(3900).optional(),
    reference: Reference,
    /** The invoices it pays; none for a payment left wholly as a credit. */
    lines: z.array(PaymentLine).max(100),
  })
  .superRefine((p, ctx) => {
    const seen = new Set<string>();
    for (const l of p.lines) {
      if (seen.has(l.invoiceId)) {
        ctx.addIssue({
          code: "custom",
          message: `invoice ${l.invoiceId} is listed twice; give it one line`,
          path: ["lines"],
        });
      }
      seen.add(l.invoiceId);
    }
  });
export type PaymentCreateInput = z.infer<typeof PaymentCreateInput>;

const P = {
  payment: L(
    "QuickBooks customer payment",
    "Pago de cliente de QuickBooks",
    "Paiement client QuickBooks",
    "Pagamento de cliente do QuickBooks",
    "Pagamento cliente QuickBooks",
    "QuickBooks-Zahlungseingang",
  ),
  method: L(
    "Payment method",
    "Forma de pago",
    "Mode de paiement",
    "Forma de pagamento",
    "Metodo di pagamento",
    "Zahlungsart",
  ),
  referenceNumber: L(
    "Reference number",
    "Número de referencia",
    "Numéro de référence",
    "Número de referência",
    "Numero di riferimento",
    "Referenznummer",
  ),
  depositTo: L(
    "Deposit to",
    "Depositar en",
    "Déposer sur",
    "Depositar em",
    "Deposita su",
    "Einzahlen auf",
  ),
  applied: L(
    "Applied to invoices",
    "Aplicado a facturas",
    "Imputé aux factures",
    "Aplicado às faturas",
    "Applicato alle fatture",
    "Auf Rechnungen verrechnet",
  ),
  unapplied: L(
    "Left as a credit",
    "Queda como saldo a favor",
    "Reste en avoir",
    "Fica como crédito",
    "Resta come credito",
    "Bleibt als Guthaben",
  ),
};

const paymentCreateDisplay: ToolDisplay = {
  name: P.payment,
  description: L(
    "Record this payment from the customer in QuickBooks, applied to the invoices listed; what isn't applied stays as a credit on their account. Nothing is sent to them.",
    "Registra este pago del cliente en QuickBooks, aplicado a las facturas indicadas; lo que no se aplica queda como saldo a favor en su cuenta. No se le envía nada.",
    "Enregistre ce paiement du client dans QuickBooks, imputé aux factures indiquées ; ce qui n'est pas imputé reste en avoir sur son compte. Rien ne lui est envoyé.",
    "Registra este pagamento do cliente no QuickBooks, aplicado às faturas indicadas; o que não for aplicado fica como crédito na conta dele. Nada é enviado a ele.",
    "Registra questo pagamento del cliente in QuickBooks, applicato alle fatture indicate; ciò che non è applicato resta come credito sul suo conto. Non gli viene inviato nulla.",
    "Erfasst diese Zahlung des Kunden in QuickBooks, verrechnet mit den genannten Rechnungen; was nicht verrechnet wird, bleibt als Guthaben auf seinem Konto. Ihm wird nichts gesendet.",
  ),
  number: "input.referenceNumber",
  subject: "before.customer",
  names: "before.names",
  fields: [
    { label: W.date, kind: "date", after: "input.txnDate" },
    {
      label: W.total,
      kind: "money",
      after: "input.totalAmount",
      currencyPath: "input.currency",
      currency: "USD",
    },
    { label: P.method, kind: "ref", after: "before.paymentMethod" },
    { label: P.referenceNumber, kind: "text", after: "input.referenceNumber" },
    { label: P.depositTo, kind: "text", after: "before.depositTo" },
    {
      label: P.applied,
      kind: "lines",
      after: "input.lines",
      currencyPath: "input.currency",
      columns: { amount: "amount", refs: [{ key: "invoiceId", names: "invoices" }] },
    },
    {
      label: P.unapplied,
      kind: "money",
      after: "before.unapplied",
      currencyPath: "input.currency",
      currency: "USD",
    },
    { label: W.memo, kind: "text", after: "input.privateNote" },
  ],
};

/** What the lines take, and what is left as a credit; refused when they take more than was paid. */
function paymentSplit(input: PaymentCreateInput): { applied: string; unapplied: string } {
  const applied = sum(input.lines.map((l) => l.amount));
  if (dec(applied).greaterThan(dec(input.totalAmount))) {
    throw new QboApiError(
      422,
      "OVER_APPLIED",
      `the invoices take ${dec(applied).toFixed(2)}, more than the ${input.totalAmount} received`,
      false,
    );
  }
  return { applied, unapplied: sum([input.totalAmount, dec(applied).negated().toString()]) };
}

type Invoice = ReturnType<typeof toInvoice>;

/**
 * The invoices the lines pay: each the customer's, in the payment's currency, and (unless the
 * payment is already made) open for at least what the line pays.
 */
async function paidInvoices(
  client: QboClient,
  input: PaymentCreateInput,
  balances: boolean,
): Promise<Invoice[]> {
  if (input.lines.length === 0) return [];
  const { rows } = await client.query(
    `select * from Invoice where Id in (${input.lines.map((l) => qboLiteral(l.invoiceId)).join(", ")}) maxresults 1000`,
    "Invoice",
  );
  const found = new Map(rows.map((r) => toInvoice(r)).map((i) => [i.id, i]));
  const currencies = new Set<string>();
  const out: Invoice[] = [];
  for (const l of input.lines) {
    const inv = found.get(l.invoiceId);
    if (!inv) {
      throw new QboApiError(
        422,
        "UNKNOWN_INVOICE",
        `invoice ${l.invoiceId} isn't one of this company's invoices`,
        false,
      );
    }
    const name = inv.docNumber ?? inv.id;
    if (inv.customer.id !== input.customerId) {
      throw new QboApiError(
        422,
        "OTHER_CUSTOMER",
        `invoice ${name} is to ${inv.customer.name ?? `customer ${inv.customer.id}`}, not to the customer who paid`,
        false,
      );
    }
    currencies.add(inv.currency.toUpperCase());
    if (balances && dec(l.amount).greaterThan(dec(inv.balance))) {
      throw new QboApiError(
        422,
        "OVER_BALANCE",
        `${l.amount} is more than invoice ${name}'s open balance of ${dec(inv.balance).toFixed(2)}`,
        false,
      );
    }
    out.push(inv);
  }
  const currency = input.currency ?? [...currencies][0];
  if (currencies.size > 1 || (currency && [...currencies].some((c) => c !== currency))) {
    throw new QboApiError(
      422,
      "CURRENCY_MISMATCH",
      "the invoices a payment pays must all be in the payment's currency",
      false,
    );
  }
  return out;
}

/** The payment method by the name QuickBooks has for it, active, or a refusal naming those it has. */
async function paymentMethodNamed(
  client: QboClient,
  name: string,
): Promise<{ id: string; name: string }> {
  // UNCHECKED (NOTES.md): `select * from PaymentMethod` lists the company's methods (a short list).
  const { rows } = await client.query(
    "select * from PaymentMethod maxresults 1000",
    "PaymentMethod",
  );
  const all = (rows as Record<string, unknown>[]).filter((r) => r.Active !== false);
  const hit = all.find(
    (r) => typeof r.Name === "string" && normalizeQboName(r.Name) === normalizeQboName(name),
  );
  if (!hit) {
    const known = all.map((r) => String(r.Name)).join(", ");
    throw new QboApiError(
      422,
      "UNKNOWN_PAYMENT_METHOD",
      `QuickBooks has no payment method "${name}"${known ? ` (it has ${known})` : ""}`,
      false,
    );
  }
  return { id: String(hit.Id), name: String(hit.Name) };
}

/** Where the money went: a bank or other current asset account of the company, active. */
async function depositAccount(client: QboClient, id: string): Promise<string> {
  const raw = await client.read("Account", id);
  const a = raw ? toAccount(raw) : null;
  if (!a?.active) {
    throw new QboApiError(
      422,
      "UNKNOWN_ACCOUNT",
      `account ${id} isn't one of this company's active accounts in QuickBooks`,
      false,
    );
  }
  // UNCHECKED (NOTES.md): a payment is deposited to a Bank or Other Current Asset account.
  if (a.accountType !== "Bank" && a.accountType !== "Other Current Asset") {
    throw new QboApiError(
      422,
      "WRONG_ACCOUNT_TYPE",
      `${a.name} is a ${a.accountType ?? "non-bank"} account; a payment goes to a bank or other current asset account`,
      false,
    );
  }
  return a.fullyQualifiedName;
}

/** The customer's payments in QuickBooks now, as QuickBooks has them. */
async function customerPayments(
  client: QboClient,
  customerId: string,
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let p = 0; p < PAGES; p++) {
    // UNCHECKED (NOTES.md): Payment filters on CustomerRef, as Invoice does.
    const { rows } = await client.query(
      `select * from Payment where CustomerRef = ${qboLiteral(customerId)} orderby Id startposition ${p * PAGE + 1} maxresults ${PAGE}`,
      "Payment",
    );
    out.push(...(rows as Record<string, unknown>[]));
    if (rows.length < PAGE) return out;
  }
  throw new QboApiError(
    422,
    "TOO_MANY_RECORDS",
    "this customer has too many payments to check for a duplicate",
    false,
  );
}

const noteOf = (r: Record<string, unknown>) =>
  typeof r.PrivateNote === "string" ? r.PrivateNote : "";
const refNumber = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");

/** This change's own payment: the customer's, with its mark and its total. */
function ourPayment(r: Record<string, unknown>, input: PaymentCreateInput): boolean {
  return (
    noteOf(r).includes(paymentMark(input.reference)) &&
    dec(toPayment(r).total).equals(dec(input.totalAmount))
  );
}

/** Another payment of the customer's that this one would repeat: the same mark or number. */
function duplicatePayment(
  live: Record<string, unknown>[],
  input: PaymentCreateInput,
): QboDuplicateSalesError | null {
  const marked = live.find((r) => noteOf(r).includes(paymentMark(input.reference)));
  if (marked) {
    return new QboDuplicateSalesError(
      "DUPLICATE_PAYMENT",
      `a payment marked ${input.reference} is already in QuickBooks (${String(marked.Id)})`,
    );
  }
  const number = input.referenceNumber;
  const same = number
    ? live.find(
        (r) =>
          typeof r.PaymentRefNum === "string" && refNumber(r.PaymentRefNum) === refNumber(number),
      )
    : undefined;
  if (same) {
    const p = toPayment(same);
    return new QboDuplicateSalesError(
      "DUPLICATE_PAYMENT",
      `a payment ${number} from this customer is already in QuickBooks (${p.id}, ${dec(p.total).toFixed(2)} on ${p.txnDate ?? "no date"})`,
    );
  }
  return null;
}

// DECISION: what an agent names is the method's name, not an id: QuickBooks' payment methods are a
// short list ("Cash", "Check", "Visa") with no read tool of their own, so the name is resolved to
// the company's method here, and an unknown one is refused with the names it has.
export function paymentCreateTool(clientFor: ClientFor): ToolDefinition {
  /** Everything a person reads on the card; `balances` false when the payment is already made. */
  const look = async (client: QboClient, input: PaymentCreateInput, balances: boolean) => {
    const { unapplied } = paymentSplit(input);
    const customer = await companyCustomer(client, input.customerId);
    const invoices = await paidInvoices(client, input, balances);
    const paymentMethod = input.paymentMethod
      ? await paymentMethodNamed(client, input.paymentMethod)
      : null;
    const depositTo = input.depositToAccountId
      ? await depositAccount(client, input.depositToAccountId)
      : // UNCHECKED (NOTES.md): with no DepositToAccountRef, QuickBooks puts it in Undeposited Funds.
        "Undeposited Funds";
    return {
      customer,
      paymentMethod,
      depositTo,
      invoices: invoices.map((i) => ({ id: i.id, docNumber: i.docNumber, balance: i.balance })),
      unapplied,
      names: { invoices: Object.fromEntries(invoices.map((i) => [i.id, i.docNumber ?? i.id])) },
    };
  };
  return defineWriteTool({
    id: QBO_TOOLS.paymentCreate,
    entity: "payment",
    description:
      "Record a payment received from a customer in QuickBooks: the customer or job, date, total received, payment method (by name, e.g. Check), reference number (e.g. the check's number), the account it was deposited to (Undeposited Funds if none) and the invoices it pays with the amount on each, with a reference marked in its private note. What the lines don't take stays a credit on the customer's account; no lines records it wholly as a credit. Refused if the lines take more than was received or more than an invoice's open balance, an invoice is another customer's, or a payment with the same mark or reference number from the customer is there. Sends nothing to the customer.",
    verb: "create",
    // R5: none until a qbo.payment.void tool is registered; delete stays off (docs/plan.md §9).
    undo: { kind: "none" },
    summary: "Recorded a payment of {{total}} from a customer",
    amount: { path: "totalAmount", currencyPath: "currency", currency: "USD" },
    display: paymentCreateDisplay,
    counterparty: { kind: "customer", path: "before.customer" },
    input: PaymentCreateInput,
    output: z.object({
      id: z.string(),
      syncToken: z.string(),
      total: DecimalString,
      unapplied: DecimalString,
      applied: z.array(z.object({ invoiceId: z.string(), amount: DecimalString })),
      alreadyDone: z.boolean(),
    }),
    testOutput: (input) => ({
      ...QBO_STAND_IN,
      total: input.totalAmount,
      unapplied: paymentSplit(input).unapplied,
      applied: input.lines,
    }),
    // DECISION: a new payment has no prior state; `before` keeps what the card names (the
    // customer, the method, where it went, each invoice's open balance before it, the credit left).
    beforeSchema: z.object({
      customer: Named,
      paymentMethod: Named.nullable(),
      depositTo: z.string(),
      invoices: z.array(
        z.object({ id: z.string(), docNumber: z.string().nullable(), balance: DecimalString }),
      ),
      unapplied: DecimalString,
      names: z.object({ invoices: z.record(z.string(), z.string()) }),
    }),
    async before(input, ctx) {
      const client = await clientFor(ctx);
      paymentSplit(input);
      const live = await customerPayments(client, input.customerId);
      // As for a new invoice: only right before writing (the action's key) can a payment with the
      // mark be this change's own earlier write, whose invoices it has already paid down.
      const ours = "idempotencyKey" in ctx && live.some((r) => ourPayment(r, input));
      if (!ours) {
        const dup = duplicatePayment(live, input);
        if (dup) throw dup;
      }
      return look(client, input, !ours);
    },
    async run(input, ctx) {
      const client = await clientFor(ctx);
      paymentSplit(input);
      const live = await customerPayments(client, input.customerId);
      const out = (raw: unknown, alreadyDone: boolean) => {
        const p = toPayment(raw);
        return {
          id: p.id,
          syncToken: p.syncToken,
          total: p.total,
          unapplied:
            p.unapplied ??
            sum([
              p.total,
              dec(sum(p.applied.map((a) => a.amount)))
                .negated()
                .toString(),
            ]),
          applied: p.applied,
          alreadyDone,
        };
      };
      const ours = live.find((r) => ourPayment(r, input));
      if (ours) {
        ctx.logger.info("payment already recorded", { id: String(ours.Id) });
        return out(ours, true);
      }
      const dup = duplicatePayment(live, input);
      if (dup) throw dup;
      const { paymentMethod } = await look(client, input, true);
      const body = {
        CustomerRef: { value: input.customerId },
        TxnDate: input.txnDate,
        TotalAmt: wire(input.totalAmount),
        ...(input.currency ? { CurrencyRef: { value: input.currency } } : {}),
        ...(paymentMethod ? { PaymentMethodRef: { value: paymentMethod.id } } : {}),
        ...(input.referenceNumber ? { PaymentRefNum: input.referenceNumber } : {}),
        ...(input.depositToAccountId
          ? { DepositToAccountRef: { value: input.depositToAccountId } }
          : {}),
        // The same mark as an invoice's (`paymentMark` is `invoiceMark`'s form).
        PrivateNote: invoiceNote(input.privateNote, input.reference),
        // UNCHECKED (NOTES.md): a payment with no lines is left unapplied (a credit), never
        // applied to the customer's open invoices by QuickBooks itself.
        Line: input.lines.map((l) => ({
          Amount: wire(l.amount),
          LinkedTxn: [{ TxnId: l.invoiceId, TxnType: "Invoice" }],
        })),
      };
      ctx.logger.info("recording a payment", { lines: input.lines.length });
      const answer = (await client.post("/payment", body, {
        requestid: await qboRequestId(ctx.idempotencyKey),
      })) as Record<string, unknown>;
      const made = out(answer.Payment, false);
      const asked = new Map(input.lines.map((l) => [l.invoiceId, dec(l.amount)]));
      const appliedAsAsked =
        made.applied.length === asked.size &&
        made.applied.every((a) => asked.get(a.invoiceId)?.equals(dec(a.amount)) === true);
      if (!dec(made.total).equals(dec(input.totalAmount)) || !appliedAsAsked) {
        // QuickBooks applied the payment otherwise than asked: a person looks at it.
        throw new QboApiError(
          502,
          "PAYMENT_CHANGED",
          `QuickBooks recorded payment ${made.id} for ${made.total} applied otherwise than asked; check it`,
          false,
        );
      }
      return made;
    },
  });
}

/** The sales writes (owner, 2026-11-29). */
export function qboSalesTools(clientFor: ClientFor): ToolDefinition[] {
  return [
    customerCreateTool(clientFor),
    itemCreateTool(clientFor),
    invoiceCreateTool(clientFor),
    paymentCreateTool(clientFor),
  ];
}
