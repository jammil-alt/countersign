import type { AgentBundle, processes } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { failureText } from "../screens/RunView";
import { fieldText, processStepDetail, rulesText, stepCountWords, workflowStats } from "./describe";

const names = new Map([["0193-step", "Review the record"]]);

describe("rule and failure text", () => {
  it("names the step a rule's field comes from instead of its id", () => {
    expect(fieldText("{{steps.0193-step.output.needsFix}}", names)).toBe(
      "Review the record · needs fix",
    );
    expect(fieldText("{{steps.0193-step.output}}", names)).toBe("Review the record output");
    expect(fieldText("{{trigger.amount}}", names)).toBe("trigger · amount");
    // An unknown step keeps its path.
    expect(fieldText("{{steps.other.output.x}}", names)).toBe("steps.other.output.x");
    expect(
      rulesText(
        {
          match: "any",
          rules: [
            { field: "{{steps.0193-step.output.needsFix}}", op: "=", value: true },
            { field: "{{trigger.total}}", op: "exists" },
          ],
        },
        names,
      ),
    ).toBe("Review the record · needs fix = true or trigger · total exists");
  });

  it("says which step failed and why, not the stored JSON", () => {
    expect(failureText({ nodeId: "0193-step", reason: "no model is configured" }, names)).toBe(
      "Review the record failed: no model is configured",
    );
    expect(failureText({ nodeId: "loop:2:0193-step", reason: "x" }, names)).toBe(
      "Review the record failed: x",
    );
    expect(failureText({ message: "boom" }, names)).toBe("boom");
    expect(failureText({ other: 1 }, names)).toBe('{"other":1}');
    expect(failureText(null, names)).toBeNull();
  });
});

// Wave 3b (web): a v4 write with no approval check waits for the default approver (invariant 8).
describe("a v4 step's detail line", () => {
  const write = (checks?: processes.Checks): processes.Step => ({
    id: "w",
    kind: "write",
    name: "Update the bill",
    tool: "qbo.bill.update",
    input: {},
    ...(checks ? { checks } : {}),
  });
  const approval = (required: "required" | "not_required"): processes.Checks => ({
    approval: { required, mode: "in_turn", ifNoAnswer: "stop", onReject: "stop" },
  });

  it("says a write with no approval check needs approval", () => {
    expect(processStepDetail(write())).toContain("needs approval");
    expect(processStepDetail(write(approval("required")))).toContain("needs approval");
    expect(processStepDetail(write(approval("not_required")))).toContain("on its own");
    // Where the registry says the tool writes only our own records, the gate doesn't ask.
    expect(processStepDetail(write(), { changesClientTool: () => false })).not.toContain(
      "approval",
    );
    expect(processStepDetail(write(), { changesClientTool: () => true })).toContain(
      "needs approval",
    );
  });

  it("counts a Fork as a fork and its nested steps", () => {
    const workflow = {
      schemaVersion: 5,
      triggers: [{ id: "t", on: { type: "manual", input: { type: "object" } } }],
      outputs: [],
      steps: [
        {
          id: "i",
          kind: "fork",
          name: "Big?",
          paths: [
            {
              id: "p",
              name: "Big",
              when: { match: "all", rules: [] },
              steps: [{ id: "w", kind: "wait", name: "Wait", for: "1 day" }],
            },
          ],
          otherwise: { id: "o", steps: [] },
        },
      ],
    } as unknown as AgentBundle["workflows"][number]["workflow"];
    const workflows = [{ slug: "a", name: "A", enabled: true, workflow }];
    expect(workflowStats({ workflows })).toEqual({ steps: 2, forks: 1, skills: 0, workflows: 1 });
  });

  // S4.9 (QA TP1): 14, 18 and 13 steps for one agent: the agent's count adds up every workflow.
  it("labels an agent's count by the workflows it adds up", () => {
    expect(stepCountWords({ steps: 18, workflows: 3 })).toBe("18 steps in 3 workflows");
    expect(stepCountWords({ steps: 14, workflows: 1 })).toBe("14 steps");
    expect(stepCountWords({ steps: 1, workflows: 1 })).toBe("1 step");
  });
});
