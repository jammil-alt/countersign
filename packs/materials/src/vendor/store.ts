// The vendor catalog's reads and writes (docs/plan.md §1.88), each inside the caller's
// client-scoped transaction (withTenant: RLS shows one client's rows, invariant 1); queries also
// filter by tenant_id. Nothing here calls a model: embeddings are made between transactions
// (./tools.ts) and only their vectors reach these queries.

import { dec, toNumeric } from "@countersign/core";
import { type Tx, vendor } from "@countersign/db";
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, type SQL, sql } from "drizzle-orm";
import { parseLine } from "../catalog/keys";
import { identifyingSku, liveItem, notRetired } from "../catalog/store";
import { PACKAGING_UOMS, readUom, type StatedPack, statedPack, unitWord } from "../pricing/uom";
import {
  type Category,
  catalogItem,
  itemAlias,
  priceObservation,
  type VendorPriceSource,
  vendorItem,
} from "../schema";

export type VendorItemRow = typeof vendorItem.$inferSelect;

/** A vendor's SKU as matching reads it: trimmed, upper case; null when empty or too long. */
export function cleanSku(raw: string | null | undefined): string | null {
  const s = raw?.trim().toUpperCase() ?? "";
  return s.length > 0 && s.length <= 100 ? s : null;
}

/** A vector as pgvector reads it (`[0.1,0.2,…]`). */
export function vectorLiteral(v: readonly number[]): string {
  return `[${v.map((x) => (Number.isFinite(x) ? x : 0)).join(",")}]`;
}

export async function vendorItemById(
  tx: Tx,
  tenantId: string,
  id: string,
): Promise<VendorItemRow | null> {
  const [row] = await tx
    .select()
    .from(vendorItem)
    .where(and(eq(vendorItem.id, id), eq(vendorItem.tenantId, tenantId)))
    .limit(1);
  return row ?? null;
}

/** The vendor's item with this SKU (discontinued ones too: the vendor still invoiced it). */
export async function vendorItemBySku(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  sku: string,
): Promise<VendorItemRow | null> {
  const [row] = await tx
    .select()
    .from(vendorItem)
    .where(
      and(
        eq(vendorItem.tenantId, tenantId),
        eq(vendorItem.vendorId, vendorId),
        eq(vendorItem.sku, sku),
      ),
    )
    .limit(1);
  if (row) return row;
  // Staging, 2026-12-04 (invoice BCS-3107): Brightwater printed BCSKN30 for the item kept as
  // BCS-KN30, and no line matched. A SKU is the same however it is punctuated: the one item whose
  // SKU has the same letters and digits, when only one does.
  const bare = sku.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (bare.length === 0) return null;
  const loose = await tx
    .select()
    .from(vendorItem)
    .where(
      and(
        eq(vendorItem.tenantId, tenantId),
        eq(vendorItem.vendorId, vendorId),
        sql`regexp_replace(upper(${vendorItem.sku}), '[^A-Z0-9]', '', 'g') = ${bare}`,
      ),
    )
    .limit(2);
  return loose.length === 1 ? (loose[0] ?? null) : null;
}

/**
 * DQ-003: the vendor's items tied to this QuickBooks item (`ext.qbo`), discontinued ones too. A
 * bill line's QuickBooks item is its unique id for the vendor (docs/ap-agents-plan.md §2).
 */
export async function vendorItemsByQbo(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  qboItemId: string,
): Promise<VendorItemRow[]> {
  return tx
    .select()
    .from(vendorItem)
    .where(
      and(
        eq(vendorItem.tenantId, tenantId),
        eq(vendorItem.vendorId, vendorId),
        sql`${vendorItem.ext}->>'qbo' = ${qboItemId}`,
      ),
    )
    .orderBy(asc(vendorItem.createdAt))
    .limit(20);
}

/** Keeps `qboItemId` as the vendor item's QuickBooks item when it has none; true when kept now. */
// DECISION (DQ-003): the first QuickBooks item a vendor item is recorded under stays its id, as a
// catalog item's does (`keepQboItem`); a person changes it.
export async function keepVendorItemQbo(
  tx: Tx,
  tenantId: string,
  vendorItemId: string,
  qboItemId: string,
): Promise<boolean> {
  const rows = await tx
    .update(vendorItem)
    .set({
      ext: sql`${vendorItem.ext} || ${JSON.stringify({ qbo: qboItemId })}::jsonb`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(vendorItem.id, vendorItemId),
        eq(vendorItem.tenantId, tenantId),
        sql`${vendorItem.ext}->>'qbo' is null`,
      ),
    )
    .returning({ id: vendorItem.id });
  return rows.length > 0;
}

/** The vendor's items for one master item, active first, newest price first. */
export async function vendorItemsFor(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  catalogItemId: string,
): Promise<VendorItemRow[]> {
  return tx
    .select()
    .from(vendorItem)
    .where(
      and(
        eq(vendorItem.tenantId, tenantId),
        eq(vendorItem.vendorId, vendorId),
        eq(vendorItem.catalogItemId, catalogItemId),
      ),
    )
    .orderBy(
      sql`${vendorItem.status} = 'active' desc`,
      desc(vendorItem.lastPriceOn),
      asc(vendorItem.createdAt),
    );
}

export interface AliasHit {
  /** The vendor item the alias names; null for an alias kept before the vendor catalog (0047). */
  item: VendorItemRow | null;
  /** The master item, live (a merge followed). */
  catalogItemId: string;
  via: "sku" | "description";
  aliasSource: "auto" | "human";
}

/**
 * What a vendor's wording (or an older SKU alias) names: its vendor item when the alias says so,
 * else the vendor's only item for the alias's master item. An alias the previous Worker wrote has
 * no vendor item (0047); it still gives the master item.
 */
