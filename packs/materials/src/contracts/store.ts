// Vendor contracts (docs/plan.md §1.104): a vendor's contract or agreed price sheet with this
// client, kept in the Purchasing area. Its terms are a `vendor_contract` row; its item prices are
// the vendor's catalog (`vendor_item`), each agreed price a list price that names the contract,
// written by the price list import (one path for a vendor's prices, §1.88). Saving the same
// contract again (the same vendor and start date) updates it. Nothing here calls a model.

import { findOrCreateVendor, findVendor } from "@countersign/connectors";
import { dec, toNumeric } from "@countersign/core";
import { type Tx, vendor } from "@countersign/db";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { createItem } from "../catalog/store";
import type { ContractPrice } from "../pricing/contract";
import { RATE_UOMS, readUom } from "../pricing/uom";
import type { StandardUom } from "../schema";
import {
  type ExpenseTerm,
  type FreightTerm,
  type OtherTerm,
  type RateRule,
  type RateRuleKind,
  type RateRuleWhen,
  type ServiceTerms,
  vendorContract,
  vendorItem,
} from "../schema";
import { type ImportResult, importPriceListRows, type PriceListRow } from "../vendor/import";
import { type VendorItemCreator, VendorItemError } from "../vendor/store";

export type ContractRow = typeof vendorContract.$inferSelect;

/** A contract row as the rules and tools read it. */
export function contractTerms(r: ContractRow) {
  return {
    id: r.id,
    vendorId: r.vendorId,
    name: r.name,
    effectiveFrom: r.effectiveFrom,
    effectiveTo: r.effectiveTo,
    paymentTerms: r.paymentTerms,
    netDays: r.netDays,
    earlyPayDiscountPct: r.earlyPayDiscountPct,
    earlyPayDays: r.earlyPayDays,
    freight: r.freight,
    minOrderAmount: r.minOrderAmount,
    currency: r.currency,
    documentId: r.documentId,
    sources: r.sources,
    leadTimeDays: r.leadTimeDays,
    deliveryTerms: r.deliveryTerms,
    autoRenew: r.autoRenew,
    renewalNoticeDays: r.renewalNoticeDays,
    terminationNoticeDays: r.terminationNoticeDays,
    priceHoldUntil: r.priceHoldUntil,
    maxIncreasePct: r.maxIncreasePct,
    rateRules: r.rateRules,
    multiplierCap: r.multiplierCap,
    serviceTerms: r.serviceTerms,
    minBillableHours: r.minBillableHours,
    notToExceedAmount: r.notToExceedAmount,
    expenses: r.expenses,
    expensesMarkupPct: r.expensesMarkupPct,
    coversAllItems: r.coversAllItems,
    otherTerms: r.otherTerms,
  };
}

/** A contract as the tools show it: the rules' terms and the ones only shown. */
export type ContractView = ReturnType<typeof contractTerms>;

/** The vendor's contracts, newest start first. */
export async function vendorContracts(
  tx: Tx,
  tenantId: string,
  vendorId: string,
): Promise<ContractView[]> {
  const rows = await tx
    .select()
    .from(vendorContract)
    .where(and(eq(vendorContract.tenantId, tenantId), eq(vendorContract.vendorId, vendorId)))
    .orderBy(desc(vendorContract.effectiveFrom));
  return rows.map(contractTerms);
}

export interface AgreedPrice extends ContractPrice {
  contractId: string;
  sku: string | null;
  name: string;
  priceOn: string | null;
  currency: string;
}

/** The agreed prices of these contracts: the active vendor items whose list price names one. */
export async function agreedPrices(
  tx: Tx,
  tenantId: string,
  contractIds: readonly string[],
): Promise<AgreedPrice[]> {
  if (contractIds.length === 0) return [];
  const rows = await tx
    .select()
    .from(vendorItem)
    .where(
      and(
        eq(vendorItem.tenantId, tenantId),
        inArray(vendorItem.contractId, [...contractIds]),
        eq(vendorItem.status, "active"),
      ),
    )
    .orderBy(asc(vendorItem.sku), asc(vendorItem.id));
  return rows.flatMap((r) =>
    r.listPrice && r.contractId
      ? [
          {
            contractId: r.contractId,
            vendorItemId: r.id,
            catalogItemId: r.catalogItemId,
            sku: r.sku,
            name: r.name,
            price: r.listPrice,
            priceOn: r.listPriceOn,
            vendorUom: r.vendorUom,
            stdPerVendorUom: r.stdPerVendorUom,
            toleranceAmount: r.priceToleranceAmount,
            tolerancePct: r.priceTolerancePct,
            currency: r.currency,
          },
        ]
      : [],
  );
}

