// Merging two catalog items (a person's decision, from the back office): the duplicate is marked
// `merged_into_id`, never deleted (no DELETE grant), and its aliases and price history follow
// the item it was merged into. Past matching decisions keep the id they named; readers resolve it
// through `merged_into_id` (store.ts liveItem). One transaction, one client.

import { type Db, withTenant } from "@countersign/db";
import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { withoutPackaging } from "../pricing/uom";
import { catalogItem, itemAlias, priceObservation } from "../schema";
import { moveVendorItemsOnMerge } from "../vendor/store";
import {
  canonicalName,
  compareKeys,
  keySignature,
  notComparable,
  type ParsedLine,
  parseNormalized,
} from "./keys";
import { MatchError } from "./match";
import { normalize } from "./normalize";
import { isRetired, liveItem } from "./store";

export interface MergeInput {
  tenantId: string;
  /** The duplicate. */
  fromId: string;
  /** The item that stays. */
  intoId: string;
  userId: string;
}

export interface MergeResult {
  intoId: string;
  merged: string[];
  aliasesMoved: number;
  pricesMoved: number;
  /** §1.88: vendor items moved to the item that stays (or folded into its own). */
  vendorItemsMoved: number;
  /** Key attributes the two items stated differently (a person may still merge them). */
  differingKeys: string[];
}

export async function mergeItems(db: Db, input: MergeInput): Promise<MergeResult> {
  return withTenant(db, input.tenantId, async (tx) => {
    const from = await liveItem(tx, input.tenantId, input.fromId);
    const into = await liveItem(tx, input.tenantId, input.intoId);
    if (!from || !into) throw new MatchError("not_found", "catalog item not found");
    if (from.id === into.id)
      throw new MatchError("same_item", "an item can't be merged into itself");
    if (from.category !== into.category) {
      throw new MatchError("different_category", "items in different categories can't be merged");
    }
    // Invariant 7: prices in different units are never compared, so never pooled by a merge.
    if (from.standardUom !== into.standardUom) {
      throw new MatchError("different_uom", "items priced in different units can't be merged");
    }
    // DECISION: a person may merge items whose key attributes differ (a parser misread one); the
    // differences are answered and recorded on the merged item, never silently dropped.
    const differingKeys = compareKeys(
      { category: from.category, attributes: from.attributes as Record<string, string> },
      { category: into.category, attributes: into.attributes as Record<string, string> },
    ).differ;
    const merged = await tx
      .update(catalogItem)
      .set({
        mergedIntoId: into.id,
        ext: sql`${catalogItem.ext} || ${JSON.stringify({
          merge: { by: input.userId, at: new Date().toISOString(), differingKeys },
        })}::jsonb`,
      })
      .where(
        and(
          eq(catalogItem.tenantId, input.tenantId),
          sql`(${catalogItem.id} = ${from.id} or ${catalogItem.mergedIntoId} = ${from.id})`,
        ),
      )
      .returning({ id: catalogItem.id });
    const aliases = await tx
      .update(itemAlias)
      .set({ catalogItemId: into.id, updatedAt: new Date() })
      .where(and(eq(itemAlias.tenantId, input.tenantId), eq(itemAlias.catalogItemId, from.id)))
      .returning({ id: itemAlias.id });
    const prices = await tx
      .update(priceObservation)
      .set({ catalogItemId: into.id })
      .where(
        and(
          eq(priceObservation.tenantId, input.tenantId),
          eq(priceObservation.catalogItemId, from.id),
        ),
      )
      .returning({ id: priceObservation.id });
    // §1.88: the vendor items follow too, so a vendor's SKU keeps finding the item that stays.
    const vendorItems = await moveVendorItemsOnMerge(
      tx,
      input.tenantId,
      merged.map((r) => r.id),
      into.id,
    );
    return {
      intoId: into.id,
      merged: merged.map((r) => r.id),
      aliasesMoved: aliases.length,
      pricesMoved: prices.length,
      vendorItemsMoved: vendorItems.moved.length + vendorItems.folded.length,
      differingKeys,
    };
  });
}

export interface RenameInput {
  tenantId: string;
  catalogItemId: string;
  /** The item as it should read ("Waste container, 18in (Rev-A-Shelf 4WCTM-18DM2)"). */
  description: string;
  userId: string;
}

/**
 * Renames a master item (a person's decision, from the back office): the new description is read
 * into its category and key attributes as `create_item` reads one, and the item takes them. It
 * refuses a description missing a required attribute, keys another live item already has (merge
 * into that one instead), and a change of unit once prices are recorded in the old one
 * (invariant 7). What it was is kept in `ext.renamed`.
 */
