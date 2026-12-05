// The Purchasing area's tools (docs/plan.md §1.67): purchase requests, the vendors that sold an
// item, what the client buys most, requests for quotes and their comparison, a purchase order
// PDF, and prices from QuickBooks bills. Each is `none` (reads) or `internal` (the area's own
// records, logged with the step and attributed to the agent version and run): none writes to a
// client's tool, so none needs approval. Inputs and outputs are Zod (invariant 5); outputs carry
// `sources` (invariant 10). Vendors' words reach these tools as data and stay data (invariant 9).

import { DECIMAL_RE, dec, toNumeric } from "@countersign/core";
import { withTenant } from "@countersign/db";
import { z } from "zod";
import { daysBefore } from "../pricing/rules";
import {
  CATEGORIES,
  FULFILLMENTS,
  QUOTE_CHANNELS,
  REQUEST_CHANNELS,
  REQUEST_STATUSES,
} from "../schema";
import { defineTool, type PackTool, type PackToolContext } from "../tools";
import { NewItemLineOut, NewMasterItemsIn } from "../vendor/tools";
import { backfillFromBills } from "./backfill";
import { compareQuotes, SPLIT_MIN_SAVING_PCT } from "./compare";
// P-9
import { vendorContacts } from "./contacts";
import { frequentItems, vendorsForItems } from "./history";
import { matchText } from "./match-text";
import { purchaseOrderDocument, rfqDocument } from "./po";
import { itemQbo, poQboLines, vendorQbo } from "./qbo";
import {
  createQuotes,
  expireQuotes,
  getQuote,
  markSent,
  recordQuote,
  sentFromReachOut,
} from "./quotes";
import {
  addLines,
  clientDay,
  createRequest,
  getRequest,
  listRequests,
  type PurchasingContext,
  type RequestView,
  requestSources,
  updateLines,
  updateRequest,
} from "./requests";
import { chosenQuote } from "./reviews";

/** Today on the client's calendar (its time zone), not UTC's (PLATFORM_QA INPUT-3). */
const today = (ctx: PackToolContext) =>
  withTenant(ctx.db, ctx.tenantId, (tx) => clientDay(tx, ctx.tenantId, new Date()));

const purchasing = (ctx: PackToolContext): PurchasingContext => ({
  tenantId: ctx.tenantId,
  agentVersionId: ctx.agentVersionId,
  runId: ctx.runId,
  testRun: ctx.mode === "test",
});

// ── Shapes ───────────────────────────────────────────────────────────────────────────────────────

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date, yyyy-mm-dd");
const Moment = z.iso.datetime({ offset: true });
const Text = (max: number) => z.string().trim().min(1).max(max);
// P-9: an optional text that also takes null or "" for "not stated" (a reading skill's output).
const OptText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), Text(max).nullish());
const OptUuid = z.preprocess((v) => (v === "" ? null : v), z.uuid().nullish());

/**
 * A quantity or price: a decimal string, or a JSON number read as its shortest decimal text (a
 * model often writes numbers); at most 4 places, never computed on as a float (invariant 6).
 */
// DECISION: numbers are accepted and turned into decimal text at once, as the QuickBooks mapper
// reads QuickBooks' amounts; anything with more than 4 places is refused, not rounded.
const Decimal = z
  .union([z.string().trim(), z.number().finite()])
  .transform((v) => (typeof v === "number" ? String(v) : v))
  .refine((v) => DECIMAL_RE.test(v), "a decimal with at most 4 places, e.g. 12.5")
  .transform((v) => toNumeric(v));
const Positive = Decimal.refine((v) => dec(v).greaterThan(0), "more than 0");
const NonNegative = Decimal.refine((v) => !dec(v).isNegative(), "0 or more");

const Candidate = z.object({
  catalogItemId: z.string(),
  name: z.string(),
  standardUom: z.string(),
  confidence: z.number(),
  hinge: z.string().nullable(),
});

// Optional fields also take null, so a task skill's output (which says null for "not stated")
// can be passed straight in.
// P-9: a quantity may be unknown (null): the line waits for a person to say how many.
const LineIn = z.object({
  description: Text(500),
  qty: Positive.nullish().transform((v) => v ?? null),
  unit: OptText(40),
  notes: OptText(1000),
});

const LineOut = z.object({
  id: z.string(),
  lineNo: z.number(),
  description: z.string(),
  // P-9 (0036): null while nobody has said how many.
  qty: z.string().nullable(),
  unit: z.string().nullable(),
  notes: z.string().nullable(),
  catalogItemId: z.string().nullable(),
  catalogItemName: z.string().nullable(),
  standardUom: z.string().nullable(),
  matchMethod: z.string().nullable(),
  matchConfidence: z.number().nullable(),
  candidates: z.array(Candidate),
});

const QuoteSummary = z.object({
  id: z.string(),
  vendorId: z.string(),
  vendorName: z.string(),
  status: z.string(),
  sentAt: z.string().nullable(),
  dueAt: z.string().nullable(),
  receivedAt: z.string().nullable(),
});

const RequestOut = z.object({
  id: z.string(),
  status: z.enum(REQUEST_STATUSES),
  channel: z.enum(REQUEST_CHANNELS),
  requestedByContactId: z.string().nullable(),
  requestedByUserId: z.string().nullable(),
  rawRecordId: z.string().nullable(),
  neededBy: z.string().nullable(),
  fulfillment: z.enum(FULFILLMENTS).nullable(),
  deliverTo: z.string().nullable(),
  notes: z.string().nullable(),
  orderConnector: z.string().nullable(),
  orderExternalId: z.string().nullable(),
  orderedAt: z.string().nullable(),
  // P-9: every order placed for it (one per vendor of a split).
  orders: z.array(
    z.object({
      connector: z.string(),
      externalId: z.string(),
      quoteRequestId: z.string().nullable(),
      at: z.string(),
    }),
  ),
  createdAt: z.string(),
  updatedAt: z.string(),
  lines: z.array(LineOut),
  quotes: z.array(QuoteSummary),
});

const withRequest = (request: RequestView) => ({
  request,
  // The matched lines' items, for the next step (e.g. the vendors that sold them).
  catalogItemIds: [
    ...new Set(request.lines.flatMap((l) => (l.catalogItemId ? [l.catalogItemId] : []))),
  ],
  unmatched: request.lines.filter((l) => !l.catalogItemId).length,
  sources: requestSources(request),
});
const RequestResult = z.object({
  request: RequestOut,
  catalogItemIds: z.array(z.string()),
  unmatched: z.number(),
  sources: z.array(z.string()),
});

// ── Requests ─────────────────────────────────────────────────────────────────────────────────────