export async function vendorAlias(
  tx: Tx,
  tenantId: string,
  key: {
    vendorId: string;
    sku: string | null;
    descriptionHash: string;
    /** The line's code when it is no SKU (`identifyingSku`): only a person's alias for it counts. */
    taughtSku?: string | null | undefined;
  },
): Promise<AliasHit | null> {
  const lookups: { via: "sku" | "description"; sku: string; hash: string; human: boolean }[] = [];
  if (key.sku) lookups.push({ via: "sku", sku: key.sku, hash: "", human: false });
  else if (key.taughtSku) lookups.push({ via: "sku", sku: key.taughtSku, hash: "", human: true });
  lookups.push({ via: "description", sku: "", hash: key.descriptionHash, human: false });
  for (const l of lookups) {
    // The same expressions as the unique index (0032), so the lookup uses it.
    const [hit] = await tx
      .select({
        catalogItemId: itemAlias.catalogItemId,
        vendorItemId: itemAlias.vendorItemId,
        source: itemAlias.source,
      })
      .from(itemAlias)
      .where(
        and(
          eq(itemAlias.tenantId, tenantId),
          eq(itemAlias.vendorId, key.vendorId),
          sql`coalesce(${itemAlias.vendorSku}, '') = ${l.sku}`,
          sql`coalesce(${itemAlias.descriptionHash}, '') = ${l.hash}`,
          ...(l.human ? [eq(itemAlias.source, "human")] : []),
        ),
      )
      .limit(1);
    if (!hit) continue;
    const live = await liveItem(tx, tenantId, hit.catalogItemId);
    if (!live) continue;
    let item = hit.vendorItemId ? await vendorItemById(tx, tenantId, hit.vendorItemId) : null;
    if (!item) {
      const pair = await vendorItemsFor(tx, tenantId, key.vendorId, live.id);
      item = pair.length === 1 ? (pair[0] ?? null) : null;
    }
    return { item, catalogItemId: live.id, via: l.via, aliasSource: hit.source };
  }
  return null;
}

/**
 * The vendor items a free description names (docs/plan.md §1.189): those whose SKU is one of
 * `skus`, or whose name is the description as the vendor wrote it (case and outer spaces aside).
 * One vendor's when `vendorId` is given, else every vendor's. At most 20, active first.
 */
// DECISION (§1.189): the name is compared exactly as written, never fuzzily: a price list's row
// or an item a person entered is matched by its very words; anything looser is the rules' or a
// person's to decide.
export async function vendorItemsNamed(
  tx: Tx,
  tenantId: string,
  key: { vendorId?: string | null | undefined; skus: readonly string[]; description: string },
): Promise<VendorItemRow[]> {
  const name = key.description.trim().toUpperCase();
  const named = [
    ...(key.skus.length > 0 ? [inArray(vendorItem.sku, [...key.skus])] : []),
    ...(name.length > 0 ? [sql`upper(btrim(${vendorItem.name})) = ${name}`] : []),
  ];
  if (named.length === 0) return [];
  return tx
    .select()
    .from(vendorItem)
    .where(
      and(
        eq(vendorItem.tenantId, tenantId),
        ...(key.vendorId ? [eq(vendorItem.vendorId, key.vendorId)] : []),
        named.length === 1 ? named[0] : sql`(${named[0]} or ${named[1]})`,
      ),
    )
    .orderBy(sql`${vendorItem.status} = 'active' desc`, asc(vendorItem.createdAt))
    .limit(20);
}

/**
 * Whether a line in `unitRaw` with these words can be vendor item `v` by its pack (§1.144): a
 * box, case or pail line of another size than the item's, or in another word than the one the
 * item was recorded in, is not it. A line in any other unit, or the item in another unit, is not
 * told apart by its pack here.
 */
export function packFits(
  v: VendorItemRow,
  unitRaw: string | null | undefined,
  text: string | null | undefined,
): boolean {
  const unit = unitRaw?.trim() ? readUom(unitRaw) : null;
  if (unit === null || !PACKAGING_UOMS.has(unit) || v.vendorUom !== unit) return true;
  const line = lineOf(unitRaw, text);
  const recorded = recordedWord(v);
  return !contradictsSize(v, line) && (recorded === null || recorded === line.word);
}

/**
 * The vendor item whose conversion converts a line in `unitRaw` that names no SKU (a quote's line,
 * an invoice line without one): the vendor's one active item for the master item in that unit;
 * for a box, case or pail, the one recorded in that very word (`ext.unitWord`). Null when there
 * is none or more than one: the unit then has no known size (invariant 7).
 */
// DECISION (review of fix/materials, finding 3): a box of 100 and a case of 1000 are both a
// `pack`, so a packaging unit takes a vendor item's conversion only when exactly one vendor item
// was recorded in the same word; an item recorded before the word was kept converts only a line
// that states its very pack size (`effectiveWord`).
export async function vendorItemForUnit(
  tx: Tx,
  tenantId: string,
  key: {
    vendorId: string;
    catalogItemId: string;
    unitRaw: string | null;
    /** The line's own words (a pack size it states, `packsIn`). */
    lineText?: string | null | undefined;
  },
): Promise<VendorItemRow | null> {
  const unit = key.unitRaw?.trim()
    ? (readUom(key.unitRaw) ?? key.unitRaw.trim().toLowerCase())
    : null;
  const inUnit = (await vendorItemsFor(tx, tenantId, key.vendorId, key.catalogItemId)).filter(
    (v) => v.status === "active" && (v.vendorUom ?? "") === (unit ?? ""),
  );
  if (unit === null || !PACKAGING_UOMS.has(unit))
    return inUnit.length === 1 ? (inUnit[0] ?? null) : null;
  return inWord(inUnit, lineOf(key.unitRaw, key.lineText));
}

/** A line as a box, case or pail vendor item is told from it: its unit's word and its size. */
export interface LineWords {
  word: string | null;
  /** The pack size it states for its own unit, as conversion reads it (`statedPack`). */
  pack: StatedPack;
}
export const lineOf = (
  unitRaw: string | null | undefined,
  text: string | null | undefined,
): LineWords => ({
  word: unitWord(unitRaw),
  pack: statedPack(unitRaw, text, text ? parseLine(text).attributes.pack_size : undefined),
});

