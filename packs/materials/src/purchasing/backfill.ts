// Prices from QuickBooks bills (docs/plan.md §1.67, `materials.backfill-from-bills`): the bills the
// QuickBooks sync already stored (a raw record per version, and the transaction mapped from it)
// become price observations, for a range of dates. DQ-003 (the owner's rule, docs/ap-agents-plan.md
// §2): a bill line matches a vendor item on its unique id or not at all: the QuickBooks item on the
// line, kept on the vendor item (`ext.qbo`). No matching on wording, no master item made. Every
// other item line is listed in `newItemLines` for the Master item manager, whose answers
// (`answers`: a line and its master item) come back here to be recorded, with a vendor item tied
// to the line's QuickBooks item. Idempotent: one observation per bill line.
// Account lines (no item, no quantity) are listed too, and recorded at their amount once answered
// (owner, 2026-12-01). What it can't use is in packs/materials/NOTES.md.
// C2.4 (docs/plan.md §1.205): a recorded line's QuickBooks item becomes its catalog item's, when
// it has none, so purchase orders order it as that item.

import { dec, type QboLine, QboTransactionRaw, qboAmount, toNumeric } from "@countersign/core";
import {
  type Db,
  docExtraction,
  docLine,
  document,
  externalAction,
  rawRecord,
  type Tx,
  transaction,
  vendor,
  withTenant,
} from "@countersign/db";
import { invoiceKey } from "@countersign/documents";
import { and, asc, eq, gt, gte, inArray, isNotNull, lte, or, type SQL, sql } from "drizzle-orm";
import { notComparable } from "../catalog/keys";
import { type CatalogItemRow, liveItem } from "../catalog/store";
import { recordCharge } from "../pricing/charges";
import { convert, PACKAGING_UOMS } from "../pricing/uom";
import { priceObservation } from "../schema";

/** The QuickBooks connector's attach tool (its `qbo.attachable.upload`). */
const ATTACH_TOOL = "qbo.attachable.upload";

import type { NewItemLine } from "../vendor/pipeline";
import {
  createVendorItem,
  keepVendorItemQbo,
  priceForVendorItem,
  recordLastPrice,
  resolveVendorItem,
  type VendorItemRow,
  vendorItemsByQbo,
} from "../vendor/store";
import { keepQboItem } from "./qbo";
import { type PurchasingContext, PurchasingError } from "./requests";

export const BACKFILL_DEFAULT_LIMIT = 200;

/** DQ-003: the Master item manager's answer for one listed line. */
export interface BackfillAnswer {
  /** `newItemLines[].lineRef`: `<bill transaction id>:<QuickBooks line id>`. */
  lineRef: string;
  /** Empty or null: not answered; the line stays listed and unpriced. */
  catalogItemId?: string | null | undefined;
}

/** A synced bill with lines not recorded yet (`listOnly`). */
export interface UnrecordedBill {
  transactionId: string;
  /** QuickBooks' id for the bill. */
  qboId: string;
  vendorId: string;
  vendorName: string | null;
  /** The bill's number (QuickBooks' DocNumber), or null. */
  docNumber: string | null;
  txnDate: string | null;
  /** Item and account lines not recorded yet. */
  lineCount: number;
  /** Its attachments as documents, as `docs.qbo_bills` gives them. */
  documentIds: string[];
}