export const requestCreate = defineTool({
  id: "materials.request.create",
  description:
    "Opens a purchase request: who asked, the channel it came in on, the message it came from, when it is needed, delivery or pickup, and its lines. Each line is matched to the client's catalog when the rules are sure; other lines come back with their candidates.",
  sideEffect: "internal",
  // docs/plan.md §1.188: the request, and who asked for it.
  about: [
    { kind: "record", id: "request.id" },
    { kind: "person", id: "request.requestedByContactId" },
  ],
  entity: "purchase_request",
  summary: "Opened a request for {{request.lines.length}} items",
  input: z
    .object({
      // P-9: a message's channel as `inbound.get` names it: a /command or Sloan's pass is the portal.
      channel: z.preprocess(
        (v) => (v === "command" || v === "sloan" ? "portal" : v),
        z.enum(REQUEST_CHANNELS),
      ),
      // P-9: null means "not stated", so a reading skill's output and a message's ids pass straight in.
      requestedByContactId: OptUuid,
      requestedByUserId: OptUuid,
      rawRecordId: OptUuid,
      neededBy: Day.nullish(),
      fulfillment: z.enum(FULFILLMENTS).nullish(),
      deliverTo: OptText(500),
      notes: OptText(2000),
      lines: z.array(LineIn).max(50),
    })
    .refine((v) => !(v.requestedByContactId && v.requestedByUserId), {
      message: "a request is asked by a contact or a user, not both",
    }),
  output: RequestResult,
  async run(input, ctx) {
    return withRequest(
      await createRequest(ctx.db, purchasing(ctx), {
        ...input,
        requestedByContactId: input.requestedByContactId ?? undefined,
        requestedByUserId: input.requestedByUserId ?? undefined,
        rawRecordId: input.rawRecordId ?? undefined,
        neededBy: input.neededBy ?? undefined,
        fulfillment: input.fulfillment ?? undefined,
        deliverTo: input.deliverTo ?? undefined,
        notes: input.notes ?? undefined,
      }),
    );
  },
});

export const requestGet = defineTool({
  id: "materials.request.get",
  description:
    "A purchase request with its lines (and the catalog items they matched) and its requests for quotes.",
  sideEffect: "none",
  entity: "purchase_request",
  input: z.object({ requestId: z.uuid() }),
  output: RequestResult,
  async run(input, ctx) {
    return withRequest(await getRequest(ctx.db, purchasing(ctx), input.requestId));
  },
});