/** What a contract says, as a person or the contract reading gives it. */
export interface ContractInput {
  name: string;
  effectiveFrom: string;
  effectiveTo?: string | null | undefined;
  paymentTerms?: string | null | undefined;
  netDays?: number | null | undefined;
  earlyPayDiscountPct?: string | null | undefined;
  earlyPayDays?: number | null | undefined;
  freight?: FreightTerm | undefined;
  minOrderAmount?: string | null | undefined;
  currency?: string | undefined;
  notes?: string | null | undefined;
  // 0110
  leadTimeDays?: number | null | undefined;
  deliveryTerms?: string | null | undefined;
  autoRenew?: boolean | null | undefined;
  renewalNoticeDays?: number | null | undefined;
  terminationNoticeDays?: number | null | undefined;
  priceHoldUntil?: string | null | undefined;
  maxIncreasePct?: string | null | undefined;
  /** Rate rules as read: the items each applies to by their names or SKUs on the contract. */
  rateRules?: readonly RateRuleInput[] | undefined;
  multiplierCap?: string | null | undefined;
  serviceTerms?: ServiceTerms | null | undefined;
  minBillableHours?: string | null | undefined;
  notToExceedAmount?: string | null | undefined;
  expenses?: ExpenseTerm | undefined;
  expensesMarkupPct?: string | null | undefined;
  coversAllItems?: boolean | undefined;
  otherTerms?: readonly OtherTerm[] | undefined;
}

/** A rate rule as the contract reading gives it: `appliesTo` names the contract's items. */
export interface RateRuleInput {
  kind: RateRuleKind;
  name: string;
  value: string;
  when?: RateRuleWhen | null | undefined;
  words?: readonly string[] | undefined;
  states?: readonly string[] | undefined;
  appliesTo?: readonly string[] | undefined;
}

/**
 * The rules with their items named by vendor item id: each name or SKU in `appliesTo` matched,
 * case and spacing aside, to an item saved with the contract. A name that matches none is listed.
 */
// DECISION: a rule names items as the contract does ("Standard labor", "Trip charge — Zone 1"); an
// unmatched name is listed for the person approving the save, never guessed. A rule whose names
// all miss keeps no items, so it applies to the rates per hour or day only.
export function resolveRateRules(
  rules: readonly RateRuleInput[],
  rows: readonly { sku: string | null; name: string | null; vendorItemId: string | null }[],
): { rules: RateRule[]; unmatched: string[] } {
  const norm = (v: string) =>
    v
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const unmatched: string[] = [];
  const out = rules.map((r) => {
    const ids = new Set<string>();
    for (const name of r.appliesTo ?? []) {
      const hits = rows.filter(
        (row) =>
          row.vendorItemId !== null &&
          [row.sku, row.name].some((v) => v !== null && norm(v) === norm(name)),
      );
      if (hits.length === 0) unmatched.push(`${r.name}: ${name}`);
      for (const h of hits) ids.add(h.vendorItemId as string);
    }
    return {
      kind: r.kind,
      name: r.name.trim().slice(0, 100),
      value: dec(r.value).toString(),
      ...(r.kind === "multiplier" && r.when ? { when: r.when } : {}),
      words: [...new Set((r.words ?? []).map((w) => w.trim().slice(0, 40)).filter(Boolean))],
      states: [...new Set((r.states ?? []).map((st) => st.trim().toUpperCase()))],
      vendorItemIds: [...ids],
    };
  });
  return { rules: out, unmatched };
}

