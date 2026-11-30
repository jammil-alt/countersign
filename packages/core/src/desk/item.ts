import { z } from "zod";

// What the Desk adds to an inbox item in both surfaces' lists (ARCHITECTURE §11.1, docs/plan.md
// §1.39), spread into PortalInboxItem and OpsInboxItem.
export const DESK_ITEM_FIELDS = {
  /** Approved and inside its undo window until then: the run is told after it. */
  deliverAfter: z.string().nullable().optional(),
  /** Out of "Waiting on you" until then. */
  snoozedUntil: z.string().nullable().optional(),
  /** `<run id>:<step id>`: the items one step proposed together, signed as a batch. */
  batchKey: z.string().nullable().optional(),
  /**
   * QA2 WR7: the reason the person gave with their decision (a rejection's optional "why"), from
   * the resolve body's `note`; null when none was given or the item is open.
   */
  resolutionNote: z.string().nullable().optional(),
};

/** The reason stored with an item's resolution (`resolution.note`), or null. */
export function resolutionNoteOf(resolution: unknown): string | null {
  if (typeof resolution !== "object" || resolution === null) return null;
  const note = (resolution as { note?: unknown }).note;
  return typeof note === "string" && note.trim() ? note : null;
}
