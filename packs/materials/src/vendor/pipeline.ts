// The matching pipeline that goes with the vendor catalog (docs/plan.md §1.88), the data half:
//
//   1 Match vendor (deterministic): the document's vendor by id, its purchase, tax id, the sender's
//     email domain, a known name.
//   2 Match by SKU (deterministic, at the vendor level): this vendor's vendor items by SKU, then a
//     wording (or SKU) alias this vendor used. A hit gives the master item through its link; no
//     other vendor is searched.
//   3 Semantic match (at the vendor level): this vendor's items closest to each open line (its
//     embedding, then its name), scored by the category's key attributes; the rules settle what
//     they can (one equal item: matched; none that could be it: new to this vendor), the model the
//     rest (Semantic match (vendor), an AI skill), then Check matches (the hard rules veto).
//   4 Master item manager: for a line new to this vendor only, the client's master items closest
//     to it (equal key attributes, then names, then embeddings), scored the same way; the rules
//     settle what they can, the model (Master item manager, an AI skill) the rest: link or create.
//     Check matches again.
//   5 Register item (Save to records): the match, the vendor item, its aliases, the new master item
//     when there is one, and the price (the vendor item's last price, the newer date winning).
//   6 Anything unsure goes to a person; their answer is registered as a person's (an alias), so the
//     next document from that vendor is caught at step 2.
//
// No model is called here: the tools (./tools.ts) make embeddings between transactions and hand
// the vectors in. Every read and write is inside one client's transaction (invariant 1).

import { dec, normalizeVendorName, toNumeric } from "@countersign/core";
import {
  type Db,
  docExtraction,
  docLine,
  document,
  inboxItem,
  type Tx,
  transaction,
  vendor,
  withTenant,
} from "@countersign/db";
import { lineArithmetic } from "@countersign/documents";
import { emit } from "@countersign/senses";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { ChargeKind } from "../catalog/charges";
import {
  notComparable,
  parseLine,
  parseNormalized,
  parseWithVendorSku,
  scorePair,
} from "../catalog/keys";
import { descriptionHash, normalize } from "../catalog/normalize";
import type { Attributes } from "../catalog/parsers";
import {
  type CheckedLine,
  type LookedUpLine,
  VETOED_CONFIDENCE,
  withModelReading,
} from "../catalog/split";
import {
  type CatalogItemRow,
  createItem,
  identifyingSku,
  latestMatch,
  learnAlias,
  liveItem,
  notRetired,
  recordMatch,
  skuContradicts,
  taughtCode,
  wordsDiffer,
} from "../catalog/store";
import { materialsEventRegistry } from "../events";
import { type RecordedCharge, recordCharge } from "../pricing/charges";
import { pricedInEarlierReading } from "../pricing/record";
import {
  convertLine,
  PACKAGING_UOMS,
  readUom,
  unitWord,
  withBilledUnit,
  withoutPackaging,
} from "../pricing/uom";
import { type Category, catalogItem, priceObservation, vendorItem } from "../schema";
import { EMBEDDING_TEMPLATE, embeddingText, stripTerms } from "./embedding-text";
import {
  adoptWord,
  cleanSku,
  contradictsSize,
  createVendorItem,
  isOlderItem,
  lineOf,
  priceForVendorItem,
  recordedWord,
  recordLastPrice,
  resolveVendorItem,
  updateVendorItem,
  type VendorItemRow,
  vendorAlias,
  vendorItemBySku,
} from "./store";

export class VendorMatchError extends Error {
  override name = "VendorMatchError";
  constructor(
    readonly code: "not_found" | "no_reading" | "bad_input",
    message: string,
  ) {
    super(message);
  }
}

// ── 1. Match vendor ──────────────────────────────────────────────────────────────────────────────

export const VENDOR_METHODS = [
  "id",
  "document",
  "tax_id",
  "email_domain",
  "name",
  "similar_name",
] as const;
export type VendorMethod = (typeof VENDOR_METHODS)[number];

/**
 * What Match vendor may match a document's vendor on, in the order it tries them (a vendor id
 * given is always taken). The agent's `match_on` parameter picks among them.
 */
export const VENDOR_IDENTIFIERS = ["document", "tax_id", "email_domain", "name"] as const;
export type VendorIdentifier = (typeof VENDOR_IDENTIFIERS)[number];

export interface VendorMatchInput {
  vendorId?: string | undefined;
  documentId?: string | undefined;
  name?: string | undefined;
  email?: string | undefined;
  taxId?: string | undefined;
}

export interface VendorMatch {
  matched: boolean;
  vendorId: string | null;
  vendorName: string | null;
  method: VendorMethod | null;
  /** What was read: the vendor's name and email as the document gave them. */
  read: { name: string | null; email: string | null; taxId: string | null };
  candidates: { vendorId: string; name: string; similarity: number }[];
}

