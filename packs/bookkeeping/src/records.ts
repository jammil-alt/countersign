// The Bookkeeping area's record types (docs/step-model-plan.md §10f): bank and card transactions
// from the bank feed (Find, Get by id and Update of custom fields only; the feed adds and changes
// the rest), receipts kept until their transaction is found, and the client's booking rules.

import { type RecordStore, RecordType } from "@countersign/core";
import { type Tx, tableRecordStore } from "@countersign/db";
import { bankTxn, bookingRule, receipt } from "./schema";

export const BANK_TRANSACTION_RECORD_TYPE: RecordType = RecordType.parse({
  id: "bank_transaction",
  name: "Bank transaction",
  plural: "Bank transactions",
  area: "bookkeeping",
  about: "One bank or card transaction from the bank feed, as booked or proposed.",
  fields: [
    { name: "txnDate", type: "date", required: true },
    {
      name: "amount",
      type: "money",
      required: true,
      about: "Always positive; direction says which way",
    },
    { name: "currency", type: "text", required: true },
    { name: "direction", type: "text", required: true, about: "in or out" },
    { name: "payee", type: "text", required: false },
    { name: "description", type: "text", required: false },
    { name: "bankCategory", type: "text", required: false },
    { name: "status", type: "text", required: true, about: "Where it is in booking" },
  ],
  operations: { update: true },
});

/** A receipt someone sent in, kept until its bank or card transaction is found (owner, 2026-12-04). */
export const RECEIPT_RECORD_TYPE: RecordType = RecordType.parse({
  id: "receipt",
  name: "Receipt",
  plural: "Receipts",
  area: "bookkeeping",
  about: "A receipt someone sent in, kept until its bank or card transaction is found and booked.",
  fields: [
    { name: "documentId", type: "text", required: true, about: "The receipt's document" },
    { name: "merchant", type: "text", required: false },
    { name: "receiptDate", type: "date", required: false },
    { name: "total", type: "money", required: true },
    { name: "currency", type: "text", required: true },
    { name: "paidWith", type: "text", required: false, about: "A card's brand and last 4, cash" },
    { name: "memo", type: "text", required: false, about: "What it was for, from the sender" },
    { name: "project", type: "text", required: false, about: "The project's id in QuickBooks" },
    { name: "class", type: "text", required: false, about: "The class's id in QuickBooks" },
    { name: "contactId", type: "text", required: false, about: "Who sent it" },
    {
      name: "status",
      type: "text",
      required: true,
      about: "unmatched, matched, booked or dismissed",
    },
    {
      name: "bankTransactionId",
      type: "record",
      record: "bank_transaction",
      required: false,
    },
    { name: "createdAt", type: "date", required: true, about: "When it was sent in" },
  ],
  keys: ["documentId"],
  links: [{ name: "bankTransaction", to: "bank_transaction", field: "bankTransactionId" }],
  operations: { create: true, update: true },
  writable: [
    "documentId",
    "merchant",
    "receiptDate",
    "total",
    "currency",
    "paidWith",
    "memo",
    "project",
    "class",
    "contactId",
    "status",
    "bankTransactionId",
  ],
});

/**
 * One of the client's booking rules: a payee, the bank's category or words in the description (and
 * optionally an amount range) booked to one account (owner, 2026-12-04: "a long list" of rules).
 */
export const BOOKING_RULE_RECORD_TYPE: RecordType = RecordType.parse({
  id: "booking_rule",
  name: "Booking rule",
  plural: "Booking rules",
  area: "bookkeeping",
  about:
    "How the client books a payee or a kind of bank transaction: its account, project and class.",
  fields: [
    { name: "payee", type: "text", required: false, about: "The payee, normalised" },
    { name: "bankCategory", type: "text", required: false, about: "The bank's category" },
    { name: "words", type: "text", required: false, about: "Words the description must have" },
    { name: "minAmount", type: "money", required: false },
    { name: "maxAmount", type: "money", required: false },
    { name: "direction", type: "text", required: true, about: "in or out" },
    { name: "ledgerAccountId", type: "text", required: true, about: "The account it books to" },
    { name: "project", type: "text", required: false, about: "The project's id in QuickBooks" },
    { name: "class", type: "text", required: false, about: "The class's id in QuickBooks" },
    { name: "memo", type: "text", required: false },
    { name: "source", type: "text", required: true, about: "person or learned" },
    { name: "active", type: "yes_no", required: true },
    { name: "hits", type: "number", required: true, about: "How many times it was used" },
  ],
  // DECISION: Find and Create only. A rule is turned off by a person's correction (the pack's own
  // code), never changed in place, so what booked a transaction stays readable.
  operations: { create: true },
  writable: [
    "payee",
    "bankCategory",
    "words",
    "minAmount",
    "maxAmount",
    "direction",
    "ledgerAccountId",
    "project",
    "class",
    "memo",
    "source",
  ],
  customFields: false,
});

export const BOOKKEEPING_RECORD_TYPES: readonly RecordType[] = [
  BANK_TRANSACTION_RECORD_TYPE,
  RECEIPT_RECORD_TYPE,
  BOOKING_RULE_RECORD_TYPE,
];

export const BOOKKEEPING_RECORD_STORES: readonly RecordStore<Tx>[] = [
  tableRecordStore({
    type: BANK_TRANSACTION_RECORD_TYPE,
    table: bankTxn,
    id: bankTxn.id,
    tenantId: bankTxn.tenantId,
    ext: bankTxn.ext,
    order: bankTxn.txnDate,
    columns: {
      txnDate: bankTxn.txnDate,
      amount: bankTxn.amount,
      currency: bankTxn.currency,
      direction: bankTxn.direction,
      payee: bankTxn.payee,
      description: bankTxn.description,
      bankCategory: bankTxn.bankCategory,
      status: bankTxn.status,
    },
  }),
  tableRecordStore({
    type: RECEIPT_RECORD_TYPE,
    table: receipt,
    id: receipt.id,
    tenantId: receipt.tenantId,
    ext: receipt.ext,
    order: receipt.createdAt,
    agentVersionId: receipt.agentVersionId,
    columns: {
      documentId: receipt.documentId,
      merchant: receipt.merchant,
      receiptDate: receipt.receiptDate,
      total: receipt.total,
      currency: receipt.currency,
      paidWith: receipt.paidWith,
      memo: receipt.memo,
      project: receipt.customerRef,
      class: receipt.classRef,
      contactId: receipt.contactId,
      status: receipt.status,
      bankTransactionId: receipt.bankTxnId,
      createdAt: receipt.createdAt,
    },
  }),
  tableRecordStore({
    type: BOOKING_RULE_RECORD_TYPE,
    table: bookingRule,
    id: bookingRule.id,
    tenantId: bookingRule.tenantId,
    ext: bookingRule.ext,
    order: bookingRule.updatedAt,
    agentVersionId: bookingRule.agentVersionId,
    columns: {
      payee: bookingRule.payeeKey,
      bankCategory: bookingRule.bankCategory,
      words: bookingRule.words,
      minAmount: bookingRule.minAmount,
      maxAmount: bookingRule.maxAmount,
      direction: bookingRule.direction,
      ledgerAccountId: bookingRule.ledgerAccountId,
      project: bookingRule.customerRef,
      class: bookingRule.classRef,
      memo: bookingRule.memo,
      source: bookingRule.source,
      active: bookingRule.active,
      hits: bookingRule.hits,
    },
  }),
];
