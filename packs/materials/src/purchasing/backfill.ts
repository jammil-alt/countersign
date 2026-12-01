// Prices from QuickBooks bills (docs/plan.md §1.67, `materials.backfill-from-bills`): the bills the
// QuickBooks sync already stored (a raw record per version, and the transaction mapped from it)
// become catalog matches and price observations, for a range of dates. Deterministic matching
// only (the vendor's alias, then its catalog, then the rules; a new item when the rules say so and
// every key attribute is stated). Each priced line fills the vendor catalog (§1.189). Lines the rules aren't sure of are counted and listed for review, never
// guessed. Idempotent: one observation per bill line, so a re-run adds nothing twice.
// What it can't use (account lines, lines without a quantity) is in packs/materials/NOTES.md.
// C2.4 (docs/plan.md §1.205): a matched line's QuickBooks item becomes its catalog item's, when it
// has none, so purchase orders order it as that item.

import { dec, type QboLine, QboTransactionRaw, qboAmount, toNumeric } from "@countersign/core";
import { type Db, rawRecord, transaction, vendor, withTenant } from "@countersign/db";
import { and, asc, eq, gt, gte, inArray, isNotNull, lte, or } from "drizzle-orm";
import { learnAlias, liveItem } from "../catalog/store";
import { convert, PACKAGING_UOMS } from "../pricing/uom";
import { priceObservation } from "../schema";
import type { NewItemLine } from "../vendor/pipeline";
import {
  createVendorItem,
  priceForVendorItem,
  recordLastPrice,
  resolveVendorItem,
  type VendorItemRow,
} from "../vendor/store";
import { matchText, type TextCandidate } from "./match-text";
import { keepQboItem } from "./qbo";
import type { PurchasingContext } from "./requests";

export const BACKFILL_DEFAULT_LIMIT = 200;

export interface BackfillReviewLine {
  transactionId: string;
  rawRecordId: string;
  lineId: string;
  description: string;
  candidates: TextCandidate[];
}

export interface BackfillResult {
  from: string;
  to: string;
  bills: number;
  lines: number;
  itemLines: number;
  /** Expense lines on an account, with no item or quantity: not priced. */
  accountLines: number;
  recorded: number;
  alreadyRecorded: number;
  matched: number;
  newItems: number;
  /** Vendor items this call added to the vendor catalog (§1.189). */
  newVendorItems: number;
  /** C2.4: catalog items this call tied to the QuickBooks item their bill line named. */
  qboItemsTied: number;
  needsReview: number;
  /** Item lines without a quantity or unit price, or with no conversion rule. */
  skipped: number;
  /** The unsure lines, at most 50, with their candidates. */
  review: BackfillReviewLine[];
  /**
   * §5.2, `newMasterItems: "list"`: lines new everywhere, at most 50, listed for the Master item
   * manager instead of made master items, and left unpriced so a later call prices them.
   */
  newItemLines: NewItemLine[];
  newItemLineCount: number;
  /** Where the next call starts when there are more bills in the range; null when done. */
  next: string | null;
  sources: string[];
}

const REVIEW_LIMIT = 50;

/** `yyyy-mm-dd:<transaction id>`: the last bill read, for the next call. */
function readCursor(after: string | undefined): { date: string; id: string } | null {
  if (!after) return null;
  const i = after.indexOf(":");
  if (i !== 10) return null;
  return { date: after.slice(0, 10), id: after.slice(11) };
}

function itemLine(l: QboLine): {
  description: string;
  qty: string;
  unitPrice: string;
  itemName: string | null;
} | null {
  const d = l.ItemBasedExpenseLineDetail;
  const itemName = d?.ItemRef?.name ?? null;
  const description = (l.Description ?? itemName ?? "").trim();
  if (!description || d?.Qty === undefined || d.UnitPrice === undefined) return null;
  const qty = qboAmount(d.Qty);
  const unitPrice = qboAmount(d.UnitPrice);
  if (!dec(qty).greaterThan(0) || dec(unitPrice).lessThan(0)) return null;
  return { description, qty, unitPrice, itemName };
}