const digits = (s: string | null | undefined) =>
  (s ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
const domainOf = (email: string | null | undefined) => {
  const at = (email ?? "").lastIndexOf("@");
  return at < 0
    ? null
    : (email ?? "")
        .slice(at + 1)
        .trim()
        .toLowerCase() || null;
};

/**
 * Step 1: the client's vendor for a document or what it names. A name is matched exactly
 * (normalized, or one of the vendor's known names) unless `minNameSimilarity` is below 1, when the
 * one vendor whose name is that close is taken; two that close is a person's call. Only the
 * identifiers in `matchOn` are tried (all, by default); a vendor id given is always taken.
 */
export async function matchVendor(
  tx: Tx,
  tenantId: string,
  input: VendorMatchInput,
  minNameSimilarity = 1,
  matchOn: readonly VendorIdentifier[] = VENDOR_IDENTIFIERS,
): Promise<VendorMatch> {
  const on = (i: VendorIdentifier) => matchOn.includes(i);
  let name = input.name?.trim() || null;
  let email = input.email?.trim() || null;
  const taxId = input.taxId?.trim() || null;
  const found = (
    v: { id: string; name: string },
    method: VendorMethod,
    candidates: VendorMatch["candidates"] = [],
  ): VendorMatch => ({
    matched: true,
    vendorId: v.id,
    vendorName: v.name,
    method,
    read: { name, email, taxId },
    candidates,
  });
  const byId = async (id: string) =>
    (
      await tx
        .select({ id: vendor.id, name: vendor.name, ext: vendor.ext })
        .from(vendor)
        .where(and(eq(vendor.id, id), eq(vendor.tenantId, tenantId)))
        .limit(1)
    )[0] ?? null;

  if (input.vendorId) {
    const v = await byId(input.vendorId);
    if (!v) throw new VendorMatchError("not_found", `vendor ${input.vendorId} not found`);
    return found(v, "id");
  }
  if (input.documentId) {
    const [d] = await tx
      .select({ meta: document.meta, vendorId: transaction.vendorId })
      .from(document)
      .leftJoin(transaction, eq(transaction.id, document.transactionId))
      .where(and(eq(document.id, input.documentId), eq(document.tenantId, tenantId)))
      .limit(1);
    if (!d) throw new VendorMatchError("not_found", `document ${input.documentId} not found`);
    const [x] = await tx
      .select({ header: docExtraction.header })
      .from(docExtraction)
      .where(
        and(eq(docExtraction.tenantId, tenantId), eq(docExtraction.documentId, input.documentId)),
      )
      .orderBy(desc(docExtraction.createdAt), desc(docExtraction.id))
      .limit(1);
    const header = (x?.header ?? {}) as Record<string, unknown>;
    if (!name && typeof header.vendorName === "string") name = header.vendorName.trim() || null;
    const from = (d.meta as { email?: { from?: unknown } }).email?.from;
    if (!email && typeof from === "string") email = from;
    if (d.vendorId && on("document")) {
      const v = await byId(d.vendorId);
      if (v) return found(v, "document");
    }
  }
  if (on("tax_id") && taxId && digits(taxId).length >= 5) {
    const rows = await tx
      .select({ id: vendor.id, name: vendor.name })
      .from(vendor)
      .where(
        and(
          eq(vendor.tenantId, tenantId),
          sql`upper(regexp_replace(coalesce(${vendor.ext} ->> 'taxId', ''), '[^0-9A-Za-z]', '', 'g')) = ${digits(taxId)}`,
        ),
      )
      .limit(2);
    if (rows.length === 1 && rows[0]) return found(rows[0], "tax_id");
  }
  const domain = domainOf(email);
  if (domain && on("email_domain")) {
    const rows = await tx
      .select({ id: vendor.id, name: vendor.name })
      .from(vendor)
      .where(and(eq(vendor.tenantId, tenantId), sql`${vendor.ext} -> 'domains' ? ${domain}`))
      .limit(2);
    if (rows.length === 1 && rows[0]) return found(rows[0], "email_domain");
  }
  const key = name && on("name") ? normalizeVendorName(name) : "";
  if (key) {
    const rows = await tx
      .select({ id: vendor.id, name: vendor.name })
      .from(vendor)
      .where(
        and(
          eq(vendor.tenantId, tenantId),
          sql`(${vendor.normalizedName} = ${key} or ${key} = any(${vendor.aliases}))`,
        ),
      )
      .limit(2);
    if (rows.length === 1 && rows[0]) return found(rows[0], "name");
    const sim = sql<number>`similarity(${vendor.normalizedName}, ${key})`;
    const close = await tx
      .select({ id: vendor.id, name: vendor.name, sim })
      .from(vendor)
      .where(and(eq(vendor.tenantId, tenantId), sql`${vendor.normalizedName} % ${key}`))
      .orderBy(desc(sim), asc(vendor.id))
      .limit(3);
    const candidates = close.map((c) => ({
      vendorId: c.id,
      name: c.name,
      similarity: Number(c.sim),
    }));
    const above = candidates.filter((c) => c.similarity >= minNameSimilarity);
    if (minNameSimilarity < 1 && above.length === 1 && above[0]) {
      return found({ id: above[0].vendorId, name: above[0].name }, "similar_name", candidates);
    }
    return {
      matched: false,
      vendorId: null,
      vendorName: null,
      method: null,
      read: { name, email, taxId },
      candidates,
    };
  }
  return {
    matched: false,
    vendorId: null,
    vendorName: null,
    method: null,
    read: { name, email, taxId },
    candidates: [],
  };
}

// ── A document's lines ───────────────────────────────────────────────────────────────────────────

export interface DocLineRow {
  id: string;
  lineNo: number;
  sku: string | null;
  rawDescription: string;
  qty: string;
  uomRaw: string | null;
  unitPrice: string;
  extPrice: string;
  discount: string | null;
}

export interface LoadedDocument {
  documentId: string;
  extractionId: string;
  transactionId: string | null;
  /** The day its prices are for: the invoice's date, else the purchase's, else when it came. */
  observedOn: string;
  currency: string;
  lines: DocLineRow[];
  /** The reading's totals: its printed subtotal, freight, surcharges and tax (decimal strings). */
  totals: {
    subtotal: string;
    freight: string;
    surcharges: { label: string; amount: string }[];
    tax: string;
  };
}

const isoDay = (v: unknown): string | null =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;

export async function loadDocument(
  tx: Tx,
  tenantId: string,
  documentId: string,
): Promise<LoadedDocument> {
  const [row] = await tx
    .select({
      extractionId: docExtraction.id,
      header: docExtraction.header,
      currency: docExtraction.currency,
      subtotal: docExtraction.subtotal,
      freight: docExtraction.freight,
      surcharges: docExtraction.surcharges,
      tax: docExtraction.tax,
      transactionId: document.transactionId,
      receivedAt: document.receivedAt,
      txnDate: transaction.txnDate,
    })
    .from(docExtraction)
    .innerJoin(document, eq(document.id, docExtraction.documentId))
    .leftJoin(transaction, eq(transaction.id, document.transactionId))
    .where(and(eq(docExtraction.tenantId, tenantId), eq(docExtraction.documentId, documentId)))
    .orderBy(desc(docExtraction.createdAt), desc(docExtraction.id))
    .limit(1);
  if (!row) {
    throw new VendorMatchError(
      "no_reading",
      `document ${documentId} has no reading; read it first`,
    );
  }
  const lines = await tx
    .select({
      id: docLine.id,
      lineNo: docLine.lineNo,
      sku: docLine.vendorSku,
      rawDescription: docLine.rawDescription,
      qty: docLine.qty,
      uomRaw: docLine.uomRaw,
      unitPrice: docLine.unitPrice,
      extPrice: docLine.extPrice,
      discount: docLine.discount,
    })
    .from(docLine)
    .where(and(eq(docLine.tenantId, tenantId), eq(docLine.extractionId, row.extractionId)))
    .orderBy(asc(docLine.lineNo));
  const header = (row.header ?? {}) as Record<string, unknown>;
  return {
    documentId,
    extractionId: row.extractionId,
    transactionId: row.transactionId,
    observedOn:
      isoDay(header.invoiceDate) ??
      isoDay(row.txnDate) ??
      row.receivedAt.toISOString().slice(0, 10),
    currency: row.currency ?? "USD",
    lines,
    totals: {
      subtotal: row.subtotal,
      freight: row.freight ?? "0",
      surcharges: ((row.surcharges ?? []) as { label: string; amount: string }[]).filter(
        (x) => typeof x?.amount === "string",
      ),
      tax: row.tax ?? "0",
    },
  };
}

/** The vendor's learned abbreviations (`vendor.ext.abbreviations`). */
export async function vendorAbbreviations(
  tx: Tx,
  tenantId: string,
  vendorId: string,
): Promise<Record<string, string>> {
  const [v] = await tx
    .select({ ext: vendor.ext })
    .from(vendor)
    .where(and(eq(vendor.id, vendorId), eq(vendor.tenantId, tenantId)))
    .limit(1);
  if (!v) throw new VendorMatchError("not_found", `vendor ${vendorId} not found`);
  const a = (v.ext as { abbreviations?: unknown }).abbreviations;
  return a && typeof a === "object" ? (a as Record<string, string>) : {};
}

// ── 2. Match by SKU (vendor) ─────────────────────────────────────────────────────────────────────

export interface KnownLine {
  lineNo: number;
  docLineId: string;
  /** Null for an older alias with no vendor item yet: Register item makes one. */
  vendorItemId: string | null;
  catalogItemId: string;
  via: "sku" | "sku_alias" | "wording";
}

export interface SkuLookup {
  documentId: string;
  vendorId: string;
  lines: LookedUpLine[];
  known: KnownLine[];
  openCount: number;
}

/**
 * Step 2: each line of the document's latest reading against this vendor's catalog: its SKU's
 * vendor item, else a SKU or wording alias this vendor used. Every other line is open.
 */
export async function lookupBySku(
  tx: Tx,
  tenantId: string,
  input: { documentId: string; vendorId: string },
): Promise<SkuLookup> {
  const doc = await loadDocument(tx, tenantId, input.documentId);
  const abbreviations = await vendorAbbreviations(tx, tenantId, input.vendorId);
  const lines: LookedUpLine[] = [];
  const known: KnownLine[] = [];
  for (const l of doc.lines) {
    const normalized = normalize(l.rawDescription, { abbreviations });
    const parsed = parseWithVendorSku(normalized, l.sku);
    // A special-order or short code is no SKU (`identifyingSku`): the line's words decide it.
    const sku = identifyingSku(cleanSku(l.sku), l.lineNo);
    const taughtSku = sku ? null : taughtCode(l.sku, l.lineNo);
    const base = {
      docLineId: l.id,
      lineNo: l.lineNo,
      description: l.rawDescription,
      category: parsed.category,
      attributes: parsed.attributes,
      missing: parsed.missing,
      candidates: [],
    };
    // DECISION (audit 7.10): a SKU (the vendor item's or an alias's) never outvotes the line's own
    // words: when they state a key attribute differently from the item's, the line stays open
    // (Semantic match, then Register item's checks and a person).
    let differ: string | null = null;
    const decided = async (
      catalogItemId: string,
      vendorItemId: string | null,
      via: KnownLine["via"],
    ) => {
      const item = await liveItem(tx, tenantId, catalogItemId);
      if (!item) return false;
      if (via !== "wording") {
        differ = await skuContradicts(tx, tenantId, parsed, item);
        if (differ) return false;
      }
      lines.push({
        ...base,
        decision: "matched",
        catalogItemId: item.id,
        catalogItemName: item.canonicalName,
        method: "alias",
        confidence: 1,
        hinge: null,
      });
      known.push({ lineNo: l.lineNo, docLineId: l.id, vendorItemId, catalogItemId: item.id, via });
      return true;
    };
    const bySku = sku ? await vendorItemBySku(tx, tenantId, input.vendorId, sku) : null;
    if (bySku && (await decided(bySku.catalogItemId, bySku.id, "sku"))) continue;
    const alias = differ
      ? null
      : await vendorAlias(tx, tenantId, {
          vendorId: input.vendorId,
          sku,
          taughtSku,
          descriptionHash: await descriptionHash(normalized),
        });
    if (
      alias &&
      (await decided(
        alias.catalogItemId,
        alias.item?.id ?? null,
        alias.via === "sku" ? "sku_alias" : "wording",
      ))
    ) {
      continue;
    }
    lines.push({
      ...base,
      decision: "open",
      catalogItemId: null,
      catalogItemName: null,
      method: null,
      confidence: 0,
      hinge: differ ?? parsed.missing[0] ?? null,
    });
  }
  return {
    documentId: input.documentId,
    vendorId: input.vendorId,
    lines,
    known,
    openCount: lines.filter((l) => l.decision === "open").length,
  };
}

// ── 3. Semantic match (vendor): the candidates ───────────────────────────────────────────────────

/**
 * The words a new master item made from a vendor's line may fall back on for its name (a category
 * with no generic name, `canonicalName`): the line's text without the vendor's SKU, pack count,
 * prices or terms. A master item is vendor-neutral (§1.88).
 */
// DECISION (review of vendor/web3, finding 4): a master item Register item makes keeps no pack
// size (`withoutPackaging`), no `ext.firstDescription` (the vendor's wording is the vendor item's
// name) and, where its name falls back on the line's words, none of the vendor's SKU or packaging.
export function neutralName(normalized: string, sku: string | null): string {
  let text = stripTerms(normalized);
  if (sku) {
    const escaped = sku.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, "gi"), " ");
  }
  text = text.replace(/\s+/g, " ").trim();
  return text || normalized;
}

