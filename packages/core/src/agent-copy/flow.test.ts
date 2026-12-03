import { describe, expect, it } from "vitest";
import type { AgentBundle } from "../schemas/agent";
import type { Step } from "../steps/schema";
import { bundle, edit } from "../testing/fixtures";
import { type FlowChangeKind, flowChanges } from "./flow";

const kinds = (a: AgentBundle, b: AgentBundle): FlowChangeKind[] =>
  flowChanges(a, b)
    .map((c) => c.kind)
    .sort();
const top = (b: AgentBundle) => b.workflows[0]?.workflow.steps as Step[];
const find = (b: AgentBundle, id: string): Step => {
  const hit = JSON.stringify(b) && collect(top(b)).find((s) => s.id === id);
  if (!hit) throw new Error(id);
  return hit;
};
const collect = (steps: Step[]): Step[] =>
  steps.flatMap((s) => [
    s,
    ...(s.kind === "fork"
      ? [...s.paths.flatMap((p) => collect(p.steps)), ...collect(s.otherwise.steps)]
      : s.kind === "for_each" || s.kind === "repeat"
        ? collect(s.steps)
        : []),
  ]);
const base = bundle();

describe("flowChanges: settings pass", () => {
  it("is empty for the same bundle", () => {
    expect(flowChanges(base, base)).toEqual([]);
  });

  it("is empty when a step's settings change", () => {
    const b = edit(base, (d) => {
      const s1 = find(d, "s1");
      s1.name = "Read it";
      s1.purpose = "Read the invoice";
      (s1 as Extract<Step, { kind: "do" }>).input = { documentId: "x" };
      s1.checks = { approval: { required: "required", mode: "all", ifNoAnswer: "stop" } } as never;
      s1.review = { mode: "always" } as never;
      const s3 = find(d, "s3") as Extract<Step, { kind: "do" }>;
      s3.person = { ...(s3.person as NonNullable<typeof s3.person>), question: "Sure?" };
      const s6 = find(d, "s6") as Extract<Step, { kind: "do" }>;
      s6.ai = { text: "Be brief", model: { id: "claude-haiku-4-5" } } as never;
      const path = (find(d, "s2") as Extract<Step, { kind: "fork" }>).paths[0];
      if (!path) throw new Error("path");
      path.name = "Large";
      path.when = { match: "all", rules: [{ field: "{{trigger.total}}", op: ">", value: 900 }] };
      (find(d, "s5") as Extract<Step, { kind: "for_each" }>).concurrency = 3;
    });
    expect(flowChanges(base, b)).toEqual([]);
  });

  it("is empty for agent settings, a workflow on or off and a trigger's timing", () => {
    const b = edit(base, (d) => {
      d.definition.permissions.mode = "act";
      d.definition.identity.name = "Other";
      const w = d.workflows[0];
      if (!w) throw new Error("workflow");
      w.enabled = false;
      w.name = "Intake 2";
    });
    expect(flowChanges(base, b)).toEqual([]);
    const sched = edit(base, (d) => {
      const w = d.workflows[0];
      if (w) w.workflow.triggers = [{ id: "t1", on: { type: "schedule", cron: "0 9 * * *" } }];
    });
    const later = edit(sched, (d) => {
      const t = d.workflows[0]?.workflow.triggers[0];
      if (t?.on.type === "schedule") {
        t.on.cron = "0 10 * * *";
        t.on.tz = "America/Chicago";
        t.on.skipHolidays = true;
      }
    });
    expect(flowChanges(sched, later)).toEqual([]);
  });

  it("is empty when a skill's pinned version changes", () => {
    const a = edit(base, (d) => {
      (find(d, "s6") as Extract<Step, { kind: "do" }>).uses = {
        type: "skill",
        skill: "test.summarize@1",
      };
    });
    const b = edit(a, (d) => {
      (find(d, "s6") as Extract<Step, { kind: "do" }>).uses = {
        type: "skill",
        skill: "test.summarize@2",
      };
    });
    expect(flowChanges(a, b)).toEqual([]);
  });

  it("is empty when a Match's thresholds change but its profile stays", () => {
    const withMatch = edit(base, (d) => {
      top(d)[0] = {
        id: "s1",
        name: "Match",
        kind: "do",
        doneBy: "rules",
        uses: { type: "match", match: { to: "vendors", type: "exact" } },
        input: {},
      } as never;
    });
    const b = edit(withMatch, (d) => {
      const u = (find(d, "s1") as Extract<Step, { kind: "do" }>).uses;
      if (u?.type === "match") u.match.confidenceThreshold = 80;
    });
    expect(flowChanges(withMatch, b)).toEqual([]);
  });
});