/**
 * Whether a line states a size for its unit that isn't the vendor item's `stdPerVendorUom` (a
 * box of 100 and a line stating 50/BX): the line is then not that item, by word or SKU.
 */
// DECISION (fifth review of fix/materials, finding 2): a recorded word or a SKU names the item,
// but not a different size of it: a line's stated size that contradicts the item's keeps it off
// the item (no last price for a box of 100 from a box of 50).
export const contradictsSize = (v: VendorItemRow, line: LineWords): boolean =>
  v.stdPerVendorUom !== null && line.pack.sizes.some((x) => !sameSize(v, x));

/** The word a vendor item was recorded in (`ext.unitWord`), if any. */
export const recordedWord = (v: Pick<VendorItemRow, "ext">): string | null => {
  const w = (v.ext as { unitWord?: unknown } | null)?.unitWord;
  return typeof w === "string" ? w : null;
};

/**
 * An older vendor item: a box, case or pail without a SKU, recorded before its word was kept
 * (`ext.unitWord`). Every one made before the word existed is one.
 */
export const isOlderItem = (v: VendorItemRow): boolean =>
  !v.sku && recordedWord(v) === null && v.vendorUom !== null && PACKAGING_UOMS.has(v.vendorUom);

/** Whether `size` (a line's or row's stated pack size) is an older item's `stdPerVendorUom`. */
export const sameSize = (v: VendorItemRow, size: string | null | undefined): boolean =>
  v.stdPerVendorUom !== null && size != null && dec(size).equals(dec(v.stdPerVendorUom));

/**
 * The word a box, case or pail vendor item is in, for a line: the one recorded (`ext.unitWord`).
 * For an older item (`isOlderItem`), the line's own word only when the one pack size the line
 * states for its unit (`statedPack`) is the item's `stdPerVendorUom`. Null when the line states
 * a size that isn't the item's (`contradictsSize`), or otherwise: the line is then not that
 * item, and its price isn't converted by it.
 */
// DECISION (fourth review of fix/materials): one strict rule, no reading of an older item's word.
// An older item is a box, case or pail vendor item without a SKU and without `ext.unitWord`
// (every one made before the word was kept). It takes a line, a quote's line or a price list's
// row only when that line or row states a pack size equal to the item's `stdPerVendorUom` (an
// exact decimal compare); the conversion is then right whatever its word, and Register item
// records the line's word on it (`adoptWord`). Otherwise the line goes under no vendor item, with
// a note. The item's own name, description or pack size and the lines already filed under it
// are never read: any of them may be wrong. Price lists follow it in ./import.ts.
export function effectiveWord(v: VendorItemRow, line: LineWords): string | null {
  if (contradictsSize(v, line)) return null;
  const recorded = recordedWord(v);
  if (recorded !== null || v.sku) return recorded;
  if (line.word === null || line.pack.size === null) return null;
  return sameSize(v, line.pack.size) ? line.word : null;
}

/** The one vendor item among `items` (all in one packaging unit) in `word`; null for none or two. */
function inWord(items: readonly VendorItemRow[], line: LineWords): VendorItemRow | null {
  const word = line.word;
  if (word === null) return null;
  const fits = items.filter((v) => effectiveWord(v, line) === word);
  return fits.length === 1 ? (fits[0] ?? null) : null;
}

/** Records the word an older vendor item was found in (`effectiveWord`), once. */
export async function adoptWord(
  tx: Tx,
  tenantId: string,
  v: VendorItemRow,
  word: string | null,
): Promise<VendorItemRow> {
  if (word === null || v.sku || recordedWord(v) !== null || !v.vendorUom) return v;
  return updateVendorItem(tx, tenantId, v.id, { vendorUom: v.vendorUom, unitWord: word });
}

/**
 * The vendor item a decided line is: its SKU's, else the one the semantic match named, else the
 * vendor's item for that master item in the line's unit, else its only one. Null: a new one.
 */
// DECISION: a vendor item without a SKU is (vendor, master item, unit); a line in another unit
// than the vendor's items for that master item is another vendor item (a box, not each).
export async function resolveVendorItem(
  tx: Tx,
  tenantId: string,
  key: {
    vendorId: string;
    catalogItemId: string;
    sku: string | null;
    vendorUom: string | null;
    /** The unit as the line wrote it: tells a box from a case (`unitWord`). */
    unitRaw?: string | null | undefined;
    /** The line's own words (a pack size it states, `packsIn`). */
    lineText?: string | null | undefined;
    hintId?: string | null | undefined;
  },
): Promise<VendorItemRow | null> {
  const packaging = key.vendorUom !== null && PACKAGING_UOMS.has(key.vendorUom);
  const line = lineOf(key.unitRaw, key.lineText);
  const word = line.word;
  if (key.sku) {
    const bySku = await vendorItemBySku(tx, tenantId, key.vendorId, key.sku);
    // The SKU's box, case or pail, in the line's unit, of another size than the line states, is
    // not this line's (`contradictsSize`): none, and Register item says why.
    // DECISION (sixth review of fix/materials, K1): nor is the SKU's box a case line's, as for
    // a price list's row by SKU (./import.ts `anotherPack`).
    const otherWord = bySku ? recordedWord(bySku) : null;
    if (
      bySku &&
      packaging &&
      bySku.vendorUom === key.vendorUom &&
      (contradictsSize(bySku, line) || (otherWord !== null && otherWord !== word))
    ) {
      return null;
    }
    if (bySku) return bySku;
  }
  if (key.hintId) {
    const hinted = await vendorItemById(tx, tenantId, key.hintId);
    // DECISION (third review of fix/materials, finding 1): the semantic match's hint names the
    // product, not its packaging: it is taken only in the line's unit, and for a box, case or
    // pail only in the line's word; otherwise the line is looked up as if unhinted.
    if (
      hinted &&
      hinted.vendorId === key.vendorId &&
      hinted.catalogItemId === key.catalogItemId &&
      (!key.sku || !hinted.sku) &&
      (hinted.vendorUom ?? "") === (key.vendorUom ?? "") &&
      (!packaging || effectiveWord(hinted, line) === word)
    ) {
      return hinted;
    }
  }
  const pair = (await vendorItemsFor(tx, tenantId, key.vendorId, key.catalogItemId)).filter(
    // A line with a SKU never takes another SKU's item.
    (v) => !key.sku || !v.sku,
  );
  const sameUnit = pair.filter((v) => (v.vendorUom ?? "") === (key.vendorUom ?? ""));
  // DECISION (second review of fix/materials, H1): a box, case or pail is the vendor item
  // recorded in that very word, and only when exactly one is (as `vendorItemForUnit`): a case
  // line is never filed under, priced by, or sized from the vendor's box. None: a new one.
  if (packaging) return inWord(sameUnit, line);
  if (sameUnit.length > 0) return sameUnit[0] ?? null;
  // DECISION (fifth review of fix/materials, finding 4): a line with no unit (a QuickBooks bill
  // line) is never the vendor's only item when that is a box, case or pail: its price is per the
  // item's standard unit, not per pack.
  const only = pair.length === 1 ? pair[0] : undefined;
  if (only && !key.vendorUom && !(only.vendorUom && PACKAGING_UOMS.has(only.vendorUom))) {
    return only;
  }
  return null;
}