/** The text an open line is searched by (names, trigrams) and parsed from: normalized. */
export function lineText(raw: string, abbreviations: Record<string, string> = {}): string {
  return normalize(raw, { abbreviations });
}

/**
 * The text an open line is embedded as, in the one template (./embedding-text.ts): its wording as
 * the vendor wrote it for the name, and the specs its category parser reads.
 */
// DECISION: a line is embedded in the same template as the items it is compared with (§1.88:
// like for like). Its name is the vendor's wording as written (what a vendor item's name is), it
// has no description, and its specs are the parsed category and attributes (the rules' reading,
// or Check matches' for a line new to its vendor).
export function lineEmbeddingText(
  raw: string,
  reading: { category: Category | string; attributes: Readonly<Record<string, unknown>> },
): string {
  return embeddingText({ name: raw, category: reading.category, attributes: reading.attributes });
}

/** An open line's embedding text, parsed with the vendor's abbreviations. */
export function openLineEmbeddingText(
  raw: string,
  abbreviations: Record<string, string> = {},
): string {
  return lineEmbeddingText(raw, parseNormalized(lineText(raw, abbreviations)));
}

// ── 4. Master item manager: the candidates ──────────────────────────────────────────────────────

// ── 5. Register item, and 6. a person's answer ──────────────────────────────────────────────────

export interface PersonAnswer {
  lineNo: number;
  /** The master item the person says it is; or `newItem` for a new one. */
  catalogItemId?: string | null | undefined;
  newItem?: boolean | undefined;
}

