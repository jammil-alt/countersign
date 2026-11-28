import { describe, expect, it } from "vitest";
import { LOCALES } from "../i18n/locale";
import { ownerThreadContinued, ownerThreadHeading, ownerThreadText } from "../i18n/owner-thread";
import {
  isFollowUp,
  isOwnerQuestion,
  lookupCount,
  OWNER_ASK_SUBJECT,
  type OwnerThread,
  type OwnerThreadItem,
  OwnerThreadLine,
  ownerThreadHistory,
  ownerThreadLineKeys,
  ownerThreadLines,
  ownerThreadPart,
  readOwnerLookups,
} from "./thread";

const RUN = "00000000-0000-4000-8000-000000000001";

describe("ownerThreadPart", () => {
  it("reads the owner's question by its subject", () => {
    expect(
      ownerThreadPart({
        kind: "approval",
        subjectType: OWNER_ASK_SUBJECT,
        runId: RUN,
        payload: { question: "Which account?" },
      }),
    ).toBe("owner_ask");
  });

  it("reads the owner's change by its step's durable name", () => {
    const change = (stepId: string) =>
      ownerThreadPart({
        kind: "external_action",
        subjectType: "external_action",
        runId: RUN,
        payload: { stepId, tool: "qbo.account.create" },
      });
    expect(change("code:owner:2")).toBe("owner_change");
    expect(change("each:1:code:owner:1")).toBe("owner_change");
    expect(change("each:1:code:owner:2:change")).toBe("owner_change");
    // A step's own write, a retried one and an owner's check are not the owner's changes.
    expect(change("code")).toBeNull();
    expect(change("code:o1")).toBeNull();
    expect(change("code:owner")).toBeNull();
    // A test run's stand-in approval, never written.
    expect(
      ownerThreadPart({
        kind: "approval",
        subjectType: "run",
        runId: RUN,
        payload: { nodeId: "code:owner:1", notWritten: true, testRun: true },
      }),
    ).toBe("owner_change");
  });

  it("reads a step's question for help by its node and what it tried", () => {
    const help = (payload: Record<string, unknown>) =>
      ownerThreadPart({ kind: "request", subjectType: "run", runId: RUN, payload });
    expect(help({ nodeId: "code:help", tried: ["read the receipt"] })).toBe("step_ask");
    expect(help({ nodeId: "code:help" })).toBeNull();
    expect(help({ nodeId: "help", tried: [] })).toBeNull();
  });

  it("leaves out items of no run and every other item", () => {
    expect(
      ownerThreadPart({
        kind: "approval",
        subjectType: OWNER_ASK_SUBJECT,
        runId: null,
        payload: {},
      }),
    ).toBeNull();
    expect(
      ownerThreadPart({ kind: "approval", subjectType: "run", runId: RUN, payload: {} }),
    ).toBeNull();
  });
});

describe("isOwnerQuestion", () => {
  it("is an approval naming its review, with a question", () => {
    const payload = { mode: "approve", question: "Which?", oversight: { nodeId: "a", seq: 1 } };
    expect(isOwnerQuestion({ kind: "approval", payload })).toBe(true);
    expect(isOwnerQuestion({ kind: "request", payload })).toBe(false);
    expect(isOwnerQuestion({ kind: "approval", payload: { question: "Which?" } })).toBe(false);
  });
});

describe("lookups kept on a question", () => {
  it("counts a list, or a result's one list", () => {
    expect(lookupCount([1, 2, 3])).toBe(3);
    expect(lookupCount({ accounts: [1, 2], total: 2 })).toBe(2);
    expect(lookupCount({ a: [], b: [] })).toBeNull();
    expect(lookupCount("text")).toBeNull();
  });

  it("reads only well-formed lookups", () => {
    expect(
      readOwnerLookups({
        ownerLookups: [{ tool: "qbo.account.query", count: 3 }, { tool: "" }, "x"],
      }),
    ).toEqual([{ tool: "qbo.account.query", count: 3 }]);
    expect(readOwnerLookups({})).toEqual([]);
    expect(readOwnerLookups(null)).toEqual([]);
  });
});

const at = (min: number) => new Date(Date.UTC(2026, 10, 28, 9, min)).toISOString();

function receiptsConversation(): OwnerThreadItem[] {
  return [
    {
      id: "change",
      part: "owner_change",
      title: "Create an account in QuickBooks",
      status: "resolved",
      createdAt: at(20),
      resolvedAt: at(25),
      resolution: { approved: true },
      payload: { stepId: "code:owner:2" },
      resolvedByName: "Ana",
      change: { what: "Create an account in QuickBooks", status: "made" },
    },
    {
      id: "ask1",
      part: "owner_ask",
      title: "Before we try again: which account?",
      status: "resolved",
      createdAt: at(0),
      resolvedAt: at(10),
      resolution: { approved: true, answer: "Use a company liability account" },
      payload: { question: "Which account do we book her card to?", step: "Code the receipts" },
      resolvedByName: "Ana",
      lookups: [{ entity: "Accounts", source: "QuickBooks Online", count: 3 }],
    },
    {
      id: "ask2",
      part: "owner_ask",
      title: "Before we try again: which name?",
      status: "open",
      createdAt: at(30),
      resolvedAt: null,
      resolution: null,
      payload: { question: "What should the new account be called?", step: "Code the receipts" },
      resolvedByName: null,
    },
  ];
}

