// Requests for quotes (docs/plan.md §1.67): one RFQ per vendor for a purchase request, marked sent
// once a message went out, and the vendor's answer recorded line by line against the request's
// lines. A vendor's words are kept as data (invariant 9): they are stored and compared, never
// followed. Quoted prices get their standard-unit price only through a conversion rule
// (invariant 7). A quote is not a price observation: price history stays what was paid.

import { Decimal, dec, toNumeric } from "@countersign/core";
import {
  type Db,
  docLine,
  document,
  rawRecord,
  reachOut,
  type Tx,
  tenant,
  vendor,
  withTenant,
} from "@countersign/db";
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { parseLine } from "../catalog/keys";
import type { CatalogItemRow } from "../catalog/store";
import {
  type Conversion,
  convertLine,
  PACKAGING_UOMS,
  readUom,
  unitKey,
  unitWord,
  withoutPackaging,
} from "../pricing/uom";
import {
  itemAlias,
  priceObservation,
  purchaseRequest,
  type QuoteChannel,
  quoteLine,
  quoteRequest,
  type RequestStatus,
  STANDARD_UOMS,
  type StandardUom,
  vendorItem,
} from "../schema";
import {
  createVendorItem,
  lineOf,
  priceForVendorItem,
  recordLastPrice,
  recordLeadTime,
  resolveVendorItem,
  vendorItemForUnit,
  vendorItemsFor,
} from "../vendor/store";
// P-9
import { vendorContacts } from "./contacts";
import { withDetail } from "./match-text";
import {
  clientDay,
  type PurchasingContext,
  PurchasingError,
  type RequestLineRow,
  requestLines,
  requestRow,
} from "./requests";
import { rfqSubject, rfqText } from "./rfq";

export type QuoteRow = typeof quoteRequest.$inferSelect;
export type QuoteLineRow = typeof quoteLine.$inferSelect;

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** Statuses a request takes quotes in. */
const QUOTABLE: readonly RequestStatus[] = ["open", "quoting", "quoted"];

export async function quoteRow(tx: Tx, tenantId: string, id: string): Promise<QuoteRow> {
  const [row] = await tx
    .select()
    .from(quoteRequest)
    .where(and(eq(quoteRequest.tenantId, tenantId), eq(quoteRequest.id, id)))
    .limit(1);
  if (!row) throw new PurchasingError("not_found", `quote request ${id} not found`);
  return row;
}

async function vendorName(tx: Tx, tenantId: string, id: string): Promise<string> {
  const [row] = await tx
    .select({ name: vendor.name })
    .from(vendor)
    .where(and(eq(vendor.tenantId, tenantId), eq(vendor.id, id)))
    .limit(1);
  return row?.name ?? "A vendor";
}

export interface QuoteView {
  id: string;
  requestId: string;
  vendorId: string;
  vendorName: string;
  status: string;
  sentAt: string | null;
  sentVia: string | null;
  dueAt: string | null;
  receivedAt: string | null;
  currency: string;
  notes: string | null;
}

function quoteView(q: QuoteRow, name: string): QuoteView {
  return {
    id: q.id,
    requestId: q.purchaseRequestId,
    vendorId: q.vendorId,
    vendorName: name,
    status: q.status,
    sentAt: iso(q.sentAt),
    sentVia: q.sentVia,
    dueAt: iso(q.dueAt),
    receivedAt: iso(q.receivedAt),
    currency: q.currency,
    notes: q.notes,
  };
}

export interface QuoteLineView {
  id: string;
  requestLineId: string;
  catalogItemId: string | null;
  description: string | null;
  qty: string | null;
  unit: string | null;
  unitPrice: string | null;
  currency: string;
  unitPriceStd: string | null;
  standardUom: string | null;
  leadTimeDays: number | null;
  available: boolean;
  notes: string | null;
  packQty: string | null;
  packUnit: string | null;
}

export function quoteLineView(l: QuoteLineRow): QuoteLineView {
  return {
    id: l.id,
    requestLineId: l.purchaseRequestLineId,
    catalogItemId: l.catalogItemId,
    description: l.description,
    qty: l.qty,
    unit: l.unit,
    unitPrice: l.unitPrice,
    currency: l.currency,
    unitPriceStd: l.unitPriceStd,
    standardUom: l.standardUom,
    leadTimeDays: l.leadTimeDays,
    available: l.available,
    notes: l.notes,
    packQty: l.packQty,
    packUnit: l.packUnit,
  };
}

export async function quoteLines(tx: Tx, tenantId: string, quoteIds: readonly string[]) {
  if (quoteIds.length === 0) return [];
  return tx
    .select()
    .from(quoteLine)
    .where(and(eq(quoteLine.tenantId, tenantId), inArray(quoteLine.quoteRequestId, [...quoteIds])))
    .orderBy(asc(quoteLine.createdAt), asc(quoteLine.id));
}

// ── Create ───────────────────────────────────────────────────────────────────────────────────────

export interface RfqLine {
  requestLineId: string;
  lineNo: number;
  description: string;
  qty: string;
  unit: string | null;
  catalogItemName: string | null;
  /** What this vendor called the item before (its alias), when it did. */
  vendorDescription: string | null;
  vendorSku: string | null;
  /** "person": a person asked to have it quoted at this vendor (`requested`), carried or not. */
  requestedBy: "person" | null;
}

/** A request line on fewer RFQs (or, in a comparison, quotes) than the minimum asked for. */
export interface ThinLine {
  requestLineId: string;
  lineNo: number;
  description: string;
  catalogItemId: string | null;
  /** How many vendors it is on (0 included). */
  vendors: number;
}

/** A request line no vendor asked was given: none carries its item, or it has no catalog item. */
export interface UncoveredLine {
  requestLineId: string;
  lineNo: number;
  description: string;
  reason: "no_catalog_item" | "no_vendor_carries";
}

export interface CreatedQuote extends QuoteView {
  created: boolean;
  /** The lines to ask this vendor about, in its own words where it has them. */
  lines: RfqLine[];
  // P-9: who to send it to and the words to send (docs/plan.md §1.71).
  /** The vendor's person who may be emailed (materials.vendor-contacts), else null. */
  contactId: string | null;
  contactName: string | null;
  /** The email's subject and text, for reach out's fixed message. */
  subject: string;
  rfqText: string;
}

/**
 * The vendor's own name for an item: its SKU and description aliases, a person's first; else its
 * item in the vendor catalog (the preferred one, else the newest priced, §1.189).
 */
