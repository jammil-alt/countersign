// Merging two catalog items (a person's decision, from the back office): the duplicate is marked
// `merged_into_id`, never deleted (no DELETE grant), and its aliases and price history follow
// the item it was merged into. Past matching decisions keep the id they named; readers resolve it
// through `merged_into_id` (store.ts liveItem). One transaction, one client.

import { type Db, withTenant } from "@countersign/db";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { catalogItem, itemAlias, priceObservation } from "../schema";
import { moveVendorItemsOnMerge } from "../vendor/store";
import { canonicalName, compareKeys, keySignature, parseNormalized } from "./keys";
import { MatchError } from "./match";
import { normalize } from "./normalize";
import { liveItem } from "./store";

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