/**
 * Reads the client's QuickBooks bills dated `from`..`to` (at most `limit` a call, oldest first) and
 * records a price for each matched item line. A test run matches and counts but writes nothing.
 */
export async function backfillFromBills(
  db: Db,
  ctx: PurchasingContext,
  input: {
    from: string;
    to: string;
    limit?: number | undefined;
    after?: string | undefined;
    newMasterItems?: "create" | "list" | undefined;
  },
): Promise<BackfillResult> {
  const limit = Math.min(Math.max(input.limit ?? BACKFILL_DEFAULT_LIMIT, 1), 500);
  const cursor = readCursor(input.after);
  const out: BackfillResult = {
    from: input.from,
    to: input.to,
    bills: 0,
    lines: 0,
    itemLines: 0,
    accountLines: 0,
    recorded: 0,
    alreadyRecorded: 0,
    matched: 0,
    newItems: 0,
    newVendorItems: 0,
    qboItemsTied: 0,
    needsReview: 0,
    skipped: 0,
    review: [],
    newItemLines: [],
    newItemLineCount: 0,
    next: null,
    sources: [],
  };
  // DECISION: one transaction a call, so a failure leaves nothing half-recorded; a call reads at
  // most 500 bills, and `next` continues the range.
  return withTenant(db, ctx.tenantId, async (tx) => {
    const filters = [
      eq(transaction.tenantId, ctx.tenantId),
      eq(transaction.connector, "qbo"),
      eq(transaction.kind, "bill"),
      isNotNull(transaction.vendorId),
      isNotNull(transaction.sourceRawRecordId),
      gte(transaction.txnDate, input.from),
      lte(transaction.txnDate, input.to),
    ];
    if (cursor) {
      filters.push(
        or(
          gt(transaction.txnDate, cursor.date),
          and(eq(transaction.txnDate, cursor.date), gt(transaction.id, cursor.id)),
        ) as NonNullable<ReturnType<typeof or>>,
      );
    }
    const bills = await tx
      .select({ t: transaction, raw: rawRecord, vendorName: vendor.name })
      .from(transaction)
      .innerJoin(
        rawRecord,
        and(
          eq(rawRecord.id, transaction.sourceRawRecordId),
          eq(rawRecord.tenantId, transaction.tenantId),
        ),
      )
      .leftJoin(
        vendor,
        and(eq(vendor.id, transaction.vendorId), eq(vendor.tenantId, transaction.tenantId)),
      )
      .where(and(...filters))
      .orderBy(asc(transaction.txnDate), asc(transaction.id))
      .limit(limit + 1);
    const page = bills.slice(0, limit);
    const last = page.at(-1);
    if (bills.length > limit && last) out.next = `${last.t.txnDate}:${last.t.id}`;
    // C2.4: each priced line's catalog item, so a line priced before items were tied ties now.
    const recorded = new Map(
      page.length === 0
        ? []
        : (
            await tx
              .select({
                transactionId: priceObservation.transactionId,
                line: priceObservation.rawLineId,
                catalogItemId: priceObservation.catalogItemId,
              })
              .from(priceObservation)
              .where(
                and(
                  eq(priceObservation.tenantId, ctx.tenantId),
                  isNotNull(priceObservation.rawLineId),
                  inArray(
                    priceObservation.transactionId,
                    page.map((b) => b.t.id),
                  ),
                ),
              )
          ).map((r) => [`${r.transactionId}:${r.line}`, r.catalogItemId] as const),
    );
    // DECISION (C2.4): the QuickBooks item the client booked a matched bill line to is its catalog
    // item's, kept only when the item has none (the first bill read wins; a person changes it).
    // Generic items ("Materials") tie too: that is how the client books them, so a PO books them
    // the same way. A test run keeps nothing.
    const tie = async (catalogItemId: string, l: QboLine) => {
      const qboItemId = l.ItemBasedExpenseLineDetail?.ItemRef?.value;
      if (ctx.testRun || !qboItemId || !/^[0-9]{1,20}$/.test(qboItemId)) return;
      if (await keepQboItem(tx, ctx.tenantId, catalogItemId, qboItemId)) out.qboItemsTied++;
    };
    for (const { t, raw, vendorName } of page) {
      if (raw.isDeleted || raw.entityType !== "Bill") continue;
      const parsed = QboTransactionRaw.safeParse(raw.payload);
      if (!parsed.success) continue;
      out.bills++;
      const bill = parsed.data;
      const currency = (bill.CurrencyRef?.value ?? "USD").toUpperCase();
      for (const [i, l] of (bill.Line ?? []).entries()) {
        if (l.DetailType === "AccountBasedExpenseLineDetail") {
          out.lines++;
          out.accountLines++;
          continue;
        }
        if (l.DetailType !== "ItemBasedExpenseLineDetail") continue;
        out.lines++;
        out.itemLines++;
        // DECISION: a line is known by QuickBooks' line id within the bill (its position when it
        // has none), across the bill's versions: a bill edited after its prices were recorded
        // keeps the first price.
        const lineId = l.Id ?? `#${i + 1}`;
        const priced = recorded.get(`${t.id}:${lineId}`);
        if (priced !== undefined) {
          out.alreadyRecorded++;
          // Its item may since have been merged into another: the live one is tied.
          const live = await liveItem(tx, ctx.tenantId, priced);
          if (live) await tie(live.id, l);
          continue;
        }
        const line = itemLine(l);
        if (!line) {
          out.skipped++;
          continue;
        }
        const vendorId = t.vendorId as string;
        const m = await matchText(tx, ctx.tenantId, {
          description: line.description,
          vendorId,
          // P-9: a person's import (the back office's action) makes items as that person.
          create:
            ctx.testRun || input.newMasterItems === "list"
              ? null
              : ctx.userId
                ? { userId: ctx.userId }
                : { agentVersionId: ctx.agentVersionId },
        });
        if (m.newEverywhere && input.newMasterItems === "list") {
          out.newItemLineCount++;
          if (out.newItemLines.length < REVIEW_LIMIT) {
            const ref = l.ItemBasedExpenseLineDetail?.ItemRef;
            out.newItemLines.push({
              lineRef: `${t.id}:${lineId}`,
              lineNo: null,
              vendorId,
              vendorName,
              description: line.description,
              // QuickBooks' item is the client's, not the vendor's SKU; bills give no unit.
              sku: null,
              qboItemId: ref?.value ?? null,
              qboItemName: ref?.name ?? null,
              unit: null,
              pack: null,
              qty: line.qty,
              unitPrice: line.unitPrice,
              currency,
            });
          }
          continue;
        }
        if (m.decision === "unsure" || !m.item) {
          out.needsReview++;
          if (out.review.length < REVIEW_LIMIT) {
            out.review.push({
              transactionId: t.id,
              rawRecordId: raw.id,
              lineId,
              description: line.description,
              candidates: m.candidates,
            });
          }
          continue;
        }
        if (m.decision === "new_item") out.newItems++;
        else out.matched++;
        await tie(m.item.id, l);
        // DECISION (§1.189): a line named by the vendor's box, case or pail (its SKU or name in
        // the vendor catalog, or an alias of the vendor's that names that item) is in that pack, of which QuickBooks gives no unit: no price is
        // read from it (invariant 7), since its quantity may be packs or what they hold.
        const named = m.vendorItem;
        if (named?.vendorUom && PACKAGING_UOMS.has(named.vendorUom)) {
          out.skipped++;
          continue;
        }
        // DECISION: QuickBooks bill lines carry no unit, so the price is taken to be per the
        // item's standard unit (as a document line without a unit is), and marked `uomAssumed`.
        const conv = convert(null, m.item.standardUom, m.item.attributes as Record<string, string>);
        if (!conv.ok) {
          out.skipped++;
          continue;
        }
        if (ctx.testRun) continue;
        // §1.88: the vendor item the price is for. QuickBooks gives no unit, so the price is per
        // the standard unit: the vendor item the line named when it is in that unit, else the
        // vendor's item in that unit, else the vendor's only one for the item.
        const vi =
          named && named.vendorUom === m.item.standardUom
            ? named
            : await resolveVendorItem(tx, ctx.tenantId, {
                vendorId,
                catalogItemId: m.item.id,
                sku: null,
                vendorUom: m.item.standardUom,
              });
        let viFits: VendorItemRow | null =
          vi ??
          (await resolveVendorItem(tx, ctx.tenantId, {
            vendorId,
            catalogItemId: m.item.id,
            sku: null,
            vendorUom: null,
          }));
        // DECISION (§1.189): the bill-price import fills the vendor catalog: a vendor with no
        // item for the master item gets one in its standard unit (one standard unit each, as the
        // price is read), named as the bill line wrote it, without a SKU (QuickBooks' item name
        // is the client's, not the vendor's). Made as the person or agent importing.
        if (!viFits) {
          const made = await createVendorItem(
            tx,
            ctx.tenantId,
            {
              vendorId,
              catalogItemId: m.item.id,
              name: line.description,
              vendorUom: m.item.standardUom,
              stdPerVendorUom: "1",
              currency,
              origin: "qbo_bill",
            },
            ctx.userId ? { userId: ctx.userId } : { agentVersionId: ctx.agentVersionId },
          );
          if (made.created) out.newVendorItems++;
          viFits = made.item;
        }
        if (m.method === "rules" || m.viaCatalog) {
          await learnAlias(tx, ctx.tenantId, {
            vendorId,
            vendorSku: null,
            descriptionHash: m.hash,
            normalizedDescription: m.normalized,
            catalogItemId: m.item.id,
            source: "auto",
            vendorItemId: viFits.id,
          });
        }
        const unitPriceStd = toNumeric(dec(line.unitPrice).dividedBy(conv.factor));
        const observedOn = bill.TxnDate ?? (t.txnDate as string);
        const [row] = await tx
          .insert(priceObservation)
          .values({
            tenantId: ctx.tenantId,
            catalogItemId: m.item.id,
            vendorId,
            vendorItemId: viFits?.id ?? null,
            observedOn,
            unitPriceStd,
            qtyStd: toNumeric(dec(line.qty).times(conv.factor)),
            standardUom: m.item.standardUom,
            currency,
            transactionId: t.id,
            rawRecordId: raw.id,
            rawLineId: lineId,
            agentVersionId: ctx.userId ? null : ctx.agentVersionId,
            ext: {
              source: "qbo_bill",
              qboBillId: bill.Id,
              item: line.itemName,
              matchMethod: m.method,
              uomAssumed: true,
              conversion: conv.rule,
            },
          })
          .onConflictDoNothing()
          .returning({ id: priceObservation.id });
        if (row) {
          out.recorded++;
          recorded.set(`${t.id}:${lineId}`, m.item.id);
          out.sources.push(row.id);
          const last = viFits
            ? priceForVendorItem(viFits, {
                price: null,
                unit: null,
                priceStd: unitPriceStd,
                standardUom: m.item.standardUom,
              })
            : null;
          if (viFits && last) {
            await recordLastPrice(tx, ctx.tenantId, viFits.id, {
              ...last,
              on: observedOn,
              source: "qbo_bill",
              sourceId: raw.id,
              currency,
            });
          }
        } else {
          out.alreadyRecorded++;
        }
      }
      out.sources.push(raw.id);
    }
    return out;
  });
}