export interface RegisterInput {
  tenantId: string;
  agentVersionId: string;
  documentId: string;
  vendorId: string;
  /** Check matches at the vendor level (step 3). */
  lines?: readonly CheckedLine[] | undefined;
  /** Check matches after the master item manager (step 4), overriding `lines` by line number. */
  resolved?: readonly CheckedLine[] | undefined;
  /** Semantic match's answers: the vendor item it named for a line (a hint, checked here). */
  vendorItemHints?:
    | readonly { lineNo: number; vendorItemId?: string | null | undefined }[]
    | undefined;
  /**
   * A person's answers (step 6), registered as theirs only when `decidedBy` gave them in this
   * run's inbox (`personAnswered`).
   */
  answers?: readonly PersonAnswer[] | undefined;
  decidedBy?: string | null | undefined;
  /** The run the call belongs to: where a person's answers are looked for. */
  runId?: string | null | undefined;
  testRun: boolean;
  /**
   * What a line new everywhere becomes: a new master item (`create`, the default), or listed in
   * `newItemLines` for the Master item manager, unregistered (`list`; docs/ap-agents-plan.md §5.2).
   */
  newMasterItems?: "create" | "list" | undefined;
}

/**
 * A line that is new everywhere, listed for the Master item manager instead of made a master item
 * (`newMasterItems: "list"`): what it needs to match or create one. Register lines and Backfill
 * from bills list the same shape.
 */
export interface NewItemLine {
  /** What the answer names the line by: the document line's id, or `<bill transaction id>:<line id>`. */
  lineRef: string;
  lineNo: number | null;
  vendorId: string;
  vendorName: string | null;
  /** The vendor's wording. */
  description: string;
  sku: string | null;
  qboItemId: string | null;
  qboItemName: string | null;
  /** DQ-003: a bill's account line (no item, no quantity): its expense account. */
  qboAccountId: string | null;
  qboAccountName: string | null;
  unit: string | null;
  pack: string | null;
  qty: string | null;
  unitPrice: string | null;
  /** The line's amount (a bill line's; an account line has only this). */
  amount: string | null;
  currency: string;
}

export interface RegisteredLine {
  lineNo: number;
  docLineId: string;
  decision: "matched" | "new_item" | "unsure";
  catalogItemId: string | null;
  vendorItemId: string | null;
  createdItem: boolean;
  createdVendorItem: boolean;
  observationId: string | null;
  /** False when it was registered before (a retried step) and nothing was written now. */
  recorded: boolean;
  /** Why the line has no price recorded (no conversion rule, no quantity). */
  priceSkipped: string | null;
  /** Why the line is filed under no vendor item, when it isn't (a person may register it). */
  note: string | null;
}

export interface NeedsPerson {
  lineNo: number;
  docLineId: string;
  description: string;
  sku: string | null;
  reason: string;
  candidates: { catalogItemId: string; name: string; vetoed: boolean }[];
}

export interface RegisterResult {
  lines: RegisteredLine[];
  needsPerson: NeedsPerson[];
  /** Lines new everywhere, listed (not made master items) with `newMasterItems: "list"`. */
  newItemLines: NewItemLine[];
  /** Master items and vendor items made now: Save to records: embeddings, next. */
  catalogItemIds: string[];
  vendorItemIds: string[];
  /** Vendor items moved to another master item now: their specs changed, so they embed again. */
  changedVendorItemIds: string[];
  /**
   * Charges recorded against their charge items (owner, 2026-12-02): the reading's charge lines
   * and its printed freight, surcharges and tax, each with the goods subtotal and its share.
   */
  charges: RegisteredCharge[];
  testRun: boolean;
}

export interface RegisteredCharge extends RecordedCharge {
  /** The document line, or null for a charge printed in the reading's totals. */
  lineNo: number | null;
  label: string;
}

class RollBack extends Error {
  constructor(readonly result: RegisterResult) {
    super("test run: rolled back");
  }
}

interface Decision {
  decision: "matched" | "new_item" | "unsure";
  catalogItemId: string | null;
  confidence: number;
  method: "alias" | "rules" | "llm" | "human";
  hinge: string | null;
  vetoed: string | null;
  attributes: Attributes | null;
  candidates: CheckedLine["candidates"];
}

function fromChecked(l: CheckedLine): Decision {
  return {
    decision: l.decision,
    catalogItemId: l.catalogItemId,
    confidence: l.confidence,
    method: l.method === "recalled" ? "rules" : l.method,
    hinge: l.hingeAttribute,
    vetoed: l.vetoed,
    attributes: l.attributes,
    candidates: l.candidates,
  };
}

/**
 * Registers decided lines: the match (with the agent version, or the person), the master item (a
 * new one when the line is new everywhere), the vendor item, its SKU and wording aliases, and the
 * price, which becomes the vendor item's last price unless it already has a newer one. A line
 * registered before is left as it is. Unsure lines are listed for a person, never guessed. A test
 * run writes nothing: the work is rolled back and its result answered.
 */
// DECISION: a test run's Register item writes nothing (rolled back) and answers what it would
// have written; the ids it names are the rolled-back rows'.
export async function registerLines(db: Db, input: RegisterInput): Promise<RegisterResult> {
  try {
    return await withTenant(db, input.tenantId, async (tx) => {
      const result = await register(tx, input);
      if (input.testRun) throw new RollBack(result);
      return result;
    });
  } catch (error) {
    if (error instanceof RollBack) return error.result;
    throw error;
  }
}

/** Every `{ lineNo, … }` in a person's stored answer, wherever the step put them. */
function answerLines(value: unknown, depth = 0): Record<string, unknown>[] {
  if (depth > 4 || typeof value !== "object" || value === null) return [];
  if (Array.isArray(value)) return value.flatMap((v) => answerLines(v, depth + 1));
  const o = value as Record<string, unknown>;
  if (typeof o.lineNo === "number") return [o];
  return Object.values(o).flatMap((v) => answerLines(v, depth + 1));
}

/**
 * PLATFORM_QA AI-6 (invariants 9, 10): answers are registered as a person's (method human,
 * `decided_by`) only when that person gave them: an inbox item of this run resolved by `by`
 * whose answer holds each one. A model's call that names a person is refused.
 */
// DECISION: the check reads the run's resolved inbox items, not the tool's input, so the shipped
// flow (a person step, then Save to records with `answer.lines` and `by`) is unchanged and an
// agent-mode skill offered the tool can't claim a person decided. Outside a run, none is a person's.
async function personAnswered(
  tx: Tx,
  tenantId: string,
  runId: string | null,
  by: string,
  answers: readonly PersonAnswer[],
): Promise<void> {
  const refused = new VendorMatchError(
    "bad_input",
    "answers are registered as a person's only when that person gave them in this run's inbox; leave answers out to register the agent's decisions",
  );
  if (!runId) throw refused;
  const items = await tx
    .select({ resolution: inboxItem.resolution })
    .from(inboxItem)
    .where(
      and(
        eq(inboxItem.tenantId, tenantId),
        eq(inboxItem.runId, runId),
        eq(inboxItem.status, "resolved"),
        eq(inboxItem.resolvedBy, by),
      ),
    );
  const given = items.flatMap((i) => answerLines((i.resolution as { answer?: unknown })?.answer));
  for (const a of answers) {
    const theirs = given.some(
      (g) =>
        g.lineNo === a.lineNo &&
        (a.newItem ? g.newItem === true : (g.catalogItemId ?? null) === (a.catalogItemId ?? null)),
    );
    if (!theirs) throw refused;
  }
}