export async function vendorAliases(tx: Tx, tenantId: string, vendorId: string, itemId: string) {
  const rows = await tx
    .select()
    .from(itemAlias)
    .where(
      and(
        eq(itemAlias.tenantId, tenantId),
        eq(itemAlias.vendorId, vendorId),
        eq(itemAlias.catalogItemId, itemId),
      ),
    )
    .orderBy(desc(itemAlias.source), desc(itemAlias.updatedAt));
  // P-9: the vendor's own words are the description on its latest invoice line for the item (a
  // priced document line), else the alias's normalized description.
  const [own] = await tx
    .select({ description: docLine.rawDescription })
    .from(priceObservation)
    .innerJoin(
      docLine,
      and(eq(docLine.id, priceObservation.docLineId), eq(docLine.tenantId, tenantId)),
    )
    .where(
      and(
        eq(priceObservation.tenantId, tenantId),
        eq(priceObservation.vendorId, vendorId),
        eq(priceObservation.catalogItemId, itemId),
        isNotNull(priceObservation.docLineId),
      ),
    )
    .orderBy(desc(priceObservation.observedOn), desc(priceObservation.id))
    .limit(1);
  const listed = (await vendorItemsFor(tx, tenantId, vendorId, itemId)).filter(
    (v) => v.status === "active",
  );
  // DECISION (review of C2.2): "the newest priced" is the latest last price; an item never priced
  // comes after every priced one (`vendorItemsFor` sorts no price first, as Postgres does).
  const newestPriced = [...listed].sort((a, b) =>
    (b.lastPriceOn ?? "").localeCompare(a.lastPriceOn ?? ""),
  )[0];
  const listedItem = listed.find((v) => v.preferred) ?? newestPriced;
  return {
    sku: rows.find((r) => r.vendorSku)?.vendorSku ?? listedItem?.sku ?? null,
    description:
      own?.description ??
      rows.find((r) => r.normalizedDescription)?.normalizedDescription ??
      listedItem?.name ??
      null,
  };
}

/**
 * The catalog items each vendor carries, of those asked: an active vendor item, a name it used for
 * the item (alias) or a price it was paid. A vendor item matches by SKU or not at all, so nothing
 * here is a near match (owner, 2026-11-25).
 */
export async function carriedItems(
  tx: Tx,
  tenantId: string,
  vendorIds: readonly string[],
  itemIds: readonly string[],
): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>(vendorIds.map((v) => [v, new Set<string>()]));
  if (vendorIds.length === 0 || itemIds.length === 0) return out;
  const vs = [...vendorIds];
  const is = [...new Set(itemIds)];
  const rows = [
    ...(await tx
      .select({ vendorId: vendorItem.vendorId, itemId: vendorItem.catalogItemId })
      .from(vendorItem)
      .where(
        and(
          eq(vendorItem.tenantId, tenantId),
          inArray(vendorItem.vendorId, vs),
          inArray(vendorItem.catalogItemId, is),
          eq(vendorItem.status, "active"),
        ),
      )),
    ...(await tx
      .select({ vendorId: itemAlias.vendorId, itemId: itemAlias.catalogItemId })
      .from(itemAlias)
      .where(
        and(
          eq(itemAlias.tenantId, tenantId),
          inArray(itemAlias.vendorId, vs),
          inArray(itemAlias.catalogItemId, is),
        ),
      )),
    ...(await tx
      .selectDistinct({
        vendorId: priceObservation.vendorId,
        itemId: priceObservation.catalogItemId,
      })
      .from(priceObservation)
      .where(
        and(
          eq(priceObservation.tenantId, tenantId),
          inArray(priceObservation.vendorId, vs),
          inArray(priceObservation.catalogItemId, is),
        ),
      )),
  ];
  for (const r of rows) out.get(r.vendorId)?.add(r.itemId);
  return out;
}

/**
 * The request's lines a person asked to have quoted at a vendor (`createQuotes`' `requested`),
 * kept on the request (`ext.requested`, by vendor).
 */
export function requestedAt(r: { ext: unknown }, vendorId: string): Set<string> {
  const kept = (r.ext as { requested?: Record<string, unknown> } | null)?.requested?.[vendorId];
  return new Set(Array.isArray(kept) ? kept.filter((x): x is string => typeof x === "string") : []);
}

/**
 * The request's lines a vendor is asked about: those whose catalog item it carries, and those a
 * person asked to have quoted there (`requestedAt`).
 */
export async function linesForVendor<
  L extends { item: CatalogItemRow | null; row: { id: string } },
>(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  lines: readonly L[],
  requested: ReadonlySet<string> = new Set(),
): Promise<L[]> {
  const itemIds = lines.flatMap((l) => (l.item ? [l.item.id] : []));
  const carried = (await carriedItems(tx, tenantId, [vendorId], itemIds)).get(vendorId);
  return lines.filter(
    (l) => requested.has(l.row.id) || (l.item !== null && carried?.has(l.item.id) === true),
  );
}

/**
 * One draft RFQ per vendor, with only the lines that vendor carries (`carriedItems`); a vendor
 * that carries none gets no RFQ, and a line no vendor asked carries comes back in `uncovered`.
 * A vendor already asked keeps its RFQ (one per vendor and request).
 */