describe("flowChanges: the flow", () => {
  it("steps added", () => {
    const b = edit(base, (d) => {
      top(d).push({ id: "n1", name: "N", kind: "wait", for: "1 day" } as Step);
    });
    expect(flowChanges(base, b)).toEqual([
      expect.objectContaining({ kind: "step_added", workflow: "intake", id: "n1" }),
    ]);
  });

  it("a step added inside a fork path, an otherwise and a for each", () => {
    const b = edit(base, (d) => {
      const fork = find(d, "s2") as Extract<Step, { kind: "fork" }>;
      fork.paths[0]?.steps.push({ id: "a1", name: "A", kind: "wait", for: "1 day" } as Step);
      fork.otherwise.steps.push({ id: "a2", name: "A", kind: "wait", for: "1 day" } as Step);
      (find(d, "s5") as Extract<Step, { kind: "for_each" }>).steps.push({
        id: "a3",
        name: "A",
        kind: "wait",
        for: "1 day",
      } as Step);
    });
    expect(kinds(base, b)).toEqual(["step_added", "step_added", "step_added"]);
  });

  it("steps removed, nested ones too", () => {
    const b = edit(base, (d) => {
      top(d).pop();
      (find(d, "s2") as Extract<Step, { kind: "fork" }>).otherwise.steps = [];
    });
    expect(
      flowChanges(base, b)
        .map((c) => [c.kind, c.id])
        .sort(),
    ).toEqual([
      ["step_removed", "s4"],
      ["step_removed", "s7"],
    ]);
  });

  it("a step moved within its list", () => {
    const b = edit(base, (d) => {
      top(d).push(top(d).shift() as Step);
    });
    expect(flowChanges(base, b)).toEqual([
      expect.objectContaining({ kind: "step_moved", id: "s1" }),
    ]);
  });

  it("a step moved into another container", () => {
    const b = edit(base, (d) => {
      const s7 = top(d).pop() as Step;
      (find(d, "s5") as Extract<Step, { kind: "for_each" }>).steps.push(s7);
    });
    expect(flowChanges(base, b)).toEqual([
      expect.objectContaining({ kind: "step_moved", id: "s7" }),
    ]);
  });

  it("an added step shifts nothing else", () => {
    const b = edit(base, (d) => {
      top(d).splice(1, 0, { id: "n1", name: "N", kind: "wait", for: "1 day" } as Step);
    });
    expect(kinds(base, b)).toEqual(["step_added"]);
  });

  it("a step's kind", () => {
    const b = edit(base, (d) => {
      const i = top(d).findIndex((s) => s.id === "s7");
      top(d)[i] = { id: "s7", name: "Attach", kind: "wait", for: "1 day" } as Step;
    });
    expect(flowChanges(base, b)).toEqual([
      expect.objectContaining({ kind: "step_kind", id: "s7" }),
    ]);
  });

  it("what a Do step uses: its action, skill, Match profile, and who does it", () => {
    const action = edit(base, (d) => {
      (find(d, "s7") as Extract<Step, { kind: "do" }>).uses = {
        type: "action",
        action: "qbo.bill.create",
      };
    });
    expect(kinds(base, action)).toEqual(["step_uses"]);
    const skill = edit(base, (d) => {
      (find(d, "s6") as Extract<Step, { kind: "do" }>).uses = {
        type: "skill",
        skill: "test.itemize",
      };
    });
    expect(kinds(base, skill)).toEqual(["step_uses"]);
    const by = edit(base, (d) => {
      (find(d, "s6") as Extract<Step, { kind: "do" }>).doneBy = "rules";
    });
    expect(kinds(base, by)).toEqual(["step_uses"]);
    const withMatch = edit(base, (d) => {
      top(d)[0] = {
        id: "s1",
        name: "Match",
        kind: "do",
        doneBy: "rules",
        uses: { type: "match", match: { to: "vendors", type: "exact" } },
        input: {},
      } as never;
    });
    const other = edit(withMatch, (d) => {
      const u = (find(d, "s1") as Extract<Step, { kind: "do" }>).uses;
      if (u?.type === "match") u.match.to = "vendor-items";
    });
    expect(kinds(withMatch, other)).toEqual(["step_uses"]);
  });

  it("a Loop's saved Loop and reads", () => {
    const loop = edit(base, (d) => {
      top(d).push({
        id: "l1",
        name: "Look",
        kind: "loop",
        goal: "Find it",
        reads: ["qbo.bill.get"],
      } as never);
    });
    const reads = edit(loop, (d) => {
      (find(d, "l1") as Extract<Step, { kind: "loop" }>).reads = ["qbo.bill.get", "qbo.vendor.get"];
    });
    expect(kinds(loop, reads)).toEqual(["step_uses"]);
    const settings = edit(loop, (d) => {
      (find(d, "l1") as Extract<Step, { kind: "loop" }>).maxTurns = 5;
    });
    expect(flowChanges(loop, settings)).toEqual([]);
  });

  it("where a handoff points: its agent, workflow and step", () => {
    const hand = edit(base, (d) => {
      top(d).push({
        id: "h1",
        name: "Hand",
        kind: "handoff",
        to: { agent: "b", step: "x1", workflow: "w" },
      } as never);
    });
    for (const to of [
      { agent: "c", step: "x1", workflow: "w" },
      { agent: "b", step: "x2", workflow: "w" },
      { agent: "b", step: "x1", workflow: "v" },
      { agent: "b", step: "x1" },
    ]) {
      const b = edit(hand, (d) => {
        (find(d, "h1") as Extract<Step, { kind: "handoff" }>).to = to as never;
      });
      expect(kinds(hand, b)).toEqual(["step_target"]);
    }
    const waits = edit(hand, (d) => {
      (find(d, "h1") as Extract<Step, { kind: "handoff" }>).input = { a: "1" };
    });
    expect(flowChanges(hand, waits)).toEqual([]);
  });

  it("another agent running a Do step", () => {
    const b = edit(base, (d) => {
      (find(d, "s7") as Extract<Step, { kind: "do" }>).agent = "other";
    });
    expect(kinds(base, b)).toEqual(["step_target"]);
  });

  it("workflows added and removed", () => {
    const added = edit(base, (d) => {
      const w = d.workflows[0];
      if (w) d.workflows.push({ ...JSON.parse(JSON.stringify(w)), slug: "second" });
    });
    expect(flowChanges(base, added)).toEqual([
      expect.objectContaining({ kind: "workflow_added", workflow: "second" }),
    ]);
    expect(flowChanges(added, base)).toEqual([
      expect.objectContaining({ kind: "workflow_removed", workflow: "second" }),
    ]);
  });

  it("triggers added, removed and of another kind", () => {
    const added = edit(base, (d) => {
      d.workflows[0]?.workflow.triggers.push({ id: "t2", on: { type: "command", command: "go" } });
    });
    expect(kinds(base, added)).toEqual(["trigger_added"]);
    expect(kinds(added, base)).toEqual(["trigger_removed"]);
    const kind = edit(base, (d) => {
      const w = d.workflows[0];
      if (w) w.workflow.triggers = [{ id: "t1", on: { type: "command", command: "go" } }];
    });
    expect(kinds(base, kind)).toEqual(["trigger_kind"]);
  });

  it("a handoff trigger listening to another agent", () => {
    const a = edit(base, (d) => {
      const w = d.workflows[0];
      if (w) w.workflow.triggers = [{ id: "t1", on: { type: "handoff", from: { agent: "a" } } }];
    });
    const b = edit(a, (d) => {
      const t = d.workflows[0]?.workflow.triggers[0];
      if (t?.on.type === "handoff") t.on.from.agent = "z";
    });
    expect(kinds(a, b)).toEqual(["trigger_source"]);
  });

  it("outputs added, removed, of another kind, or naming another action", () => {
    const save = {
      id: "o1",
      name: "Saved",
      kind: "save",
      fields: [],
      action: { action: "materials.vendor_items.register", input: {} },
    } as never;
    const withOut = edit(base, (d) => {
      d.workflows[0]?.workflow.outputs.push(save);
    });
    expect(kinds(base, withOut)).toEqual(["output_added"]);
    expect(kinds(withOut, base)).toEqual(["output_removed"]);
    const other = edit(withOut, (d) => {
      const o = d.workflows[0]?.workflow.outputs[0];
      if (o?.action) o.action.action = "qbo.bill.create";
    });
    expect(kinds(withOut, other)).toEqual(["output_target"]);
    const kind = edit(withOut, (d) => {
      const o = d.workflows[0]?.workflow.outputs[0];
      if (o) o.kind = "nothing";
    });
    expect(kinds(withOut, kind)).toEqual(["output_kind"]);
    const name = edit(withOut, (d) => {
      const o = d.workflows[0]?.workflow.outputs[0];
      if (o) o.name = "Renamed";
    });
    expect(flowChanges(withOut, name)).toEqual([]);
  });

  it("a fork's paths added, removed and reordered", () => {
    const fork = (b: AgentBundle) => find(b, "s2") as Extract<Step, { kind: "fork" }>;
    const two = edit(base, (d) => {
      fork(d).paths.push({
        id: "p2",
        name: "Small",
        when: { match: "all", rules: [] },
        steps: [],
      } as never);
    });
    expect(kinds(base, two)).toEqual(["path_added"]);
    expect(kinds(two, base)).toEqual(["path_removed"]);
    const swapped = edit(two, (d) => {
      fork(d).paths.reverse();
    });
    expect(kinds(two, swapped)).toEqual(["path_moved"]);
  });

  it("says what changed in plain words, with the workflow and step", () => {
    const b = edit(base, (d) => {
      top(d).pop();
    });
    const [c] = flowChanges(base, b);
    expect(c).toEqual({
      kind: "step_removed",
      workflow: "intake",
      id: "s7",
      detail: "A do step was removed.",
    });
  });

  it("what an End delivers is flow", () => {
    const withOutputs = (outputs: string[]) =>
      edit(base, (d) => {
        top(d).push({ id: "e1", name: "Done", kind: "end", outputs, status: "succeeded" } as Step);
      });
    expect(kinds(withOutputs(["a", "b"]), withOutputs(["b", "a"]))).toEqual([]);
    expect(kinds(withOutputs(["a"]), withOutputs(["a", "b"]))).toEqual(["step_target"]);
  });
});