async function vendorNameOf(tx: Tx, tenantId: string, vendorId: string): Promise<string | null> {
  const [v] = await tx
    .select({ name: vendor.name })
    .from(vendor)
    .where(and(eq(vendor.tenantId, tenantId), eq(vendor.id, vendorId)))
    .limit(1);
  return v?.name ?? null;
}

/** A line that is a charge, not goods: its words say so (`notComparable`), or it is negative. */
function isChargeLine(line: DocLineRow): boolean {
  return (
    notComparable(line.rawDescription) !== null ||
    dec(line.extPrice || "0").isNegative() ||
    dec(line.unitPrice || "0").isNegative()
  );
}

/**
 * Records a reading's charges (owner, 2026-12-02): each charge line, and the freight, surcharges
 * and tax printed in its totals, against the charge item for its kind. The goods subtotal is the
 * reading's printed subtotal less the charge lines inside it. Recording them again adds nothing:
 * a line is keyed by its document line, a total by `<extraction id>:<which>`.
 */
// DECISION: the printed subtotal, not the lines' sum, is the base (the owner's word: "the
// extraction has subtotal"); a discount or freight line inside the lines comes off it.
async function registerCharges(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  doc: LoadedDocument,
  by: { agentVersionId: string } | { userId: string },
): Promise<RegisteredCharge[]> {
  const lines = doc.lines.filter(isChargeLine);
  const inLines = lines.reduce((t, l) => t.plus(dec(l.extPrice || "0")), dec("0"));
  const goods = dec(doc.totals.subtotal || "0").minus(inLines);
  const goodsSubtotal = goods.greaterThan(0) ? toNumeric(goods) : null;
  const base = {
    vendorId,
    goodsSubtotal,
    observedOn: doc.observedOn,
    currency: doc.currency,
    transactionId: doc.transactionId,
    source: "document" as const,
  };
  const out: RegisteredCharge[] = [];
  const keep = async (lineNo: number | null, label: string, r: RecordedCharge | null) => {
    if (r) out.push({ ...r, lineNo, label });
  };
  for (const l of lines) {
    await keep(
      l.lineNo,
      l.rawDescription,
      await recordCharge(
        tx,
        tenantId,
        { ...base, label: l.rawDescription, amount: l.extPrice || "0", docLineId: l.id },
        by,
      ),
    );
  }
  const totals: { ref: string; label: string; amount: string; kind?: ChargeKind }[] = [
    { ref: "freight", label: "Freight", amount: doc.totals.freight, kind: "carrier_shipment" },
    ...doc.totals.surcharges.map((x, i) => ({
      ref: `surcharge:${i + 1}`,
      label: x.label || "Surcharge",
      amount: x.amount,
    })),
    { ref: "tax", label: "Sales tax", amount: doc.totals.tax, kind: "sales_tax" },
  ];
  for (const t of totals) {
    await keep(
      null,
      t.label,
      await recordCharge(
        tx,
        tenantId,
        {
          ...base,
          label: t.label,
          amount: t.amount || "0",
          chargeRef: `${doc.extractionId}:${t.ref}`,
          kind: t.kind ?? null,
        },
        by,
      ),
    );
  }
  return out;
}