// DECISION (staging test of "Material quotes from vendors", 2026-12-01): a line with no catalog
// item, or one no chosen vendor has sold or listed, goes to nobody rather than to every vendor.
export async function createQuotes(
  db: Db,
  ctx: PurchasingContext,
  input: {
    requestId: string;
    vendorIds: readonly string[];
    dueAt?: string | undefined;
    notes?: string | undefined;
    /** P-9: an RFQ PDF goes with the email, so a long list may be left to it. */
    withDocument?: boolean | undefined;
    /** A line on fewer RFQs than this comes back in `thinLines` (default 2). */
    minVendorsPerLine?: number | undefined;
    /**
     * Lines a person asked to have quoted at a vendor (the requester's own suggestion): on its
     * RFQ though it has no history for them; a vendor here is asked even if it carries nothing.
     */
    requested?: readonly { vendorId: string; requestLineIds: readonly string[] }[] | undefined;
  },
): Promise<{
  requestId: string;
  quotes: CreatedQuote[];
  uncovered: UncoveredLine[];
  thinLines: ThinLine[];
}> {
  return withTenant(db, ctx.tenantId, async (tx) => {
    const r = await requestRow(tx, ctx.tenantId, input.requestId);
    if (!QUOTABLE.includes(r.status)) {
      throw new PurchasingError("status", `a ${r.status} request takes no more quotes`);
    }
    const lines = await requestLines(tx, ctx.tenantId, r.id);
    if (lines.length === 0) {
      throw new PurchasingError("invalid", "the request has no lines to ask about");
    }
    // P-9 (0036): a vendor is asked only once every line says how many.
    const noQty = lines.filter((l) => l.row.qty === null).map((l) => l.row.lineNo);
    if (noQty.length > 0) {
      throw new PurchasingError(
        "invalid",
        `line ${noQty.join(", ")} has no quantity yet; set it before asking for quotes`,
      );
    }
    // Owner, 2026-12-02: the requester may name a vendor for lines no known vendor carries.
    const requested = input.requested ?? [];
    const onRequest = new Set(lines.map((l) => l.row.id));
    const strays = requested.flatMap((x) => x.requestLineIds.filter((id) => !onRequest.has(id)));
    if (strays.length > 0) {
      throw new PurchasingError("not_found", `line ${strays.join(", ")} is not on this request`);
    }
    const vendorIds = [...new Set([...input.vendorIds, ...requested.map((x) => x.vendorId)])];
    // DECISION: no vendor to ask (none can be emailed) drafts nothing and answers every line
    // uncovered, so the run goes on to say so instead of failing on an empty list.
    if (vendorIds.length === 0) {
      const none = lines.map(({ row, item }) => ({
        requestLineId: row.id,
        lineNo: row.lineNo,
        description: row.description,
        reason: item ? ("no_vendor_carries" as const) : ("no_catalog_item" as const),
      }));
      const thinLines = none.map((l, i) => ({
        requestLineId: l.requestLineId,
        lineNo: l.lineNo,
        description: l.description,
        catalogItemId: lines[i]?.item?.id ?? null,
        vendors: 0,
      }));
      return { requestId: r.id, quotes: [], uncovered: none, thinLines };
    }
    const vendors = await tx
      .select({ id: vendor.id, name: vendor.name })
      .from(vendor)
      .where(and(eq(vendor.tenantId, ctx.tenantId), inArray(vendor.id, vendorIds)));
    const unknown = vendorIds.filter((id) => !vendors.some((v) => v.id === id));
    if (unknown.length > 0) {
      throw new PurchasingError("not_found", `vendor ${unknown.join(", ")} not found`);
    }
    const quotes: CreatedQuote[] = [];
    // P-9: the words of each RFQ email, and who it goes to.
    const [client] = await tx
      .select({ name: tenant.name })
      .from(tenant)
      .where(eq(tenant.id, ctx.tenantId))
      .limit(1);
    const contacts = await vendorContacts(tx, ctx.tenantId, vendorIds);
    const carried = await carriedItems(
      tx,
      ctx.tenantId,
      vendorIds,
      lines.flatMap((l) => (l.item ? [l.item.id] : [])),
    );
    // Kept on the request, so its PDF and quote.get ask the same lines (`linesForVendor`).
    if (requested.length > 0) {
      const kept = { ...((r.ext as { requested?: Record<string, string[]> }).requested ?? {}) };
      for (const x of requested) {
        kept[x.vendorId] = [...new Set([...(kept[x.vendorId] ?? []), ...x.requestLineIds])];
      }
      r.ext = { ...(r.ext as Record<string, unknown>), requested: kept };
      await tx
        .update(purchaseRequest)
        .set({ ext: r.ext, updatedAt: new Date() })
        .where(and(eq(purchaseRequest.tenantId, ctx.tenantId), eq(purchaseRequest.id, r.id)));
    }
    const linesOf = (vendorId: string) => {
      const asked = requestedAt(r, vendorId);
      return lines.filter(
        (l) =>
          asked.has(l.row.id) ||
          (l.item !== null && carried.get(vendorId)?.has(l.item.id) === true),
      );
    };
    const asked = new Map<string, number>();
    for (const v of [...vendors].sort((a, b) => a.name.localeCompare(b.name))) {
      const own = linesOf(v.id);
      if (own.length === 0) continue;
      for (const l of own) asked.set(l.row.id, (asked.get(l.row.id) ?? 0) + 1);
      const [made] = await tx
        .insert(quoteRequest)
        .values({
          tenantId: ctx.tenantId,
          purchaseRequestId: r.id,
          vendorId: v.id,
          dueAt: input.dueAt ? new Date(input.dueAt) : null,
          notes: input.notes ?? null,
          runId: ctx.runId,
          agentVersionId: ctx.agentVersionId,
        })
        .onConflictDoNothing()
        .returning();
      const q =
        made ??
        (
          await tx
            .select()
            .from(quoteRequest)
            .where(
              and(
                eq(quoteRequest.tenantId, ctx.tenantId),
                eq(quoteRequest.purchaseRequestId, r.id),
                eq(quoteRequest.vendorId, v.id),
              ),
            )
            .limit(1)
        )[0];
      if (!q) throw new Error("quote_request vanished after a conflicting insert");
      const rfq: RfqLine[] = [];
      const byPerson = requestedAt(r, v.id);
      for (const { row, item } of own) {
        const alias = item
          ? await vendorAliases(tx, ctx.tenantId, v.id, item.id)
          : { sku: null, description: null };
        rfq.push({
          requestLineId: row.id,
          lineNo: row.lineNo,
          description: row.description,
          qty: row.qty as string,
          unit: row.unit,
          catalogItemName: item?.canonicalName ?? null,
          // Owner, 2026-12-02: a detail asked that the item doesn't record goes with its words.
          vendorDescription:
            alias.description && item
              ? withDetail(alias.description, row.description, item)
              : alias.description,
          vendorSku: alias.sku,
          requestedBy: byPerson.has(row.id) ? "person" : null,
        });
      }
      const who = contacts.find((c) => c.vendorId === v.id);
      const clientName = client?.name ?? "We";
      quotes.push({
        ...quoteView(q, v.name),
        created: made !== undefined,
        lines: rfq,
        contactId: who?.contactId ?? null,
        contactName: who?.contactName ?? null,
        subject: rfqSubject(clientName, rfq.length),
        rfqText: rfqText({
          clientName,
          vendorName: v.name,
          contactName: who?.contactName ?? null,
          neededBy: r.neededBy,
          fulfillment: r.fulfillment,
          deliverTo: r.deliverTo,
          replyBy: q.dueAt ? q.dueAt.toISOString().slice(0, 10) : null,
          lines: rfq,
          withDocument: input.withDocument === true,
        }),
      });
    }
    const uncovered = lines
      .filter((l) => !asked.has(l.row.id))
      .map(({ row, item }) => ({
        requestLineId: row.id,
        lineNo: row.lineNo,
        description: row.description,
        reason: item ? ("no_vendor_carries" as const) : ("no_catalog_item" as const),
      }));
    const min = input.minVendorsPerLine ?? 2;
    const thinLines = lines
      .filter((l) => (asked.get(l.row.id) ?? 0) < min)
      .map(({ row, item }) => ({
        requestLineId: row.id,
        lineNo: row.lineNo,
        description: row.description,
        catalogItemId: item?.id ?? null,
        vendors: asked.get(row.id) ?? 0,
      }));
    return { requestId: r.id, quotes, uncovered, thinLines };
  });
}