export interface VendorItemFields {
  vendorId: string;
  catalogItemId: string;
  sku?: string | null | undefined;
  name: string;
  description?: string | null | undefined;
  packSize?: string | null | undefined;
  vendorUom?: string | null | undefined;
  stdPerVendorUom?: string | null | undefined;
  minOrderQty?: string | null | undefined;
  leadTimeDays?: number | null | undefined;
  listPrice?: string | null | undefined;
  listPriceOn?: string | null | undefined;
  currency?: string | undefined;
  // §1.104: the contract the list price is the agreed price of (with a list price only).
  contractId?: string | null | undefined;
  /** The unit as the vendor wrote it, finer than `vendorUom` (`unitWord`): kept in `ext`. */
  unitWord?: string | null | undefined;
  // §1.104 (0052): the client's tolerance on the agreed price (an amount, a percent).
  priceToleranceAmount?: string | null | undefined;
  priceTolerancePct?: string | null | undefined;
  /** §1.189: what made it, when not a document line or a person (`ext.from`); on create only. */
  origin?: "qbo_bill" | "quote" | undefined;
}

export type VendorItemCreator = { agentVersionId: string } | { userId: string };

/**
 * Creates a vendor item, or answers the one already there (the same SKU, or the same master
 * item and unit without one): two runs registering the same item end with one row.
 */
export async function createVendorItem(
  tx: Tx,
  tenantId: string,
  f: VendorItemFields,
  by: VendorItemCreator,
): Promise<{ item: VendorItemRow; created: boolean }> {
  // A code that names no item (`identifyingSku`) is no vendor item's SKU (review, finding 5).
  const sku = identifyingSku(f.sku);
  const [row] = await tx
    .insert(vendorItem)
    .values({
      tenantId,
      vendorId: f.vendorId,
      catalogItemId: f.catalogItemId,
      sku,
      name: f.name.slice(0, 500),
      description: f.description ?? null,
      packSize: f.packSize ?? null,
      vendorUom: f.vendorUom ?? null,
      stdPerVendorUom: f.stdPerVendorUom ?? null,
      minOrderQty: f.minOrderQty ?? null,
      leadTimeDays: f.leadTimeDays ?? null,
      listPrice: f.listPrice ?? null,
      listPriceOn: f.listPrice ? (f.listPriceOn ?? null) : null,
      contractId: f.listPrice ? (f.contractId ?? null) : null,
      priceToleranceAmount: f.priceToleranceAmount ?? null,
      priceTolerancePct: f.priceTolerancePct ?? null,
      currency: f.currency ?? "USD",
      ...(f.unitWord || f.origin
        ? {
            ext: {
              ...(f.unitWord ? { unitWord: f.unitWord } : {}),
              ...(f.origin ? { from: f.origin } : {}),
            },
          }
        : {}),
      ...("agentVersionId" in by
        ? { createdByAgentVersionId: by.agentVersionId || null }
        : { createdByUserId: by.userId }),
    })
    .onConflictDoNothing()
    .returning();
  if (row) return { item: row, created: true };
  const existing = sku
    ? await vendorItemBySku(tx, tenantId, f.vendorId, sku)
    : ((
        await tx
          .select()
          .from(vendorItem)
          .where(
            and(
              eq(vendorItem.tenantId, tenantId),
              eq(vendorItem.vendorId, f.vendorId),
              eq(vendorItem.catalogItemId, f.catalogItemId),
              isNull(vendorItem.sku),
              sql`coalesce(${vendorItem.vendorUom}, '') = ${f.vendorUom ?? ""}`,
            ),
          )
          .limit(1)
      )[0] ?? null);
  if (!existing) throw new Error("vendor item insert returned nothing");
  return { item: existing, created: false };
}

