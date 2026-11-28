// §10.26 (v0.26): continuing a run, on its own version or on a draft fix.

import { describe, expect, it } from "vitest";
import { continuationPlan, helpTarget } from "./continuation";
import { FakeStepRunner } from "./fake-runner";
import { executeProcess, Harness, WRITE_TOOL, wf } from "./fakes.test-helper";

// v5 steps, as a version stores them (only the fields the plan reads matter here).
const read = { id: "read", kind: "do", name: "Read", doneBy: "ai", input: {} };
const check = { id: "check", kind: "do", name: "Check", doneBy: "ai", input: {} };
const route = {
  id: "route",
  kind: "fork",
  name: "Route",
  paths: [{ id: "big", name: "Big", when: { rules: [] }, steps: [check] }],
  otherwise: { id: "small", steps: [] },
};
const send = {
  id: "send",
  kind: "do",
  name: "Send",
  doneBy: "rules",
  uses: { type: "action", action: "email.send" },
  input: {},
};
const after = { id: "after", kind: "do", name: "After", doneBy: "ai", input: {} };
const line = { id: "line", kind: "do", name: "Line", doneBy: "ai", input: {} };
const each = {
  id: "each",
  kind: "for_each",
  name: "Each",
  over: "{{trigger.items}}",
  steps: [line],
};

const original = { steps: [read, route, send, after] };

describe("continuationPlan", () => {
  it("on its own version: from the failed step's resume point, reusing what came before", () => {
    expect(continuationPlan({ original, target: original, failedAt: "send" })).toEqual({
      ok: true,
      from: "send",
      reuse: ["read", "route"],
      helpAt: null,
    });
    // A failure inside a fork resumes at the fork.
    expect(continuationPlan({ original, target: original, failedAt: "check" })).toMatchObject({
      ok: true,
      from: "route",
      reuse: ["read"],
    });
  });

  it("with nothing failed and no from, goes on from the top and reuses nothing", () => {
    expect(continuationPlan({ original, target: original })).toEqual({
      ok: true,
      from: null,
      reuse: [],
      helpAt: null,
    });
  });

  it("on a draft: reuses the unchanged steps before from by id", () => {
    const fixed = { ...after, ai: { instructions: "Write the total in words." } };
    const target = { steps: [read, route, send, fixed] };
    expect(continuationPlan({ original, target, from: "after", failedAt: "after" })).toEqual({
      ok: true,
      from: "after",
      reuse: ["read", "route", "send"],
      helpAt: null,
    });
  });

  it("allows a draft to add, change and drop steps from `from` on", () => {
    const added = { id: "fix", kind: "do", name: "Fix the total", doneBy: "ai", input: {} };
    const target = { steps: [read, added, { ...route, name: "Route by total" }] };
    expect(continuationPlan({ original, target, from: "fix", failedAt: "check" })).toEqual({
      ok: true,
      from: "fix",
      reuse: ["read"],
      helpAt: null,
    });
  });

  it("refuses a from that isn't a top-level step of the target", () => {
    expect(continuationPlan({ original, target: original, from: "check" })).toMatchObject({
      ok: false,
      code: "from_missing",
      steps: ["check"],
    });
    expect(continuationPlan({ original, target: original, from: "nowhere" })).toMatchObject({
      ok: false,
      code: "from_missing",
    });
  });

  it("refuses a draft that changed a step before from", () => {
    const target = { steps: [{ ...read, name: "Read it" }, route, send, after] };
    const plan = continuationPlan({ original, target, from: "send" });
    expect(plan).toMatchObject({ ok: false, code: "changed_before_from", steps: ["read"] });
    // Going on from the changed step is fine.
    expect(continuationPlan({ original, target, from: "read" })).toMatchObject({
      ok: true,
      reuse: [],
    });
  });

  it("refuses a draft with a new step before from", () => {
    const added = { id: "fix", kind: "do", name: "Fix", doneBy: "ai", input: {} };
    const target = { steps: [read, added, route, send, after] };
    expect(continuationPlan({ original, target, from: "send" })).toMatchObject({
      ok: false,
      code: "added_before_from",
      steps: ["fix"],
    });
  });

  it("refuses a draft that dropped a step the run had before from", () => {
    const target = { steps: [read, send, after] };
    const plan = continuationPlan({ original, target, from: "send" });
    expect(plan).toMatchObject({ ok: false, code: "reused_missing", steps: ["route"] });
    expect(plan.ok ? "" : plan.message).toContain('"route"');
  });

  it("sends help to the step that failed inside from, else to from itself", () => {
    const w = { steps: [read, each, after] };
    expect(
      continuationPlan({ original: w, target: w, failedAt: "each:3:line", help: true }),
    ).toEqual({ ok: true, from: "each", reuse: ["read"], helpAt: "line" });
    expect(continuationPlan({ original: w, target: w, from: "after", help: true })).toMatchObject({
      ok: true,
      helpAt: "after",
    });
    // An earlier from than the failure: help goes to the step at from.
    expect(
      continuationPlan({ original: w, target: w, from: "read", failedAt: "after", help: true }),
    ).toMatchObject({ ok: true, from: "read", helpAt: "read" });
    expect(helpTarget(w, "each", "each:0:line:retry:1")?.id).toBe("line");
  });

  it("with help and nothing failed, goes on from the first step so it gets the help", () => {
    expect(continuationPlan({ original, target: original, help: true })).toEqual({
      ok: true,
      from: "read",
      reuse: [],
      helpAt: "read",
    });
  });

  it("refuses help for a step no AI does", () => {
    expect(
      continuationPlan({ original, target: original, failedAt: "send", help: true }),
    ).toMatchObject({ ok: false, code: "help_not_taken", steps: ["send"] });
  });
});