// ── Sent ─────────────────────────────────────────────────────────────────────────────────────────

/** A draft RFQ went out: it is `sent`, and its request is out for quotes. */
export async function markSent(
  db: Db,
  ctx: PurchasingContext,
  input: {
    quoteRequestId: string;
    sentVia: QuoteChannel;
    sentRef?: string | undefined;
    sentAt?: string | undefined;
    dueAt?: string | undefined;
  },
): Promise<{ quote: QuoteView; requestStatus: RequestStatus }> {
  return withTenant(db, ctx.tenantId, async (tx) => {
    const q = await quoteRow(tx, ctx.tenantId, input.quoteRequestId);
    const r = await requestRow(tx, ctx.tenantId, q.purchaseRequestId);
    if (!QUOTABLE.includes(r.status)) {
      throw new PurchasingError("status", `the request is ${r.status}`);
    }
    if (q.status !== "draft" && q.status !== "sent") {
      throw new PurchasingError("status", `the quote is already ${q.status}`);
    }
    const now = new Date();
    if (q.status === "draft") {
      await tx
        .update(quoteRequest)
        .set({
          status: "sent",
          sentVia: input.sentVia,
          sentRef: input.sentRef ?? null,
          sentAt: input.sentAt ? new Date(input.sentAt) : now,
          ...(input.dueAt ? { dueAt: new Date(input.dueAt) } : {}),
          updatedAt: now,
        })
        .where(and(eq(quoteRequest.tenantId, ctx.tenantId), eq(quoteRequest.id, q.id)));
    }
    // DECISION: a request is `quoting` once its first RFQ is sent (a draft asks nobody yet).
    let requestStatus = r.status;
    if (r.status === "open") {
      requestStatus = "quoting";
      await tx
        .update(purchaseRequest)
        .set({ status: "quoting", updatedAt: now })
        .where(and(eq(purchaseRequest.tenantId, ctx.tenantId), eq(purchaseRequest.id, r.id)));
    }
    const fresh = await quoteRow(tx, ctx.tenantId, q.id);
    return {
      quote: quoteView(fresh, await vendorName(tx, ctx.tenantId, q.vendorId)),
      requestStatus,
    };
  });
}

// ── P-9: sent, from the reach-out's outcome, and expired (docs/plan.md §1.71) ────────────────

/** What a reach-out step answered (`comms.reach-out`'s output), as mark-sent reads it. */
export interface ReachOutOutcome {
  outcome: string;
  channel: string | null;
  reachOutId: string | null;
  attempts: number;
  reason?: string | null | undefined;
  testRun?: boolean | undefined;
  reply?:
    | {
        text?: string | undefined;
        rawRecordId?: string | null | undefined;
        documents?: readonly string[] | undefined;
        at?: string | undefined;
      }
    | null
    | undefined;
}

const VIA: Record<string, QuoteChannel> = {
  email: "email",
  sms: "sms",
  whatsapp: "whatsapp",
  voice: "phone",
};

/**
 * Moves a request on once no RFQ is waiting: `quoted` when a quote is in and no RFQ sent is still
 * open (drafts never sent don't hold it back). Answers the request's status.
 */
export async function settleRequest(
  tx: Tx,
  tenantId: string,
  requestId: string,
  now: Date,
): Promise<RequestStatus> {
  const r = await requestRow(tx, tenantId, requestId);
  const all = await tx
    .select({ status: quoteRequest.status })
    .from(quoteRequest)
    .where(and(eq(quoteRequest.tenantId, tenantId), eq(quoteRequest.purchaseRequestId, r.id)));
  if (
    (r.status === "open" || r.status === "quoting") &&
    all.some((x) => x.status === "received") &&
    !all.some((x) => x.status === "sent")
  ) {
    await tx
      .update(purchaseRequest)
      .set({ status: "quoted", updatedAt: now })
      .where(and(eq(purchaseRequest.tenantId, tenantId), eq(purchaseRequest.id, r.id)));
    return "quoted";
  }
  return r.status;
}

export interface SentFromReach {
  quote: QuoteView;
  requestStatus: RequestStatus;
  /** Something went out (an attempt was made). */
  sent: boolean;
  /** The vendor answered: read and record its reply next. */
  replied: boolean;
  /** No answer came (or the vendor can't be reached any more): the RFQ is expired. */
  expired: boolean;
  reason: string | null;
  /** The reply, as data for the reading skill: its words, its record and its first document. */
  reply: {
    text: string;
    rawRecordId: string | null;
    documentId: string | null;
    documents: string[];
  } | null;
}

/**
 * Records how an RFQ went out from its reach-out step's outcome: sent when an attempt was made
 * (with the reach-out tied to the RFQ), then expired when no reply came; a reach-out that sent
 * nothing (refused, declined, opted out before sending, a test run) leaves the RFQ a draft.
 */
