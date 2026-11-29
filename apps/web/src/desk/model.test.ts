// v0.25 (ARCHITECTURE §10.26): the Desk's pure rules for a run's conversation with its owner: one
// entry per conversation (its newest item), a link to an earlier item finds it, and the owner's
// question takes an answer in words. The back office's list folds the same way.
import type { OwnerThread } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { foldOwnerThreads } from "../inbox/threadFold";
import { type DeskItem, entriesOf, entryHolds, needOf } from "./model";

const RUN = "00000000-0000-4000-8000-0000000f0000";

const thread = (ids: string[]): OwnerThread => ({
  runId: RUN,
  owner: "Pia",
  latestItemId: ids.at(-1) as string,
  itemIds: ids,
  lines: [],
});

function item(id: string, over: Partial<DeskItem> = {}): DeskItem {
  return {
    id,
    kind: "approval",
    title: "t",
    payload: {},
    display: null,
    status: "open",
    runId: RUN,
    dueAt: null,
    createdAt: new Date().toISOString(),
    resolvedAt: null,
    resolvedBy: null,
    deliverAfter: null,
    snoozedUntil: null,
    batchKey: null,
    service: null,
    ...over,
  } as DeskItem;
}

describe("a run's conversation on the Desk", () => {
  const t = thread(["a", "b", "c"]);
  // Newest first, as the API sends them; "x" is of no conversation.
  const listed = [
    item("c", { ownerThread: t }),
    item("x"),
    item("b", { ownerThread: t, kind: "external_action" }),
    item("a", { ownerThread: t }),
  ];

  it("is one entry, its newest item, the others folded into it", () => {
    const entries = entriesOf(listed);
    expect(entries.map((e) => [e.key, e.items.map((i) => i.id), e.folded])).toEqual([
      ["c", ["c"], ["b", "a"]],
      ["x", ["x"], undefined],
    ]);
  });

  it("is found by any of its items, listed here or not", () => {
    const [conversation, other] = entriesOf([listed[0] as DeskItem, listed[1] as DeskItem]);
    if (!conversation || !other) throw new Error("no entries");
    expect(entryHolds(conversation, "a")).toBe(true);
    expect(entryHolds(conversation, "c")).toBe(true);
    expect(entryHolds(other, "a")).toBe(false);
  });

  it("asks for an answer in words on the owner's question", () => {
    const payload = { mode: "approve", question: "Which?", oversight: { nodeId: "n", seq: 1 } };
    expect(needOf({ kind: "approval", payload })).toBe("answer");
    expect(needOf({ kind: "approval", payload: { mode: "approve" } })).toBe("sign");
  });

  it("folds the back office's rows the same way", () => {
    expect(foldOwnerThreads(listed).map((i) => i.id)).toEqual(["c", "x"]);
  });
});