export const requestList = defineTool({
  id: "materials.request.list",
  description:
    "The client's purchase requests, newest first, optionally only some statuses, or only those a run opened (`runId`: a reply's `{{trigger.inReplyTo.runId}}` finds the request its email was about): lines, matched lines, quotes and quotes received for each.",
  sideEffect: "none",
  entity: "purchase_request",
  input: z.object({
    statuses: z.array(z.enum(REQUEST_STATUSES)).max(6).optional(),
    limit: z.number().int().min(1).max(100).optional(),
    runId: z.uuid().optional(),
  }),
  output: z.object({
    requests: z.array(
      z.object({
        id: z.string(),
        status: z.enum(REQUEST_STATUSES),
        channel: z.enum(REQUEST_CHANNELS),
        neededBy: z.string().nullable(),
        createdAt: z.string(),
        lines: z.number(),
        matchedLines: z.number(),
        quotes: z.number(),
        quotesReceived: z.number(),
        orderExternalId: z.string().nullable(),
      }),
    ),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const requests = await listRequests(ctx.db, purchasing(ctx), input);
    return { requests, sources: requests.map((r) => r.id) };
  },
});

export const requestUpdate = defineTool({
  id: "materials.request.update",
  description:
    "Changes a purchase request's status or fields. The status only moves forward (open, quoting, quoted, ordered, closed); a request can be cancelled any time before it is ordered. Passing the order's reference (e.g. the accounting system's purchase order id) marks it ordered.",
  sideEffect: "internal",
  // docs/plan.md §1.188: the request, and who asked for it.
  about: [
    { kind: "record", id: "request.id" },
    { kind: "person", id: "request.requestedByContactId" },
  ],
  entity: "purchase_request",
  verb: "update",
  summary: "Updated the request: {{changed}}",
  input: z.object({
    requestId: z.uuid(),
    status: z.enum(REQUEST_STATUSES).optional(),
    neededBy: Day.nullable().optional(),
    fulfillment: z.enum(FULFILLMENTS).nullable().optional(),
    deliverTo: Text(500).nullable().optional(),
    notes: Text(2000).nullable().optional(),
    // P-9: with the quote it orders from, a split records one order per vendor.
    order: z
      .object({ connector: Text(40), externalId: Text(200), quoteRequestId: z.uuid().optional() })
      .optional(),
  }),
  output: RequestResult.extend({ changed: z.array(z.string()) }),
  async run(input, ctx) {
    const r = await updateRequest(ctx.db, purchasing(ctx), input);
    return { ...withRequest(r.request), changed: r.changed };
  },
});

export const requestAddLines = defineTool({
  id: "materials.request.add-lines",
  description:
    "Adds lines to a purchase request that is open or out for quotes, matching each to the catalog when the rules are sure.",
  sideEffect: "internal",
  entity: "purchase_request",
  summary: "Added {{added}} lines to the request",
  input: z.object({ requestId: z.uuid(), lines: z.array(LineIn).min(1).max(50) }),
  output: RequestResult.extend({ added: z.number() }),
  async run(input, ctx) {
    const request = await addLines(ctx.db, purchasing(ctx), input);
    return { ...withRequest(request), added: input.lines.length };
  },
});

export const catalogMatchText = defineTool({
  id: "materials.catalog.match-text",
  description:
    "Matches descriptions of materials (as someone asked for them) to the client's catalog, deterministically: the vendors' names for items (their aliases, then a vendor item's SKU or name in the vendor catalog), then the attribute rules. Unsure descriptions come back with candidates. Writes nothing.",
  sideEffect: "none",
  entity: "catalog_item",
  input: z.object({
    descriptions: z.array(Text(500)).min(1).max(50),
    vendorId: z.uuid().optional(),
  }),
  output: z.object({
    lines: z.array(
      z.object({
        description: z.string(),
        decision: z.enum(["matched", "unsure"]),
        catalogItemId: z.string().nullable(),
        catalogItemName: z.string().nullable(),
        standardUom: z.string().nullable(),
        method: z.enum(["alias", "rules"]).nullable(),
        /** §1.189: the vendor item the match named (its SKU, its name or the vendor's alias). */
        vendorItemId: z.string().nullable(),
        confidence: z.number(),
        candidates: z.array(Candidate),
      }),
    ),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const lines = await withTenant(ctx.db, ctx.tenantId, async (tx) => {
      const out = [];
      for (const description of input.descriptions) {
        const m = await matchText(tx, ctx.tenantId, { description, vendorId: input.vendorId });
        const matched = m.decision === "matched" && m.item !== null;
        out.push({
          description,
          decision: matched ? ("matched" as const) : ("unsure" as const),
          catalogItemId: matched ? (m.item?.id ?? null) : null,
          catalogItemName: matched ? (m.item?.canonicalName ?? null) : null,
          standardUom: matched ? (m.item?.standardUom ?? null) : null,
          method: matched ? m.method : null,
          vendorItemId: matched ? (m.vendorItem?.id ?? null) : null,
          confidence: m.confidence,
          candidates: matched ? [] : m.candidates,
        });
      }
      return out;
    });
    return {
      lines,
      sources: [
        ...new Set(
          lines.flatMap((l) =>
            l.catalogItemId
              ? [l.catalogItemId, ...(l.vendorItemId ? [l.vendorItemId] : [])]
              : l.candidates.map((c) => c.catalogItemId),
          ),
        ),
      ],
    };
  },
});

// ── History ──────────────────────────────────────────────────────────────────────────────────────

export const vendorsForItemsTool = defineTool({
  id: "materials.vendors-for-items",
  description:
    "For catalog items, the vendors that sold each to the client (from what it paid, the vendors' names for the item and the vendor catalog): the last price per standard unit, when, how many times, whether it is the client's preferred vendor, and the records behind each. The preferred vendor first, then cheapest last price first. Each vendor says whether we can email it a request for a quote (canEmail, the same check as materials.vendor-contacts) and why not (cannotEmailReason); `cannotEmail` lists those vendors, to leave out and name to the requester.",
  sideEffect: "none",
  entity: "vendor_item",
  summary: "Found {{vendorIds.length}} vendors for {{items.length}} items",
  input: z.object({
    catalogItemIds: z.array(z.uuid()).max(50),
    days: z.number().int().min(1).max(1825).optional(),
  }),
  output: z.object({
    items: z.array(
      z.object({
        catalogItemId: z.string(),
        askedId: z.string(),
        name: z.string(),
        standardUom: z.string(),
        vendors: z.array(
          z.object({
            vendorId: z.string(),
            vendorName: z.string(),
            lastPrice: z.string().nullable(),
            lastOn: z.string().nullable(),
            timesBought: z.number(),
            qtyStd: z.string(),
            currency: z.string().nullable(),
            preferred: z.boolean(),
            sources: z.array(z.string()),
            /** Someone at the vendor may be emailed a request for a quote (vendor-contacts). */
            canEmail: z.boolean(),
            /** Why nobody can be emailed; null when someone can. */
            cannotEmailReason: z.string().nullable(),
          }),
        ),
      }),
    ),
    /** Every vendor found, those that sold the most items first. */
    vendorIds: z.array(z.string()),
    /** The vendors found that nobody can be emailed at, with why: name them to the requester. */
    cannotEmail: z.array(
      z.object({ vendorId: z.string(), vendorName: z.string(), reason: z.string() }),
    ),
    missing: z.array(z.string()),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    // DECISION (quote agent tests, 2026-12-03): a request whose lines have no catalog item yet
    // finds no vendors; the run goes on to ask the requester instead of failing here.
    if (input.catalogItemIds.length === 0) {
      return { items: [], vendorIds: [], cannotEmail: [], missing: [], sources: [] };
    }
    // DECISION (2026-12-02): whether a vendor can be emailed is vendor-contacts' own check, read in
    // the same transaction, so a short list never names a vendor no request can reach unmarked.
    const { r, contacts } = await withTenant(ctx.db, ctx.tenantId, async (tx) => {
      const r = await vendorsForItems(tx, ctx.tenantId, {
        ...input,
        today: await clientDay(tx, ctx.tenantId, new Date()),
      });
      const ids = r.items.flatMap((i) => i.vendors.map((v) => v.vendorId));
      return { r, contacts: await vendorContacts(tx, ctx.tenantId, ids) };
    });
    const reach = new Map(contacts.map((c) => [c.vendorId, c]));
    const reasonOf = (vendorId: string) =>
      reach.get(vendorId)?.contactId ? null : (reach.get(vendorId)?.reason ?? "not found");
    const counts = new Map<string, number>();
    for (const item of r.items) {
      for (const v of item.vendors) counts.set(v.vendorId, (counts.get(v.vendorId) ?? 0) + 1);
    }
    const vendorIds = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([id]) => id);
    return {
      ...r,
      items: r.items.map((i) => ({
        ...i,
        vendors: i.vendors.map((v) => ({
          ...v,
          canEmail: reasonOf(v.vendorId) === null,
          cannotEmailReason: reasonOf(v.vendorId),
        })),
      })),
      vendorIds,
      cannotEmail: vendorIds.flatMap((id) => {
        const reason = reasonOf(id);
        const name = reach.get(id)?.vendorName ?? "A vendor";
        return reason === null ? [] : [{ vendorId: id, vendorName: name, reason }];
      }),
      sources: [
        ...new Set(
          r.items.flatMap((i) => [i.catalogItemId, ...i.vendors.flatMap((v) => v.sources)]),
        ),
      ],
    };
  },
});

export const frequentItemsTool = defineTool({
  id: "materials.frequent-items",
  description:
    "What the client buys most over a period (default the last 365 days): how many purchases, the quantity in standard units, the spend, and the last vendor and price for each item, with the records behind them.",
  sideEffect: "none",
  entity: "catalog_item",
  summary: "The {{items.length}} items bought most",
  input: z.object({
    from: Day.optional(),
    to: Day.optional(),
    category: z.enum(CATEGORIES).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  }),
  output: z.object({
    from: z.string(),
    to: z.string(),
    items: z.array(
      z.object({
        catalogItemId: z.string(),
        name: z.string(),
        category: z.string(),
        standardUom: z.string(),
        purchases: z.number(),
        qtyStd: z.string(),
        spend: z.string(),
        currency: z.string(),
        lastOn: z.string(),
        lastVendorId: z.string(),
        lastVendorName: z.string(),
        lastPrice: z.string(),
        sources: z.array(z.string()),
      }),
    ),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const to = input.to ?? (await today(ctx));
    const from = input.from ?? daysBefore(to, 365);
    if (from > to) throw new Error("`from` is after `to`");
    const items = await withTenant(ctx.db, ctx.tenantId, (tx) =>
      frequentItems(tx, ctx.tenantId, { from, to, limit: input.limit, category: input.category }),
    );
    return { from, to, items, sources: items.flatMap((i) => i.sources) };
  },
});

// ── Quotes ───────────────────────────────────────────────────────────────────────────────────────

const QuoteOut = z.object({
  id: z.string(),
  requestId: z.string(),
  vendorId: z.string(),
  vendorName: z.string(),
  status: z.string(),
  sentAt: z.string().nullable(),
  sentVia: z.string().nullable(),
  dueAt: z.string().nullable(),
  receivedAt: z.string().nullable(),
  currency: z.string(),
  notes: z.string().nullable(),
});

const QuoteLineOut = z.object({
  id: z.string(),
  requestLineId: z.string(),
  catalogItemId: z.string().nullable(),
  description: z.string().nullable(),
  qty: z.string().nullable(),
  unit: z.string().nullable(),
  unitPrice: z.string().nullable(),
  currency: z.string(),
  unitPriceStd: z.string().nullable(),
  standardUom: z.string().nullable(),
  leadTimeDays: z.number().nullable(),
  available: z.boolean(),
  notes: z.string().nullable(),
  packQty: z.string().nullable(),
  packUnit: z.string().nullable(),
});

/** A request line with fewer RFQs or quotes than the minimum asked (a step's fork tests it). */
const ThinLineOut = z.object({
  requestLineId: z.string(),
  lineNo: z.number(),
  description: z.string(),
  catalogItemId: z.string().nullable(),
  /** How many vendors it is on: RFQs drafted, or quotes received with a price or availability. */
  vendors: z.number(),
});

export const quoteCreate = defineTool({
  id: "materials.quote.create",
  description:
    "Creates a draft request for a quote (RFQ) to each vendor for a purchase request, one per vendor (a vendor already asked keeps its RFQ), with only the lines whose catalog item that vendor carries (a vendor item, its name for the item or a price paid to it). A vendor that carries none of the lines gets no RFQ, and an empty vendorIds (nobody can be emailed) drafts none; lines no vendor given carries, and lines with no catalog item, come back in `uncovered`, and lines on fewer RFQs than `minVendorsPerLine` (default 2) in `thinLines`. `requested` adds lines a person asked to have quoted at a vendor (marked requestedBy: person), carried or not, and asks that vendor even if it carries nothing; they count toward uncovered and thinLines. Answers each RFQ with the lines to ask about, in the vendor's own words where it has them, the vendor's person to email (contactId, from the directory) and the email's subject and text (rfqText) for reach out's fixed message. Sends nothing: a reach-out step does that, then materials.quote.mark-sent with its outcome.",
  sideEffect: "internal",
  // docs/plan.md §1.188: each RFQ by its vendor.
  about: [{ kind: "vendor", each: "quotes", id: "vendorId", label: "vendorName" }],
  entity: "quote",
  summary: "Drafted {{quotes.length}} requests for quotes",
  input: z.object({
    requestId: z.uuid(),
    vendorIds: z.array(z.uuid()).max(10),
    dueAt: Moment.optional(),
    notes: Text(2000).optional(),
    // P-9: an RFQ PDF goes with each email (materials.quote.document), so a long list fits.
    withDocument: z.boolean().optional(),
    /** A line on fewer of these RFQs than this comes back in `thinLines` (default 2). */
    minVendorsPerLine: z.number().int().min(0).max(10).optional(),
    // Owner, 2026-12-02: lines the requester asked to have quoted at a vendor it has no history
    // for; that vendor is asked about them (and asked at all, even carrying nothing else).
    requested: z
      .array(z.object({ vendorId: z.uuid(), requestLineIds: z.array(z.uuid()).min(1).max(50) }))
      .max(10)
      .optional(),
  }),
  output: z.object({
    requestId: z.string(),
    quotes: z.array(
      QuoteOut.extend({
        created: z.boolean(),
        // P-9: who to email it to, and the email's words for reach out's fixed message.
        contactId: z.string().nullable(),
        contactName: z.string().nullable(),
        subject: z.string(),
        rfqText: z.string(),
        lines: z.array(
          z.object({
            requestLineId: z.string(),
            lineNo: z.number(),
            description: z.string(),
            qty: z.string(),
            unit: z.string().nullable(),
            catalogItemName: z.string().nullable(),
            vendorDescription: z.string().nullable(),
            vendorSku: z.string().nullable(),
            /** "person": the requester asked to have it quoted here; null: the vendor carries it. */
            requestedBy: z.literal("person").nullable(),
          }),
        ),
      }),
    ),
    uncovered: z.array(
      z.object({
        requestLineId: z.string(),
        lineNo: z.number(),
        description: z.string(),
        reason: z.enum(["no_catalog_item", "no_vendor_carries"]),
      }),
    ),
    /** The lines on fewer of these RFQs than `minVendorsPerLine`, with how many they are on. */
    thinLines: z.array(ThinLineOut),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const r = await createQuotes(ctx.db, purchasing(ctx), input);
    return {
      ...r,
      sources: [
        r.requestId,
        ...r.quotes.flatMap((q) => [q.id, ...q.lines.map((l) => l.requestLineId)]),
      ],
    };
  },
});

export const quoteMarkSent = defineTool({
  id: "materials.quote.mark-sent",
  description:
    "Marks a draft request for a quote as sent: how it went out (email, sms, whatsapp, phone, portal, other), the sent message's id, and when the answer is due. The purchase request is then out for quotes. Pass a reach-out step's whole output as `reachOut` instead: the RFQ is marked sent when something went out (tied to that reach-out), expired when no reply came in time, and left a draft when nothing was sent; the reply's words and first document come back for reading.",
  sideEffect: "internal",
  entity: "quote",
  verb: "update",
  summary: "Request for a quote to {{quote.vendorName}}: {{quote.status}}",
  input: z
    .object({
      quoteRequestId: z.uuid(),
      sentVia: z.enum(QUOTE_CHANNELS).optional(),
      sentRef: Text(500).optional(),
      sentAt: Moment.optional(),
      dueAt: Moment.optional(),
      // P-9: comms.reach-out's output (docs/plan.md §1.71).
      reachOut: z
        .object({
          outcome: z.string(),
          channel: z.string().nullable(),
          reachOutId: z.uuid().nullable(),
          attempts: z.number().int().min(0),
          reason: z.string().nullish(),
          testRun: z.boolean().optional(),
          reply: z
            .object({
              text: z.string().optional(),
              rawRecordId: z.string().nullish(),
              documents: z.array(z.uuid()).optional(),
              at: z.string().optional(),
            })
            .nullish(),
        })
        .optional(),
    })
    .refine((v) => v.sentVia !== undefined || v.reachOut !== undefined, {
      message: "say how it went out (sentVia), or pass the reach-out's outcome (reachOut)",
    }),
  output: z.object({
    quote: QuoteOut,
    requestStatus: z.enum(REQUEST_STATUSES),
    sent: z.boolean(),
    replied: z.boolean(),
    expired: z.boolean(),
    reason: z.string().nullable(),
    reply: z
      .object({
        text: z.string(),
        rawRecordId: z.string().nullable(),
        documentId: z.string().nullable(),
        documents: z.array(z.string()),
      })
      .nullable(),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    if (input.reachOut) {
      const r = await sentFromReachOut(ctx.db, purchasing(ctx), {
        quoteRequestId: input.quoteRequestId,
        reachOut: input.reachOut,
        dueAt: input.dueAt,
      });
      return {
        ...r,
        sources: [
          r.quote.id,
          r.quote.requestId,
          ...(input.reachOut.reachOutId ? [input.reachOut.reachOutId] : []),
          ...(r.reply?.rawRecordId ? [r.reply.rawRecordId] : []),
          ...(r.reply?.documents ?? []),
        ],
      };
    }
    const r = await markSent(ctx.db, purchasing(ctx), {
      ...input,
      sentVia: input.sentVia as (typeof QUOTE_CHANNELS)[number],
    });
    return {
      ...r,
      sent: true,
      replied: false,
      expired: false,
      reason: null,
      reply: null,
      sources: [r.quote.id, r.quote.requestId],
    };
  },
});

export const quoteGet = defineTool({
  id: "materials.quote.get",
  description:
    "A request for a quote: its vendor and status, the purchase request's lines it asks about (ids to record the answer against), and the lines recorded so far.",
  sideEffect: "none",
  entity: "quote",
  input: z.object({ quoteRequestId: z.uuid() }),
  output: z.object({
    quote: QuoteOut,
    requestLines: z.array(
      z.object({
        id: z.string(),
        lineNo: z.number(),
        description: z.string(),
        qty: z.string().nullable(),
        unit: z.string().nullable(),
        catalogItemId: z.string().nullable(),
        catalogItemName: z.string().nullable(),
        standardUom: z.string().nullable(),
      }),
    ),
    lines: z.array(QuoteLineOut),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const r = await getQuote(ctx.db, purchasing(ctx), input.quoteRequestId);
    return {
      ...r,
      sources: [r.quote.id, ...r.requestLines.map((l) => l.id), ...r.lines.map((l) => l.id)],
    };
  },
});

export const QuotedLineIn = z
  .object({
    requestLineId: z.uuid(),
    description: OptText(500),
    qty: Positive.nullish(),
    unit: OptText(40),
    unitPrice: NonNegative.nullish(),
    leadTimeDays: z.number().int().min(0).max(365).nullish(),
    /** The day the vendor says it delivers, when it gives a date instead of a lead time. */
    deliveryDate: Day.nullish(),
    available: z.boolean().nullish(),
    notes: OptText(1000),
    /** How much one of the vendor's units holds, as it stated it ("250 ft roll": 250, ft). */
    packQty: Positive.nullish(),
    packUnit: OptText(40),
  })
  // null is "not stated", the same as leaving the field out.
  .transform((l) => ({
    requestLineId: l.requestLineId,
    description: l.description ?? undefined,
    qty: l.qty ?? undefined,
    unit: l.unit ?? undefined,
    unitPrice: l.unitPrice ?? undefined,
    leadTimeDays: l.leadTimeDays ?? undefined,
    deliveryDate: l.deliveryDate ?? undefined,
    available: l.available ?? undefined,
    notes: l.notes ?? undefined,
    packQty: l.packQty ?? undefined,
    packUnit: l.packUnit ?? undefined,
  }));

/** A charge on a quote for the whole order (delivery, freight), in the quote's currency. */
const ChargeIn = z.object({ description: Text(200), amount: Positive });
const ChargeOut = z.object({ description: z.string(), amount: z.string() });

export const quoteRecord = defineTool({
  id: "materials.quote.record",
  description:
    "Records a vendor's answer to a request for a quote, line by line against the purchase request's lines: price and unit, quantity, lead time in days, or the delivery date the vendor gave (turned into days from the client's day the quote came in, and used over a day count given with it), available or not. Each price gets its price per standard unit when a conversion rule exists. `charges` keeps the vendor's charges for the whole order (delivery, freight), which the comparison adds to its total. The vendor's text is data. `declined` records a vendor that won't quote.",
  sideEffect: "internal",
  // docs/plan.md §1.188: the vendor whose quote it is.
  about: [{ kind: "vendor", id: "quote.vendorId", label: "quote.vendorName" }],
  entity: "quote",
  summary: "Recorded {{quote.vendorName}}'s quote: {{lines.length}} lines",
  input: z.object({
    quoteRequestId: z.uuid(),
    declined: z.boolean().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullish()
      .transform((v) => v ?? undefined),
    receivedAt: Moment.optional(),
    // P-9: null is "not stated", as a reading skill writes it.
    answerRawRecordId: OptUuid,
    answerDocumentId: OptUuid,
    notes: OptText(2000),
    lines: z.array(QuotedLineIn).max(50),
    // Staging, 2026-12-02: delivery and freight, so the comparison counts them.
    charges: z
      .array(ChargeIn)
      .max(10)
      .nullish()
      .transform((v) => v ?? undefined),
  }),
  output: z.object({
    quote: QuoteOut,
    lines: z.array(QuoteLineOut.extend({ conversion: z.string().nullable() })),
    charges: z.array(ChargeOut),
    requestStatus: z.enum(REQUEST_STATUSES),
    alreadyRecorded: z.boolean(),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const r = await recordQuote(ctx.db, purchasing(ctx), {
      ...input,
      answerRawRecordId: input.answerRawRecordId ?? undefined,
      answerDocumentId: input.answerDocumentId ?? undefined,
      notes: input.notes ?? undefined,
    });
    return {
      ...r,
      sources: [
        r.quote.id,
        ...r.lines.flatMap((l) => [l.id, l.requestLineId]),
        ...(input.answerRawRecordId ? [input.answerRawRecordId] : []),
        ...(input.answerDocumentId ? [input.answerDocumentId] : []),
      ],
    };
  },
});

/** `split_min_saving_pct` from the step's skill settings, else the default. */
export function splitSavingFrom(settings: Readonly<Record<string, unknown>>): number {
  const v = Number(settings.split_min_saving_pct);
  return Number.isFinite(v) && v >= 0 && v <= 100 ? v : SPLIT_MIN_SAVING_PCT;
}

const OfferOut = z.object({
  quoteRequestId: z.string(),
  quoteLineId: z.string(),
  vendorId: z.string(),
  vendorName: z.string(),
  unitPrice: z.string().nullable(),
  unit: z.string().nullable(),
  currency: z.string(),
  unitPriceStd: z.string().nullable(),
  standardUom: z.string().nullable(),
  cost: z.string().nullable(),
  leadTimeDays: z.number().nullable(),
  available: z.boolean(),
  comparable: z.boolean(),
  note: z.string().nullable(),
  packsNeeded: z.string().nullable(),
  qtyBought: z.string().nullable(),
  wastePct: z.string().nullable(),
  overWaste: z.boolean(),
  needsPackSize: z.boolean(),
  /** What the vendor said about the line: a substitute it offered is here, never priced. */
  vendorNote: z.string().nullable(),
});

export const quoteCompare = defineTool({
  id: "materials.quote.compare",
  description:
    "Compares the quotes received for a purchase request, in code: per line the best price per standard unit (never across units without a conversion rule, never across currencies), each vendor's total for the lines as asked and with its charges for the whole order (delivery, freight: charges, chargesTotal, totalWithCharges, which the suggestion compares), lines missing or unavailable, lead times against the needed-by date, a suggested vendor or split with its reasons, and the lines with fewer quotes that priced them than `minQuotesPerLine` (default 2) in `thinLines`. A vendor selling in another unit is compared by the pack it stated (packsNeeded, qtyBought, wastePct = (qtyBought − needed) / qtyBought as a %; overWaste above `maxWastePct`, default 10, for the requester to confirm); one that stated no pack has needsPackSize, to ask it. Each offer carries what the vendor said about the line (vendorNote), such as a substitute it offered for an item it does not carry: never priced against the line.",
  sideEffect: "none",
  entity: "quote",
  summary: "Compared {{vendors.length}} quotes: {{suggestion.kind}}",
  input: z.object({
    requestId: z.uuid(),
    asOf: Day.optional(),
    /** A line with fewer quotes than this comes back in `thinLines` (default 2). */
    minQuotesPerLine: z.number().int().min(0).max(10).optional(),
    /** Buying whole packs with more waste than this (%) sets overWaste (default 10). */
    maxWastePct: z.number().min(0).max(100).optional(),
  }),
  output: z.object({
    requestId: z.string(),
    neededBy: z.string().nullable(),
    asOf: z.string(),
    lines: z.array(
      z.object({
        requestLineId: z.string(),
        lineNo: z.number(),
        description: z.string(),
        qty: z.string(),
        unit: z.string().nullable(),
        catalogItemId: z.string().nullable(),
        standardUom: z.string().nullable(),
        offers: z.array(OfferOut),
        best: z
          .object({
            quoteRequestId: z.string(),
            quoteLineId: z.string(),
            vendorId: z.string(),
            price: z.string(),
            per: z.string(),
            cost: z.string().nullable(),
          })
          .nullable(),
        missing: z.array(z.string()),
        unavailable: z.array(z.string()),
        note: z.string().nullable(),
        compared: z.boolean(),
      }),
    ),
    vendors: z.array(
      z.object({
        quoteRequestId: z.string(),
        vendorId: z.string(),
        vendorName: z.string(),
        total: z.string(),
        currency: z.string().nullable(),
        linesPriced: z.number(),
        linesMissing: z.number(),
        linesUnavailable: z.number(),
        complete: z.boolean(),
        maxLeadTimeDays: z.number().nullable(),
        late: z.boolean(),
        preferredLines: z.number(),
        /** Its charges for the whole order (delivery, freight), recorded with its quote. */
        charges: z.array(ChargeOut),
        chargesTotal: z.string(),
        /** `total` plus its charges: what the suggestion compares. */
        totalWithCharges: z.string(),
      }),
    ),
    suggestion: z.object({
      kind: z.enum(["single", "split", "none"]),
      quoteRequestId: z.string().nullable(),
      vendorId: z.string().nullable(),
      total: z.string().nullable(),
      currency: z.string().nullable(),
      split: z.array(
        z.object({
          quoteRequestId: z.string(),
          vendorId: z.string(),
          requestLineIds: z.array(z.string()),
          total: z.string(),
        }),
      ),
      reasons: z.array(z.string()),
    }),
    /** The lines with fewer than `minQuotesPerLine` quotes that priced them, with how many. */
    thinLines: z.array(ThinLineOut),
    sources: z.array(z.string()),
  }),
  run: async (input, ctx) =>
    compareQuotes(ctx.db, purchasing(ctx), {
      requestId: input.requestId,
      asOf: input.asOf ?? (await today(ctx)),
      splitMinSavingPct: splitSavingFrom(ctx.settings),
      minQuotesPerLine: input.minQuotesPerLine,
      maxWastePct: input.maxWastePct,
    }),
});

// ── Purchase order and backfill ──────────────────────────────────────────────────────────────────

export const poDocument = defineTool({
  id: "materials.po.document",
  description:
    "Renders a purchase order PDF from a purchase request and the vendor's received quote (the client's name, the vendor, the lines with amounts and total, needed-by, delivery or pickup, a reference) and stores it as the client's document. Answers its document id, for a later step to attach. Sends nothing and writes nothing to a client's tool.",
  sideEffect: "internal",
  // docs/plan.md §1.188: the PO by its reference and total, and its vendor.
  about: [
    {
      kind: "document",
      id: "documentId",
      label: "vendorName",
      number: "reference",
      amount: { path: "total", currencyPath: "currency" },
    },
    { kind: "vendor", id: "vendorId", label: "vendorName" },
  ],
  entity: "document",
  area: "shared",
  summary: "Made purchase order {{reference}} for {{vendorName}}",
  input: z.object({
    requestId: z.uuid(),
    quoteRequestId: z.uuid(),
    reference: Text(40).optional(),
    notes: Text(2000).optional(),
    // P-9: a split order's share of the lines (compare's `suggestion.split[].requestLineIds`).
    requestLineIds: z.array(z.uuid()).min(1).max(50).optional(),
  }),
  output: z.object({
    documentId: z.string(),
    filename: z.string(),
    reference: z.string(),
    vendorId: z.string(),
    vendorName: z.string(),
    currency: z.string(),
    total: z.string(),
    lines: z.number(),
    created: z.boolean(),
    sources: z.array(z.string()),
  }),
  run: (input, ctx) => purchaseOrderDocument(ctx.db, ctx.content, purchasing(ctx), input),
});

export const backfillFromBillsTool = defineTool({
  id: "materials.backfill-from-bills",
  description:
    "Turns the client's synced bills from the accounting system dated `from` to `to` into prices. A bill line matches a vendor item only by its unique id, the accounting system's item on the line, never by its wording. A charge line (freight, delivery, surcharges, fees, tax, discounts, credits, returns) is recorded against the charge item for its kind, with the bill's goods subtotal, and never listed. Every other line, account lines (an amount on an expense account) included, is listed in newItemLines for the Master item manager and left unpriced. Pass its answers back as `answers` ({ lineRef, catalogItemId } per line) to record those lines against the master item named, with a vendor item tied to the line's accounting item when it has one (an account line gets none and is recorded at its amount). Creates no master item. Safe to run again: a bill line is priced once. Reads at most `limit` bills a call; pass `next` back as `after` to continue. With `transactionIds`, reads those bills instead of the range. With `listOnly`, records nothing and lists in unrecordedBills the bills with lines not recorded yet (its transaction, vendor, number and attached documents).",
  sideEffect: "internal",
  entity: "vendor_item",
  summary:
    "Recorded {{recorded}} prices from {{bills}} bills; {{newItemLineCount}} lines for the Master item manager",
  input: z
    .object({
      from: Day.optional(),
      to: Day.optional(),
      // AP agents (2026-12-01): these bills instead of the range (`from`, `to`, `after` unused).
      transactionIds: z.array(z.uuid()).min(1).max(500).optional(),
      limit: z.number().int().min(1).max(500).optional(),
      after: z.string().max(60).optional(),
      // DQ-003: no effect on Backfill now (it lists every line it can't match by id); kept so
      // steps that set it still validate.
      newMasterItems: NewMasterItemsIn,
      answers: z
        .array(
          z.object({
            lineRef: z
              .string()
              .regex(
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[^\s]{1,40}$/i,
                "a newItemLines lineRef, <bill transaction id>:<line id>",
              ),
            // DECISION: an empty or null id is a line not answered: skipped, left listed and
            // unpriced (the v5 step model can't drop an entry from a list).
            catalogItemId: z.union([z.uuid(), z.literal("")]).nullish(),
          }),
        )
        .max(500)
        .optional(),
      // AP agents (2026-12-01): list the bills with lines not recorded yet, recording nothing.
      listOnly: z.boolean().optional(),
    })
    .refine((v) => v.transactionIds !== undefined || (v.from !== undefined && v.to !== undefined), {
      message: "give `from` and `to`, or the bills' `transactionIds`",
    })
    .refine((v) => !v.from || !v.to || v.from <= v.to, { message: "`from` is after `to`" }),
  output: z.object({
    from: z.string().nullable(),
    to: z.string().nullable(),
    bills: z.number(),
    lines: z.number(),
    itemLines: z.number(),
    accountLines: z.number(),
    recorded: z.number(),
    alreadyRecorded: z.number(),
    /** DQ-003: lines matched to a vendor item by their accounting item. */
    matched: z.number(),
    /** DQ-003: answered lines recorded against the master item named. */
    answered: z.number(),
    /** §1.189: vendor items added to the vendor catalog. */
    newVendorItems: z.number(),
    /** C2.4: catalog items tied to the QuickBooks item their bill line named. */
    qboItemsTied: z.number(),
    skipped: z.number(),
    /** Charges (freight, fees, tax, discounts, credits) recorded against their charge items. */
    charges: z.number(),
    newItemLines: z.array(NewItemLineOut),
    newItemLineCount: z.number(),
    unrecordedBills: z.array(
      z.object({
        transactionId: z.string(),
        qboId: z.string(),
        vendorId: z.string(),
        vendorName: z.string().nullable(),
        docNumber: z.string().nullable(),
        txnDate: z.string().nullable(),
        lineCount: z.number(),
        documentIds: z.array(z.string()),
      }),
    ),
    next: z.string().nullable(),
    sources: z.array(z.string()),
  }),
  run: (input, ctx) => backfillFromBills(ctx.db, purchasing(ctx), input),
});

// ── P-9: the email flow's tools (docs/plan.md §1.71) ────────────────────────────────────────────

export const requestUpdateLines = defineTool({
  id: "materials.request.update-lines",
  description:
    "Changes a purchase request still open (before any vendor is asked): its lines' quantity, unit, words of what is wanted (matched to the catalog again unless a person chose its item) and note, and the request's needed-by date, delivery or pickup, and where to deliver. Only pass what a person said, never a guess; null or left out is not stated and changes nothing.",
  sideEffect: "internal",
  entity: "purchase_request",
  verb: "update",
  summary: "Changed {{changed.length}} lines of the request",
  input: z.object({
    requestId: z.uuid(),
    lines: z
      .array(
        z.object({
          lineId: z.uuid(),
          description: Text(500).optional(),
          qty: Positive.optional(),
          unit: Text(40).nullable().optional(),
          notes: Text(1000).nullable().optional(),
        }),
      )
      .max(50)
      .default([]),
    // Staging, 2026-12-01: the requester's answers about the request itself, as a reading writes
    // them (null is not stated).
    neededBy: Day.nullish(),
    fulfillment: z.enum(FULFILLMENTS).nullish(),
    deliverTo: OptText(500),
  }),
  output: RequestResult.extend({
    changed: z.array(z.object({ lineId: z.string(), fields: z.array(z.string()) })),
    /** The request's own fields changed (neededBy, fulfillment, deliverTo). */
    requestChanged: z.array(z.string()),
  }),
  async run(input, ctx) {
    const r = await updateLines(ctx.db, purchasing(ctx), input);
    return { ...withRequest(r.request), changed: r.changed, requestChanged: r.requestChanged };
  },
});

export const vendorContactsTool = defineTool({
  id: "materials.vendor-contacts",
  description:
    "For vendors, the people at each one we may email (the vendor's organization in the client's directory: an email address, consent to email, not opted out), and the one to send a request for a quote to (contactId, for reach out's `to`). Vendors with nobody to email are listed with the reason and left out of vendorIds. Reads only.",
  sideEffect: "none",
  entity: "contact",
  area: "shared",
  summary: "{{vendorIds.length}} of {{vendors.length}} vendors can be emailed",
  input: z.object({ vendorIds: z.array(z.uuid()).min(1).max(50) }),
  output: z.object({
    vendors: z.array(
      z.object({
        vendorId: z.string(),
        vendorName: z.string(),
        organizationId: z.string().nullable(),
        contactId: z.string().nullable(),
        contactName: z.string().nullable(),
        contacts: z.array(
          z.object({
            contactId: z.string(),
            name: z.string(),
            email: z.string(),
            title: z.string().nullable(),
            emailConsent: z.boolean(),
            optedOut: z.boolean(),
            language: z.string().nullable(),
          }),
        ),
        reason: z.string().nullable(),
      }),
    ),
    /** The vendors someone can be emailed at, in the order asked. */
    vendorIds: z.array(z.string()),
    missing: z.array(
      z.object({ vendorId: z.string(), vendorName: z.string(), reason: z.string() }),
    ),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const vendors = await withTenant(ctx.db, ctx.tenantId, (tx) =>
      vendorContacts(tx, ctx.tenantId, input.vendorIds),
    );
    return {
      vendors,
      vendorIds: vendors.filter((v) => v.contactId).map((v) => v.vendorId),
      missing: vendors
        .filter((v) => !v.contactId)
        .map((v) => ({ vendorId: v.vendorId, vendorName: v.vendorName, reason: v.reason ?? "" })),
      sources: vendors.flatMap((v) => [
        v.vendorId,
        ...(v.organizationId ? [v.organizationId] : []),
        ...(v.contactId ? [v.contactId] : []),
      ]),
    };
  },
});

export const quoteExpire = defineTool({
  id: "materials.quote.expire",
  description:
    "Expires a purchase request's requests for quotes still waiting on an answer: those past their due time, or all of them with `all`. The request then moves on (quoted once a quote is in and nothing is still waiting).",
  sideEffect: "internal",
  entity: "quote",
  verb: "update",
  summary: "Expired {{expired.length}} requests for quotes",
  input: z.object({ requestId: z.uuid(), all: z.boolean().optional(), asOf: Moment.optional() }),
  output: z.object({
    expired: z.array(QuoteOut),
    requestStatus: z.enum(REQUEST_STATUSES),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const r = await expireQuotes(ctx.db, purchasing(ctx), input);
    return { ...r, sources: [input.requestId, ...r.expired.map((q) => q.id)] };
  },
});

export const quoteDocument = defineTool({
  id: "materials.quote.document",
  description:
    "Renders a request for a quote as a PDF (the client's name, the vendor, the lines to price in the vendor's own words where we have them, quantities, needed-by, delivery or pickup) and stores it as the client's document. Answers its document id, for reach out's attachments. Sends nothing.",
  sideEffect: "internal",
  entity: "document",
  area: "shared",
  summary: "Made the request for a quote for {{vendorName}}",
  input: z.object({ quoteRequestId: z.uuid() }),
  output: z.object({
    documentId: z.string(),
    filename: z.string(),
    reference: z.string(),
    vendorId: z.string(),
    vendorName: z.string(),
    lines: z.number(),
    created: z.boolean(),
    sources: z.array(z.string()),
  }),
  run: (input, ctx) => rfqDocument(ctx.db, ctx.content, purchasing(ctx), input),
});

// ── P-9: QuickBooks (docs/plan.md §1.71) ────────────────────────────────────────────────────────

const QboVendorSeenIn = z.object({
  id: z.string().min(1).max(64),
  name: z.string(),
  companyName: z.string().nullish(),
  active: z.boolean().optional(),
});

export const vendorQboTool = defineTool({
  id: "materials.vendor.qbo",
  description:
    "Ties one of the client's vendors to its vendor in the accounting system: the id kept from sync or before; else the one active vendor of the same name among `qboVendors` (qbo.vendor.query's `vendors`); else `qboVendorId` (qbo.vendor.create's new id). Without one, answers `create`, the input for qbo.vendor.create (which waits for approval). Without `vendorId`, give `qboVendorId` and `name` (a vendor just made in the accounting system): answers our vendor holding that id, else the one of that name, else adds ours (`how: created`), so nothing waits for the sync. Writes nothing to the accounting system.",
  sideEffect: "internal",
  entity: "vendor",
  area: "shared",
  verb: "update",
  summary: "{{vendorName}} in the accounting system: {{qboVendorId}}",
  input: z
    .object({
      vendorId: z.uuid().optional(),
      qboVendors: z.array(QboVendorSeenIn).max(1000).optional(),
      qboVendorId: z
        .string()
        .regex(/^[0-9]{1,20}$/)
        .optional(),
      name: z.string().trim().min(1).max(500).optional(),
    })
    .refine((i) => i.vendorId || (i.qboVendorId && i.name), {
      message: "give vendorId, or qboVendorId and name",
    }),
  output: z.object({
    vendorId: z.string(),
    vendorName: z.string(),
    qboVendorId: z.string().nullable(),
    how: z.enum(["stored", "found", "given", "created"]).nullable(),
    searchName: z.string(),
    create: z.object({ displayName: z.string(), email: z.string().optional() }).nullable(),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const r = await vendorQbo(ctx.db, purchasing(ctx), input);
    return { ...r, sources: [r.vendorId] };
  },
});

// C2.4 (docs/plan.md §1.205): a catalog item tied to its QuickBooks item, for item lines on POs.
const QboItemSeenIn = z.object({
  id: z.string().min(1).max(64),
  name: z.string(),
  type: z.string().nullish(),
  active: z.boolean().optional(),
});

export const itemQboTool = defineTool({
  id: "materials.item.qbo",
  description:
    "Ties one of the client's catalog items to its item in the accounting system, so purchase orders order it as an item line: the id kept (from a bill or before); else the one active item of the same name among `qboItems` (qbo.item.query's `items`, looked up by `searchName`); else `qboItemId` as a person gave it. Without one, its lines stay account lines. Writes nothing to the accounting system.",
  sideEffect: "internal",
  entity: "catalog_item",
  verb: "update",
  summary: "{{name}} in the accounting system: {{qboItemId}}",
  input: z.object({
    catalogItemId: z.uuid(),
    qboItems: z.array(QboItemSeenIn).max(1000).optional(),
    qboItemId: z
      .string()
      .regex(/^[0-9]{1,20}$/)
      .optional(),
  }),
  output: z.object({
    catalogItemId: z.string(),
    name: z.string(),
    qboItemId: z.string().nullable(),
    how: z.enum(["stored", "found", "given"]).nullable(),
    searchName: z.string(),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const r = await itemQbo(ctx.db, purchasing(ctx), input);
    return { ...r, sources: [r.catalogItemId] };
  },
});

export const poQboLinesTool = defineTool({
  id: "materials.po.qbo-lines",
  description:
    "Turns a purchase request and its chosen quote (or a split's share of the lines) into qbo.purchaseorder.create's input as `order`: the vendor's id in the accounting system (materials.vendor.qbo first), one line per quoted line, an item line when its catalog item is tied to an item in the accounting system (materials.item.qbo) and otherwise an account line on the client's expense account for purchase orders, each amount rounded to cents, the total, the reference as its number and needed-by as its date. `untied` lists the order's items with no item in the accounting system. Writes nothing.",
  sideEffect: "none",
  entity: "purchase_request",
  summary:
    "Laid out {{order.lines.length}} lines for {{vendorName}}'s order in the accounting system",
  input: z.object({
    requestId: z.uuid(),
    quoteRequestId: z.uuid(),
    /** The expense account's QuickBooks id; else the skill's `qbo_account_id`. */
    accountId: z
      .string()
      .regex(/^[0-9]{1,20}$/)
      .optional(),
    reference: Text(21).optional(),
    requestLineIds: z.array(z.uuid()).min(1).max(50).optional(),
    txnDate: Day.optional(),
  }),
  output: z.object({
    order: z.object({
      vendorId: z.string(),
      docNumber: z.string(),
      txnDate: z.string(),
      dueDate: z.string().optional(),
      currency: z.string(),
      expectedTotal: z.string(),
      memo: z.string(),
      // C2.4: an item line (its QuickBooks item, quantity and unit price) or an account line.
      lines: z.array(
        z.union([
          z.object({
            itemId: z.string(),
            description: z.string(),
            qty: z.string(),
            unitPrice: z.string(),
            amount: z.string(),
          }),
          z.object({ accountId: z.string(), description: z.string(), amount: z.string() }),
        ]),
      ),
    }),
    vendorName: z.string(),
    reference: z.string(),
    untied: z.array(z.object({ catalogItemId: z.string(), name: z.string() })),
    sources: z.array(z.string()),
  }),
  run: (input, ctx) => {
    const setting = ctx.settings.qbo_account_id;
    return poQboLines(ctx.db, purchasing(ctx), {
      ...input,
      accountId:
        input.accountId ??
        (typeof setting === "string" && /^[0-9]{1,20}$/.test(setting.trim())
          ? setting.trim()
          : null),
      // The client's own today when the step gives none (`poQboLines`), not the UTC day.
      txnDate: input.txnDate,
    });
  },
});

// ── P-9: the person's choice of vendor (docs/plan.md §1.71) ─────────────────────────────────────

export const quoteChosen = defineTool({
  id: "materials.quote.chosen",
  description:
    "The vendor a person picked for a purchase request on the vendor choice card: one quote (quoteRequestId), or a split (each vendor's quote and its lines). Refused when nobody has picked yet. Reads only.",
  sideEffect: "none",
  entity: "quote",
  summary: "The vendor you picked: {{kind}}",
  input: z.object({ requestId: z.uuid() }),
  output: z.object({
    kind: z.enum(["single", "split"]),
    quoteRequestId: z.string().nullable(),
    split: z.array(z.object({ quoteRequestId: z.string(), requestLineIds: z.array(z.string()) })),
    at: z.string(),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const c = await withTenant(ctx.db, ctx.tenantId, (tx) =>
      chosenQuote(tx, ctx.tenantId, input.requestId),
    );
    return {
      kind: c.kind,
      quoteRequestId: c.quoteRequestId,
      split: c.split,
      at: c.at,
      sources: [
        input.requestId,
        ...(c.quoteRequestId ? [c.quoteRequestId] : []),
        ...c.split.map((x) => x.quoteRequestId),
      ],
    };
  },
});

export const PURCHASING_TOOLS: readonly PackTool[] = [
  requestCreate,
  requestGet,
  requestList,
  requestUpdate,
  requestAddLines,
  catalogMatchText,
  vendorsForItemsTool,
  frequentItemsTool,
  quoteCreate,
  quoteMarkSent,
  quoteGet,
  quoteRecord,
  quoteCompare,
  poDocument,
  backfillFromBillsTool,
  // P-9
  requestUpdateLines,
  vendorContactsTool,
  quoteExpire,
  quoteDocument,
  vendorQboTool,
  poQboLinesTool,
  quoteChosen,
  // C2.4
  itemQboTool,
];

/** The task skills' structured outputs, shared with the manifest. */
export const ReadRequestOut = z.object({
  lines: z.array(
    z.object({
      description: z.string(),
      /** A decimal; null when the person didn't say how many (then there is a question). */
      qty: z.string().nullable(),
      unit: z.string().nullable(),
      neededBy: z.string().nullable(),
      notes: z.string().nullable(),
      catalogItemId: z.string().nullable(),
      catalogItemName: z.string().nullable(),
      candidates: z.array(z.object({ catalogItemId: z.string(), name: z.string() })),
    }),
  ),
  neededBy: z.string().nullable(),
  fulfillment: z.enum(FULFILLMENTS).nullable(),
  deliverTo: z.string().nullable(),
  notes: z.string().nullable(),
  /** What to ask the person before ordering (an unclear size, a missing quantity). */
  questions: z.array(z.string()),
  /** The attached documents that have no reading yet, so their lines are missing: a person lists them. */
  unreadDocuments: z.array(z.string()),
  sources: z.array(z.string()),
});

export const ReadQuoteOut = z.object({
  quoteRequestId: z.string(),
  declined: z.boolean(),
  currency: z.string().nullable(),
  lines: z.array(
    z.object({
      requestLineId: z.string(),
      description: z.string().nullable(),
      qty: z.string().nullable(),
      unit: z.string().nullable(),
      unitPrice: z.string().nullable(),
      leadTimeDays: z.number().nullable(),
      /** yyyy-mm-dd, when the vendor gave a delivery date instead of a lead time. */
      deliveryDate: z.string().nullish(),
      available: z.boolean(),
      notes: z.string().nullable(),
      /** How much one selling unit holds, when the vendor says ("250 ft roll": "250", "ft"). */
      packQty: z.string().nullish(),
      packUnit: z.string().nullish(),
    }),
  ),
  /** Lines the vendor quoted that match no line asked, as the vendor wrote them. */
  unmatched: z.array(z.string()),
  /** Charges for the whole order (delivery, freight), the amount as a decimal string. */
  charges: z.array(ChargeOut).nullish(),
  notes: z.string().nullable(),
  sources: z.array(z.string()),
});

/** A decimal's text the way the tools read it (for the pack's tests). */
export const readDecimal = (v: string | number) => Decimal.parse(v);