export interface BackfillResult {
  /** The range read; null when `transactionIds` named the bills. */
  from: string | null;
  to: string | null;
  bills: number;
  lines: number;
  itemLines: number;
  /** Expense lines on an account, with no item or quantity: listed, and priced once answered. */
  accountLines: number;
  recorded: number;
  alreadyRecorded: number;
  /** Lines matched to a vendor item by their QuickBooks item. */
  matched: number;
  /** Answered lines recorded against the master item named (DQ-003). */
  answered: number;
  /** Vendor items this call added to the vendor catalog (§1.189). */
  newVendorItems: number;
  /** C2.4: catalog items this call tied to the QuickBooks item their bill line named. */
  qboItemsTied: number;
  /**
   * Lines without a quantity or unit price (an account line without an amount), with no
   * conversion rule, or a charge that is empty (zero, free, included).
   */
  skipped: number;
  /**
   * Charges recorded against their charge items (owner, 2026-12-02): freight, fees, surcharges,
   * tax, discounts, credits and returns (`notAnItem`), with the bill's goods subtotal.
   */
  charges: number;
  /**
   * Lines no vendor item has by their unique id (account lines included), at most 50, for the Master item manager;
   * left unpriced until answered (§5.2, DQ-003).
   */
  newItemLines: NewItemLine[];
  newItemLineCount: number;
  /** `listOnly`: the bills in the range with lines not recorded yet; empty otherwise. */
  unrecordedBills: UnrecordedBill[];
  /** Where the next call starts when there are more bills in the range; null when done. */
  next: string | null;
  sources: string[];
}

const LIST_LIMIT = 50;

/** `yyyy-mm-dd:<transaction id>`: the last bill read, for the next call. */
function readCursor(after: string | undefined): { date: string; id: string } | null {
  if (!after) return null;
  const i = after.indexOf(":");
  if (i !== 10) return null;
  return { date: after.slice(0, 10), id: after.slice(11) };
}

interface BillLine {
  description: string;
  qty: string;
  unitPrice: string;
  amount: string | null;
  itemName: string | null;
  /** An account line: its amount only, recorded as one of the master item's standard unit. */
  account: { id: string | null; name: string | null } | null;
}

/** What a bill line gives to price: an item line's quantity and price, an account line's amount. */
function billLine(l: QboLine): BillLine | null {
  if (l.DetailType === "AccountBasedExpenseLineDetail") {
    const ref = l.AccountBasedExpenseLineDetail?.AccountRef;
    const description = (l.Description ?? ref?.name ?? "").trim();
    if (!description || l.Amount === undefined) return null;
    const amount = qboAmount(l.Amount);
    if (!dec(amount).greaterThan(0)) return null;
    return {
      description,
      qty: "1",
      unitPrice: amount,
      amount,
      itemName: null,
      account: { id: ref?.value ?? null, name: ref?.name ?? null },
    };
  }
  const d = l.ItemBasedExpenseLineDetail;
  const itemName = d?.ItemRef?.name ?? null;
  const description = (l.Description ?? itemName ?? "").trim();
  if (!description || d?.Qty === undefined || d.UnitPrice === undefined) return null;
  const qty = qboAmount(d.Qty);
  const unitPrice = qboAmount(d.UnitPrice);
  if (!dec(qty).greaterThan(0) || dec(unitPrice).lessThan(0)) return null;
  const amount = l.Amount === undefined ? null : qboAmount(l.Amount);
  return { description, qty, unitPrice, amount, itemName, account: null };
}

/**
 * A line that isn't goods we compare (owner, 2026-12-02): its amount is negative, or its words,
 * QuickBooks item or account name a charge (freight, delivery, shipping, fuel and other
 * surcharges, fees, discounts, rebates, credits, returns, refunds, tax, restocking). It is never
 * listed for the Master item manager or priced as goods: it is recorded against the charge item
 * for its kind (`recordCharge`), with the bill's goods subtotal.
 */
// DECISION: item lines too (a QuickBooks item called "Freight" is a charge); this replaces the
// 2026-12-01 rule that account lines such as freight are spend recorded against a master item.
export function notAnItem(l: QboLine): boolean {
  if (l.Amount !== undefined && dec(qboAmount(l.Amount)).lessThan(0)) return true;
  return (
    notComparable(
      l.AccountBasedExpenseLineDetail?.AccountRef?.name,
      l.ItemBasedExpenseLineDetail?.ItemRef?.name,
      l.Description,
    ) !== null
  );
}

