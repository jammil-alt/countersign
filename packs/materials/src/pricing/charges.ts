// Recording and reading charges (owner, 2026-12-02): a bill's freight, surcharges, fees, tax,
// discounts and credits, each a price observation on the client's charge item for its kind (the
// fixed list in ../catalog/charges.ts), with the bill's goods subtotal and the charge's share of it.
// The vendor's own label is a vendor item under that charge item. Charges are never compared like
// goods: `unitPriced()` leaves them out of every unit-price reader.
// Kept apart from ../catalog/charges.ts (pure, read by the parsers' keys) so the parsers import no
// database code.

import { dec } from "@countersign/core";
import { type Tx, vendor } from "@countersign/db";
import { and, desc, eq, gte, isNotNull, isNull, lte, sql } from "drizzle-orm";
import {
  type ChargeKind,
  type ChargeRow,
  type ChargeSummary,
  chargeKind,
  chargeSpec,
  emptyCharge,
  signedAmount,
  subtotalPct,
  summarizeCharges,
} from "../catalog/charges";
import { notRetired } from "../catalog/store";
import { catalogItem, priceObservation } from "../schema";
import { createVendorItem } from "../vendor/store";

export const chargeSignature = (kind: ChargeKind) => `charges|kind=${kind}`;

/** The client's charge item for a kind, made on first use from the fixed list. */
export async function chargeItem(
  tx: Tx,
  tenantId: string,
  kind: ChargeKind,
  by: { agentVersionId: string } | { userId: string },
): Promise<{ item: typeof catalogItem.$inferSelect; created: boolean }> {
  const signature = chargeSignature(kind);
  const [row] = await tx
    .insert(catalogItem)
    .values({
      tenantId,
      category: "charges",
      canonicalName: chargeSpec(kind).name,
      attributes: { kind },
      standardUom: "each",
      keySignature: signature,
      ...("agentVersionId" in by
        ? { createdByAgentVersionId: by.agentVersionId || null }
        : { createdByUserId: by.userId }),
      ext: { parsedBy: "charges" },
    })
    .onConflictDoNothing()
    .returning();
  if (row) return { item: row, created: true };
  const [existing] = await tx
    .select()
    .from(catalogItem)
    .where(
      and(
        eq(catalogItem.tenantId, tenantId),
        eq(catalogItem.keySignature, signature),
        isNull(catalogItem.mergedIntoId),
        notRetired(),
      ),
    )
    .limit(1);
  if (!existing) throw new Error("charge item insert returned nothing");
  return { item: existing, created: false };
}

/**
 * The kind this vendor's label was filed under before, so the same label classifies the same way
 * every time (a person may have moved it; the rules may since have changed).
 */
async function kindFiledBefore(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  label: string,
): Promise<ChargeKind | null> {
  const [row] = await tx
    .select({ kind: sql<string>`${priceObservation.ext} ->> 'charge'` })
    .from(priceObservation)
    .where(
      and(
        eq(priceObservation.tenantId, tenantId),
        eq(priceObservation.vendorId, vendorId),
        sql`${priceObservation.ext} ? 'charge'`,
        sql`upper(btrim(${priceObservation.ext} ->> 'label')) = ${label.trim().toUpperCase()}`,
      ),
    )
    .orderBy(desc(priceObservation.createdAt))
    .limit(1);
  return (row?.kind as ChargeKind | undefined) ?? null;
}

export interface ChargeInput {
  vendorId: string;
  /** The vendor's own words for it ("DEL CHG"), kept as the vendor item's name. */
  label: string;
  /** Other words that classify it: a QuickBooks item or account name. */
  context?: readonly (string | null | undefined)[];
  /** As printed; a credit kind is stored negative whatever its sign. */
  amount: string;
  /** The bill's goods subtotal (its lines before freight, surcharges and tax); null if unknown. */
  goodsSubtotal: string | null;
  observedOn: string;
  currency: string;
  /** Where it came from: a document line, a bill line (raw record and line id), or a reading's totals. */
  docLineId?: string | null;
  transactionId?: string | null;
  rawRecordId?: string | null;
  rawLineId?: string | null;
  chargeRef?: string | null;
  source: "document" | "qbo_bill";
  /** A kind already decided (a person's, or the agent's from the fixed list). */
  kind?: ChargeKind | null;
}

export interface RecordedCharge {
  kind: ChargeKind;
  catalogItemId: string;
  vendorItemId: string;
  observationId: string | null;
  amount: string;
  goodsSubtotal: string | null;
  subtotalPct: string | null;
}