// DECISION (AP tests, 2026-12-02): only the rules read the new description (no model): a person
// writes it, and states what the category needs.
export async function renameItem(db: Db, input: RenameInput) {
  return withTenant(db, input.tenantId, async (tx) => {
    const item = await liveItem(tx, input.tenantId, input.catalogItemId);
    if (!item || item.id !== input.catalogItemId) {
      throw new MatchError("not_found", "catalog item not found");
    }
    const normalized = normalize(input.description);
    const parsed = parseNormalized(normalized);
    if (!parsed.complete) {
      throw new MatchError(
        "bad_input",
        `the description doesn't state ${parsed.missing.join(", ")}; a ${parsed.category} item needs them`,
      );
    }
    if (parsed.standardUom !== item.standardUom) {
      const [priced] = await tx
        .select({ id: priceObservation.id })
        .from(priceObservation)
        .where(
          and(
            eq(priceObservation.tenantId, input.tenantId),
            eq(priceObservation.catalogItemId, item.id),
          ),
        )
        .limit(1);
      if (priced) {
        throw new MatchError(
          "different_uom",
          `its prices are recorded per ${item.standardUom}, and this description reads per ${parsed.standardUom}; add the item anew instead`,
        );
      }
    }
    const signature = keySignature(parsed.category, parsed.attributes);
    if (signature) {
      const [other] = await tx
        .select({ id: catalogItem.id, name: catalogItem.canonicalName })
        .from(catalogItem)
        .where(
          and(
            eq(catalogItem.tenantId, input.tenantId),
            eq(catalogItem.keySignature, signature),
            isNull(catalogItem.mergedIntoId),
            ne(catalogItem.id, item.id),
          ),
        )
        .limit(1);
      if (other) {
        throw new MatchError(
          "conflict",
          `${other.name} (${other.id}) already has these key attributes; merge this item into it instead`,
        );
      }
    }
    const was = {
      name: item.canonicalName,
      category: item.category,
      attributes: item.attributes,
      standardUom: item.standardUom,
    };
    const [renamed] = await tx
      .update(catalogItem)
      .set({
        category: parsed.category,
        canonicalName: canonicalName(parsed.category, parsed.attributes, parsed.normalized),
        attributes: parsed.attributes,
        standardUom: parsed.standardUom,
        keySignature: signature,
        // Embedded from what it was: made again by the next embedding write.
        embedding: null,
        ext: sql`(${catalogItem.ext} - 'embedding') || ${JSON.stringify({
          renamed: { by: input.userId, at: new Date().toISOString(), was },
        })}::jsonb`,
      })
      .where(and(eq(catalogItem.tenantId, input.tenantId), eq(catalogItem.id, item.id)))
      .returning();
    if (!renamed) throw new MatchError("not_found", "catalog item not found");
    return {
      item: {
        id: renamed.id,
        name: renamed.canonicalName,
        category: renamed.category,
        attributes: renamed.attributes,
        standardUom: renamed.standardUom,
      },
      was,
    };
  });
}

export interface RetireInput {
  tenantId: string;
  catalogItemId: string;
  /** Why ("a discount, not an item"), kept with the mark. */
  reason?: string | undefined;
  userId: string;
}

/**
 * Retires a master item (a person's decision, from the back office; owner, 2026-12-02): marked in
 * `ext.retired`, never deleted (no DELETE grant), as a merge marks `merged_into_id`. Its key is
 * freed, and it drops out of search, matching and reports (`notRetired`, `liveItem`); its price
 * history stays, not shown. Refuses an item merged into another (retire that one) or already
 * retired.
 */
export async function retireItem(db: Db, input: RetireInput) {
  return withTenant(db, input.tenantId, async (tx) => {
    const [item] = await tx
      .select()
      .from(catalogItem)
      .where(and(eq(catalogItem.tenantId, input.tenantId), eq(catalogItem.id, input.catalogItemId)))
      .limit(1);
    if (!item) throw new MatchError("not_found", "catalog item not found");
    if (item.mergedIntoId) {
      throw new MatchError(
        "conflict",
        `this item was merged into ${item.mergedIntoId}; retire that one instead`,
      );
    }
    if (isRetired(item)) throw new MatchError("conflict", "this item is retired already");
    const retired = {
      by: input.userId,
      at: new Date().toISOString(),
      ...(input.reason ? { reason: input.reason } : {}),
    };
    await tx
      .update(catalogItem)
      .set({
        keySignature: null,
        ext: sql`coalesce(${catalogItem.ext}, '{}'::jsonb) || ${JSON.stringify({ retired })}::jsonb`,
      })
      .where(and(eq(catalogItem.tenantId, input.tenantId), eq(catalogItem.id, item.id)));
    return { item: { id: item.id, name: item.canonicalName }, retired };
  });
}

export interface RekeyInput {
  tenantId: string;
  userId: string;
  /** Write the new keys; without it nothing changes and the answer says what would. */
  apply?: boolean | undefined;
}

/**
 * Keys a client's hardware and finishes master items again the way the parsers read them now (owner,
 * 2026-12-02: commodities keyed by what makes two the same). Each item is read from its vendors'
 * wordings (its aliases, oldest first) and then its name; the first complete reading in its own
 * category and unit gives its new attributes and key. Two items that land on one key are listed to
 * merge, never merged here; an item none of its wordings key is left as it is and listed. Items
 * whose name is a charge (freight, a fee, a discount, tax) are listed to retire.
 */