/** The line's QuickBooks item id, when it names one QuickBooks can (digits only). */
function qboItemOfLine(l: QboLine): string | null {
  const v = l.ItemBasedExpenseLineDetail?.ItemRef?.value;
  return v && /^[0-9]{1,20}$/.test(v) ? v : null;
}

/** A line is known by QuickBooks' line id within the bill (its position when it has none). */
const lineIdOf = (l: QboLine, i: number) => l.Id ?? `#${i + 1}`;

/**
 * The vendor item a bill line is by its QuickBooks item, and its live master item: only when the
 * vendor's items tied to that item all name one master item. Never by wording (DQ-003).
 */
async function byQboItem(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  qboItemId: string,
): Promise<{ item: CatalogItemRow; vendorItem: VendorItemRow } | null> {
  const rows = await vendorItemsByQbo(tx, tenantId, vendorId, qboItemId);
  const hits = new Map<string, { item: CatalogItemRow; rows: VendorItemRow[] }>();
  for (const v of rows) {
    const item = await liveItem(tx, tenantId, v.catalogItemId);
    if (!item) continue;
    const hit = hits.get(item.id) ?? { item, rows: [] };
    hit.rows.push(v);
    hits.set(item.id, hit);
  }
  // DECISION (DQ-003): one QuickBooks item on two master items (a generic item such as
  // "Materials") is no unique id: the line is listed, never guessed.
  const [hit] = hits.size === 1 ? [...hits.values()] : [];
  if (!hit) return null;
  const vendorItem =
    hit.rows.find((v) => v.vendorUom === hit.item.standardUom) ?? (hit.rows[0] as VendorItemRow);
  return { item: hit.item, vendorItem };
}

type BillRow = {
  t: typeof transaction.$inferSelect;
  raw: typeof rawRecord.$inferSelect;
  vendorName: string | null;
};

/**
 * Reads the client's QuickBooks bills dated `from`..`to` (at most `limit` a call, oldest first) and
 * records a price for each item line a vendor item has by its QuickBooks item; first, the lines
 * `answers` names, against the master item given. A test run matches and counts but writes nothing.
 */
