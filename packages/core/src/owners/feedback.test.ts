// Owner, 2026-11-28: feedback on the owner's work in a run goes into its notes, under one heading.
import { describe, expect, it } from "vitest";
import { OWNER_NOTES_MAX } from "./definition";
import { appendOwnerFeedback, OWNER_FEEDBACK_HEADING, ownerFeedbackLine } from "./feedback";

const line = ownerFeedbackLine({
  date: "2026-11-28",
  run: "R-2bd972",
  step: "Code each receipt",
  verdict: "wrong",
  text: "  Book personally paid receipts\n as a bill to the employee. ",
});

describe("feedback on the owner's work", () => {
  it("says when, which run and step, the verdict and the words", () => {
    expect(line).toBe(
      "- 2026-11-28, run R-2bd972, Code each receipt (wrong call): Book personally paid receipts as a bill to the employee.",
    );
    expect(
      ownerFeedbackLine({ date: "2026-11-28", run: "R-1", verdict: "right", text: "Good." }),
    ).toBe("- 2026-11-28, run R-1 (right call): Good.");
  });

  it("starts the heading at the end of the notes, once", () => {
    expect(appendOwnerFeedback("", line)).toBe(`${OWNER_FEEDBACK_HEADING}\n\n${line}\n`);
    const once = appendOwnerFeedback("Acme books fuel to Automobile.\n\n", line) ?? "";
    expect(once).toBe(`Acme books fuel to Automobile.\n\n${OWNER_FEEDBACK_HEADING}\n\n${line}\n`);
    const twice = appendOwnerFeedback(once, "- second");
    expect(twice).toBe(`${once.trimEnd()}\n- second\n`);
  });

  it("adds under the heading even when other sections follow it", () => {
    const notes = `Intro\n\n${OWNER_FEEDBACK_HEADING}\n\n- first\n\n## Vendors\n\nAcme is slow.`;
    expect(appendOwnerFeedback(notes, "- second")).toBe(
      `Intro\n\n${OWNER_FEEDBACK_HEADING}\n\n- first\n- second\n\n## Vendors\n\nAcme is slow.\n`,
    );
  });

  it("refuses to grow the notes past their limit", () => {
    expect(appendOwnerFeedback("x".repeat(OWNER_NOTES_MAX - 10), line)).toBeNull();
  });
});
