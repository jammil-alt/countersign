// v0.25 (ARCHITECTURE §10.26): one row per run's conversation with its area owner. Each question
// keeps its own item (the run waits on each), and a list shows the newest one, whose card carries
// the conversation's history; the others are folded into it.
import type { OwnerThread } from "@countersign/core";

/**
 * The items in their order (newest first, as the API sends them), each run's conversation down
 * to its first item listed; items of no conversation as they are.
 */
export function foldOwnerThreads<T extends { id: string; ownerThread?: OwnerThread | undefined }>(
  items: readonly T[],
): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const runId = item.ownerThread?.runId;
    if (!runId) return true;
    if (seen.has(runId)) return false;
    seen.add(runId);
    return true;
  });
}
