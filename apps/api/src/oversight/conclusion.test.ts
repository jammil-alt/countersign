// Supervisor audit (2026-12-06): the outcome check, code only (docs/plan.md §1.261).

import { conclusionReviewDue, HYPER_CARE_RUNS, OversightSettings } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { outcomeOf } from "./conclusion";

const write = (status: string, tool = "qbo.bill.create") => ({
  id: `a-${status}`,
  tool,
  status,
  result: null,
  error: null,
});

describe("the outcome check", () => {
  it("passes a success whose changes all landed, or that made none", () => {
    expect(outcomeOf({ status: "succeeded" }, [write("done"), write("rejected")])).toEqual({
      verdict: "passed",
      reviewed: false,
      note: "The run succeeded and its 1 change to the client's tools landed.",
    });
    expect(outcomeOf({ status: "succeeded" }, []).note).toBe(
      "The run succeeded with no changes to the client's tools.",
    );
  });

  it("flags a success with a change that didn't land", () => {
    const o = outcomeOf({ status: "succeeded" }, [write("done"), write("failed", "qbo.bill.pay")]);
    expect(o.verdict).toBe("flagged");
    expect(o.note).toContain(
      "1 of its changes to the client's tools didn't land: qbo.bill.pay (failed)",
    );
  });

  it("passes a test run whose changes stay proposed, since a test run never writes", () => {
    const o = outcomeOf({ status: "succeeded" }, [write("proposed")], true);
    expect(o).toMatchObject({ verdict: "passed" });
    expect(o.note).toContain("would have made 1 change");
  });

  it("says where and why a run failed, with the supervisor's diagnosis", () => {
    expect(
      outcomeOf(
        { status: "failed", nodeId: "each", reason: "not a list", diagnosis: "Group them first." },
        [],
      ),
    ).toEqual({
      verdict: "failed",
      reviewed: false,
      note: "Failed at each: not a list\n\nThe supervisor: Group them first.",
    });
  });
});

describe("hyper care", () => {
  const s = (over: Record<string, unknown> = {}) =>
    OversightSettings.parse({ review: "failures", ...over });

  it("reads an agent's first live runs' results, then stops unless kept on", () => {
    expect(conclusionReviewDue(s(), 0)).toBe(true);
    expect(conclusionReviewDue(s(), HYPER_CARE_RUNS - 1)).toBe(true);
    expect(conclusionReviewDue(s(), HYPER_CARE_RUNS)).toBe(false);
    expect(conclusionReviewDue(s({ conclusion: "always" }), 5000)).toBe(true);
    expect(conclusionReviewDue(s({ conclusion: "off" }), 0)).toBe(false);
    expect(conclusionReviewDue(s({ review: "off" }), 0)).toBe(false);
    expect(conclusionReviewDue(undefined, 0)).toBe(false);
  });
});