/**
 * Records one charge: its kind (the label as filed before, else the rules, else a credit for a
 * negative amount, else "other charge"), the charge item and the vendor's item for the label, and
 * the observation with the goods subtotal and its share. Null when the charge is empty (zero,
 * free, included). Recording the same line or reference again adds nothing.
 */
// DECISION: the rules decide every line found to be a charge (they are what find it), so no model
// is asked here; a line they don't find goes through goods matching, where the Master item
// manager may file it under a charge from the fixed list (`create_item`'s `chargeKind`).
export async function recordCharge(
  tx: Tx,
  tenantId: string,
  input: ChargeInput,
  by: { agentVersionId: string } | { userId: string },
): Promise<RecordedCharge | null> {
  if (dec(input.amount).isZero() || emptyCharge(input.label)) return null;
  const kind =
    input.kind ??
    (await kindFiledBefore(tx, tenantId, input.vendorId, input.label)) ??
    // The vendor's own words first; a QuickBooks item or account name only when they say nothing.
    chargeKind(input.label) ??
    chargeKind(...(input.context ?? [])) ??
    (dec(input.amount).isNegative() ? "credit_return" : "other_charge");
  const { item } = await chargeItem(tx, tenantId, kind, by);
  const { item: vi } = await createVendorItem(
    tx,
    tenantId,
    {
      vendorId: input.vendorId,
      catalogItemId: item.id,
      name: input.label.trim() || chargeSpec(kind).name,
      vendorUom: "each",
      stdPerVendorUom: "1",
      currency: input.currency,
      origin: input.source === "qbo_bill" ? "qbo_bill" : undefined,
    },
    by,
  );
  const amount = signedAmount(kind, input.amount);
  const pct = subtotalPct(amount, input.goodsSubtotal);
  const [row] = await tx
    .insert(priceObservation)
    .values({
      tenantId,
      catalogItemId: item.id,
      vendorId: input.vendorId,
      vendorItemId: vi.id,
      observedOn: input.observedOn,
      unitPriceStd: amount,
      qtyStd: "1",
      standardUom: "each",
      currency: input.currency,
      docLineId: input.docLineId ?? null,
      transactionId: input.transactionId ?? null,
      rawRecordId: input.rawRecordId ?? null,
      rawLineId: input.rawLineId ?? null,
      chargeRef: input.chargeRef ?? null,
      goodsSubtotal: input.goodsSubtotal,
      subtotalPct: pct,
      agentVersionId: "agentVersionId" in by ? by.agentVersionId || null : null,
      ext: { source: input.source, charge: kind, label: input.label.trim() },
    })
    .onConflictDoNothing()
    .returning({ id: priceObservation.id });
  return {
    kind,
    catalogItemId: item.id,
    vendorItemId: vi.id,
    observationId: row?.id ?? null,
    amount,
    goodsSubtotal: input.goodsSubtotal,
    subtotalPct: pct,
  };
}

/** Each vendor's charges by kind, and each kind across vendors, for bills dated `from`..`to`. */
export async function chargesSummary(
  tx: Tx,
  tenantId: string,
  range: { from: string; to: string },
): Promise<ChargeSummary & { from: string; to: string; sources: string[] }> {
  const rows = await tx
    .select({
      id: priceObservation.id,
      vendorId: priceObservation.vendorId,
      vendor: vendor.name,
      kind: sql<string>`${priceObservation.ext} ->> 'charge'`,
      amount: priceObservation.unitPriceStd,
      currency: priceObservation.currency,
      subtotalPct: priceObservation.subtotalPct,
    })
    .from(priceObservation)
    .leftJoin(
      vendor,
      and(eq(vendor.id, priceObservation.vendorId), eq(vendor.tenantId, priceObservation.tenantId)),
    )
    .where(
      and(
        eq(priceObservation.tenantId, tenantId),
        isNotNull(sql`${priceObservation.ext} ->> 'charge'`),
        gte(priceObservation.observedOn, range.from),
        lte(priceObservation.observedOn, range.to),
      ),
    );
  const charges: ChargeRow[] = rows.map((r) => ({
    vendorId: r.vendorId,
    vendor: r.vendor,
    kind: r.kind as ChargeKind,
    amount: r.amount,
    currency: r.currency,
    subtotalPct: r.subtotalPct,
  }));
  return { ...summarizeCharges(charges), ...range, sources: rows.map((r) => r.id) };
}