async function register(tx: Tx, input: RegisterInput): Promise<RegisterResult> {
  const registry = materialsEventRegistry();
  const { tenantId } = input;
  const doc = await loadDocument(tx, tenantId, input.documentId);
  const abbreviations = await vendorAbbreviations(tx, tenantId, input.vendorId);
  const human = input.answers !== undefined;
  if (human && !input.decidedBy) {
    throw new VendorMatchError("bad_input", "a person's answer names who gave it (decidedBy)");
  }
  if (human) {
    await personAnswered(tx, tenantId, input.runId ?? null, input.decidedBy as string, [
      ...(input.answers ?? []),
    ]);
  }
  // What step 2 settles by the vendor's own SKU or wording: the one agent decision the hard rules
  // don't check again here (as Look up existing doesn't). Read once, when needed.
  let settled: Map<number, string> | null = null;
  const settledBySku = async () => {
    settled ??= new Map(
      (
        await lookupBySku(tx, tenantId, { documentId: input.documentId, vendorId: input.vendorId })
      ).known.map((k) => [k.lineNo, k.catalogItemId]),
    );
    return settled;
  };
  const decisions = new Map<number, Decision>();
  for (const l of input.lines ?? []) decisions.set(l.lineNo, fromChecked(l));
  // DECISION: a resolved entry matched to no item (an empty or null id) is not answered: skipped,
  // so the line keeps the decision `lines` gave it, if any (the v5 step model can't filter a list).
  for (const l of input.resolved ?? []) {
    if (l.decision === "matched" && !l.catalogItemId) continue;
    decisions.set(l.lineNo, fromChecked(l));
  }
  for (const a of input.answers ?? []) {
    if (!a.newItem && !a.catalogItemId) {
      throw new VendorMatchError("bad_input", `line ${a.lineNo}: say which item, or a new one`);
    }
    decisions.set(a.lineNo, {
      decision: a.newItem ? "new_item" : "matched",
      catalogItemId: a.newItem ? null : (a.catalogItemId ?? null),
      confidence: 1,
      method: "human",
      hinge: null,
      vetoed: null,
      attributes: null,
      candidates: [],
    });
  }
  const hints = new Map((input.vendorItemHints ?? []).map((h) => [h.lineNo, h.vendorItemId]));
  const by = human
    ? ({ userId: input.decidedBy as string } as const)
    : ({ agentVersionId: input.agentVersionId } as const);
  let vendorName: string | null | undefined;
  const result: RegisterResult = {
    lines: [],
    needsPerson: [],
    newItemLines: [],
    catalogItemIds: [],
    vendorItemIds: [],
    changedVendorItemIds: [],
    charges: [],
    testRun: input.testRun,
  };
  result.charges = await registerCharges(tx, tenantId, input.vendorId, doc, by);
  const chargeLines = new Set(result.charges.flatMap((c) => (c.lineNo === null ? [] : [c.lineNo])));
  for (const line of doc.lines) {
    // Owner, 2026-12-02: a charge line is recorded against its charge item above, never as goods,
    // whatever was decided for it.
    if (chargeLines.has(line.lineNo) || isChargeLine(line)) continue;
    const decided = decisions.get(line.lineNo);
    if (!decided) continue;
    const normalized = lineText(line.rawDescription, abbreviations);
    // PLATFORM_QA AI-5 (invariant 7): an agent's match the hard rules veto is a person's to decide,
    // whoever sent it (Check matches, or a model's answer wired straight in).
    let d = decided;
    if (d.decision === "matched" && d.method !== "human" && d.catalogItemId) {
      const item = await liveItem(tx, tenantId, d.catalogItemId);
      if (item && (await settledBySku()).get(line.lineNo) !== item.id) {
        const rules = parseWithVendorSku(normalized, line.sku);
        const read = withModelReading(
          { description: normalized, category: rules.category, attributes: rules.attributes },
          d.attributes ?? undefined,
        );
        const differ = scorePair(read, {
          category: item.category,
          attributes: item.attributes as Record<string, string>,
        }).comparison.differ[0];
        if (differ) {
          d = {
            ...d,
            decision: "unsure",
            catalogItemId: null,
            confidence: Math.min(d.confidence, VETOED_CONFIDENCE),
            hinge: differ,
            vetoed: `${differ} differs from ${item.canonicalName}`,
          };
        }
      }
    }
    // A special-order or short code is no SKU: not a vendor item's, not an alias (audit 7.10).
    const sku = identifyingSku(cleanSku(line.sku), line.lineNo);
    const hash = await descriptionHash(normalized);
    const prior = await latestMatch(tx, tenantId, line.id);
    const base: RegisteredLine = {
      lineNo: line.lineNo,
      docLineId: line.id,
      decision: d.decision,
      catalogItemId: null,
      vendorItemId: null,
      createdItem: false,
      createdVendorItem: false,
      observationId: null,
      recorded: false,
      priceSkipped: null,
      note: null,
    };
    const askPerson = (reason: string, candidates = d.candidates) => {
      result.needsPerson.push({
        lineNo: line.lineNo,
        docLineId: line.id,
        description: line.rawDescription,
        sku,
        reason,
        candidates: candidates.map((c) => ({
          catalogItemId: c.catalogItemId,
          name: c.name,
          vetoed: c.vetoed,
        })),
      });
    };
    // A line decided before (a retried step, a re-run) is left as it is; a person's answer is
    // registered over an agent's unsure one.
    const priorItem =
      prior && prior.decision !== "unsure" && prior.catalogItemId
        ? await liveItem(tx, tenantId, prior.catalogItemId)
        : null;
    if (priorItem && !human) {
      const [obs] = await tx
        .select({ id: priceObservation.id, vendorItemId: priceObservation.vendorItemId })
        .from(priceObservation)
        .where(
          and(eq(priceObservation.tenantId, tenantId), eq(priceObservation.docLineId, line.id)),
        )
        .limit(1);
      result.lines.push({
        ...base,
        decision: prior?.decision ?? d.decision,
        catalogItemId: priorItem.id,
        vendorItemId: obs?.vendorItemId ?? null,
        observationId: obs?.id ?? null,
      });
      continue;
    }
    if (d.decision === "unsure") {
      if (!prior) {
        await recordMatch(tx, tenantId, {
          docLineId: line.id,
          catalogItemId: null,
          decision: "unsure",
          confidence: d.confidence,
          method: d.method,
          hingeAttribute: d.hinge,
          candidates: d.candidates,
          by,
        });
      }
      askPerson(d.vetoed ?? `not sure (${Math.round(d.confidence * 100)}% sure)`);
      result.lines.push(base);
      continue;
    }
    // §5.2: the master list is guarded. A line new everywhere is listed for the Master item
    // manager, with nothing recorded, so the caller registers it again with the item it names.
    // DECISION: a person's "new item" answer is listed too: only the Master item manager creates.
    if (d.decision === "new_item" && input.newMasterItems === "list") {
      vendorName ??= await vendorNameOf(tx, tenantId, input.vendorId);
      result.newItemLines.push({
        lineRef: line.id,
        lineNo: line.lineNo,
        vendorId: input.vendorId,
        vendorName,
        description: line.rawDescription,
        sku,
        qboItemId: null,
        qboItemName: null,
        qboAccountId: null,
        qboAccountName: null,
        unit: line.uomRaw?.trim() || null,
        pack: parseLine(line.rawDescription).attributes.pack_size ?? null,
        qty: line.qty,
        unitPrice: line.unitPrice,
        amount: null,
        currency: doc.currency,
      });
      result.lines.push({ ...base, note: "new everywhere: listed for the Master item manager" });
      continue;
    }
    // The master item: the one decided, or a new one.
    let item: CatalogItemRow | null = null;
    let createdItem = false;
    let decision: "matched" | "new_item" = d.decision;
    if (d.decision === "matched") {
      item = d.catalogItemId ? await liveItem(tx, tenantId, d.catalogItemId) : null;
      if (!item) {
        throw new VendorMatchError("not_found", `catalog item ${d.catalogItemId} not found`);
      }
    } else {
      const rules = parseNormalized(normalized);
      const read = withModelReading(
        { description: normalized, category: rules.category, attributes: rules.attributes },
        d.attributes ?? undefined,
      );
      // A master item is vendor-neutral (§1.88): no pack size, no SKU, no vendor's wording kept.
      const made = await createItem(
        tx,
        tenantId,
        withBilledUnit(
          {
            ...read,
            attributes: withoutPackaging(read.attributes),
            normalized: neutralName(normalized, sku),
          },
          line.uomRaw,
        ),
        by,
        { vendorNeutral: true },
      );
      item = made.item;
      createdItem = made.created;
      // Another run made the same master item a moment ago: this line is that item.
      if (!made.created) decision = "matched";
      if (made.created) result.catalogItemIds.push(item.id);
    }
    const vendorUom = line.uomRaw?.trim()
      ? (readUom(line.uomRaw) ?? line.uomRaw.trim().toLowerCase())
      : item.standardUom;
    let vi = await resolveVendorItem(tx, tenantId, {
      vendorId: input.vendorId,
      catalogItemId: item.id,
      sku,
      vendorUom,
      unitRaw: line.uomRaw,
      lineText: line.rawDescription,
      hintId: hints.get(line.lineNo) ?? null,
    });
    if (vi && vi.catalogItemId !== item.id) {
      // A vendor item left on a master item merged into this one (before merges moved them):
      // it is this item, so it moves here without asking anyone.
      const merged = (await liveItem(tx, tenantId, vi.catalogItemId))?.id === item.id;
      // The vendor's SKU names another master item. A person may move it; an agent asks one.
      if (!human && !merged) {
        if (prior?.decision !== "unsure") {
          await recordMatch(tx, tenantId, {
            docLineId: line.id,
            catalogItemId: null,
            decision: "unsure",
            confidence: Math.min(d.confidence, 0.5),
            method: d.method,
            hingeAttribute: "sku",
            candidates: d.candidates,
            by,
          });
        }
        askPerson(`the vendor's SKU ${sku} is another item in the catalog`);
        result.lines.push({ ...base, decision: "unsure" });
        continue;
      }
      vi = await updateVendorItem(tx, tenantId, vi.id, { catalogItemId: item.id });
      result.changedVendorItemIds.push(vi.id);
    }
    // A box or case item made before words were kept takes the word it was found in.
    if (vi && PACKAGING_UOMS.has(vendorUom))
      vi = await adoptWord(tx, tenantId, vi, unitWord(line.uomRaw));
    // The vendor's unit and how many standard units it is (invariant 7: no rule, no std price):
    // the line's own words over the master item's specs, never the master item's pack size, else
    // the vendor item's own conversion for that unit (`convertLine`).
    const lineAttributes = parseLine(line.rawDescription).attributes;
    const conv = convertLine(
      line.uomRaw,
      item.standardUom,
      { text: line.rawDescription, attributes: lineAttributes },
      item.attributes,
      vi,
    );
    let createdVendorItem = false;
    // The vendor item the line is filed under; none when a new one can't be made for its word
    // (the vendor's one item without a SKU in that unit is another box or case).
    let filed: VendorItemRow | null = vi;
    let filedNote: string | null = null;
    if (!vi) {
      const words = lineOf(line.uomRaw, line.rawDescription);
      const packaged = PACKAGING_UOMS.has(vendorUom);
      // A box, case or pail's size is the one the line states for its unit (`statedPack`).
      const pack = packaged ? words.pack.size : lineAttributes.pack_size;
      const made = await createVendorItem(
        tx,
        tenantId,
        {
          vendorId: input.vendorId,
          catalogItemId: item.id,
          sku,
          name: line.rawDescription,
          // The pack is the vendor's (vendor_item.pack_size), as the line states it.
          ...(pack ? { packSize: `${pack} per ${vendorUom}` } : {}),
          vendorUom,
          unitWord: unitWord(line.uomRaw),
          stdPerVendorUom: conv.ok ? toNumeric(conv.factor) : null,
        },
        by,
      );
      createdVendorItem = made.created;
      if (made.created) result.vendorItemIds.push(made.item.id);
      const word = unitWord(line.uomRaw);
      // The vendor's item of another size than the line states is not its (`contradictsSize`).
      const otherSize =
        !made.created &&
        packaged &&
        (recordedWord(made.item) ?? word) === word &&
        contradictsSize(made.item, words);
      filed =
        made.created || !packaged || (recordedWord(made.item) === word && !otherSize)
          ? made.item
          : null;
      const stated = words.pack.sizes.map((x) => `${x} a ${word ?? "unit"}`);
      if (!filed && otherSize) {
        filedNote = `filed under no vendor item: this line states ${stated.join(", ")}, and the vendor's item ${made.item.sku ? `with this SKU` : "without a SKU in this unit"} holds ${dec(made.item.stdPerVendorUom ?? "0").toString()}; give the line its own SKU or correct its pack size to register it`;
      } else if (!filed && isOlderItem(made.item)) {
        // An older item (`effectiveWord`): the line didn't state its pack size.
        const size = made.item.stdPerVendorUom
          ? `its pack size of ${dec(made.item.stdPerVendorUom).toString()}`
          : "its pack size (none is recorded)";
        filedNote = `filed under no vendor item: the vendor's item without a SKU in this unit was recorded before its unit's word was kept, so it takes only a line that states ${size}, and this line states ${stated.length > 0 ? stated.join(", ") : "none"}; give the line its SKU or its pack size to register it`;
      } else if (!filed) {
        filedNote = `filed under no vendor item: the vendor's item ${made.item.sku ? "with this SKU" : "without a SKU in this unit"} is another ${recordedWord(made.item) ?? "pack"}, not this ${word ?? "unit"}; give the line its SKU to register it`;
      }
    } else if (vi.stdPerVendorUom === null && conv.ok && (vi.vendorUom ?? "") === vendorUom) {
      filed = await updateVendorItem(tx, tenantId, vi.id, {
        stdPerVendorUom: toNumeric(conv.factor),
      });
    }
    const matchId = await recordMatch(tx, tenantId, {
      docLineId: line.id,
      catalogItemId: item.id,
      decision,
      confidence: d.confidence,
      method: d.method,
      hingeAttribute: d.hinge,
      candidates: d.candidates,
      by,
    });
    await learnAlias(tx, tenantId, {
      vendorId: input.vendorId,
      // A person's decision keeps the line's code whatever it is (`learnAlias`).
      vendorSku: human ? (sku ?? taughtCode(line.sku, line.lineNo)) : sku,
      descriptionHash: hash,
      normalizedDescription: normalized,
      catalogItemId: item.id,
      source: human ? "human" : "auto",
      vendorItemId: filed?.id ?? null,
      skuFits: wordsDiffer(parseNormalized(normalized), item) === null,
    });
    // The price: in the vendor's unit always; per standard unit only with a conversion.
    let observationId: string | null = null;
    let priceSkipped: string | null = null;
    const qty = dec(line.qty);
    const discounted = line.discount !== null && dec(line.discount).greaterThan(0);
    // A line that doesn't add up is not priced (`lineArithmetic`, as `priceLines`); a price per
    // hundred or thousand is per unit once divided.
    const arithmetic = lineArithmetic(line);
    const unitRaw =
      qty.greaterThan(0) && !arithmetic.problem
        ? discounted
          ? dec(line.extPrice).dividedBy(qty)
          : dec(line.unitPrice).dividedBy(arithmetic.per)
        : null;
    // DECISION (staging, 2026-12-02): a negative price (a credit, discount or return line, e.g.
    // "Adjustment per RMA 2207" at -15.00) is no unit price: registered, not priced, and the
    // vendor item's last price and the price history are left as they were.
    if (unitRaw?.isNegative()) {
      priceSkipped = "credit line: a negative price is not a unit price";
    } else if (
      unitRaw &&
      conv.ok &&
      (await pricedInEarlierReading(tx, tenantId, line.id, {
        catalogItemId: item.id,
        unitPriceStd: toNumeric(unitRaw.dividedBy(conv.factor)),
      }))
    ) {
      // A document read again that only repeats its price records nothing new.
      priceSkipped = "priced the same from an earlier reading of this document";
    } else if (!unitRaw) {
      priceSkipped = arithmetic.problem
        ? `its quantity times its unit price isn't its amount (${arithmetic.problem}); not recorded until the reading is corrected`
        : "no quantity";
    } else {
      const unitStd = conv.ok ? unitRaw.dividedBy(conv.factor) : null;
      if (conv.ok && unitStd) {
        const [row] = await tx
          .insert(priceObservation)
          .values({
            tenantId,
            catalogItemId: item.id,
            vendorId: input.vendorId,
            vendorItemId: filed?.id ?? null,
            observedOn: doc.observedOn,
            unitPriceStd: toNumeric(unitStd),
            qtyStd: toNumeric(qty.times(conv.factor)),
            standardUom: item.standardUom,
            currency: doc.currency,
            docLineId: line.id,
            transactionId: doc.transactionId,
            agentVersionId: human ? null : input.agentVersionId || null,
            ext: {
              uomRaw: line.uomRaw,
              unitPriceRaw: toNumeric(unitRaw),
              factor: conv.factor.toString(),
              conversion: conv.rule,
              ...(conv.assumed ? { uomAssumed: true } : {}),
              ...(arithmetic.per !== 1 ? { pricedPer: arithmetic.per } : {}),
            },
          })
          .onConflictDoNothing()
          .returning({ id: priceObservation.id });
        if (row) {
          observationId = row.id;
          await emit(
            tx,
            {
              tenantId,
              type: "materials.price.observed",
              subjectId: row.id,
              payload: {
                observationId: row.id,
                catalogItemId: item.id,
                vendorId: input.vendorId,
                observedOn: doc.observedOn,
                unitPriceStd: toNumeric(unitStd),
                standardUom: item.standardUom,
              },
            },
            { registry, testRun: input.testRun },
          );
        } else if (filed) {
          // Recorded before (by the price step): it now says which vendor item it was.
          const [existing] = await tx
            .update(priceObservation)
            .set({ vendorItemId: filed.id })
            .where(
              and(
                eq(priceObservation.tenantId, tenantId),
                eq(priceObservation.docLineId, line.id),
                isNull(priceObservation.vendorItemId),
              ),
            )
            .returning({ id: priceObservation.id });
          observationId = existing?.id ?? null;
        }
      } else {
        priceSkipped = conv.ok ? null : conv.reason;
      }
      // The last price is in the vendor item's own unit (a vendor item found by SKU may be priced
      // in another unit than this line's): reached from the line's unit or per standard unit,
      // else left as it was (invariant 7).
      const last = filed
        ? priceForVendorItem(filed, {
            price: toNumeric(unitRaw),
            unit: vendorUom,
            priceStd: unitStd ? toNumeric(unitStd) : null,
            standardUom: item.standardUom,
          })
        : null;
      if (filed && last) {
        await recordLastPrice(tx, tenantId, filed.id, {
          price: last.price,
          priceStd: last.priceStd,
          on: doc.observedOn,
          source: human ? "person" : "invoice",
          sourceId: line.id,
          currency: doc.currency,
        });
      }
    }
    await emit(
      tx,
      {
        tenantId,
        type: human ? "materials.match.decided" : "materials.line.matched",
        subjectId: line.id,
        payload: {
          docLineId: line.id,
          matchId,
          catalogItemId: item.id,
          decision,
          method: d.method,
          confidence: d.confidence.toFixed(3),
        },
      },
      { registry, testRun: input.testRun },
    );
    result.lines.push({
      ...base,
      decision,
      catalogItemId: item.id,
      vendorItemId: filed?.id ?? null,
      note: filedNote,
      createdItem,
      createdVendorItem,
      observationId,
      recorded: true,
      priceSkipped,
    });
  }
  return result;
}

