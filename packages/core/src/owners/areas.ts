// v0.19 (ARCHITECTURE §10.15, docs/plan.md §1.117): the business areas an owner oversees, and the
// area a client agent's process belongs to. The database keeps the same list (`OWNER_AREAS` in
// packages/db's schema); a db test holds them equal.

import { z } from "zod";

export const OWNER_AREAS = [
  "purchasing",
  "sales",
  "receivables",
  "bookkeeping",
  "marketing",
  "general",
] as const;
export const OwnerArea = z.enum(OWNER_AREAS);
export type OwnerArea = z.infer<typeof OwnerArea>;

/** Where no area is set or found. */
export const DEFAULT_OWNER_AREA: OwnerArea = "general";

/**
 * The pack each area's data lives in, for reading a template's `requiresPacks`. Only packs that are
 * an area's are named; `general` has none.
 */
// DECISION (O2): materials is Purchasing's pack (ARCHITECTURE §12.0); bookkeeping, marketing and
// sales (docs/plan.md §1.164) are their own. Receivables has no pack yet, so a template reaches it
// only by `area`.
const AREA_OF_PACK: Readonly<Record<string, OwnerArea>> = {
  materials: "purchasing",
  bookkeeping: "bookkeeping",
  marketing: "marketing",
  sales: "sales",
  // §1.232: the Close pack extends the Bookkeeping area.
  close: "bookkeeping",
  // Plan entry §1.233: the AP pack extends the Purchasing area (its base is `materials`).
  ap: "purchasing",
};

/**
 * The business area an action's area id (or the pack it comes from) belongs to; null for the shared
 * records, `general` and anything unknown.
 */
export function ownerAreaOf(id: string | null | undefined): OwnerArea | null {
  if (!id) return null;
  const area = OwnerArea.safeParse(id);
  if (area.success) return area.data === DEFAULT_OWNER_AREA ? null : area.data;
  return AREA_OF_PACK[id] ?? null;
}

/**
 * The area a client agent's process belongs to: the operator's choice on the agent row, else the
 * template's declared area, else its one area pack, else the one area of the actions its v5
 * workflows use, else `general` (docs/plan.md §1.117; agent setup AS2, plan §8 "Area").
 */
// DECISION (AS2, 2026-11-30): the actions' areas are read only when no pack names an area, so an
// agent whose area a pack already gave keeps it; actions in two areas (Purchasing and Bookkeeping)
// say nothing, as two packs do. A copy made with an area has it on its row (`set`), so it never
// falls to General.
export function processArea(input: {
  /** `agent.area`, set by the operator. */
  set?: string | null | undefined;
  /** The template's (or the agent's own) `definition.area`. */
  declared?: string | null | undefined;
  requiresPacks?: readonly string[] | undefined;
  /**
   * The areas of the actions its v5 workflows use (`steps.workflowActionAreas`): an area's id, or
   * the pack an action comes from. The shared records count for none.
   */
  actionAreas?: readonly string[] | undefined;
}): OwnerArea {
  const set = OwnerArea.safeParse(input.set);
  if (set.success) return set.data;
  const declared = OwnerArea.safeParse(input.declared);
  if (declared.success) return declared.data;
  const packs = [
    ...new Set((input.requiresPacks ?? []).map((p) => AREA_OF_PACK[p]).filter((a) => !!a)),
  ];
  if (packs.length > 0) return packs.length === 1 && packs[0] ? packs[0] : DEFAULT_OWNER_AREA;
  const actions = [
    ...new Set((input.actionAreas ?? []).map(ownerAreaOf).filter((a): a is OwnerArea => !!a)),
  ];
  return actions.length === 1 && actions[0] ? actions[0] : DEFAULT_OWNER_AREA;
}