/** Changes the fields given (undefined leaves one as it is); the master item only on purpose. */
export async function updateVendorItem(
  tx: Tx,
  tenantId: string,
  id: string,
  f: { [K in keyof Omit<VendorItemFields, "vendorId">]?: VendorItemFields[K] | undefined },
): Promise<VendorItemRow> {
  const set: Omit<Partial<typeof vendorItem.$inferInsert>, "ext"> & { ext?: SQL } = {
    updatedAt: new Date(),
  };
  if (f.catalogItemId !== undefined) set.catalogItemId = f.catalogItemId;
  if (f.sku !== undefined) set.sku = identifyingSku(f.sku);
  if (f.name !== undefined) set.name = f.name.slice(0, 500);
  if (f.description !== undefined) set.description = f.description;
  if (f.packSize !== undefined) set.packSize = f.packSize;
  if (f.vendorUom !== undefined) set.vendorUom = f.vendorUom;
  if (f.stdPerVendorUom !== undefined) set.stdPerVendorUom = f.stdPerVendorUom;
  if (f.minOrderQty !== undefined) set.minOrderQty = f.minOrderQty;
  if (f.leadTimeDays !== undefined) set.leadTimeDays = f.leadTimeDays;
  if (f.listPrice !== undefined) {
    set.listPrice = f.listPrice;
    set.listPriceOn = f.listPrice === null ? null : (f.listPriceOn ?? null);
    // DECISION (§1.104): a list price set without a contract is a plain one (the link goes).
    set.contractId = f.listPrice === null ? null : (f.contractId ?? null);
  } else if (f.contractId !== undefined) {
    set.contractId = f.contractId;
  }
  if (f.currency !== undefined) set.currency = f.currency;
  if (f.priceToleranceAmount !== undefined) set.priceToleranceAmount = f.priceToleranceAmount;
  if (f.priceTolerancePct !== undefined) set.priceTolerancePct = f.priceTolerancePct;
  // What the vendor item is embedded from changed: forget the text it was embedded from, so the
  // embedding write makes it again (the old vector serves the searches until then).
  const changes = [
    set.name !== undefined ? sql`${vendorItem.name} is distinct from ${set.name}` : null,
    set.description !== undefined
      ? sql`${vendorItem.description} is distinct from ${set.description}`
      : null,
    set.catalogItemId !== undefined
      ? sql`${vendorItem.catalogItemId} is distinct from ${set.catalogItemId}`
      : null,
  ].filter((c) => c !== null);
  if (changes.length > 0) {
    set.ext = sql`case when ${sql.join(changes, sql` or `)} then ${vendorItem.ext} - 'embedding' else ${vendorItem.ext} end`;
  }
  // DECISION (second review, M3): the word a unit was written in follows the unit: set with it,
  // and cleared when a unit is set without one, so a box corrected to a case never converts a box.
  if (f.vendorUom !== undefined) {
    const ext = set.ext ?? sql`${vendorItem.ext}`;
    set.ext = f.unitWord
      ? sql`(${ext}) || ${JSON.stringify({ unitWord: f.unitWord })}::jsonb`
      : sql`(${ext}) - 'unitWord'`;
  }
  const [row] = await tx
    .update(vendorItem)
    .set(set)
    .where(and(eq(vendorItem.id, id), eq(vendorItem.tenantId, tenantId)))
    .returning();
  if (!row) throw new VendorItemError("not_found", `vendor item ${id} not found`);
  return row;
}

/** A tolerance as entered: a non-negative decimal, a percent under 100; blank is none. */
export function readTolerance(
  raw: string | number | null | undefined,
  kind: "amount" | "pct",
): string | null {
  const s = String(raw ?? "")
    .replace(/[$,%\s]/g, "")
    .trim();
  if (!s) return null;
  if (!/^\d{1,10}(\.\d{1,4})?$/.test(s) || (kind === "pct" && Number(s) >= 100)) {
    throw new VendorItemError(
      "bad_input",
      kind === "pct"
        ? `a tolerance percent is a number from 0 to under 100, not "${raw}"`
        : `a tolerance amount is a number of 0 or more, not "${raw}"`,
    );
  }
  return kind === "pct" ? dec(s).toFixed(2) : toNumeric(s);
}

/**
 * Sets a vendor item's tolerance on its agreed price (either may be null: none), attributed to
 * the person or agent version that set it (`ext.priceTolerance`).
 */
// DECISION (owner, 2026-11-15): who set a tolerance, and when, is kept on the vendor item's `ext`
// beside the values (the tool call's own log and, for a person, the audit row say the rest).
export async function setTolerance(
  tx: Tx,
  tenantId: string,
  id: string,
  input: { amount: string | null; pct: string | null },
  by: VendorItemCreator,
): Promise<VendorItemRow> {
  const stamp = {
    ...by,
    amount: input.amount,
    pct: input.pct,
    at: new Date().toISOString(),
  };
  const [row] = await tx
    .update(vendorItem)
    .set({
      priceToleranceAmount: input.amount,
      priceTolerancePct: input.pct,
      ext: sql`${vendorItem.ext} || ${JSON.stringify({ priceTolerance: stamp })}::jsonb`,
      updatedAt: new Date(),
    })
    .where(and(eq(vendorItem.id, id), eq(vendorItem.tenantId, tenantId)))
    .returning();
  if (!row) throw new VendorItemError("not_found", `vendor item ${id} not found`);
  return row;
}

/**
 * A vendor item's unit and pack, set by a person (the back office's vendor catalog): the unit it
 * is sold in, how many of its master item's standard unit one is, and the words for its pack.
 * Its lines convert from then on (`convertLine` reads the vendor item's own conversion), and a
 * last price kept without a per-standard-unit price gets one.
 */
// DECISION (AP tests, 2026-12-02: Ridgeway RH-SP5N sold per box, its prices unrecorded): the
// number is the person's, never parsed from the words (invariant 7); `ext.packSet` names them.
export async function setPack(
  tx: Tx,
  tenantId: string,
  id: string,
  input: { unit: string; perUnit: string; packSize?: string | null | undefined },
  by: VendorItemCreator,
): Promise<VendorItemRow> {
  const current = await vendorItemById(tx, tenantId, id);
  if (!current) throw new VendorItemError("not_found", `vendor item ${id} not found`);
  let factor: ReturnType<typeof dec>;
  try {
    factor = dec(input.perUnit);
  } catch {
    throw new VendorItemError("bad_input", "how many a unit holds is a number, like 50");
  }
  if (!factor.isFinite() || factor.lte(0)) {
    throw new VendorItemError("bad_input", "how many a unit holds is a number above 0");
  }
  const vendorUom = readUom(input.unit) ?? input.unit.trim().toLowerCase();
  const updated = await updateVendorItem(tx, tenantId, id, {
    vendorUom,
    unitWord: unitWord(input.unit),
    stdPerVendorUom: toNumeric(factor),
    packSize: input.packSize?.trim() || `${factor.toString()} per ${vendorUom}`,
  });
  const lastStd =
    updated.lastPrice !== null && updated.lastPriceStd === null
      ? toNumeric(dec(updated.lastPrice).dividedBy(factor))
      : null;
  const stamp = {
    ...by,
    unit: vendorUom,
    perUnit: factor.toString(),
    at: new Date().toISOString(),
  };
  const [row] = await tx
    .update(vendorItem)
    .set({
      ...(lastStd !== null ? { lastPriceStd: lastStd } : {}),
      ext: sql`${vendorItem.ext} || ${JSON.stringify({ packSet: stamp })}::jsonb`,
    })
    .where(and(eq(vendorItem.id, id), eq(vendorItem.tenantId, tenantId)))
    .returning();
  return row ?? updated;
}