// DECISION: an item is due for an embedding when it has none, when it was embedded under another
// template (or before the template was named), or, when its ids are given, when its text changed.
// A change of name, description or master item clears what a vendor item was embedded from
// (`updateVendorItem`), so `missing` finds it again; its old vector serves the searches meanwhile.
const dueSql = (embedding: unknown, ext: unknown) =>
  sql`(${embedding} is null or coalesce(${ext} -> 'embedding' ->> 'template', '') <> ${EMBEDDING_TEMPLATE})`;

/** Master items with no embedding yet, or whose text changed, among `ids` (or any, with none). */
export async function itemsToEmbed(
  tx: Tx,
  tenantId: string,
  ids: readonly string[] | null,
  limit: number,
): Promise<{ id: string; text: string }[]> {
  const rows = await tx
    .select({
      id: catalogItem.id,
      name: catalogItem.canonicalName,
      category: catalogItem.category,
      attributes: catalogItem.attributes,
      ext: catalogItem.ext,
      has: sql<boolean>`${catalogItem.embedding} is not null`,
    })
    .from(catalogItem)
    .where(
      and(
        eq(catalogItem.tenantId, tenantId),
        isNull(catalogItem.mergedIntoId),
        notRetired(),
        ids ? inArray(catalogItem.id, [...ids]) : dueSql(catalogItem.embedding, catalogItem.ext),
      ),
    )
    .orderBy(asc(catalogItem.id))
    .limit(limit);
  return rows
    .map((r) => ({ id: r.id, text: masterText(r), has: r.has, was: embeddedText(r.ext) }))
    .filter((r) => !r.has || r.was !== r.text)
    .map(({ id, text }) => ({ id, text }));
}