export async function backfillFromBills(
  db: Db,
  ctx: PurchasingContext,
  input: {
    /** The range of bill dates; both, unless `transactionIds` names the bills. */
    from?: string | undefined;
    to?: string | undefined;
    /** These bills (their transaction ids) instead of a range: `from`, `to` and `after` unused. */
    transactionIds?: readonly string[] | undefined;
    limit?: number | undefined;
    after?: string | undefined;
    // DECISION (DQ-003): still accepted so steps that set it keep validating; Backfill never
    // makes a master item now, so every line it can't match by id is listed either way.
    newMasterItems?: "create" | "list" | undefined;
    answers?: readonly BackfillAnswer[] | undefined;
    /** Lists the bills with lines not recorded yet and records nothing. */
    listOnly?: boolean | undefined;
  },
): Promise<BackfillResult> {
  if (input.listOnly && (input.answers?.length ?? 0) > 0) {
    throw new PurchasingError("invalid", "list the bills, or record answers: not both");
  }
  const limit = Math.min(Math.max(input.limit ?? BACKFILL_DEFAULT_LIMIT, 1), 500);
  const cursor = readCursor(input.after);
  const by = ctx.userId ? { userId: ctx.userId } : { agentVersionId: ctx.agentVersionId };
  const out: BackfillResult = {
    from: input.transactionIds ? null : (input.from ?? null),
    to: input.transactionIds ? null : (input.to ?? null),
    bills: 0,
    lines: 0,
    itemLines: 0,
    accountLines: 0,
    recorded: 0,
    alreadyRecorded: 0,
    matched: 0,
    answered: 0,
    newVendorItems: 0,
    qboItemsTied: 0,
    skipped: 0,
    charges: 0,
    newItemLines: [],
    newItemLineCount: 0,
    unrecordedBills: [],
    next: null,
    sources: [],
  };
  // DECISION: one transaction a call, so a failure leaves nothing half-recorded; a call reads at
  // most 500 bills, and `next` continues the range.
  return withTenant(db, ctx.tenantId, async (tx) => {
    const bills = (where: SQL[], max: number): Promise<BillRow[]> =>
      tx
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
        .where(
          and(
            eq(transaction.tenantId, ctx.tenantId),
            eq(transaction.connector, "qbo"),
            eq(transaction.kind, "bill"),
            isNotNull(transaction.vendorId),
            isNotNull(transaction.sourceRawRecordId),
            ...where,
          ),
        )
        .orderBy(asc(transaction.txnDate), asc(transaction.id))
        .limit(max);
    // Each priced line's catalog item (C2.4: a line priced before items were tied ties now).
    const recorded = new Map<string, string>();
    const loadRecorded = async (transactionIds: string[]) => {
      if (transactionIds.length === 0) return;
      const rows = await tx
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
            inArray(priceObservation.transactionId, transactionIds),
          ),
        );
      for (const r of rows) recorded.set(`${r.transactionId}:${r.line}`, r.catalogItemId);
    };
    // DECISION (C2.4): the QuickBooks item the client booked a recorded bill line to is its
    // catalog item's, kept only when the item has none (the first bill read wins; a person
    // changes it). A test run keeps nothing.
    const tie = async (catalogItemId: string, l: QboLine) => {
      const qboItemId = qboItemOfLine(l);
      if (ctx.testRun || !qboItemId) return;
      if (await keepQboItem(tx, ctx.tenantId, catalogItemId, qboItemId)) out.qboItemsTied++;
    };
    const readBill = (raw: BillRow["raw"]) => {
      if (raw.isDeleted || raw.entityType !== "Bill") return null;
      const parsed = QboTransactionRaw.safeParse(raw.payload);
      return parsed.success ? parsed.data : null;
    };
    // DECISION (staging, 2026-12-01): a bill the AP agent booked from an invoice it registered
    // (vendor_items.register prices the invoice's own lines) is that invoice: its prices are
    // recorded once. It is known by its vendor and number: qbo.bill.create gives the bill the
    // invoice's number, and the invoice's reading keeps it. Such a bill's lines count as already
    // recorded. A bill with no number, or whose invoice was never registered, is read as before.
    const registered = new Set<string>();
    const loadRegistered = async (rows: BillRow[]) => {
      const keyed = rows.flatMap((b) => {
        const key = invoiceKey(readBill(b.raw)?.DocNumber);
        return key ? [{ id: b.t.id, vendorId: b.t.vendorId as string, key }] : [];
      });
      if (keyed.length === 0) return;
      const found = await tx
        .selectDistinct({
          vendorId: priceObservation.vendorId,
          number: sql<string | null>`${docExtraction.header}->>'invoiceNumber'`,
        })
        .from(priceObservation)
        .innerJoin(
          docLine,
          and(
            eq(docLine.id, priceObservation.docLineId),
            eq(docLine.tenantId, priceObservation.tenantId),
          ),
        )
        .innerJoin(
          docExtraction,
          and(
            eq(docExtraction.id, docLine.extractionId),
            eq(docExtraction.tenantId, docLine.tenantId),
          ),
        )
        .where(
          and(
            eq(priceObservation.tenantId, ctx.tenantId),
            inArray(priceObservation.vendorId, [...new Set(keyed.map((k) => k.vendorId))]),
          ),
        );
      const seen = new Set(found.map((f) => `${f.vendorId}|${invoiceKey(f.number)}`));
      for (const k of keyed) if (seen.has(`${k.vendorId}|${k.key}`)) registered.add(k.id);
    };
    // AP tests, 2026-12-02 (nightly run 01a23521): Northline's bill 20577 carries invoice 20601,
    // and was priced again. A bill is its invoice when the invoice was attached to it in
    // QuickBooks (`qbo.attachable.upload`, done) and the invoice's lines were priced: the link
    // comes from the attachment, whatever the numbers say.
    // DECISION: the number match above stays for bills booked before attachments were made.
    const loadAttached = async (rows: BillRow[]) => {
      // The bill's QuickBooks id, as the attach tool names it (the raw record's; the
      // transaction's is `Bill:<id>`).
      const ids = new Map(rows.map((b) => [b.raw.externalId, b.t.id]));
      if (ids.size === 0) return;
      const attached = await tx.execute<{ entity_id: string }>(sql`
        select distinct ea.input ->> 'entityId' as entity_id
        from ${externalAction} as ea
        where ea.tenant_id = ${ctx.tenantId}
          and ea.tool = ${ATTACH_TOOL}
          and ea.status = 'done'
          and ea.input ->> 'entity' = 'Bill'
          and ea.input ->> 'entityId' in (${sql.join(
            [...ids.keys()].map((id) => sql`${id}`),
            sql`, `,
          )})
          and exists (
            select 1
            from ${docExtraction} as de
            join ${docLine} as dl on dl.extraction_id = de.id and dl.tenant_id = de.tenant_id
            join ${priceObservation} as po on po.doc_line_id = dl.id and po.tenant_id = dl.tenant_id
            where de.tenant_id = ea.tenant_id
              and de.document_id::text = ea.input ->> 'documentId')`);
      for (const r of attached) {
        const id = ids.get(r.entity_id);
        if (id) registered.add(id);
      }
    };

    /**
     * Records a charge line against its charge item, with the bill's goods subtotal: the sum of
     * its other lines' positive amounts (a QuickBooks bill prints no subtotal).
     */
    const recordBillCharge = async (
      b: BillRow,
      bill: NonNullable<ReturnType<typeof readBill>>,
      l: QboLine,
      lineId: string,
    ): Promise<void> => {
      const ref = l.ItemBasedExpenseLineDetail?.ItemRef?.name;
      const account = l.AccountBasedExpenseLineDetail?.AccountRef?.name;
      const label = (l.Description ?? ref ?? account ?? "").trim();
      if (l.Amount === undefined || ctx.testRun) {
        if (l.Amount === undefined) out.skipped++;
        return;
      }
      const goods = (bill.Line ?? []).reduce(
        (t, g) =>
          (g.DetailType === "ItemBasedExpenseLineDetail" ||
            g.DetailType === "AccountBasedExpenseLineDetail") &&
          g.Amount !== undefined &&
          !notAnItem(g)
            ? t.plus(dec(qboAmount(g.Amount)))
            : t,
        dec("0"),
      );
      const charge = await recordCharge(
        tx,
        ctx.tenantId,
        {
          vendorId: b.t.vendorId as string,
          label: label || (account ?? ""),
          context: [ref, account],
          amount: qboAmount(l.Amount),
          goodsSubtotal: goods.greaterThan(0) ? toNumeric(goods) : null,
          observedOn: bill.TxnDate ?? (b.t.txnDate as string),
          currency: (bill.CurrencyRef?.value ?? "USD").toUpperCase(),
          transactionId: b.t.id,
          rawRecordId: b.raw.id,
          rawLineId: lineId,
          source: "qbo_bill",
        },
        by,
      );
      if (!charge) {
        out.skipped++;
        return;
      }
      out.charges++;
      if (charge.observationId) {
        recorded.set(`${b.t.id}:${lineId}`, charge.catalogItemId);
        out.sources.push(charge.observationId);
      } else out.alreadyRecorded++;
    };

    /** Records one line's price against `item`, filed under `vi` when it has one. */
    const record = async (
      b: BillRow,
      bill: NonNullable<ReturnType<typeof readBill>>,
      l: QboLine,
      lineId: string,
      line: BillLine,
      item: CatalogItemRow,
      vi: VendorItemRow | null,
      how: "qbo_item" | "answer",
    ): Promise<void> => {
      await tie(item.id, l);
      // DECISION (§1.189): a vendor item in a box, case or pail is one QuickBooks gives no unit
      // for: no price is read from it (invariant 7), since its quantity may be packs or what
      // they hold.
      if (vi?.vendorUom && PACKAGING_UOMS.has(vi.vendorUom)) {
        out.skipped++;
        return;
      }
      // DECISION: QuickBooks bill lines carry no unit, so the price is taken to be per the
      // item's standard unit (as a document line without a unit is), and marked `uomAssumed`.
      const conv = convert(null, item.standardUom, item.attributes as Record<string, string>);
      if (!conv.ok) {
        out.skipped++;
        return;
      }
      if (ctx.testRun) return;
      const currency = (bill.CurrencyRef?.value ?? "USD").toUpperCase();
      const unitPriceStd = toNumeric(dec(line.unitPrice).dividedBy(conv.factor));
      const observedOn = bill.TxnDate ?? (b.t.txnDate as string);
      const [row] = await tx
        .insert(priceObservation)
        .values({
          tenantId: ctx.tenantId,
          catalogItemId: item.id,
          vendorId: b.t.vendorId as string,
          vendorItemId: vi?.id ?? null,
          observedOn,
          unitPriceStd,
          qtyStd: toNumeric(dec(line.qty).times(conv.factor)),
          standardUom: item.standardUom,
          currency,
          transactionId: b.t.id,
          rawRecordId: b.raw.id,
          rawLineId: lineId,
          agentVersionId: ctx.userId ? null : ctx.agentVersionId,
          ext: {
            source: "qbo_bill",
            qboBillId: bill.Id,
            item: line.itemName,
            // DECISION (owner, 2026-12-01, through the coordinating session): an account line
            // is spend too: recorded as one of the master item's standard unit at its amount,
            // marked so a price analysis can tell it from a unit price.
            ...(line.account ? { amountOnly: true, account: line.account } : {}),
            matchMethod: how,
            uomAssumed: true,
            conversion: conv.rule,
          },
        })
        .onConflictDoNothing()
        .returning({ id: priceObservation.id });
      if (!row) {
        out.alreadyRecorded++;
        return;
      }
      out.recorded++;
      if (how === "answer") out.answered++;
      recorded.set(`${b.t.id}:${lineId}`, item.id);
      out.sources.push(row.id);
      // An account line's amount is no unit price: the vendor item's last price stays.
      const last =
        vi && !line.account
          ? priceForVendorItem(vi, {
              price: null,
              unit: null,
              priceStd: unitPriceStd,
              standardUom: item.standardUom,
            })
          : null;
      if (vi && last) {
        await recordLastPrice(tx, ctx.tenantId, vi.id, {
          ...last,
          on: observedOn,
          source: "qbo_bill",
          sourceId: b.raw.id,
          currency,
        });
      }
    };

    // DQ-003: the Master item manager's answers first, wherever their bills are dated.
    const answers = (input.answers ?? []).flatMap((a) =>
      a.catalogItemId ? [{ lineRef: a.lineRef, catalogItemId: a.catalogItemId }] : [],
    );
    if (answers.length > 0) {
      const refs = answers.map((a) => {
        const i = a.lineRef.indexOf(":");
        return { ...a, transactionId: a.lineRef.slice(0, i), lineId: a.lineRef.slice(i + 1) };
      });
      const ids = [...new Set(refs.map((r) => r.transactionId))];
      const answered = new Map(
        (await bills([inArray(transaction.id, ids)], ids.length)).map((b) => [b.t.id, b]),
      );
      await loadRecorded([...answered.keys()]);
      await loadRegistered([...answered.values()]);
      await loadAttached([...answered.values()]);
      for (const a of refs) {
        const b = answered.get(a.transactionId);
        const bill = b ? readBill(b.raw) : null;
        const lines = bill?.Line ?? [];
        const i = lines.findIndex((l, n) => lineIdOf(l, n) === a.lineId);
        const l = lines[i];
        if (
          !b ||
          !bill ||
          !l ||
          (l.DetailType !== "ItemBasedExpenseLineDetail" &&
            l.DetailType !== "AccountBasedExpenseLineDetail")
        ) {
          throw new PurchasingError("not_found", `no bill line ${a.lineRef}`);
        }
        const item = await liveItem(tx, ctx.tenantId, a.catalogItemId);
        if (!item) throw new PurchasingError("not_found", `master item ${a.catalogItemId}`);
        if (recorded.has(`${b.t.id}:${a.lineId}`) || registered.has(b.t.id)) {
          out.alreadyRecorded++;
          continue;
        }
        if (notAnItem(l)) {
          await recordBillCharge(b, bill, l, a.lineId);
          continue;
        }
        const line = billLine(l);
        if (!line) {
          out.skipped++;
          continue;
        }
        const vendorId = b.t.vendorId as string;
        const qboItemId = qboItemOfLine(l);
        // DECISION (DQ-003): a line with a QuickBooks item gets the vendor item tied to it for
        // this master item, else the vendor's item for it in the standard unit (as a bill line
        // is priced), else a new one named as the line reads, without a SKU (QuickBooks' item is
        // the client's, not the vendor's); either is tied to the QuickBooks item, so the next
        // line with it matches. A line with none (an account line included) is recorded with no
        // vendor item.
        let vi: VendorItemRow | null = null;
        if (qboItemId && !ctx.testRun) {
          const tied = await byQboItem(tx, ctx.tenantId, vendorId, qboItemId);
          vi =
            tied?.item.id === item.id
              ? tied.vendorItem
              : await resolveVendorItem(tx, ctx.tenantId, {
                  vendorId,
                  catalogItemId: item.id,
                  sku: null,
                  vendorUom: item.standardUom,
                });
          if (!vi) {
            const made = await createVendorItem(
              tx,
              ctx.tenantId,
              {
                vendorId,
                catalogItemId: item.id,
                name: line.description,
                vendorUom: item.standardUom,
                stdPerVendorUom: "1",
                currency: (bill.CurrencyRef?.value ?? "USD").toUpperCase(),
                origin: "qbo_bill",
              },
              by,
            );
            if (made.created) out.newVendorItems++;
            vi = made.item;
          }
          await keepVendorItemQbo(tx, ctx.tenantId, vi.id, qboItemId);
        }
        await record(b, bill, l, a.lineId, line, item, vi, "answer");
      }
      for (const b of answered.values()) out.sources.push(b.raw.id);
    }

    // The range, in pages; or the bills named (AP agents, 2026-12-01: one bill with no invoice,
    // listed and then answered by the analyst).
    const range: SQL[] = input.transactionIds
      ? [inArray(transaction.id, [...input.transactionIds])]
      : input.from && input.to
        ? [gte(transaction.txnDate, input.from), lte(transaction.txnDate, input.to)]
        : [];
    if (range.length === 0) {
      throw new PurchasingError("invalid", "give `from` and `to`, or the bills' `transactionIds`");
    }
    if (cursor && !input.transactionIds) {
      range.push(
        or(
          gt(transaction.txnDate, cursor.date),
          and(eq(transaction.txnDate, cursor.date), gt(transaction.id, cursor.id)),
        ) as SQL,
      );
    }
    const found = await bills(range, limit + 1);
    const page = found.slice(0, limit);
    const last = page.at(-1);
    if (found.length > limit && last) out.next = `${last.t.txnDate}:${last.t.id}`;
    await loadRecorded(page.map((b) => b.t.id));
    await loadRegistered(page);
    await loadAttached(page);
    for (const b of page) {
      const bill = readBill(b.raw);
      if (!bill) continue;
      out.bills++;
      // AP agents (2026-12-01): list mode reads the same lines with the same rules (a line
      // recorded, a bill booked from a registered invoice) and records nothing.
      // DECISION (2026-12-02): a bill is listed for its goods lines only; its charges are recorded
      // whenever it is read for prices, so a bill whose goods were all recorded before charges
      // were kept is not listed again for them.
      if (input.listOnly) {
        const open = (bill.Line ?? []).filter(
          (l, i) =>
            (l.DetailType === "ItemBasedExpenseLineDetail" ||
              l.DetailType === "AccountBasedExpenseLineDetail") &&
            !notAnItem(l) &&
            !registered.has(b.t.id) &&
            !recorded.has(`${b.t.id}:${lineIdOf(l, i)}`),
        ).length;
        if (open > 0) {
          out.unrecordedBills.push({
            transactionId: b.t.id,
            qboId: bill.Id,
            vendorId: b.t.vendorId as string,
            vendorName: b.vendorName,
            docNumber: bill.DocNumber ?? null,
            txnDate: b.t.txnDate,
            lineCount: open,
            documentIds: [],
          });
          out.sources.push(b.raw.id);
        }
        continue;
      }
      const currency = (bill.CurrencyRef?.value ?? "USD").toUpperCase();
      for (const [i, l] of (bill.Line ?? []).entries()) {
        const isAccount = l.DetailType === "AccountBasedExpenseLineDetail";
        if (!isAccount && l.DetailType !== "ItemBasedExpenseLineDetail") continue;
        out.lines++;
        if (isAccount) out.accountLines++;
        else out.itemLines++;
        // DECISION: a line is known across the bill's versions: a bill edited after its prices
        // were recorded keeps the first price.
        if (registered.has(b.t.id)) {
          out.alreadyRecorded++;
          continue;
        }
        const lineId = lineIdOf(l, i);
        const priced = recorded.get(`${b.t.id}:${lineId}`);
        if (priced !== undefined) {
          out.alreadyRecorded++;
          // Its item may since have been merged into another: the live one is tied.
          const live = await liveItem(tx, ctx.tenantId, priced);
          if (live && live.category !== "charges") await tie(live.id, l);
          continue;
        }
        if (notAnItem(l)) {
          await recordBillCharge(b, bill, l, lineId);
          continue;
        }
        const line = billLine(l);
        if (!line) {
          out.skipped++;
          continue;
        }
        const vendorId = b.t.vendorId as string;
        const qboItemId = qboItemOfLine(l);
        const hit = qboItemId ? await byQboItem(tx, ctx.tenantId, vendorId, qboItemId) : null;
        if (hit) {
          out.matched++;
          await record(b, bill, l, lineId, line, hit.item, hit.vendorItem, "qbo_item");
          continue;
        }
        out.newItemLineCount++;
        if (out.newItemLines.length < LIST_LIMIT) {
          const ref = l.ItemBasedExpenseLineDetail?.ItemRef;
          out.newItemLines.push({
            lineRef: `${b.t.id}:${lineId}`,
            lineNo: null,
            vendorId,
            vendorName: b.vendorName,
            description: line.description,
            // QuickBooks' item is the client's, not the vendor's SKU; bills give no unit.
            sku: null,
            qboItemId: ref?.value ?? null,
            qboItemName: ref?.name ?? null,
            qboAccountId: line.account?.id ?? null,
            qboAccountName: line.account?.name ?? null,
            unit: null,
            pack: null,
            qty: line.account ? null : line.qty,
            unitPrice: line.account ? null : line.unitPrice,
            amount: line.amount,
            currency,
          });
        }
      }
      out.sources.push(b.raw.id);
    }
    // Each listed bill's attachments, as `docs.qbo_bills` finds them (its documents).
    if (out.unrecordedBills.length > 0) {
      const docs = await tx
        .select({ id: document.id, transactionId: document.transactionId })
        .from(document)
        .where(
          and(
            eq(document.tenantId, ctx.tenantId),
            inArray(
              document.transactionId,
              out.unrecordedBills.map((u) => u.transactionId),
            ),
          ),
        );
      for (const u of out.unrecordedBills) {
        u.documentIds = docs.filter((d) => d.transactionId === u.transactionId).map((d) => d.id);
      }
    }
    return out;
  });
}