export class VendorItemError extends Error {
  override name = "VendorItemError";
  constructor(
    readonly code: "not_found" | "discontinued" | "conflict" | "bad_input",
    message: string,
  ) {
    super(message);
  }
}

export interface LastPrice {
  /** In the vendor's unit. */
  price: string;
  /** Per standard unit; null without a conversion (invariant 7). */
  priceStd: string | null;
  on: string;
  source: VendorPriceSource;
  sourceId: string | null;
  currency: string;
}

/**
 * Sets the vendor item's last price unless it already has a newer one: the newest date wins, so
 * an older document never overwrites a newer price (on the same date, the later record does).
 */
export async function recordLastPrice(
  tx: Tx,
  tenantId: string,
  vendorItemId: string,
  p: LastPrice,
): Promise<boolean> {
  const rows = await tx
    .update(vendorItem)
    .set({
      lastPrice: toNumeric(p.price),
      lastPriceStd: p.priceStd === null ? null : toNumeric(p.priceStd),
      lastPriceOn: p.on,
      lastPriceSource: p.source,
      lastPriceSourceId: p.sourceId,
      currency: p.currency,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(vendorItem.id, vendorItemId),
        eq(vendorItem.tenantId, tenantId),
        sql`(${vendorItem.lastPriceOn} is null or ${vendorItem.lastPriceOn} <= ${p.on})`,
      ),
    )
    .returning({ id: vendorItem.id });
  return rows.length > 0;
}

/**
 * A price for a vendor item in its own unit (and per standard unit), from a price stated in some
 * unit (a quote's) or only per standard unit (a QuickBooks bill line's). Null when the vendor
 * item's unit can't be reached from it without guessing (invariant 7).
 */
// DECISION: the price is the vendor item's when its unit is the one stated; else, from the
// standard-unit price, when the vendor item is priced in the standard unit (or names no unit),
// or through its `std_per_vendor_uom`. Anything else leaves the last price as it was.
export function priceForVendorItem(
  v: Pick<VendorItemRow, "vendorUom" | "stdPerVendorUom">,
  p: { price: string | null; unit: string | null; priceStd: string | null; standardUom: string },
): { price: string; priceStd: string | null } | null {
  const factor =
    v.stdPerVendorUom !== null && dec(v.stdPerVendorUom).gt(0) ? v.stdPerVendorUom : null;
  if (p.price !== null && p.unit !== null && v.vendorUom === p.unit) {
    const std = p.priceStd ?? (factor ? toNumeric(dec(p.price).dividedBy(factor)) : null);
    return { price: toNumeric(p.price), priceStd: std };
  }
  if (p.priceStd === null) return null;
  if (!v.vendorUom || v.vendorUom === p.standardUom) {
    return { price: toNumeric(p.priceStd), priceStd: toNumeric(p.priceStd) };
  }
  if (factor) {
    return { price: toNumeric(dec(p.priceStd).times(factor)), priceStd: toNumeric(p.priceStd) };
  }
  return null;
}

/**
 * Sets the vendor item's lead time unless a newer one is kept: the date it was stated is kept in
 * `ext.leadTimeOn`, and an older statement (a quote recorded late) never replaces a newer one.
 */
// DECISION (review of vendor/web3, finding 11): the lead time has its own date (`ext.leadTimeOn`,
// no new column), since a quote may state a lead time without a price; on the same date, the
// later wins, as the last price does.
export async function recordLeadTime(
  tx: Tx,
  tenantId: string,
  vendorItemId: string,
  days: number,
  on: string,
): Promise<boolean> {
  const rows = await tx
    .update(vendorItem)
    .set({
      leadTimeDays: days,
      updatedAt: new Date(),
      ext: sql`${vendorItem.ext} || ${JSON.stringify({ leadTimeOn: on })}::jsonb`,
    })
    .where(
      and(
        eq(vendorItem.id, vendorItemId),
        eq(vendorItem.tenantId, tenantId),
        sql`coalesce(${vendorItem.ext} ->> 'leadTimeOn', '') <= ${on}`,
      ),
    )
    .returning({ id: vendorItem.id });
  return rows.length > 0;
}

/**
 * A merge's vendor items (`mergeItems`): every vendor item of the merged master items moves to the
 * one that stays, so a vendor's SKU keeps finding its item and the vendors stand side by side
 * there. Run inside the merge's transaction.
 */