export interface SaveContractInput {
  tenantId: string;
  /** The vendor by id, else by name (found by name or alias, added when new). */
  vendorId?: string | null | undefined;
  vendorName?: string | null | undefined;
  /** The signed contract or price sheet it was read from. */
  documentId?: string | null | undefined;
  contract: ContractInput;
  /** Its item prices, as price list rows (`listPrice` is the agreed price). */
  items: readonly PriceListRow[];
  /** The records it was read from (invariant 10). */
  sources?: readonly string[] | undefined;
  by: VendorItemCreator;
}

export interface SavedContract {
  contract: ContractRow;
  /** Items a rate rule names that the contract's items don't have ("Weekend: Standard labor"). */
  unmatchedRateItems: string[];
  created: boolean;
  vendorId: string;
  vendorName: string;
  vendorCreated: boolean;
  prices: ImportResult;
}

/**
 * Saves a vendor's contract and its agreed prices in the caller's transaction: the terms (one row
 * per vendor and start date, updated when saved again), then its items through the price list
 * import, each price dated the contract's start and naming the contract.
 */
export async function saveContract(tx: Tx, input: SaveContractInput): Promise<SavedContract> {
  const { tenantId } = input;
  let vendorRow: { id: string; name: string } | null = null;
  let vendorCreated = false;
  if (input.vendorId) {
    const [v] = await tx
      .select({ id: vendor.id, name: vendor.name })
      .from(vendor)
      .where(and(eq(vendor.id, input.vendorId), eq(vendor.tenantId, tenantId)))
      .limit(1);
    vendorRow = v ?? null;
  } else if (input.vendorName?.trim()) {
    const known = await findVendor(tx, tenantId, input.vendorName);
    vendorRow = known ?? (await findOrCreateVendor(tx, tenantId, input.vendorName));
    vendorCreated = !known && vendorRow !== null;
  }
  if (!vendorRow) throw new VendorItemError("not_found", "the contract's vendor isn't known");
  const c = input.contract;
  if (c.effectiveTo && c.effectiveTo < c.effectiveFrom) {
    throw new VendorItemError("bad_input", "a contract can't end before it starts");
  }
  const by =
    "agentVersionId" in input.by
      ? { createdByAgentVersionId: input.by.agentVersionId || null }
      : { createdByUserId: input.by.userId };
  const fields = {
    name: c.name.trim().slice(0, 300),
    effectiveTo: c.effectiveTo ?? null,
    paymentTerms: c.paymentTerms?.trim().slice(0, 300) || null,
    netDays: c.netDays ?? null,
    earlyPayDiscountPct:
      c.earlyPayDiscountPct && c.earlyPayDays !== null && c.earlyPayDays !== undefined
        ? dec(c.earlyPayDiscountPct).toFixed(2)
        : null,
    earlyPayDays:
      c.earlyPayDiscountPct && c.earlyPayDays !== null && c.earlyPayDays !== undefined
        ? c.earlyPayDays
        : null,
    freight: c.freight ?? "unknown",
    minOrderAmount: c.minOrderAmount ? toNumeric(c.minOrderAmount) : null,
    currency: c.currency ?? "USD",
    documentId: input.documentId ?? null,
    sources: [
      ...new Set([...(input.documentId ? [input.documentId] : []), ...(input.sources ?? [])]),
    ],
    notes: c.notes?.trim() || null,
    leadTimeDays: c.leadTimeDays ?? null,
    deliveryTerms: c.deliveryTerms?.trim().slice(0, 500) || null,
    autoRenew: c.autoRenew ?? null,
    renewalNoticeDays: c.renewalNoticeDays ?? null,
    terminationNoticeDays: c.terminationNoticeDays ?? null,
    priceHoldUntil: c.priceHoldUntil ?? null,
    maxIncreasePct: c.maxIncreasePct ? dec(c.maxIncreasePct).toFixed(2) : null,
    multiplierCap: c.multiplierCap ? dec(c.multiplierCap).toFixed(2) : null,
    serviceTerms: c.serviceTerms ?? null,
    minBillableHours: c.minBillableHours ? dec(c.minBillableHours).toFixed(2) : null,
    notToExceedAmount: c.notToExceedAmount ? toNumeric(c.notToExceedAmount) : null,
    // DECISION: a markup with no percent reads as the contract not saying (the check would refuse
    // it); a percent without a markup is dropped.
    expenses:
      c.expenses === "markup" && !c.expensesMarkupPct ? "unknown" : (c.expenses ?? "unknown"),
    expensesMarkupPct:
      c.expenses === "markup" && c.expensesMarkupPct ? dec(c.expensesMarkupPct).toFixed(2) : null,
    coversAllItems: c.coversAllItems ?? false,
    otherTerms: (c.otherTerms ?? []).map((t) => ({
      topic: t.topic.trim().slice(0, 100),
      text: t.text.trim().slice(0, 2000),
      ...(t.page != null ? { page: t.page } : {}),
    })),
  };
  const [existing] = await tx
    .select({ id: vendorContract.id })
    .from(vendorContract)
    .where(
      and(
        eq(vendorContract.tenantId, tenantId),
        eq(vendorContract.vendorId, vendorRow.id),
        eq(vendorContract.effectiveFrom, c.effectiveFrom),
      ),
    )
    .for("update");
  const [row] = existing
    ? await tx
        .update(vendorContract)
        .set({ ...fields, updatedAt: new Date() })
        .where(and(eq(vendorContract.id, existing.id), eq(vendorContract.tenantId, tenantId)))
        .returning()
    : await tx
        .insert(vendorContract)
        .values({
          tenantId,
          vendorId: vendorRow.id,
          effectiveFrom: c.effectiveFrom,
          ...fields,
          ...by,
        })
        .returning();
  if (!row) throw new Error("contract save returned nothing");
  const prices = await importPriceListRows(tx, {
    tenantId,
    vendorId: vendorRow.id,
    rows: input.items,
    listPriceOn: c.effectiveFrom,
    by: input.by,
    testRun: false,
    contractId: row.id,
  });
  // §1.254: the rate rules once the contract's items have ids.
  const rates = resolveRateRules(c.rateRules ?? [], prices.rows);
  const [saved] = await tx
    .update(vendorContract)
    .set({ rateRules: rates.rules })
    .where(and(eq(vendorContract.id, row.id), eq(vendorContract.tenantId, tenantId)))
    .returning();
  return {
    contract: saved ?? row,
    unmatchedRateItems: rates.unmatched,
    created: !existing,
    vendorId: vendorRow.id,
    vendorName: vendorRow.name,
    vendorCreated,
    prices,
  };
}