// DECISION: a one-off back-office action, dry run by default, in place of a migration of keys;
// brand-matters hardware keeps its key (unchanged by the new parsers).
export async function rekeyItems(db: Db, input: RekeyInput) {
  return withTenant(db, input.tenantId, async (tx) => {
    const items = await tx
      .select()
      .from(catalogItem)
      .where(and(eq(catalogItem.tenantId, input.tenantId), isNull(catalogItem.mergedIntoId)))
      .orderBy(asc(catalogItem.createdAt), asc(catalogItem.id));
    const live = items.filter((i) => !isRetired(i));
    const ids = live
      .filter((i) => i.category === "hardware" || i.category === "finishes")
      .map((i) => i.id);
    const aliases = ids.length
      ? await tx
          .select({ id: itemAlias.catalogItemId, text: itemAlias.normalizedDescription })
          .from(itemAlias)
          .where(and(eq(itemAlias.tenantId, input.tenantId), inArray(itemAlias.catalogItemId, ids)))
          .orderBy(asc(itemAlias.createdAt))
      : [];
    const wordings = new Map<string, string[]>();
    for (const a of aliases) {
      if (a.text) wordings.set(a.id, [...(wordings.get(a.id) ?? []), a.text]);
    }
    const out = {
      applied: Boolean(input.apply),
      changed: [] as { id: string; name: string; from: string | null; to: string }[],
      unchanged: 0,
      mergePairs: [] as { fromId: string; intoId: string; name: string; intoName: string }[],
      unread: [] as { id: string; name: string; missing: string[] }[],
      charges: [] as { id: string; name: string; word: string }[],
    };
    const planned: { item: (typeof live)[number]; read: ParsedLine; signature: string }[] = [];
    const taken = new Map<string, (typeof live)[number]>();
    for (const item of live) {
      // A charge item (migration 0113) is where charges belong; a goods item named as one isn't.
      const word = item.category === "charges" ? null : notComparable(item.canonicalName);
      if (word) out.charges.push({ id: item.id, name: item.canonicalName, word });
    }
    for (const item of live) {
      if (item.category !== "hardware" && item.category !== "finishes") {
        if (item.keySignature) taken.set(item.keySignature, item);
        out.unchanged++;
        continue;
      }
      const texts = [...(wordings.get(item.id) ?? []), normalize(item.canonicalName)];
      const readings = texts.map((t) => parseNormalized(normalize(t)));
      const own = readings.filter(
        (r) => r.category === item.category && r.standardUom === item.standardUom,
      );
      const read = own.find((r) => r.complete);
      // Brand-matters hardware keeps its key; so does an item already keyed the new way.
      if (read && item.category === "hardware" && read.attributes.class !== "commodity") {
        if (item.keySignature) taken.set(item.keySignature, item);
        out.unchanged++;
        continue;
      }
      const signature = read ? keySignature(read.category, read.attributes) : null;
      if (!read || !signature) {
        if (item.keySignature) taken.set(item.keySignature, item);
        const commodity =
          item.category === "finishes" || own.some((r) => r.attributes.class === "commodity");
        if (commodity) {
          out.unread.push({
            id: item.id,
            name: item.canonicalName,
            missing: own[0]?.missing ?? readings[0]?.missing ?? [],
          });
        } else out.unchanged++;
        continue;
      }
      if (signature === item.keySignature) {
        taken.set(signature, item);
        out.unchanged++;
        continue;
      }
      planned.push({ item, read, signature });
    }
    const writes: typeof planned = [];
    for (const p of planned) {
      const into = taken.get(p.signature);
      if (into) {
        out.mergePairs.push({
          fromId: p.item.id,
          intoId: into.id,
          name: p.item.canonicalName,
          intoName: into.canonicalName,
        });
        continue;
      }
      taken.set(p.signature, p.item);
      writes.push(p);
      out.changed.push({
        id: p.item.id,
        name: p.item.canonicalName,
        from: p.item.keySignature,
        to: p.signature,
      });
    }
    if (!input.apply || writes.length === 0) return out;
    // Freed first, so two items trading keys never meet the unique index halfway.
    await tx
      .update(catalogItem)
      .set({ keySignature: null })
      .where(
        and(
          eq(catalogItem.tenantId, input.tenantId),
          inArray(
            catalogItem.id,
            writes.map((w) => w.item.id),
          ),
        ),
      );
    const at = new Date().toISOString();
    for (const w of writes) {
      await tx
        .update(catalogItem)
        .set({
          attributes: withoutPackaging(w.read.attributes),
          keySignature: w.signature,
          embedding: null,
          ext: sql`(coalesce(${catalogItem.ext}, '{}'::jsonb) - 'embedding') || ${JSON.stringify({
            rekeyed: {
              by: input.userId,
              at,
              was: { attributes: w.item.attributes, keySignature: w.item.keySignature },
            },
          })}::jsonb`,
        })
        .where(and(eq(catalogItem.tenantId, input.tenantId), eq(catalogItem.id, w.item.id)));
    }
    return out;
  });
}