/** Vendor items with no embedding yet, or whose text changed, among `ids` (or any, with none). */
export async function vendorItemsToEmbed(
  tx: Tx,
  tenantId: string,
  ids: readonly string[] | null,
  limit: number,
): Promise<{ id: string; text: string }[]> {
  const rows = await tx
    .select({
      id: vendorItem.id,
      name: vendorItem.name,
      description: vendorItem.description,
      ext: vendorItem.ext,
      has: sql<boolean>`${vendorItem.embedding} is not null`,
      category: catalogItem.category,
      attributes: catalogItem.attributes,
    })
    .from(vendorItem)
    .innerJoin(
      catalogItem,
      and(
        eq(catalogItem.id, vendorItem.catalogItemId),
        eq(catalogItem.tenantId, vendorItem.tenantId),
      ),
    )
    .where(
      and(
        eq(vendorItem.tenantId, tenantId),
        ids ? inArray(vendorItem.id, [...ids]) : dueSql(vendorItem.embedding, vendorItem.ext),
      ),
    )
    .orderBy(asc(vendorItem.id))
    .limit(limit);
  return rows
    .map((r) => ({
      id: r.id,
      text: vendorItemText(r, r),
      has: r.has,
      was: embeddedText(r.ext),
    }))
    .filter((r) => !r.has || r.was !== r.text)
    .map(({ id, text }) => ({ id, text }));
}

/**
 * The text a master item is embedded as, in the one template: its vendor-neutral name, and its
 * category and attributes as the specs. A master item has no description of its own.
 */
export function masterText(m: {
  name: string;
  category: Category | string;
  attributes: Readonly<Record<string, unknown>> | null;
}): string {
  return embeddingText({ name: m.name, category: m.category, attributes: m.attributes });
}

/**
 * The text a vendor item is embedded as, in the one template: the vendor's name and description
 * as written, and the specs of its master item (the item it is).
 */
// DECISION: a vendor item's specs are its master item's category and attributes: a vendor item
// is exactly one master item (§1.88), whose attributes are the rules' reading, so its specs move
// with its master item and never depend on how one vendor abbreviates.
export function vendorItemText(
  v: { name: string; description: string | null },
  master: {
    category: Category | string;
    attributes: Readonly<Record<string, unknown>> | null;
  } | null,
): string {
  return embeddingText({
    name: v.name,
    description: v.description,
    category: master?.category ?? null,
    attributes: master?.attributes ?? null,
  });
}

/** What an item was last embedded from (`ext.embedding.text`). */
export function embeddedText(ext: unknown): string | null {
  const e = (ext as { embedding?: { text?: unknown } } | null)?.embedding?.text;
  return typeof e === "string" ? e : null;
}