// DECISION (review of vendor/web3, finding 3): a moved vendor item loses `preferred` when the item
// that stays already has a preferred one (one per master item), and forgets what it was embedded
// from (its specs are now the other item's). A vendor item without a SKU that would collide with
// the staying item's one for the same vendor and unit (`vendor_item_no_sku_key`) is folded into
// it: its aliases and prices name the staying one, which takes its last price when newer, and it
// is discontinued where it was (no DELETE grant; `ext.foldedInto` says where it went).
// DECISION (fifth review of fix/materials, finding 3): only the same pack folds: the same size
// per unit (a box or case's known) and no two different recorded words (`samePack`). A box beside
// the staying case can't move (`vendor_item_no_sku_key` allows one per unit) and isn't folded:
// it stays on the merged item, discontinued with `ext.notFoldedInto`, keeping its own prices and
// observations; its aliases keep only the master item. A per-pack price never crosses sizes.
export async function moveVendorItemsOnMerge(
  tx: Tx,
  tenantId: string,
  fromIds: readonly string[],
  intoId: string,
): Promise<{
  moved: string[];
  folded: { id: string; into: string }[];
  kept: { id: string; besides: string }[];
}> {
  const out = {
    moved: [] as string[],
    folded: [] as { id: string; into: string }[],
    kept: [] as { id: string; besides: string }[],
  };
  if (fromIds.length === 0) return out;
  const rows = await tx
    .select()
    .from(vendorItem)
    .where(and(eq(vendorItem.tenantId, tenantId), inArray(vendorItem.catalogItemId, [...fromIds])))
    .orderBy(asc(vendorItem.createdAt), asc(vendorItem.id));
  if (rows.length === 0) return out;
  const staying = await tx
    .select()
    .from(vendorItem)
    .where(and(eq(vendorItem.tenantId, tenantId), eq(vendorItem.catalogItemId, intoId)));
  let preferredTaken = staying.some((r) => r.preferred);
  for (const r of rows) {
    const twin =
      r.sku === null
        ? staying.find(
            (s) =>
              s.sku === null &&
              s.vendorId === r.vendorId &&
              (s.vendorUom ?? "") === (r.vendorUom ?? ""),
          )
        : undefined;
    if (twin && !samePack(twin, r)) {
      // Another pack (a box beside the case): left where it was, discontinued, with its own
      // prices; its aliases name the master item only, never the twin.
      await tx
        .update(itemAlias)
        .set({ vendorItemId: null, updatedAt: new Date() })
        .where(and(eq(itemAlias.tenantId, tenantId), eq(itemAlias.vendorItemId, r.id)));
      await tx
        .update(vendorItem)
        .set({
          status: "discontinued",
          preferred: false,
          updatedAt: new Date(),
          ext: sql`${vendorItem.ext} || ${JSON.stringify({
            notFoldedInto: twin.id,
            notFoldedBecause: "another pack size or word than the vendor's item that stays",
          })}::jsonb`,
        })
        .where(and(eq(vendorItem.id, r.id), eq(vendorItem.tenantId, tenantId)));
      out.kept.push({ id: r.id, besides: twin.id });
      continue;
    }
    if (twin) {
      await tx
        .update(itemAlias)
        .set({ vendorItemId: twin.id, updatedAt: new Date() })
        .where(and(eq(itemAlias.tenantId, tenantId), eq(itemAlias.vendorItemId, r.id)));
      await tx
        .update(priceObservation)
        .set({ vendorItemId: twin.id })
        .where(
          and(eq(priceObservation.tenantId, tenantId), eq(priceObservation.vendorItemId, r.id)),
        );
      if (r.lastPrice !== null && r.lastPriceOn !== null && r.lastPriceSource !== null) {
        await recordLastPrice(tx, tenantId, twin.id, {
          price: r.lastPrice,
          priceStd: r.lastPriceStd,
          on: r.lastPriceOn,
          source: r.lastPriceSource,
          sourceId: r.lastPriceSourceId,
          currency: r.currency,
        });
      }
      await tx
        .update(vendorItem)
        .set({
          status: "discontinued",
          preferred: false,
          updatedAt: new Date(),
          ext: sql`${vendorItem.ext} || ${JSON.stringify({ foldedInto: twin.id })}::jsonb`,
        })
        .where(and(eq(vendorItem.id, r.id), eq(vendorItem.tenantId, tenantId)));
      out.folded.push({ id: r.id, into: twin.id });
      continue;
    }
    const preferred = r.preferred && !preferredTaken;
    if (preferred) preferredTaken = true;
    await tx
      .update(vendorItem)
      .set({
        catalogItemId: intoId,
        preferred,
        updatedAt: new Date(),
        ext: sql`${vendorItem.ext} - 'embedding'`,
      })
      .where(and(eq(vendorItem.id, r.id), eq(vendorItem.tenantId, tenantId)));
    staying.push({ ...r, catalogItemId: intoId, preferred });
    out.moved.push(r.id);
  }
  return out;
}

/** Whether two vendor items in one unit are the same pack: one size, and no two recorded words. */
function samePack(a: VendorItemRow, b: VendorItemRow): boolean {
  const sa = a.stdPerVendorUom;
  const sb = b.stdPerVendorUom;
  const packed = a.vendorUom !== null && PACKAGING_UOMS.has(a.vendorUom);
  // A unit that is no pack holds one of itself when no size is recorded (as before this check).
  if (!packed) return dec(sa ?? "1").equals(dec(sb ?? "1"));
  if (sa === null || sb === null) return false;
  if (!dec(sa).equals(dec(sb))) return false;
  const wa = recordedWord(a);
  const wb = recordedWord(b);
  return wa === null || wb === null || wa === wb;
}

/** Marks a vendor item the client's first choice for its master item; the others lose it. */
export async function setPreferred(
  tx: Tx,
  tenantId: string,
  id: string,
): Promise<{ item: VendorItemRow; cleared: string[] }> {
  const item = await vendorItemById(tx, tenantId, id);
  if (!item) throw new VendorItemError("not_found", `vendor item ${id} not found`);
  if (item.status !== "active") {
    throw new VendorItemError("discontinued", "a discontinued item can't be the preferred one");
  }
  const cleared = await tx
    .update(vendorItem)
    .set({ preferred: false, updatedAt: new Date() })
    .where(
      and(
        eq(vendorItem.tenantId, tenantId),
        eq(vendorItem.catalogItemId, item.catalogItemId),
        eq(vendorItem.preferred, true),
        ne(vendorItem.id, id),
      ),
    )
    .returning({ id: vendorItem.id });
  const [row] = await tx
    .update(vendorItem)
    .set({ preferred: true, updatedAt: new Date() })
    .where(and(eq(vendorItem.id, id), eq(vendorItem.tenantId, tenantId)))
    .returning();
  if (!row) throw new VendorItemError("not_found", `vendor item ${id} not found`);
  return { item: row, cleared: cleared.map((r) => r.id) };
}

