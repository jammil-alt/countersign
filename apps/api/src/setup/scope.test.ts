// "What it does" on Go live's scope (owner, 2026-11-30): told from the workflow by code, what
// starts it and each step that does work in order, never the request the Builder was given.
import type { SopView } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { DOES_STEPS, doesOf } from "./scope";

type Line = SopView["procedure"][number];

function step(
  name: string,
  purpose: string,
  over: Partial<Extract<Line, { line: "step" }>> = {},
): Line {
  return {
    line: "step",
    id: name,
    number: "1",
    depth: 0,
    workflow: null,
    name,
    kindWords: purpose,
    method: "rules",
    model: null,
    purpose,
    purposeWritten: false,
    who: null,
    approval: null,
    told: [],
    systems: [],
    data: [],
    controls: [],
    onError: null,
    byWhen: null,
    ...over,
  };
}

/** Only what `doesOf` reads: the start and the procedure. */
function sop(
  procedure: Line[],
  triggers: string[] = ["A document arrives"],
  triggersSay: SopView["start"]["triggersSay"] = [{ key: "sop.say.trigger.documentReceived" }],
): SopView {
  return {
    start: { triggers, triggersSay, hours: null, runByHand: null },
    procedure,
  } as unknown as SopView;
}

const approval = {
  level: "ask" as const,
  approvers: [],
  byWhen: null,
  ifNoAnswer: null,
  ifRejected: null,
};

describe("doesOf", () => {
  it("tells what starts it, then each step that does work, in order", () => {
    expect(
      doesOf(
        sop([
          step("Read the bill", "Reads bills from your QuickBooks Online."),
          step("Which job?", "A person answers"),
          step("Pick a path", "Chooses a path."),
          step("Check prices", "Checks each price against the vendor's contract."),
          step("Enter the bill", "Adds bills to your QuickBooks Online.", { approval }),
          step("Done", "Finishes here."),
        ]),
      ),
    ).toBe(
      "It runs when a document arrives. First it reads bills from your QuickBooks Online. " +
        "Then a person answers “Which job?” Then it checks each price against the vendor's contract. " +
        "Last, it adds bills to your QuickBooks Online, after a person signs it.",
    );
  });

  it("says a schedule as it is, and joins several starts with or", () => {
    expect(
      doesOf(
        sop(
          [step("Read", "Reads vendors from your QuickBooks Online.")],
          ["Weekdays at 9:00 AM, in Eastern Time", "Someone on your team starts it (Run now)"],
          [null, { key: "sop.say.trigger.manualTeam" }],
        ),
      ),
    ).toBe(
      "It runs weekdays at 9:00 AM, in Eastern Time or when someone on your team starts it. " +
        "First it reads vendors from your QuickBooks Online.",
    );
  });

  it("names a step by its name when the operator's words don't start with what it does", () => {
    expect(
      doesOf(
        sop([step("Flag duplicates", "To catch a bill entered twice.", { purposeWritten: true })]),
      ),
    ).toBe("It runs when a document arrives. First it does “Flag duplicates”.");
  });

  it("counts the steps past the first few", () => {
    const many = Array.from({ length: DOES_STEPS + 2 }, (_, i) =>
      step(`Step ${i + 1}`, "Reads vendors from your QuickBooks Online."),
    );
    expect(doesOf(sop(many))).toMatch(/And 2 more steps, as its SOP lists\.$/);
  });

  it("says nothing for a version with no steps, so the caller falls back", () => {
    expect(doesOf(sop([step("Done", "Finishes here.")]))).toBe("");
  });
});