describe("ownerThreadLines", () => {
  it("puts each item's lookups, question and answer in the order they came", () => {
    const lines = ownerThreadLines(receiptsConversation());
    expect(lines.map((l) => `${l.kind}:${l.itemId}`)).toEqual([
      "looked_up:ask1",
      "asked:ask1",
      "answered:ask1",
      "change:change",
      "asked:ask2",
    ]);
    for (const l of lines) expect(OwnerThreadLine.safeParse(l).success).toBe(true);
    expect(lines[2]).toMatchObject({
      answer: "Use a company liability account",
      approved: true,
      by: "Ana",
      at: at(10),
    });
  });

  it("reads a step's question from its title, and a question nobody answered", () => {
    const lines = ownerThreadLines([
      {
        id: "help",
        part: "step_ask",
        title: "Which card is this?",
        status: "expired",
        createdAt: at(0),
        resolvedAt: null,
        resolution: null,
        payload: { nodeId: "code:help", tried: [] },
        resolvedByName: null,
      },
    ]);
    expect(lines).toEqual([
      {
        kind: "asked",
        at: at(0),
        itemId: "help",
        from: "step",
        question: "Which card is this?",
        step: null,
      },
      { kind: "unanswered", at: at(0), itemId: "help" },
    ]);
  });

  it("reads the words of a help answer and a form", () => {
    const answered = (answer: unknown) =>
      ownerThreadLines([
        {
          id: "a",
          part: "owner_ask",
          title: "t",
          status: "resolved",
          createdAt: at(0),
          resolvedAt: at(1),
          resolution: { approved: true, answer },
          payload: { question: "q" },
          resolvedByName: null,
        },
      ])[1];
    expect(answered({ answer: "The Amex", choice: "remember" })).toMatchObject({
      answer: "The Amex",
    });
    expect(answered({ account: "2100", name: "Card" })).toMatchObject({ answer: "2100, Card" });
    expect(answered(null)).toMatchObject({ answer: null, approved: true });
  });
});

describe("history and follow-ups", () => {
  const thread: OwnerThread = {
    runId: RUN,
    owner: "Pia",
    latestItemId: "ask2",
    itemIds: ["ask1", "change", "ask2"],
    lines: ownerThreadLines(receiptsConversation()),
  };

  it("shows what came before an item, its own lookups included", () => {
    expect(ownerThreadHistory(thread, "ask1").map((l) => l.kind)).toEqual(["looked_up"]);
    expect(ownerThreadHistory(thread, "ask2").map((l) => l.kind)).toEqual([
      "looked_up",
      "asked",
      "answered",
      "change",
    ]);
    expect(ownerThreadHistory(thread, "unknown")).toEqual([]);
  });

  it("keys each line apart, an item's several lookups too", () => {
    const lines = ownerThreadLines([
      {
        ...(receiptsConversation()[1] as OwnerThreadItem),
        lookups: [
          { entity: "Accounts", source: null, count: 1 },
          { entity: "Accounts", source: null, count: 2 },
        ],
      },
    ]);
    expect(ownerThreadLineKeys(lines)).toEqual([
      "ask1:looked_up:0",
      "ask1:looked_up:1",
      "ask1:asked:0",
      "ask1:answered:0",
    ]);
  });

  it("calls an item a follow-up once something was asked of a person before it", () => {
    expect(isFollowUp(thread, "ask1")).toBe(false);
    expect(isFollowUp(thread, "change")).toBe(true);
    expect(isFollowUp(thread, "ask2")).toBe(true);
  });
});

describe("ownerThreadText", () => {
  const lines = ownerThreadLines(receiptsConversation());

  it("says each line in the platform's words, under the owner's name", () => {
    expect(lines.map((l) => ownerThreadText(l, "Pia"))).toEqual([
      "Pia looked up your accounts in QuickBooks Online: 3 found",
      "Pia asked you: Which account do we book her card to?",
      "Ana answered: Use a company liability account",
      "Pia made a change after Ana approved it: Create an account in QuickBooks",
      "Pia asked you: What should the new account be called?",
    ]);
  });

  it("says we when the run has no owner, and covers every change's outcome", () => {
    const change = (status: "waiting" | "declined" | "not_made") =>
      ownerThreadText(
        { kind: "change", at: at(0), itemId: "c", what: "Create a vendor", status, by: null },
        null,
      );
    expect(change("waiting")).toBe("We proposed a change, waiting for approval: Create a vendor");
    expect(change("declined")).toBe("We proposed a change, which was declined: Create a vendor");
    expect(change("not_made")).toBe("We proposed a change, which wasn't made: Create a vendor");
    expect(
      ownerThreadText(
        {
          kind: "looked_up",
          at: at(0),
          itemId: "a",
          entity: null,
          source: null,
          count: null,
        },
        "Pia",
      ),
    ).toBe("Pia looked something up");
    expect(ownerThreadHeading(null)).toBe("Your conversation with us about this run");
  });

  it("has every line in every language, with no exclamation marks", () => {
    for (const locale of LOCALES) {
      for (const l of lines) {
        const s = ownerThreadText(l, "Pia", locale);
        expect(s.length).toBeGreaterThan(0);
        expect(s).not.toContain("!");
        expect(s).not.toContain("undefined");
      }
      expect(ownerThreadHeading("Pia", locale)).toContain("Pia");
      expect(ownerThreadContinued(locale).length).toBeGreaterThan(0);
    }
  });
});