/**
 * §1.256: a person's save of a contract in the back office (the "contract-save" action): as
 * `saveContract`, and an item no master item is known for is added to the master list first, as
 * an `other` item by its name, in its unit when it is per hour, day, month or load (a service
 * contract's labor, trips and fees), then the contract saved again with it. A master item with the
 * same name is the one used (`createItem` keeps one per key).
 */
// DECISION: only a person's save adds master items (the audit row names them); an agent's save
// lists unplaced rows for the Master item manager, as before.
export async function saveContractAddingItems(
  tx: Tx,
  input: SaveContractInput & { by: { userId: string } },
): Promise<SavedContract & { itemsAdded: number }> {
  const first = await saveContract(tx, input);
  const unplaced = first.prices.rows.filter((r) => r.outcome === "unplaced");
  if (unplaced.length === 0) return { ...first, itemsAdded: 0 };
  const items = [...input.items];
  let added = 0;
  for (const r of unplaced) {
    const row = items[r.rowNo - 1];
    const name = (row?.name ?? row?.description ?? "").trim();
    if (!row || !name) continue;
    const unit = readUom(row.vendorUom) as StandardUom | null;
    const made = await createItem(
      tx,
      input.tenantId,
      {
        normalized: name.toUpperCase(),
        category: "other",
        attributes: { description: name.toLowerCase() },
        standardUom: unit && RATE_UOMS.has(unit) ? unit : "each",
        complete: true,
        missing: [],
        parsedBy: "rules",
      },
      input.by,
      { vendorNeutral: true },
    );
    if (made.created) added++;
    items[r.rowNo - 1] = { ...row, catalogItemId: made.item.id };
  }
  const second = await saveContract(tx, { ...input, items });
  return { ...second, itemsAdded: added };
}