/** The vendor no longer sells it: discontinued, and no longer preferred. Nothing is deleted. */
export async function discontinue(tx: Tx, tenantId: string, id: string): Promise<VendorItemRow> {
  const [row] = await tx
    .update(vendorItem)
    .set({ status: "discontinued", preferred: false, updatedAt: new Date() })
    .where(and(eq(vendorItem.id, id), eq(vendorItem.tenantId, tenantId)))
    .returning();
  if (!row) throw new VendorItemError("not_found", `vendor item ${id} not found`);
  return row;
}

/** A vendor item as tools and screens show it. */
export function vendorItemView(
  v: VendorItemRow,
  master?: { name: string; standardUom: string; category: Category } | null,
) {
  return {
    id: v.id,
    vendorId: v.vendorId,
    catalogItemId: v.catalogItemId,
    catalogItemName: master?.name ?? null,
    category: master?.category ?? null,
    standardUom: master?.standardUom ?? null,
    sku: v.sku,
    name: v.name,
    description: v.description,
    packSize: v.packSize,
    vendorUom: v.vendorUom,
    stdPerVendorUom: v.stdPerVendorUom,
    minOrderQty: v.minOrderQty,
    leadTimeDays: v.leadTimeDays,
    listPrice: v.listPrice,
    listPriceOn: v.listPriceOn,
    lastPrice: v.lastPrice,
    lastPriceStd: v.lastPriceStd,
    lastPriceOn: v.lastPriceOn,
    lastPriceSource: v.lastPriceSource,
    lastPriceSourceId: v.lastPriceSourceId,
    currency: v.currency,
    preferred: v.preferred,
    status: v.status,
    // §1.104: the contract its list price is agreed in, and the client's tolerance on it.
    contractId: v.contractId,
    priceToleranceAmount: v.priceToleranceAmount,
    priceTolerancePct: v.priceTolerancePct,
  };
}
export type VendorItemView = ReturnType<typeof vendorItemView>;

/** One vendor's catalog: every item it sells the client, by name; discontinued ones last. */
export async function vendorCatalog(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  options: { includeDiscontinued?: boolean | undefined; limit?: number | undefined } = {},
): Promise<VendorItemView[]> {
  const rows = await tx
    .select({
      v: vendorItem,
      name: catalogItem.canonicalName,
      standardUom: catalogItem.standardUom,
      category: catalogItem.category,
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
        eq(vendorItem.vendorId, vendorId),
        options.includeDiscontinued ? undefined : eq(vendorItem.status, "active"),
      ),
    )
    .orderBy(sql`${vendorItem.status} = 'active' desc`, asc(vendorItem.name), asc(vendorItem.id))
    .limit(Math.min(Math.max(options.limit ?? 500, 1), 2000));
  return rows.map((r) => vendorItemView(r.v, r));
}

/**
 * Every vendor's version of a master item, side by side in its standard unit: the preferred one
 * first, then the cheapest per standard unit; a price with no conversion sorts last, never compared
 * (invariant 7).
 */
export async function vendorsForItem(
  tx: Tx,
  tenantId: string,
  catalogItemId: string,
  options: { includeDiscontinued?: boolean | undefined } = {},
) {
  const master = await liveItem(tx, tenantId, catalogItemId);
  if (!master) throw new VendorItemError("not_found", `catalog item ${catalogItemId} not found`);
  const rows = await tx
    .select({ v: vendorItem, vendorName: vendor.name })
    .from(vendorItem)
    .innerJoin(
      vendor,
      and(eq(vendor.id, vendorItem.vendorId), eq(vendor.tenantId, vendorItem.tenantId)),
    )
    .where(
      and(
        eq(vendorItem.tenantId, tenantId),
        eq(vendorItem.catalogItemId, master.id),
        options.includeDiscontinued ? undefined : eq(vendorItem.status, "active"),
      ),
    );
  const view = (r: (typeof rows)[number]) => ({
    ...vendorItemView(r.v, {
      name: master.canonicalName,
      standardUom: master.standardUom,
      category: master.category,
    }),
    vendorName: r.vendorName,
  });
  const out = rows.map(view);
  out.sort((a, b) => {
    if (a.preferred !== b.preferred) return a.preferred ? -1 : 1;
    if (a.lastPriceStd === null || b.lastPriceStd === null) {
      return a.lastPriceStd === null ? (b.lastPriceStd === null ? 0 : 1) : -1;
    }
    return dec(a.lastPriceStd).cmp(dec(b.lastPriceStd)) || a.vendorName.localeCompare(b.vendorName);
  });
  return {
    item: {
      id: master.id,
      name: master.canonicalName,
      category: master.category,
      standardUom: master.standardUom,
      attributes: master.attributes as Record<string, string>,
    },
    vendors: out,
  };
}

/** The client's live master items closest to a line's embedding, in its category when given. */
export async function similarMasterItems(
  tx: Tx,
  tenantId: string,
  vector: readonly number[],
  options: { category?: Category | undefined; limit?: number } = {},
) {
  const distance = sql<number>`(${catalogItem.embedding} <=> ${vectorLiteral(vector)}::vector)`;
  const rows = await tx
    .select({ item: catalogItem, distance })
    .from(catalogItem)
    .where(
      and(
        eq(catalogItem.tenantId, tenantId),
        isNull(catalogItem.mergedIntoId),
        notRetired(),
        isNotNull(catalogItem.embedding),
        options.category ? eq(catalogItem.category, options.category) : undefined,
        // Owner, 2026-12-02: a charge item is never a goods line's candidate.
        ne(catalogItem.category, "charges"),
      ),
    )
    .orderBy(distance, asc(catalogItem.id))
    .limit(options.limit ?? 5);
  return rows.map((r) => ({ item: r.item, similarity: 1 - Number(r.distance) }));
}