// DECISION: an RFQ that went out and got no reply by the reach-out's timeout is `expired` at once,
// and the request moves on to `quoted` when the others are in; one that never went out stays a
// draft, with the reason, so asking again later is still possible.
export async function sentFromReachOut(
  db: Db,
  ctx: PurchasingContext,
  input: { quoteRequestId: string; reachOut: ReachOutOutcome; dueAt?: string | undefined },
): Promise<SentFromReach> {
  return withTenant(db, ctx.tenantId, async (tx) => {
    const q = await quoteRow(tx, ctx.tenantId, input.quoteRequestId);
    const r = await requestRow(tx, ctx.tenantId, q.purchaseRequestId);
    const name = await vendorName(tx, ctx.tenantId, q.vendorId);
    const ro = input.reachOut;
    const now = new Date();
    const went = ro.attempts > 0 && ro.reachOutId !== null && ro.testRun !== true;
    let row: typeof reachOut.$inferSelect | undefined;
    if (went) {
      [row] = await tx
        .select()
        .from(reachOut)
        .where(and(eq(reachOut.tenantId, ctx.tenantId), eq(reachOut.id, ro.reachOutId as string)))
        .limit(1);
      if (!row) throw new PurchasingError("not_found", `reach-out ${ro.reachOutId} not found`);
    }
    const replied = went && ro.outcome === "replied";
    const reason = went
      ? replied
        ? null
        : (ro.reason ?? (ro.outcome === "no_reply" ? "no reply in time" : ro.outcome))
      : (ro.reason ?? "nothing was sent");
    if (went && (q.status === "draft" || q.status === "sent")) {
      if (!QUOTABLE.includes(r.status)) {
        throw new PurchasingError("status", `the request is ${r.status}`);
      }
      const attempts = (row?.attempts ?? []) as { at?: string }[];
      const firstAt = attempts.find((a) => typeof a.at === "string")?.at;
      await tx
        .update(quoteRequest)
        .set({
          status: replied ? "sent" : "expired",
          sentVia: VIA[ro.channel ?? ""] ?? "other",
          sentRef: ro.reachOutId,
          reachOutId: ro.reachOutId,
          sentAt: q.sentAt ?? (firstAt ? new Date(firstAt) : (row?.createdAt ?? now)),
          ...(input.dueAt ? { dueAt: new Date(input.dueAt) } : {}),
          ...(replied ? {} : { notes: reason }),
          updatedAt: now,
        })
        .where(and(eq(quoteRequest.tenantId, ctx.tenantId), eq(quoteRequest.id, q.id)));
      if (r.status === "open") {
        await tx
          .update(purchaseRequest)
          .set({ status: "quoting", updatedAt: now })
          .where(and(eq(purchaseRequest.tenantId, ctx.tenantId), eq(purchaseRequest.id, r.id)));
      }
    }
    const requestStatus = await settleRequest(tx, ctx.tenantId, r.id, now);
    const fresh = await quoteRow(tx, ctx.tenantId, q.id);
    const documents = [...(ro.reply?.documents ?? [])];
    return {
      quote: quoteView(fresh, name),
      requestStatus,
      sent: went,
      replied,
      expired: fresh.status === "expired",
      reason,
      reply:
        replied && ro.reply
          ? {
              text: ro.reply.text ?? "",
              rawRecordId: ro.reply.rawRecordId ?? null,
              documentId: documents[0] ?? null,
              documents,
            }
          : null,
    };
  });
}

/**
 * Expires a request's RFQs still waiting on an answer (sent, no quote): those past their due time,
 * or all of them with `all`. Then the request moves on.
 */
export async function expireQuotes(
  db: Db,
  ctx: PurchasingContext,
  input: { requestId: string; all?: boolean | undefined; asOf?: string | undefined },
): Promise<{ expired: QuoteView[]; requestStatus: RequestStatus }> {
  return withTenant(db, ctx.tenantId, async (tx) => {
    const r = await requestRow(tx, ctx.tenantId, input.requestId);
    const asOf = input.asOf ? new Date(input.asOf) : new Date();
    const waiting = await tx
      .select({ q: quoteRequest, vendorName: vendor.name })
      .from(quoteRequest)
      .innerJoin(vendor, eq(vendor.id, quoteRequest.vendorId))
      .where(
        and(
          eq(quoteRequest.tenantId, ctx.tenantId),
          eq(quoteRequest.purchaseRequestId, r.id),
          eq(quoteRequest.status, "sent"),
        ),
      )
      .orderBy(asc(vendor.name));
    const due = waiting.filter(
      ({ q }) => input.all === true || (q.dueAt !== null && q.dueAt.getTime() <= asOf.getTime()),
    );
    const now = new Date();
    for (const { q } of due) {
      await tx
        .update(quoteRequest)
        .set({ status: "expired", notes: q.notes ?? "no reply in time", updatedAt: now })
        .where(and(eq(quoteRequest.tenantId, ctx.tenantId), eq(quoteRequest.id, q.id)));
    }
    const requestStatus = await settleRequest(tx, ctx.tenantId, r.id, now);
    const expired = [];
    for (const { q, vendorName: n } of due) {
      expired.push(quoteView(await quoteRow(tx, ctx.tenantId, q.id), n));
    }
    return { expired, requestStatus };
  });
}

// ── Get ──────────────────────────────────────────────────────────────────────────────────────────

export async function getQuote(db: Db, ctx: PurchasingContext, quoteRequestId: string) {
  return withTenant(db, ctx.tenantId, async (tx) => {
    const q = await quoteRow(tx, ctx.tenantId, quoteRequestId);
    // The lines this vendor was asked about (`createQuotes`), and any it already answered.
    const recorded = await quoteLines(tx, ctx.tenantId, [q.id]);
    const all = await requestLines(tx, ctx.tenantId, q.purchaseRequestId);
    const r = await requestRow(tx, ctx.tenantId, q.purchaseRequestId);
    const own = new Set(
      (await linesForVendor(tx, ctx.tenantId, q.vendorId, all, requestedAt(r, q.vendorId))).map(
        (l) => l.row.id,
      ),
    );
    const lines = all.filter(
      (l) => own.has(l.row.id) || recorded.some((x) => x.purchaseRequestLineId === l.row.id),
    );
    return {
      quote: quoteView(q, await vendorName(tx, ctx.tenantId, q.vendorId)),
      requestLines: lines.map(({ row, item }) => ({
        id: row.id,
        lineNo: row.lineNo,
        description: row.description,
        qty: row.qty,
        unit: row.unit,
        catalogItemId: item?.id ?? null,
        catalogItemName: item?.canonicalName ?? null,
        standardUom: item?.standardUom ?? null,
      })),
      lines: recorded.map(quoteLineView),
    };
  });
}

// ── Record ───────────────────────────────────────────────────────────────────────────────────────

export interface QuotedLineInput {
  requestLineId: string;
  description?: string | undefined;
  qty?: string | undefined;
  unit?: string | undefined;
  unitPrice?: string | undefined;
  leadTimeDays?: number | undefined;
  /** yyyy-mm-dd: the day the vendor says it delivers, when it gave a date, not a lead time. */
  deliveryDate?: string | undefined;
  available?: boolean | undefined;
  notes?: string | undefined;
  /** How much one of the vendor's units holds, as it stated it ("250 ft roll": 250, ft). */
  packQty?: string | undefined;
  packUnit?: string | undefined;
}

/**
 * The pack a vendor stated for a quoted line, its unit in one spelling: kept only when both are
 * given and the unit is a standard unit; else none (never guessed, owner 2026-12-02).
 */