// The executor's side: a resume's help reaches the step it names beside its input.
const engineSteps = [
  { id: "read", kind: "skill", name: "Read", skill: "x.read", input: { doc: "a" } },
  {
    id: "each",
    kind: "for_each",
    name: "Each",
    over: "{{trigger.items}}",
    concurrency: 1,
    steps: [{ id: "line", kind: "skill", name: "Line", skill: "x.line", input: { n: "{{item}}" } }],
  },
  {
    id: "send",
    kind: "write",
    name: "Send the email",
    tool: WRITE_TOOL.id,
    input: { total: "{{steps.read.output.total}}" },
  },
  { id: "after", kind: "skill", name: "After", skill: "x.after", input: {} },
];

describe("a continuation's help", () => {
  it("is handed to the step it names, beside its input, and to no other", async () => {
    const h = new Harness();
    h.handlers.send = (req) => ({ kind: "done", output: { sent: req.input } });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({
        resume: {
          from: "send",
          of: "R-0a0b0c",
          reused: { read: { status: "succeeded", output: { total: 250 } } },
          help: { at: "after", words: "Use the total from the invoice, not the order." },
        },
      }),
      wf(engineSteps),
      { items: [] },
    );
    expect(result).toEqual({ status: "succeeded" });
    expect(h.agentCalls.map((c) => [c.nodeId, c.input])).toEqual([
      ["send", { total: 250 }],
      ["after", { help: "Use the total from the invoice, not the order." }],
    ]);
    // The step's row shows the input it ran with, help included.
    expect(h.row("after")).toMatchObject({
      input: { help: "Use the total from the invoice, not the order." },
    });
  });

  it("reaches each item of the loop it names a step in", async () => {
    const h = new Harness();
    h.handlers.send = () => ({ kind: "done", output: {} });
    await executeProcess(
      new FakeStepRunner(),
      h.context({
        resume: {
          from: "each",
          of: "R-0a0b0c",
          reused: { read: { status: "succeeded", output: { total: 5 } } },
          help: { at: "line", words: "Skip blank lines." },
        },
      }),
      wf(engineSteps),
      { items: [1, 2] },
    );
    expect(h.agentCalls.filter((c) => c.nodeId.includes("line")).map((c) => c.input)).toEqual([
      { n: 1, help: "Skip blank lines." },
      { n: 2, help: "Skip blank lines." },
    ]);
    expect(h.agentCalls.find((c) => c.nodeId === "after")?.input).toEqual({});
  });

  it("is never handed to a write's tool", async () => {
    const h = new Harness();
    h.handlers.send = () => ({ kind: "done", output: {} });
    await executeProcess(
      new FakeStepRunner(),
      h.context({
        resume: {
          from: "send",
          of: "R-0a0b0c",
          reused: { read: { status: "succeeded", output: { total: 9 } } },
          help: { at: "send", words: "Send it." },
        },
      }),
      wf(engineSteps),
      { items: [] },
    );
    expect(h.agentCalls.find((c) => c.nodeId === "send")?.input).toEqual({ total: 9 });
  });

  it("reaches the first step when the continuation goes on from it", async () => {
    const h = new Harness();
    h.handlers.read = () => ({ kind: "done", output: { total: 1 } });
    h.handlers.send = () => ({ kind: "done", output: {} });
    await executeProcess(
      new FakeStepRunner(),
      h.context({
        resume: {
          from: "read",
          of: "R-0a0b0c",
          reused: {},
          help: { at: "read", words: "Page 2." },
        },
      }),
      wf(engineSteps),
      { items: [] },
    );
    expect(h.agentCalls[0]).toMatchObject({ nodeId: "read", input: { doc: "a", help: "Page 2." } });
  });
});
