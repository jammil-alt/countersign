// ARCHITECTURE §10.26 (v0.26, build stage 3): what a draft fix to the flow keeps on existing rows.

import { describe, expect, it } from "vitest";
import {
  FLOW_FIX_PROPOSAL_SUMMARY,
  FLOW_FIX_TEST_TRIGGER,
  flowFixFingerprint,
  flowFixTestEventType,
  oversightActionToStore,
  readFlowFixTest,
  storedDecisionAction,
} from "./flow-fix";

describe("a draft fix to the flow", () => {
  it("fingerprints the failure by step path and error, not by the loop's place", () => {
    const base = { agentId: "a1", workflowSlug: "wf", errorKey: "qbo.bill.create:not_found" };
    expect(flowFixFingerprint({ ...base, nodeId: "each:3:book" })).toBe(
      flowFixFingerprint({ ...base, nodeId: "each:7:book" }),
    );
    expect(flowFixFingerprint({ ...base, nodeId: "book" })).not.toBe(
      flowFixFingerprint({ ...base, nodeId: "book", errorKey: "other" }),
    );
    // A result about to end the run short has no error: it is one failure of its own.
    expect(flowFixFingerprint({ ...base, nodeId: "code", errorKey: "" })).toContain("ends_short");
  });

  it("keeps a draft fix under its own name, and reads an early one kept as a change", () => {
    expect(oversightActionToStore("fix_flow")).toBe("fix_flow");
    expect(oversightActionToStore("retry")).toBe("retry");
    expect(
      storedDecisionAction("change", { summary: FLOW_FIX_PROPOSAL_SUMMARY, change: "x" }),
    ).toBe("fix_flow");
    expect(storedDecisionAction("change", { summary: "Another fix", change: "x" })).toBe("change");
    expect(storedDecisionAction("change", null)).toBe("change");
    expect(storedDecisionAction("stop", { summary: FLOW_FIX_PROPOSAL_SUMMARY })).toBe("stop");
  });

  it("reads which run a test run tests a fix for from its trigger", () => {
    expect(
      readFlowFixTest({ type: "manual", [FLOW_FIX_TEST_TRIGGER]: { runId: "r1", nodeId: "book" } }),
    ).toEqual({ runId: "r1", nodeId: "book" });
    expect(readFlowFixTest({ type: "manual" })).toBeNull();
    expect(readFlowFixTest(null)).toBeNull();
    expect(flowFixTestEventType("0190-ab")).toBe("flowfix-0190ab");
  });
});