export function statedPackOf(line: Pick<QuotedLineInput, "packQty" | "packUnit">): {
  packQty: string | null;
  packUnit: StandardUom | null;
} {
  const unit = readUom(line.packUnit);
  if (!line.packQty || !dec(line.packQty).greaterThan(0) || !unit) {
    return { packQty: null, packUnit: null };
  }
  if (!(STANDARD_UOMS as readonly string[]).includes(unit))
    return { packQty: null, packUnit: null };
  return { packQty: line.packQty, packUnit: unit as StandardUom };
}

/**
 * A quoted line's lead time in days: from the delivery date the vendor gave, counted from the
 * client's day the quote came in (never below 0); else as the vendor stated it; else none.
 */
// DECISION (staging test of "Material quotes from vendors", 2026-12-01): a date ("delivery
// Friday 12/4") becomes a lead time rather than a new column, so the comparison's needed-by check
// (`late`) uses it as it is.
// DECISION (staging, 2026-12-02): a delivery date wins over a day count given with it. The
// reading's own count from that date was a day long ("Wed 12/9" read as 8 days on 12/2, counted
// from the request's sentAt or both ends included); the date is the vendor's words, the count is
// code's (deterministic first).
export function leadTimeOf(
  line: Pick<QuotedLineInput, "leadTimeDays" | "deliveryDate">,
  quotedOn: string,
): number | null {
  if (line.deliveryDate === undefined) return line.leadTimeDays ?? null;
  const days = Math.round(
    (Date.parse(`${line.deliveryDate}T00:00:00Z`) - Date.parse(`${quotedOn}T00:00:00Z`)) /
      86_400_000,
  );
  return Number.isFinite(days) ? Math.max(0, days) : null;
}

/** A charge on a vendor's quote for the whole order (delivery, freight), not a line asked. */
export interface QuoteCharge {
  description: string;
  /** In the quote's currency, a decimal string. */
  amount: string;
}

// DECISION (staging, 2026-12-02; no migration): a quote's charges are kept on its purchase
// request's `ext.quoteCharges`, by quote request id. A quote line can't hold one: each is one of
// the request's lines (its key).
/** The charges recorded with one quote, from its request's `ext`. */
export function quoteChargesOf(ext: unknown, quoteRequestId: string): QuoteCharge[] {
  const all = (ext as { quoteCharges?: Record<string, unknown> } | null)?.quoteCharges;
  const kept = all?.[quoteRequestId];
  if (!Array.isArray(kept)) return [];
  return kept.flatMap((c) =>
    c && typeof c.description === "string" && typeof c.amount === "string"
      ? [{ description: c.description, amount: c.amount }]
      : [],
  );
}

export interface RecordQuoteInput {
  quoteRequestId: string;
  declined?: boolean | undefined;
  currency?: string | undefined;
  receivedAt?: string | undefined;
  answerRawRecordId?: string | undefined;
  answerDocumentId?: string | undefined;
  notes?: string | undefined;
  lines: readonly QuotedLineInput[];
  /** Delivery, freight and other charges for the whole order. */
  charges?: readonly QuoteCharge[] | undefined;
}

export interface RecordedLine extends QuoteLineView {
  /** How the standard-unit price was found, or why there is none. */
  conversion: string | null;
}

/**
 * A quoted price in the item's standard unit. DECISION: a quoted line without a unit or a
 * quantity is for the unit and quantity asked.
 */
// DECISION (audit 7.8): the rule invoices are priced by (`convertLine`): a box converts only
// through a pack size that is this vendor's, from its own words on the quoted line or its vendor
// item's conversion for that unit; never the master item's pack size or the one the request
// asked for (a box of 50 is not a box of 100). The request's other words (a container, a
// length) still count.
/** How many of the item's standard unit one quoted unit is, by `standardPrice`'s rule. */
export function quotedConversion(
  item: Pick<CatalogItemRow, "standardUom" | "attributes">,
  line: { unit: string | null; description: string | null },
  asked: { description: string },
  vendorItem?: { vendorUom: string | null; stdPerVendorUom: string | null } | null,
): Conversion {
  const lineAttributes = {
    ...withoutPackaging(parseLine(asked.description).attributes),
    ...(line.description ? parseLine(line.description).attributes : {}),
  };
  return convertLine(
    line.unit,
    item.standardUom,
    { text: line.description, attributes: lineAttributes },
    item.attributes as Record<string, unknown>,
    vendorItem,
  );
}

export function standardPrice(
  item: CatalogItemRow | null,
  line: { unit: string | null; unitPrice: string | null; description: string | null },
  asked: { description: string },
  vendorItem?: { vendorUom: string | null; stdPerVendorUom: string | null } | null,
): { unitPriceStd: string | null; standardUom: string | null; conversion: string | null } {
  if (!item)
    return { unitPriceStd: null, standardUom: null, conversion: "not matched to a catalog item" };
  if (line.unitPrice === null) return { unitPriceStd: null, standardUom: null, conversion: null };
  const conv = quotedConversion(item, line, asked, vendorItem);
  if (!conv.ok) return { unitPriceStd: null, standardUom: null, conversion: conv.reason };
  return {
    unitPriceStd: toNumeric(dec(line.unitPrice).dividedBy(conv.factor)),
    standardUom: item.standardUom,
    conversion: conv.rule,
  };
}

/**
 * The quantity a vendor that gave none quotes, in its own unit: the quantity asked when it quoted
 * in the unit asked; else the asked quantity in standard units turned into its unit (500 each is
 * 5 boxes of 100) when both convert; else none (a person says how many before an order).
 */
// DECISION (second review of fix/materials, M1): never the asked number under the vendor's unit
// (500 each asked, quoted per box, is not 500 boxes).
export function quotedQtyAsAsked(
  asked: { row: RequestLineRow; item: CatalogItemRow | null },
  line: { unit: string | null; description: string | null },
  vendorItem: { vendorUom: string | null; stdPerVendorUom: string | null } | null,
): string | null {
  if (asked.row.qty === null) return null;
  // A line asked with no unit is in its item's standard unit (as `convertLine` reads it); with no
  // item, in whatever unit the vendor quotes. A box and a case are two units (`unitKey`).
  const askedUnit = unitKey(asked.row.unit) ?? unitKey(asked.item?.standardUom ?? null);
  if (askedUnit === null || unitKey(line.unit) === askedUnit) return asked.row.qty;
  if (!asked.item) return null;
  const askedConv = convertLine(
    asked.row.unit,
    asked.item.standardUom,
    { text: asked.row.description, attributes: parseLine(asked.row.description).attributes },
    asked.item.attributes as Record<string, unknown>,
  );
  const quotedConv = quotedConversion(asked.item, line, asked.row, vendorItem);
  if (!askedConv.ok || !quotedConv.ok) return null;
  const qty = dec(asked.row.qty).times(askedConv.factor).dividedBy(quotedConv.factor);
  // DECISION (third review of fix/materials, finding 8): boxes, cases and pails are ordered whole:
  // 500 each from boxes of 30 is 17 boxes (the comparison then says it is more than asked), so the
  // order and its cost agree.
  const packaged = PACKAGING_UOMS.has(readUom(line.unit) ?? "");
  return toNumeric(packaged ? qty.toDecimalPlaces(0, Decimal.ROUND_UP) : qty);
}

async function checkAnswer(tx: Tx, tenantId: string, input: RecordQuoteInput) {
  if (input.answerRawRecordId) {
    const [row] = await tx
      .select({ id: rawRecord.id })
      .from(rawRecord)
      .where(and(eq(rawRecord.tenantId, tenantId), eq(rawRecord.id, input.answerRawRecordId)))
      .limit(1);
    if (!row)
      throw new PurchasingError("not_found", `raw record ${input.answerRawRecordId} not found`);
  }
  if (input.answerDocumentId) {
    const [row] = await tx
      .select({ id: document.id })
      .from(document)
      .where(and(eq(document.tenantId, tenantId), eq(document.id, input.answerDocumentId)))
      .limit(1);
    if (!row)
      throw new PurchasingError("not_found", `document ${input.answerDocumentId} not found`);
  }
}

/** Checks a vendor's lines against the request's lines; answers the problems found. */
export function quotedLineProblems(
  lines: readonly QuotedLineInput[],
  requestLineIds: ReadonlySet<string>,
  declined: boolean,
): string[] {
  const problems: string[] = [];
  if (declined && lines.length > 0) problems.push("a declined quote has no lines");
  if (!declined && lines.length === 0) problems.push("a quote needs at least one line");
  const seen = new Set<string>();
  for (const l of lines) {
    if (!requestLineIds.has(l.requestLineId)) {
      problems.push(`line ${l.requestLineId} is not on this request`);
    }
    if (seen.has(l.requestLineId)) problems.push(`line ${l.requestLineId} is quoted twice`);
    seen.add(l.requestLineId);
    if ((l.available ?? true) && l.unitPrice === undefined) {
      problems.push(`line ${l.requestLineId} is available but has no unit price`);
    }
  }
  return problems;
}

/**
 * A quoted line the vendor catalog has no item for, in its unit, adds one (§1.189): the vendor's
 * item for the master item in the quoted unit, named as the vendor quoted it (else the master
 * item's name), with the conversion the quote was priced by. Only with a rule: a quote in a unit
 * that doesn't convert, or with no unit at all, adds none (invariant 7). A test run adds none.
 */
// DECISION (§1.189): a quote fills the vendor catalog as an invoice does. Not when the vendor has
// any active item for the master item in that unit (two SKUs, say: which one is the person's to
// say), and for a box, case or pail only with the size the quoted line states for its own unit
// (`statedPack`), recorded in that word; the request's words never size the vendor's pack.
async function quoteMakesVendorItem(
  tx: Tx,
  ctx: PurchasingContext,
  q: {
    vendorId: string;
    item: CatalogItemRow;
    unit: string | null;
    lineText: string | null;
    asked: { description: string };
  },
): Promise<boolean> {
  if (ctx.testRun || !q.unit?.trim()) return false;
  const uom = readUom(q.unit) ?? q.unit.trim().toLowerCase();
  const inUnit = (await vendorItemsFor(tx, ctx.tenantId, q.vendorId, q.item.id)).filter(
    (v) => v.status === "active" && (v.vendorUom ?? "") === uom,
  );
  if (inUnit.length > 0) return false;
  const conv = quotedConversion(q.item, { unit: q.unit, description: q.lineText }, q.asked, null);
  if (!conv.ok || conv.assumed) return false;
  const packaged = PACKAGING_UOMS.has(uom);
  const size = packaged ? lineOf(q.unit, q.lineText).pack.size : null;
  if (packaged && size === null) return false;
  const made = await createVendorItem(
    tx,
    ctx.tenantId,
    {
      vendorId: q.vendorId,
      catalogItemId: q.item.id,
      name: q.lineText?.trim() || q.item.canonicalName,
      ...(size ? { packSize: `${size} per ${uom}` } : {}),
      vendorUom: uom,
      unitWord: unitWord(q.unit),
      stdPerVendorUom: toNumeric(conv.factor),
      origin: "quote",
    },
    ctx.userId ? { userId: ctx.userId } : { agentVersionId: ctx.agentVersionId },
  );
  return made.created;
}

/**
 * A quoted line fills the vendor's item for it (docs/plan.md §1.88: "filled further by quotes"):
 * its last price (`quote`, the newer date winning) and its lead time. A vendor item it has none
 * for is made first (`quoteMakesVendorItem`, §1.189).
 */
// DECISION: the vendor item is the vendor's for that master item in the quoted unit, else its
// only one; the price reaches it only in its own unit (`priceForVendorItem`). A quote states the
// vendor's lead time as of its date: an older quote never replaces a newer one (`recordLeadTime`).
async function quoteToVendorItem(
  tx: Tx,
  tenantId: string,
  q: {
    vendorId: string;
    item: CatalogItemRow;
    unit: string | null;
    /** The quote line's own words (a pack size it states), as `recordQuote` reads them. */
    lineText: string | null;
    unitPrice: string | null;
    unitPriceStd: string | null;
    leadTimeDays: number | null;
    on: string;
    sourceId: string;
    currency: string;
  },
): Promise<void> {
  const unit = q.unit?.trim() ? (readUom(q.unit) ?? q.unit.trim().toLowerCase()) : null;
  const vi = await resolveVendorItem(tx, tenantId, {
    vendorId: q.vendorId,
    catalogItemId: q.item.id,
    sku: null,
    vendorUom: unit,
    unitRaw: q.unit,
    lineText: q.lineText,
  });
  if (vi?.status !== "active") return;
  const last = priceForVendorItem(vi, {
    price: q.unitPrice,
    unit,
    priceStd: q.unitPriceStd,
    standardUom: q.item.standardUom,
  });
  if (last) {
    await recordLastPrice(tx, tenantId, vi.id, {
      ...last,
      on: q.on,
      source: "quote",
      sourceId: q.sourceId,
      currency: q.currency,
    });
  }
  if (q.leadTimeDays !== null) {
    await recordLeadTime(tx, tenantId, vi.id, q.leadTimeDays, q.on);
  }
}

/**
 * Records a vendor's answer: its lines (validated against the request's), the answer's message
 * or document, and the status `received` (or `declined`). The request is `quoted` once no RFQ is
 * still waiting on an answer. An answer already recorded is given back unchanged.
 */
export async function recordQuote(
  db: Db,
  ctx: PurchasingContext,
  input: RecordQuoteInput,
): Promise<{
  quote: QuoteView;
  lines: RecordedLine[];
  charges: QuoteCharge[];
  requestStatus: RequestStatus;
  alreadyRecorded: boolean;
}> {
  return withTenant(db, ctx.tenantId, async (tx) => {
    const q = await quoteRow(tx, ctx.tenantId, input.quoteRequestId);
    const name = await vendorName(tx, ctx.tenantId, q.vendorId);
    const r = await requestRow(tx, ctx.tenantId, q.purchaseRequestId);
    // DECISION: an answer already recorded is kept; a revised one is a new request for quotes.
    // A retried step gets the first answer back, flagged.
    if (q.status === "received") {
      const existing = await quoteLines(tx, ctx.tenantId, [q.id]);
      return {
        quote: quoteView(q, name),
        lines: existing.map((l) => ({ ...quoteLineView(l), conversion: null })),
        charges: quoteChargesOf(r.ext, q.id),
        requestStatus: r.status,
        alreadyRecorded: true,
      };
    }
    if (!QUOTABLE.includes(r.status)) {
      throw new PurchasingError("status", `the request is ${r.status}`);
    }
    const lines = await requestLines(tx, ctx.tenantId, r.id);
    const byId = new Map(lines.map((l) => [l.row.id, l]));
    const declined = input.declined === true;
    const problems = quotedLineProblems(input.lines, new Set(byId.keys()), declined);
    if (problems.length > 0) throw new PurchasingError("invalid", problems.join("; "));
    await checkAnswer(tx, ctx.tenantId, input);
    const currency = input.currency ?? q.currency;
    // The client's own day the quote came in (its time zone).
    const quotedOn = await clientDay(
      tx,
      ctx.tenantId,
      input.receivedAt ? new Date(input.receivedAt) : new Date(),
    );
    const recorded: RecordedLine[] = [];
    for (const l of input.lines) {
      const leadTimeDays = leadTimeOf(l, quotedOn);
      const asked = byId.get(l.requestLineId) as {
        row: RequestLineRow;
        item: CatalogItemRow | null;
      };
      const unit = l.unit ?? asked.row.unit;
      const unitPrice = l.unitPrice ?? null;
      // The vendor's one item in the quoted unit, for its pack size (`standardPrice`).
      const vi = asked.item
        ? await vendorItemForUnit(tx, ctx.tenantId, {
            vendorId: q.vendorId,
            catalogItemId: asked.item.id,
            unitRaw: unit,
            lineText: l.description ?? null,
          })
        : null;
      const std = standardPrice(
        asked.item,
        { unit, unitPrice, description: l.description ?? null },
        asked.row,
        vi,
      );
      const values = {
        tenantId: ctx.tenantId,
        quoteRequestId: q.id,
        purchaseRequestLineId: l.requestLineId,
        catalogItemId: asked.item?.id ?? null,
        description: l.description ?? null,
        qty: l.qty ?? quotedQtyAsAsked(asked, { unit, description: l.description ?? null }, vi),
        unit,
        unitPrice,
        currency,
        unitPriceStd: std.unitPriceStd,
        standardUom: std.standardUom as QuoteLineRow["standardUom"],
        leadTimeDays,
        available: l.available ?? true,
        notes: l.notes ?? null,
        ...statedPackOf(l),
      };
      const [row] = await tx
        .insert(quoteLine)
        .values(values)
        .onConflictDoUpdate({
          target: [quoteLine.quoteRequestId, quoteLine.purchaseRequestLineId],
          set: values,
        })
        .returning();
      if (!row) throw new Error("quote_line insert returned nothing");
      recorded.push({ ...quoteLineView(row), conversion: std.conversion });
      if (asked.item && (l.available ?? true) && unitPrice !== null && !vi) {
        await quoteMakesVendorItem(tx, ctx, {
          vendorId: q.vendorId,
          item: asked.item,
          unit,
          lineText: l.description ?? null,
          asked: asked.row,
        });
      }
      if (asked.item && (l.available ?? true)) {
        await quoteToVendorItem(tx, ctx.tenantId, {
          vendorId: q.vendorId,
          item: asked.item,
          unit,
          lineText: l.description ?? null,
          unitPrice,
          unitPriceStd: std.unitPriceStd,
          leadTimeDays,
          on: quotedOn,
          sourceId: row.id,
          currency,
        });
      }
    }
    const now = new Date();
    await tx
      .update(quoteRequest)
      .set({
        status: declined ? "declined" : "received",
        receivedAt: input.receivedAt ? new Date(input.receivedAt) : now,
        currency,
        answerRawRecordId: input.answerRawRecordId ?? q.answerRawRecordId,
        answerDocumentId: input.answerDocumentId ?? q.answerDocumentId,
        notes: input.notes ?? q.notes,
        updatedAt: now,
      })
      .where(and(eq(quoteRequest.tenantId, ctx.tenantId), eq(quoteRequest.id, q.id)));
    // Its charges for the whole order, in its currency; set in one statement, so quotes recorded
    // at once for one request keep each other's.
    const charges = declined
      ? []
      : (input.charges ?? []).map((c) => ({
          description: c.description,
          amount: toNumeric(c.amount),
        }));
    if (charges.length > 0) {
      await tx
        .update(purchaseRequest)
        .set({
          ext: sql`jsonb_set(${purchaseRequest.ext}, '{quoteCharges}', coalesce(${purchaseRequest.ext} -> 'quoteCharges', '{}'::jsonb) || jsonb_build_object(${q.id}::text, ${JSON.stringify(charges)}::jsonb))`,
        })
        .where(and(eq(purchaseRequest.tenantId, ctx.tenantId), eq(purchaseRequest.id, r.id)));
    }
    // DECISION: a request is `quoted` once at least one quote is in and no RFQ sent is still
    // waiting (drafts never sent don't hold it back). P-9: shared with expiring (settleRequest).
    const requestStatus = await settleRequest(tx, ctx.tenantId, r.id, now);
    const fresh = await quoteRow(tx, ctx.tenantId, q.id);
    return {
      quote: quoteView(fresh, name),
      lines: recorded,
      charges,
      requestStatus,
      alreadyRecorded: false,
    };
  });
}
