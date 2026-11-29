// v0.13 W2-I: run oversight in the executor (ARCHITECTURE §10.11; docs/plan.md §1.54, M31). The
// executor applies the agent's verdicts on the fake runner; it never calls a model.

import {
  type FlowFixTested,
  OVERSIGHT_REVIEWS,
  OversightSettings,
  type OwnerCallOutcome,
  type OwnerWatchedStep,
  processes,
  reviewsAfterSuccess,
  reviewsFailures,
  STEP_REVIEWS,
  successReviewDue,
} from "@countersign/core";
import { describe, expect, it } from "vitest";
import { endsShortAfter, endsShortOf } from "./executor";
import { FakeStepRunner } from "./fake-runner";
import { executeProcess, Harness, RUN, SKILL, WRITE_TOOL, wf } from "./fakes.test-helper";
// R6
import {
  ownerAfterSuccess,
  ownerErrorKey,
  ownerReviewRequest,
  ownerReviewsFailureOf,
  ownerStepInput,
} from "./oversight";
import type {
  FlowFixPort,
  FlowFixRequest,
  OversightPort,
  OversightRequest,
  OversightVerdict,
  OwnerCallPort,
  OwnerCallRequest,
} from "./ports";
import { inboxEventType } from "./runner";

/** A port that answers from a script, in order, and records what it was asked. */
function port(...verdicts: OversightVerdict[]) {
  const requests: OversightRequest[] = [];
  const p: OversightPort = {
    async review(req) {
      requests.push(req);
      return verdicts.shift() ?? { action: "none", reason: "script ran out" };
    },
  };
  return { port: p, requests };
}

const settings = (over: Record<string, unknown> = {}) =>
  OversightSettings.parse({ review: "failures", ...over });

const lookup = (over: Record<string, unknown> = {}) => ({
  id: "lookup",
  kind: "skill",
  name: "Find the vendor",
  skill: SKILL.id,
  input: { name: "{{trigger.vendor}}" },
  ...over,
});

const write = (over: Record<string, unknown> = {}) => ({
  id: "write",
  kind: "write",
  name: "Update the record",
  tool: WRITE_TOOL.id,
  input: { name: "{{steps.lookup.output.name}}" },
  ...over,
});

/** A lookup that fails on a name with a trailing space and finds it without one. */
function trims(h: Harness) {
  h.handlers.lookup = (req) => {
    const name = (req.input as { name: string }).name;
    return name.endsWith(" ")
      ? { kind: "failed", error: `no vendor named "${name}"` }
      : { kind: "done", output: { name } };
  };
}

// v0.26 (§10.26): a result that would send the run down a path ending short of its goal is
// reviewed before the run takes it, and the owner can make the run reach its goal in the run.
describe("a run about to end short of its goal", () => {
  /** Code the receipts, then a fork whose "nothing coded" path ends at a failed End. */
  const coding = () =>
    wf([
      lookup({ id: "code", name: "Code each receipt", input: { paidWith: "{{trigger.paid}}" } }),
      {
        id: "book",
        kind: "if",
        name: "Anything to book?",
        paths: [
          {
            id: "none",
            name: "Nothing could be coded",
            when: {
              match: "all",
              rules: [{ field: "{{steps.code.output.count}}", op: "=", value: 0 }],
            },
            steps: [{ id: "needs", kind: "stop", name: "Needs a person", status: "failed" }],
          },
        ],
        otherwise: { id: "booked", steps: [] },
      },
    ]);

  it("reviews the result, retries it with an instruction, and the run goes on", async () => {
    const h = new Harness();
    h.handlers.code = (req) => {
      const help = (req.input as { help?: string }).help;
      return { kind: "done", output: { count: help ? 2 : 0 } };
    };
    const o = port({
      action: "retry_with",
      input: { paidWith: "own card", help: "Book it as a bill to the employee." },
      note: "Nothing coded; she paid personally.",
    });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      coding(),
      { paid: "own card" },
    );
    expect(result).toEqual({ status: "succeeded" });
    expect(o.requests).toEqual([
      expect.objectContaining({
        nodeId: "code",
        cause: "checkpoint",
        output: { count: 0 },
        signals: [
          {
            kind: "ends_short",
            fork: "Anything to book?",
            path: "Nothing could be coded",
            end: "Needs a person",
          },
        ],
      }),
    ]);
    expect(h.agentCalls.at(-1)).toMatchObject({
      input: { paidWith: "own card", help: "Book it as a bill to the employee." },
    });
  });

  // Staging, 2026-11-29 (R-638fc7): the owner's instruction was refused by the step's own rules;
  // the next review hears so, instead of deciding again as if nothing had been tried.
  it("tells the next review its instruction didn't get the step to finish", async () => {
    const h = new Harness();
    h.handlers.code = () => ({ kind: "done", output: { count: 0 } });
    const o = port(
      {
        action: "retry_with",
        input: { paidWith: "own card", help: "Use account 33 as the paid-from account." },
        note: "Use A/P.",
      },
      { action: "continue", note: "Let the bookkeeper have it." },
    );
    await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      coding(),
      { paid: "own card" },
    );
    expect(o.requests).toHaveLength(2);
    expect(o.requests[0]).not.toHaveProperty("conversation");
    expect(o.requests[1]?.conversation).toEqual([
      expect.objectContaining({
        question: "You told the step: Use account 33 as the paid-from account.",
        answer: expect.stringContaining("still couldn't finish"),
      }),
    ]);
  });

  it("can correct the result instead, and the run goes on with it", async () => {
    const h = new Harness();
    let runs = 0;
    h.handlers.code = () => {
      runs++;
      return { kind: "done", output: { count: 0 } };
    };
    const o = port({ action: "correct", output: { count: 2 }, note: "Both receipts were coded." });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      coding(),
      {},
    );
    expect(result).toEqual({ status: "succeeded" });
    // The step didn't run again; its row and what the fork read are the corrected result.
    expect(runs).toBe(1);
    expect(h.row("code")?.output).toEqual({ count: 2 });
  });

  it("lets the run go on unreviewed when its result takes a path that reaches the goal", async () => {
    const h = new Harness();
    h.handlers.code = () => ({ kind: "done", output: { count: 2 } });
    const o = port();
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      coding(),
      { paid: "company card" },
    );
    expect(result).toEqual({ status: "succeeded" });
    expect(o.requests).toEqual([]);
  });

  it("ends as the plan says when the owner lets it go on", async () => {
    const h = new Harness();
    h.handlers.code = () => ({ kind: "done", output: { count: 0 } });
    const o = port({ action: "continue", note: "Nothing to book is right here." });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      coding(),
      {},
    );
    expect(result).toMatchObject({ status: "failed" });
    expect(o.requests).toHaveLength(1);
  });

  // v0.26: the goal check also looks at an End right after the step, and a fork opening a path.
  it("reviews a result the run would end on at a failed End right after it", async () => {
    const h = new Harness();
    h.handlers.code = () => ({ kind: "done", output: { count: 0 } });
    const o = port({ action: "continue", note: "Nothing to book is right." });
    await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([
        lookup({ id: "code", name: "Code each receipt", input: {} }),
        { id: "needs", kind: "stop", name: "Needs a person", status: "failed" },
      ]),
      {},
    );
    expect(o.requests[0]?.signals).toEqual([{ kind: "ends_short", end: "Needs a person" }]);
    const fork = coding().steps[1] as processes.IfStep;
    const scope = { trigger: {}, steps: {} } as never;
    const nested = {
      ...fork,
      paths: [],
      otherwise: { id: "o", steps: [fork] },
    } as processes.IfStep;
    expect(endsShortAfter(nested, "code", { count: 0 }, scope)).toMatchObject({
      kind: "ends_short",
      end: "Needs a person",
    });
    expect(endsShortAfter(nested, "code", { count: 1 }, scope)).toBeNull();
  });

  it("reads which path a result would take with the fork's own rules", () => {
    const fork = coding().steps[1] as processes.IfStep;
    const scope = { trigger: {}, steps: {} } as never;
    expect(endsShortOf(fork, "code", { count: 0 }, scope)).toMatchObject({ kind: "ends_short" });
    expect(endsShortOf(fork, "code", { count: 1 }, scope)).toBeNull();
    expect(endsShortOf({ ...fork, decide: "agent" }, "code", { count: 0 }, scope)).toBeNull();
  });
});

// v0.26 (§10.26): a step's question goes to its owner first.
describe("a step that asks how to handle a case", () => {
  const asking = (h: Harness) => {
    h.handlers.lookup = (req) => {
      const help = (req.input as { help?: string }).help;
      return help
        ? { kind: "done", output: { name: help } }
        : { kind: "done", output: { needsHelp: { question: "Which account?", tried: [] } } };
    };
  };

  it("is answered by the owner when it can, and nobody is asked", async () => {
    const h = new Harness();
    asking(h);
    const o = port({
      action: "retry_with",
      input: { name: "Acme", help: "Use account 92, Employee reimbursements." },
      note: "The chart has a reimbursements account.",
    });
    const runner = new FakeStepRunner({ onWait: "block" });
    const asked: string[] = [];
    runner.onWaitStarted = (name) => asked.push(name);
    const result = await executeProcess(
      runner,
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([lookup()]),
      { vendor: "Acme" },
    );
    expect(result).toEqual({ status: "succeeded" });
    expect(o.requests[0]).toMatchObject({
      nodeId: "lookup:help",
      cause: "checkpoint",
      signals: [{ kind: "asked_for_help", question: "Which account?" }],
      allowed: ["continue", "retry_with", "stop"],
    });
    expect(asked).toEqual([]);
    expect(h.agentCalls.at(-1)).toMatchObject({
      input: { help: "Use account 92, Employee reimbursements." },
      keyNode: "lookup:ho1",
    });
  });

  it("goes to the person when the owner passes it on", async () => {
    const h = new Harness();
    asking(h);
    const o = port({ action: "continue", note: "Only the bookkeeper knows." });
    const runner = new FakeStepRunner({ onWait: "block" });
    runner.onWaitStarted = (_name, type) =>
      runner.deliver(type, { approved: true, answer: { keep: "once", answer: "Checking." } });
    const result = await executeProcess(
      runner,
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([lookup()]),
      { vendor: "Acme" },
    );
    expect(result).toEqual({ status: "succeeded" });
    expect(o.requests).toHaveLength(1);
    expect(h.agentCalls.at(-1)).toMatchObject({
      input: { help: { from: "person", answer: "Checking." } },
    });
  });
});

// Staging, 2026-11-29 (R-5b57fd): the person's answer asked for what the step can't do (create an
// account); the re-run came back short, and the owner takes it up with the question and answer.
describe("a step's re-run after a person's answer that still comes back short", () => {
  it("goes to the owner with what was asked and answered, who can make the change", async () => {
    const h = new Harness();
    let made = false;
    h.handlers.code = (req) => {
      const help = (req.input as { help?: string }).help;
      if (!help) {
        return { kind: "done", output: { needsHelp: { question: "Which account?", tried: [] } } };
      }
      return { kind: "done", output: { count: made ? 2 : 0 } };
    };
    h.handlers["code:owner:11:change"] = () => ({
      kind: "approval",
      pending: { inboxItemId: h.approvalItem({ approved: true, by: "u-lead" }) },
    });
    h.resumeHandler = (req) => {
      made = req.resolution.approved === true;
      return { kind: "done", output: { id: "acc-9" } };
    };
    const o = port(
      { action: "continue", note: "Only the bookkeeper knows." },
      {
        action: "change",
        tool: WRITE_TOOL.id,
        input: { name: "Dana Whitfield personal card" },
        note: "The person asked for a new card account.",
      },
      {
        action: "retry_with",
        input: { paidWith: "own card", help: "Use account acc-9." },
        note: "Made it; book to it.",
      },
    );
    const runner = new FakeStepRunner({ onWait: "block" });
    runner.onWaitStarted = (_name, type) =>
      runner.deliver(type, {
        approved: true,
        answer: { keep: "once", answer: "Create a credit card account for her and use it." },
      });
    const result = await executeProcess(
      runner,
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([
        lookup({ id: "code", name: "Code each receipt", input: { paidWith: "{{trigger.paid}}" } }),
        {
          id: "book",
          kind: "if",
          name: "Anything to book?",
          paths: [
            {
              id: "none",
              name: "Nothing could be coded",
              when: {
                match: "all",
                rules: [{ field: "{{steps.code.output.count}}", op: "=", value: 0 }],
              },
              steps: [{ id: "needs", kind: "stop", name: "Needs a person", status: "failed" }],
            },
          ],
          otherwise: { id: "booked", steps: [] },
        },
      ]),
      { paid: "own card" },
    );
    expect(result).toEqual({ status: "succeeded" });
    // The step's question first (passed on), then the re-run, reviewed with what was said.
    expect(o.requests[1]).toMatchObject({
      nodeId: "code",
      seq: 11,
      cause: "checkpoint",
      conversation: [
        {
          question: "The step asked: Which account?",
          answer: "The person answered: Create a credit card account for her and use it.",
        },
      ],
    });
    expect(h.agentCalls.find((c) => c.nodeId === "code:owner:11:change")).toBeDefined();
    expect(h.agentCalls.at(-1)).toMatchObject({ input: { help: "Use account acc-9." } });
  });
});

describe("run oversight on failures", () => {
  it("changes nothing without a port, or with review off", async () => {
    for (const ctx of [{}, { oversight: { ...port(), settings: settings({ review: "off" }) } }]) {
      const h = new Harness();
      trims(h);
      const runner = new FakeStepRunner();
      const result = await executeProcess(runner, h.context(ctx), wf([lookup()]), {
        vendor: "Acme ",
      });
      expect(result).toMatchObject({ status: "failed", reason: 'no vendor named "Acme "' });
      expect(result).not.toHaveProperty("diagnosis");
      // The failed skill is asked whether it wrote anything before the run ends.
      expect(runner.names()).toEqual(["lookup", "lookup:writes"]);
    }
  });

  it("retries a transient failure with the same input and key after a wait, and finishes", async () => {
    const h = new Harness();
    let calls = 0;
    h.handlers.lookup = () =>
      ++calls === 1
        ? { kind: "failed", error: "rate limited" }
        : { kind: "done", output: { name: "Acme" } };
    const o = port({ action: "retry", after: "30 seconds", note: "A rate limit: try again." });
    const runner = new FakeStepRunner();
    const result = await executeProcess(
      runner,
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([lookup()]),
      { vendor: "Acme" },
    );
    expect(result).toEqual({ status: "succeeded" });
    expect(o.requests).toEqual([
      expect.objectContaining({
        nodeId: "lookup",
        seq: 1,
        cause: "failed",
        input: { name: "Acme" },
        error: "rate limited",
        errorKey: "skill:rate_limited",
        attempts: 1,
      }),
    ]);
    expect(runner.calls.map((c) => [c.kind, c.name])).toEqual([
      ["do", "lookup"],
      ["do", "lookup:oversee:1"],
      ["sleep", "lookup:retry:1:sleep"],
      ["do", "lookup:retry:1"],
    ]);
    // The same input and the same keys: no key node of its own.
    expect(h.agentCalls.map((c) => [c.input, c.keyNode])).toEqual([
      [{ name: "Acme" }, undefined],
      [{ name: "Acme" }, undefined],
    ]);
    // One row for the step, its second attempt.
    expect([...h.rows.values()].filter((r) => r.nodeId === "lookup")).toHaveLength(1);
    expect(h.row("lookup")).toMatchObject({ status: "succeeded", attempt: 2 });
  });

  it("runs a corrected input under its own keys, and the steps after it see the output", async () => {
    const h = new Harness();
    trims(h);
    h.handlers.write = (req) => ({ kind: "done", output: req.input });
    const o = port({
      action: "retry_with",
      input: { name: "Acme" },
      note: "The vendor name had a trailing space.",
    });
    const runner = new FakeStepRunner();
    const result = await executeProcess(
      runner,
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([lookup(), write()]),
      { vendor: "Acme " },
    );
    expect(result).toEqual({ status: "succeeded" });
    expect(h.agentCalls.map((c) => [c.nodeId, c.input, c.keyNode])).toEqual([
      ["lookup", { name: "Acme " }, undefined],
      ["lookup", { name: "Acme" }, "lookup:o1"],
      ["write", { name: "Acme" }, undefined],
    ]);
    expect(h.row("lookup")).toMatchObject({ input: { name: "Acme" }, attempt: 2 });
  });

  it("fails as before when the review makes no intervention, or the review itself fails", async () => {
    for (const p of [
      port({ action: "none", reason: "the answer did not validate" }).port,
      {
        review: async () => {
          throw new Error("database down");
        },
      } satisfies OversightPort,
    ]) {
      const h = new Harness();
      trims(h);
      const result = await executeProcess(
        new FakeStepRunner(),
        h.context({ oversight: { port: p, settings: settings() } }),
        wf([lookup(), write()]),
        { vendor: "Acme " },
      );
      expect(result).toEqual({
        status: "failed",
        reason: 'no vendor named "Acme "',
        nodeId: "lookup",
        errorKey: "skill:failed",
      });
      expect(h.agentCalls).toHaveLength(1);
    }
  });

  it("stops at two interventions per step, with the last note as the diagnosis", async () => {
    const h = new Harness();
    h.handlers.lookup = () => ({ kind: "failed", error: "timeout" });
    const o = port(
      { action: "retry", after: "1 second", note: "first" },
      { action: "retry", after: "1 second", note: "second" },
      { action: "retry", after: "1 second", note: "third" },
    );
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings({ maxPerRun: 5 }) } }),
      wf([lookup()]),
      { vendor: "Acme" },
    );
    expect(result).toMatchObject({ status: "failed", reason: "timeout", diagnosis: "second" });
    expect(o.requests.map((r) => r.seq)).toEqual([1, 2]);
    expect(h.agentCalls).toHaveLength(3);
  });

  it("stops at maxPerRun interventions in the run: the next failure fails as before", async () => {
    const h = new Harness();
    const seen = new Map<string, number>();
    const flaky = (id: string) => () => {
      const n = (seen.get(id) ?? 0) + 1;
      seen.set(id, n);
      return n === 1
        ? ({ kind: "failed", error: "timeout" } as const)
        : ({ kind: "done", output: { name: id } } as const);
    };
    for (const id of ["a", "b", "c", "d"]) h.handlers[id] = flaky(id);
    const o = port(
      ...["a", "b", "c", "d"].map(
        (id): OversightVerdict => ({ action: "retry", after: "1 second", note: id }),
      ),
    );
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf(["a", "b", "c", "d"].map((id) => lookup({ id, input: {} }))),
      {},
    );
    // The default is 3: the fourth failure in the run fails the step exactly as without oversight.
    expect(result).toEqual({
      status: "failed",
      reason: "timeout",
      nodeId: "d",
      errorKey: "skill:timeout",
    });
    expect(o.requests.map((r) => r.nodeId)).toEqual(["a", "b", "c"]);
  });

  it("reuses a stored verdict on a replay: no second review", async () => {
    const h = new Harness();
    trims(h);
    const o = port({ action: "retry_with", input: { name: "Acme" }, note: "Trimmed." });
    const runner = new FakeStepRunner();
    const ctx = h.context({ oversight: { port: o.port, settings: settings() } });
    const workflow = wf([lookup()]);
    expect(await executeProcess(runner, ctx, workflow, { vendor: "Acme " })).toEqual({
      status: "succeeded",
    });
    runner.replay();
    expect(await executeProcess(runner, ctx, workflow, { vendor: "Acme " })).toEqual({
      status: "succeeded",
    });
    expect(o.requests).toHaveLength(1);
    expect(h.agentCalls).toHaveLength(2);
    expect(runner.calls.every((c) => c.kind !== "do" || c.cached)).toBe(true);
  });

  it("reviews a thrown error too, and a stop fails the run with its diagnosis", async () => {
    const h = new Harness();
    h.handlers.lookup = () => {
      throw new Error("connection reset");
    };
    const o = port({ action: "stop", note: "The connection keeps failing; a person should look." });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([lookup()]),
      {},
    );
    expect(result).toEqual({
      status: "failed",
      reason: "connection reset",
      nodeId: "lookup",
      errorKey: "skill:failed",
      diagnosis: "The connection keeps failing; a person should look.",
    });
    expect(o.requests[0]).toMatchObject({ stepRunId: "sr-1", error: "connection reset" });
    expect(h.row("lookup")?.status).toBe("failed");
  });

  it("asks a person first: approved, it tries again", async () => {
    const h = new Harness();
    let calls = 0;
    h.handlers.lookup = () =>
      ++calls === 1 ? { kind: "failed", error: "locked" } : { kind: "done", output: {} };
    const item = h.approvalItem({ approved: true, by: "u-1" });
    const o = port({ action: "ask", inboxItemId: item, note: "Ask whether it is unlocked." });
    const runner = new FakeStepRunner();
    const result = await executeProcess(
      runner,
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([lookup()]),
      {},
    );
    expect(result).toEqual({ status: "succeeded" });
    expect(runner.names()).toEqual([
      "lookup",
      "lookup:oversee:1",
      // v0.25: with no deadline of the step's, 2 business days, worked out once.
      "lookup:oversee:1:ask:due",
      "lookup:oversee:1:ask:check",
      "lookup:oversee:1:ask:received",
      "lookup:retry:1",
    ]);
  });

  // v0.25 (§10.26): a two-way loop. An answer in words goes back to the owner, which reviews the
  // same attempt again with the conversation, then decides (here: retries with a corrected input).
  it("reviews again with a person's answer in words, then acts on it", async () => {
    const h = new Harness();
    trims(h);
    const item = h.approvalItem({ approved: true, by: "u-1", answer: "It's Acme, no space." });
    const o = port(
      {
        action: "ask",
        inboxItemId: item,
        note: "Not sure which vendor.",
        question: "Which vendor is it?",
      },
      { action: "retry_with", input: { name: "Acme" }, note: "The person named it." },
    );
    const runner = new FakeStepRunner();
    const result = await executeProcess(
      runner,
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([lookup()]),
      { vendor: "Acme " },
    );
    expect(result).toEqual({ status: "succeeded" });
    expect(o.requests).toHaveLength(2);
    expect(o.requests[0]).not.toHaveProperty("conversation");
    expect(o.requests[1]).toMatchObject({
      seq: 2,
      attempts: 1,
      conversation: [{ question: "Which vendor is it?", answer: "It's Acme, no space." }],
    });
    // No run of the step between the answer and the second review.
    expect(runner.names()).toEqual([
      "lookup",
      "lookup:oversee:1",
      // v0.25: with no deadline of the step's, 2 business days, worked out once.
      "lookup:oversee:1:ask:due",
      "lookup:oversee:1:ask:check",
      "lookup:oversee:1:ask:received",
      "lookup:oversee:2",
      "lookup:retry:2",
    ]);
  });

  it("asks a person first: declined, the step's onReject decides", async () => {
    for (const onReject of ["continue", "stop"] as const) {
      const h = new Harness();
      h.handlers.lookup = () => ({ kind: "failed", error: "locked" });
      const item = h.approvalItem();
      const o = port({ action: "ask", inboxItemId: item, note: "Ask." });
      const runner = new FakeStepRunner({ onWait: "block" });
      runner.onWaitStarted = (_name, type) => {
        if (type === inboxEventType(item)) runner.deliver(type, { approved: false, by: "u-1" });
      };
      const result = await executeProcess(
        runner,
        h.context({ oversight: { port: o.port, settings: settings() } }),
        wf([
          lookup({ checks: { approval: { onReject } } }),
          { id: "after", kind: "skill", name: "After", skill: SKILL.id, input: {} },
        ]),
        {},
      );
      if (onReject === "continue") {
        expect(result).toEqual({ status: "succeeded" });
        expect(h.row("lookup")).toMatchObject({ status: "skipped" });
        expect(h.agentCalls.map((c) => c.nodeId)).toEqual(["lookup", "after"]);
      } else {
        expect(result).toMatchObject({ status: "failed", reason: "locked", diagnosis: "Ask." });
        expect(h.agentCalls.map((c) => c.nodeId)).toEqual(["lookup"]);
      }
    }
  });

  it("follows a step's own review: off skips the review, always reviews with the agent's off", async () => {
    const off = new Harness();
    trims(off);
    const o1 = port({ action: "retry_with", input: { name: "Acme" }, note: "n" });
    await executeProcess(
      new FakeStepRunner(),
      off.context({ oversight: { port: o1.port, settings: settings() } }),
      wf([lookup({ review: "off" })]),
      { vendor: "Acme " },
    );
    expect(o1.requests).toEqual([]);

    const always = new Harness();
    trims(always);
    const o2 = port({ action: "retry_with", input: { name: "Acme" }, note: "n" });
    const result = await executeProcess(
      new FakeStepRunner(),
      always.context({ oversight: { port: o2.port } }),
      wf([lookup({ review: "always" })]),
      { vendor: "Acme " },
    );
    expect(result).toEqual({ status: "succeeded" });
    // v0.13 M32: `always` reviews the step after it succeeds too.
    expect(o2.requests.map((r) => r.cause)).toEqual(["failed", "checkpoint"]);
  });

  it("never reviews a write that waits for approval or an escalation", async () => {
    const h = new Harness();
    h.handlers.lookup = () => ({ kind: "escalated", reason: "max_cost" });
    const o = port({ action: "retry", after: "1 second", note: "n" });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([lookup()]),
      {},
    );
    expect(result).toMatchObject({ status: "failed", reason: "escalated: max_cost" });
    expect(o.requests).toEqual([]);
  });
});

// ── R6: the owner's watch (docs/plan.md §1.86, §9; ARCHITECTURE §10.14) ─────────────────────────

/** A v4 process's watched steps, parsed (defaults applied). */
const v4 = processes.Process.parse({
  schemaVersion: 4,
  triggers: [{ id: "t", on: { type: "manual", input: {} } }],
  steps: [
    { id: "find", kind: "read", name: "Find", tool: "testkit.thing.read", input: { q: "x" } },
    { id: "think", kind: "skill", name: "Think", skill: SKILL.id },
    {
      id: "each",
      kind: "for_each",
      name: "Each",
      over: "{{steps.find.output.items}}",
      steps: [{ id: "put", kind: "write", name: "Put", tool: WRITE_TOOL.id, input: { a: "1" } }],
    },
    {
      id: "talk",
      kind: "conversation",
      name: "Talk",
      with: "{{trigger.vendor}}",
      channel: "email",
      goal: "Get the price",
      deadline: { after: "1 day" },
    },
  ],
}).steps;

function step(id: string): OwnerWatchedStep {
  const all = [...v4, ...v4.flatMap((x) => (x.kind === "for_each" ? x.steps : []))];
  const s = all.find((x) => x.id === id);
  if (!s || s.kind === "for_each" || s.kind === "if") throw new Error(id);
  return s as OwnerWatchedStep;
}

describe("the owner's watch", () => {
  it("decides skill and write steps exactly as the executor's v0.13 rule does (the regression guard)", () => {
    for (const review of OVERSIGHT_REVIEWS) {
      const s = settings({ review });
      for (const stepReview of [undefined, ...STEP_REVIEWS]) {
        for (const base of [step("think"), step("put")]) {
          const st = stepReview ? { ...base, review: stepReview } : base;
          // The executor: a port, and the step's failures reviewed.
          expect(ownerReviewsFailureOf({ settings: s }, st)).toBe(reviewsFailures(s, st));
          expect(ownerReviewsFailureOf(undefined, st)).toBe(false);
          for (const checkpoint of [false, true]) {
            // No watch: an empty output asks for nothing.
            expect(
              ownerAfterSuccess({ settings: s }, st, { name: st.id, checkpoint, output: {} }),
            ).toEqual({
              review: reviewsAfterSuccess(s, st, checkpoint),
              signals: [],
              found: [],
              // Wave 6 review: why it is due, when it is.
              ...(reviewsAfterSuccess(s, st, checkpoint)
                ? { why: successReviewDue(s, st, checkpoint) }
                : {}),
            });
          }
        }
      }
    }
  });

  it("watches v4 read, skill, write and conversation steps like v3 skill and action steps", () => {
    const owner = { settings: settings() };
    for (const id of ["find", "think", "put", "talk"]) {
      expect(ownerReviewsFailureOf(owner, step(id))).toBe(true);
      expect(ownerReviewsFailureOf(owner, { ...step(id), review: "off" })).toBe(false);
      const always = { ...step(id), review: "always" as const };
      expect(
        ownerAfterSuccess(owner, always, { name: id, checkpoint: false, output: { ok: true } })
          .review,
      ).toBe(true);
    }
    // Person, notify and logic steps are never the owner's.
    expect(ownerReviewsFailureOf(owner, { kind: "person" })).toBe(false);
    expect(ownerReviewsFailureOf(owner, { kind: "for_each", review: "always" })).toBe(false);
  });

  it("asks for a review of a v4 result that is plainly off, under failures, with the signals", () => {
    const owner = { settings: settings(), watch: {} };
    const at = (output: unknown) => ({ name: "find", checkpoint: false, output });
    expect(ownerAfterSuccess(owner, step("find"), at([]))).toEqual({
      review: true,
      signals: [{ kind: "empty_output" }],
      found: [{ kind: "empty_output" }],
    });
    expect(ownerAfterSuccess(owner, step("find"), at({ items: [1] }))).toEqual({
      review: false,
      signals: [],
      found: [],
    });
    // A confer that disagreed, on a conversation.
    expect(
      ownerAfterSuccess(owner, step("talk"), {
        name: "talk",
        checkpoint: false,
        output: { price: "4.00" },
        confer: ["disagree"],
      }),
    ).toEqual({
      review: true,
      signals: [{ kind: "confer_disagreed", count: 1 }],
      found: [{ kind: "confer_disagreed", count: 1 }],
    });
    // Never under off, nor on a step set to off.
    for (const o of [{ settings: settings({ review: "off" }), watch: {} }, { watch: {} }]) {
      expect(ownerAfterSuccess(o, step("find"), at([])).review).toBe(false);
    }
    const off = { ...step("find"), review: "off" as const };
    expect(ownerAfterSuccess(owner, off, { ...at([]), checkpoint: true }).review).toBe(false);
  });

  it("compares a loop's write with that step's history, whatever the iteration", () => {
    const usual = ["100", "100", "100", "100", "100"].map((amount) => ({ amount, currency: null }));
    const owner = { settings: settings(), watch: { history: { "each:put": usual } } };
    const outlier = {
      kind: "total_outlier" as const,
      field: "total",
      amount: "5000",
      currency: null,
      median: "100",
      runs: 5,
    };
    expect(
      ownerAfterSuccess(owner, step("put"), {
        name: "each:7:put",
        checkpoint: false,
        output: { total: "5000" },
      }),
    ).toEqual({ review: true, signals: [outlier], found: [outlier] });
    expect(
      ownerAfterSuccess(owner, step("put"), {
        name: "each:8:put",
        checkpoint: false,
        output: { total: "120" },
      }).review,
    ).toBe(false);
  });

  it("builds the review request: v4 reads and writes key errors by tool, signals only after success", () => {
    expect(ownerErrorKey(step("put"), "rate limited")).toBe(`${WRITE_TOOL.id}:rate_limited`);
    expect(ownerErrorKey(step("think"), "rate limited")).toBe("skill:rate_limited");
    expect(ownerStepInput(step("talk"))).toEqual({
      with: "{{trigger.vendor}}",
      goal: "Get the price",
    });
    expect(ownerStepInput(step("find"))).toEqual({ q: "x" });
    const base = {
      run: RUN,
      step: step("put"),
      nodeId: "each:0:put",
      stepRunId: "sr",
      seq: 1,
      input: { a: "1" },
      attempts: 1,
    };
    const empty = [{ kind: "empty_output" as const }];
    const failed = ownerReviewRequest({ ...base, cause: "failed", error: "rate limited" }, empty);
    expect(failed).toMatchObject({ errorKey: `${WRITE_TOOL.id}:rate_limited` });
    expect(failed).not.toHaveProperty("signals");
    const watched = ownerReviewRequest(
      { ...base, cause: "checkpoint", error: "", output: {} },
      empty,
    );
    expect(watched).toMatchObject({ errorKey: "", signals: empty });
  });
});

// v0.25 (§10.26): the owner proposes one of the agent's writes so a step can finish; a person
// approves it, and the owner reviews the step again with what came of it.
describe("the owner's change", () => {
  /** The lookup fails until the account it needs exists. */
  function needsAccount(h: Harness) {
    let made = false;
    h.handlers.lookup = () =>
      made
        ? { kind: "done", output: { name: "Mastercard" } }
        : { kind: "failed", error: "no account named Mastercard" };
    h.handlers["lookup:owner:1:change"] = () => ({
      kind: "approval",
      pending: { inboxItemId: h.approvalItem({ approved: true, by: "u-lead" }) },
    });
    h.resumeHandler = (req) => {
      made = req.resolution.approved === true;
      return { kind: "done", output: { id: "acc-1", written: made } };
    };
  }
  const change: OversightVerdict = {
    action: "change",
    tool: WRITE_TOOL.id,
    input: { name: "Mastercard" },
    note: "The account the step books to doesn't exist.",
  };

  it("makes it as an approved external action of its own, then retries the step", async () => {
    const h = new Harness();
    needsAccount(h);
    const o = port(change, { action: "retry", after: "1 second", note: "Made it; try again." });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([lookup()]),
      { vendor: "Mastercard" },
    );
    expect(result).toEqual({ status: "succeeded" });
    // Its own node, key and row, with approval required whatever the step says.
    const made = h.agentCalls.find((c) => c.nodeId === "lookup:owner:1:change");
    expect(made).toMatchObject({
      step: { kind: "action", tool: WRITE_TOOL.id, input: { name: "Mastercard" } },
      approval: { required: "required", onReject: "continue" },
    });
    expect(h.row("lookup:owner:1:change")).toMatchObject({
      nodeType: "write",
      status: "succeeded",
    });
    expect(h.resumeCalls).toHaveLength(1);
    // Changes are offered while some are left; the next review reads what came of it.
    expect(o.requests[0]?.changes).toEqual({ left: 3 });
    expect(o.requests[1]?.changes).toEqual({ left: 2 });
    expect(o.requests[1]?.conversation?.[0]?.answer).toContain("approved it and it was made");
  });

  it("goes back to the owner when the person declines, and makes nothing", async () => {
    const h = new Harness();
    needsAccount(h);
    h.handlers["lookup:owner:1:change"] = () => ({
      kind: "approval",
      pending: { inboxItemId: h.approvalItem({ approved: false, by: "u-lead" }) },
    });
    const o = port(change, { action: "stop", note: "They said no." });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([lookup()]),
      { vendor: "Mastercard" },
    );
    expect(result).toMatchObject({ status: "failed" });
    expect(o.requests[1]?.conversation?.[0]?.answer).toContain("declined the change");
  });
});

// v0.25 (§10.26): the loop's limits. A step counts once toward `maxPerRun` however many moves its
// loop makes; every decision, lookup and change is one of the run's 12 moves.
describe("the owner's loop limits", () => {
  it("lets one step's loop go on past maxPerRun, which counts steps, not moves", async () => {
    const h = new Harness();
    trims(h);
    const item = h.approvalItem({ approved: true, by: "u-1", answer: "It's Acme, no space." });
    const o = port(
      { action: "ask", inboxItemId: item, note: "Which vendor?", question: "Which vendor?" },
      { action: "retry_with", input: { name: "Acme" }, note: "The person named it." },
    );
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings({ maxPerRun: 1 }) } }),
      wf([lookup()]),
      { vendor: "Acme " },
    );
    expect(result).toEqual({ status: "succeeded" });
    expect(o.requests).toHaveLength(2);
  });

  it("stops reviewing once the run's moves are used, counting lookups", async () => {
    const h = new Harness();
    h.handlers.lookup = () => ({ kind: "failed", error: "locked" });
    const o = port({
      action: "retry",
      after: "1 second",
      note: "Try again.",
      lookups: 12,
    });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      wf([lookup()]),
      {},
    );
    expect(result).toMatchObject({ status: "failed" });
    // The first review's 12 lookups and its retry used the run's moves: no second review.
    expect(o.requests).toHaveLength(1);
  });
});

// v0.26 (§10.26, build stage 3): when nothing inside the plan can reach the run's goal, the owner
// drafts a fix to the flow; the run waits for the draft's test run, then ends to go on on the
// draft, or the owner reviews again with why the draft wasn't used.
describe("the owner's draft fix to the flow", () => {
  const fixFlow: OversightVerdict = {
    action: "fix_flow",
    fix: "Add a step that makes the vendor before looking it up.",
    note: "The plan has no path for a vendor that doesn't exist yet.",
    sources: ["run-0"],
  };
  const retry: OversightVerdict = { action: "retry", after: "1 second", note: "Maybe passing." };

  /** A port that drafts as scripted and reports the test run's states in turn. */
  function fixPort(drafted: Awaited<ReturnType<FlowFixPort["draft"]>>, ...states: FlowFixTested[]) {
    const drafts: FlowFixRequest[] = [];
    const looks: { testRunId: string; stepRunId: string }[] = [];
    const p: FlowFixPort = {
      async draft(req) {
        drafts.push(req);
        return drafted;
      },
      async tested(req) {
        looks.push({ testRunId: req.testRunId, stepRunId: req.stepRunId });
        return states.length > 1 ? (states.shift() as FlowFixTested) : (states[0] as FlowFixTested);
      },
    };
    return { port: p, drafts, looks };
  }
  const ok = {
    ok: true as const,
    versionId: "v-draft",
    version: 4,
    testRunId: "0192f7a0-0000-7000-8000-0000000000aa",
    from: "lookup",
  };
  const failingLookup = (h: Harness) => {
    h.handlers.lookup = () => ({ kind: "failed", error: "no vendor named Acme" });
  };

  it("drafts after a retry failed again, waits for the test, and ends to go on on the draft", async () => {
    const h = new Harness();
    failingLookup(h);
    const o = port(retry, fixFlow);
    const f = fixPort(ok, { status: "running" }, { status: "succeeded" });
    const runner = new FakeStepRunner();
    const result = await executeProcess(
      runner,
      h.context({ oversight: { port: o.port, settings: settings() }, flowFix: f.port }),
      wf([lookup()]),
      { vendor: "Acme" },
    );
    // The run ends here, cleanly, to go on on the draft: apps/api starts the continuation.
    expect(result).toMatchObject({
      status: "cancelled",
      reason: "continued_on_draft",
      nodeId: "lookup",
      continueOn: {
        versionId: "v-draft",
        from: "lookup",
        testRunId: ok.testRunId,
        nodeId: "lookup",
        seq: 2,
        stepName: "Find the vendor",
        fix: fixFlow.action === "fix_flow" ? fixFlow.fix : "",
        tested: { status: "succeeded" },
      },
    });
    // Never on a failure's first review: the smallest fix first.
    expect(o.requests[0]?.flowFix).toBeUndefined();
    expect(o.requests[1]?.flowFix).toEqual({ left: 1 });
    // The draft keeps its own row, and the port was given the evidence.
    const row = h.row("lookup:owner:2:fix");
    expect(row).toMatchObject({ nodeType: "flow_fix", status: "succeeded" });
    expect(f.drafts[0]).toMatchObject({
      nodeId: "lookup",
      seq: 2,
      stepRunId: row?.id,
      cause: "failed",
      error: "no vendor named Acme",
      fix: "Add a step that makes the vendor before looking it up.",
      sources: ["run-0"],
    });
    // Looked once, waited a round (the event never came), looked again.
    expect(f.looks).toHaveLength(2);
    expect(runner.names("wait")).toContain("lookup:owner:2:fix:wait:1");
  });

  it("wakes on the test run's end event", async () => {
    const h = new Harness();
    failingLookup(h);
    const o = port(retry, fixFlow);
    const f = fixPort(ok, { status: "running" }, { status: "succeeded" });
    const runner = new FakeStepRunner({ onWait: "block" });
    let woken = "";
    runner.onWaitStarted = (_name, type) => {
      woken = type;
      runner.deliver(type, { status: "succeeded" });
    };
    const result = await executeProcess(
      runner,
      h.context({ oversight: { port: o.port, settings: settings() }, flowFix: f.port }),
      wf([lookup()]),
      { vendor: "Acme" },
    );
    expect(result).toMatchObject({ status: "cancelled", reason: "continued_on_draft" });
    expect(woken).toBe("flowfix-0192f7a00000700080000000000000aa");
  });

  it("gives a refused draft back to the owner, who reviews again, and drafts once per run", async () => {
    const h = new Harness();
    failingLookup(h);
    const o = port(retry, fixFlow, { action: "stop", note: "Nothing else to do." });
    const f = fixPort({
      ok: false,
      reason: "the draft adds a connection the agent doesn't have",
    });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() }, flowFix: f.port }),
      wf([lookup()]),
      { vendor: "Acme" },
    );
    expect(result).toMatchObject({ status: "failed" });
    expect(o.requests[2]?.conversation?.at(-1)).toEqual({
      question:
        "You drafted a fix to the flow: Add a step that makes the vendor before looking it up.",
      answer: "The draft wasn't used: the draft adds a connection the agent doesn't have",
    });
    // The run's one draft is used.
    expect(o.requests[2]?.flowFix).toBeUndefined();
    expect(h.row("lookup:owner:2:fix")).toMatchObject({ status: "failed" });
    expect(f.looks).toHaveLength(0);
  });

  it("doesn't go on on a draft whose test run failed", async () => {
    const h = new Harness();
    failingLookup(h);
    const o = port(retry, fixFlow, { action: "stop", note: "The fix didn't hold." });
    const f = fixPort(ok, { status: "failed", reason: "the step after it failed" });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() }, flowFix: f.port }),
      wf([lookup()]),
      { vendor: "Acme" },
    );
    expect(result).toMatchObject({ status: "failed" });
    expect(result.continueOn).toBeUndefined();
    expect(o.requests[2]?.conversation?.at(-1)?.answer).toBe(
      "The draft wasn't used: its test run on this run's inputs failed: the step after it failed",
    );
    expect(h.row("lookup:owner:2:fix")).toMatchObject({ status: "failed" });
  });

  it("is offered on a result about to end the run short, and never without a port", async () => {
    const coding = () =>
      wf([
        lookup({ id: "code", name: "Code each receipt", input: {} }),
        {
          id: "book",
          kind: "if",
          name: "Anything to book?",
          paths: [
            {
              id: "none",
              name: "Nothing could be coded",
              when: {
                match: "all",
                rules: [{ field: "{{steps.code.output.count}}", op: "=", value: 0 }],
              },
              steps: [{ id: "needs", kind: "stop", name: "Needs a person", status: "failed" }],
            },
          ],
          otherwise: { id: "booked", steps: [] },
        },
      ]);
    for (const withPort of [true, false]) {
      const h = new Harness();
      h.handlers.code = () => ({ kind: "done", output: { count: 0 } });
      const o = port({ action: "continue", note: "It really is nothing." });
      const f = fixPort(ok, { status: "succeeded" });
      await executeProcess(
        new FakeStepRunner(),
        h.context({
          oversight: { port: o.port, settings: settings() },
          ...(withPort ? { flowFix: f.port } : {}),
        }),
        coding(),
        {},
      );
      expect(o.requests[0]?.flowFix).toEqual(withPort ? { left: 1 } : undefined);
    }
  });
});

// v0.25 (§10.26, build stage 4): the owner calls another of the client's processes. The run waits
// for the called run's end, and what came of it goes back to the owner, who reviews again.
describe("the owner's call of another process", () => {
  const CALLED = "0192f7a0-0000-7000-8000-0000000000cc";
  const call: OversightVerdict = {
    action: "call",
    process: "ledger/create-account",
    agentId: "0192f7a0-0000-7000-8000-0000000000f1",
    agentName: "Ledger",
    workflowName: "Create an account",
    input: { name: "Mastercard" },
    note: "Ledger makes accounts; the step needs one.",
  };
  const retry: OversightVerdict = { action: "retry", after: "1 second", note: "It exists now." };

  /** A port that starts as scripted and reports the called run's states in turn. */
  function callPort(
    started: Awaited<ReturnType<OwnerCallPort["start"]>>,
    ...states: OwnerCallOutcome[]
  ) {
    const starts: OwnerCallRequest[] = [];
    const looks: string[] = [];
    const p: OwnerCallPort = {
      async start(req) {
        starts.push(req);
        return started;
      },
      async outcome(req) {
        looks.push(req.calledRunId);
        return states.length > 1
          ? (states.shift() as OwnerCallOutcome)
          : (states[0] as OwnerCallOutcome);
      },
    };
    return { port: p, starts, looks };
  }
  /** The lookup fails until the called process has made the account. */
  function needsAccount(h: Harness, made: () => boolean) {
    h.handlers.lookup = () =>
      made()
        ? { kind: "done", output: { name: "Mastercard" } }
        : { kind: "failed", error: "no account named Mastercard" };
  }

  it("starts it, waits for it to end, gives the owner what came of it, and retries", async () => {
    const h = new Harness();
    const c = callPort(
      { ok: true, runId: CALLED },
      { status: "running" },
      { status: "succeeded", output: { accountId: "92" }, sources: ["rec-9"] },
    );
    needsAccount(h, () => c.looks.length >= 2);
    const o = port(call, retry);
    const runner = new FakeStepRunner();
    const result = await executeProcess(
      runner,
      h.context({ oversight: { port: o.port, settings: settings() }, ownerCall: c.port }),
      wf([lookup()]),
      { vendor: "Mastercard" },
    );
    expect(result).toEqual({ status: "succeeded" });
    // Offered while calls are left; started once, under the call's own durable name.
    expect(o.requests[0]?.calls).toEqual({ left: 3 });
    expect(o.requests[1]?.calls).toEqual({ left: 2 });
    expect(c.starts).toEqual([
      {
        run: RUN,
        nodeId: "lookup:owner:1:call",
        process: "ledger/create-account",
        input: { name: "Mastercard" },
      },
    ]);
    // Looked once, waited a round (the event never came), looked again.
    expect(c.looks).toEqual([CALLED, CALLED]);
    expect(runner.names("wait")).toContain("lookup:owner:1:call:wait:1");
    // What came of it reached the next review, as data.
    expect(o.requests[1]?.conversation?.[0]).toEqual({
      question:
        'You called Create an account on Ledger (ledger/create-account) with {"name":"Mastercard"}',
      answer:
        'Create an account on Ledger ran and finished. What it gave: {"accountId":"92"}. Its sources: rec-9.',
    });
    // Its own row keeps what was called and what came of it.
    expect(h.row("lookup:owner:1:call")).toMatchObject({
      nodeType: "owner_call",
      status: "succeeded",
      output: {
        process: "ledger/create-account",
        agentName: "Ledger",
        test: false,
        calledRunId: CALLED,
        outcome: { status: "succeeded", output: { accountId: "92" } },
      },
      summary: "Started Create an account on Ledger: done",
    });
  });

  it("wakes on the called run's end event", async () => {
    const h = new Harness();
    const c = callPort({ ok: true, runId: CALLED }, { status: "running" }, { status: "failed" });
    h.handlers.lookup = () => ({ kind: "failed", error: "no account named Mastercard" });
    const o = port(call, { action: "stop", note: "Ledger couldn't make it." });
    const runner = new FakeStepRunner({ onWait: "block" });
    let woken = "";
    runner.onWaitStarted = (_name, type) => {
      woken = type;
      runner.deliver(type, { status: "failed" });
    };
    const result = await executeProcess(
      runner,
      h.context({ oversight: { port: o.port, settings: settings() }, ownerCall: c.port }),
      wf([lookup()]),
      {},
    );
    expect(result).toMatchObject({ status: "failed" });
    expect(woken).toBe("ownercall-0192f7a00000700080000000000000cc");
    // A called run that failed is one more fact for the owner, not the end of the loop.
    expect(o.requests[1]?.conversation?.[0]?.answer).toBe(
      "Create an account on Ledger ran and failed.",
    );
  });

  it("in a test run starts nothing and records what it would have called", async () => {
    const h = new Harness({ ...RUN, mode: "test" });
    const c = callPort({ ok: true, runId: CALLED }, { status: "succeeded" });
    h.handlers.lookup = () => ({ kind: "failed", error: "no account named Mastercard" });
    const o = port(call, { action: "stop", note: "Nothing to do in a test." });
    await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() }, ownerCall: c.port }),
      wf([lookup()]),
      {},
    );
    expect(c.starts).toHaveLength(0);
    expect(c.looks).toHaveLength(0);
    expect(h.row("lookup:owner:1:call")).toMatchObject({
      nodeType: "owner_call",
      status: "succeeded",
      output: { test: true, outcome: { status: "test" }, input: { name: "Mastercard" } },
      summary: "Would start Create an account on Ledger (test run, nothing started)",
    });
    expect(o.requests[1]?.conversation?.[0]?.answer).toMatch(/test run.*nothing was started/);
  });

  it("gives a refused call back to the owner, who reviews again", async () => {
    const h = new Harness();
    const c = callPort({ ok: false, reason: "calls go at most 3 deep, so this one didn't start" });
    h.handlers.lookup = () => ({ kind: "failed", error: "no account named Mastercard" });
    const o = port(call, { action: "stop", note: "Can't call it." });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() }, ownerCall: c.port }),
      wf([lookup()]),
      {},
    );
    expect(result).toMatchObject({ status: "failed" });
    expect(c.looks).toHaveLength(0);
    expect(h.row("lookup:owner:1:call")).toMatchObject({
      status: "failed",
      output: { outcome: { status: "not_started" } },
      summary: "Couldn't start Create an account on Ledger",
    });
    expect(o.requests[1]?.conversation?.[0]?.answer).toBe(
      "The call didn't start: calls go at most 3 deep, so this one didn't start.",
    );
  });

  it("calls at most 3 times in the run, each one of its moves, and never without a port", async () => {
    const h = new Harness();
    const c = callPort({ ok: true, runId: CALLED }, { status: "failed" });
    h.handlers.lookup = () => ({ kind: "failed", error: "no account named Mastercard" });
    const o = port(call, call, call, { action: "stop", note: "Enough." });
    await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() }, ownerCall: c.port }),
      wf([lookup()]),
      {},
    );
    expect(c.starts.map((s) => s.nodeId)).toEqual([
      "lookup:owner:1:call",
      "lookup:owner:2:call",
      "lookup:owner:3:call",
    ]);
    expect(o.requests.map((r) => r.calls)).toEqual([
      { left: 3 },
      { left: 2 },
      { left: 1 },
      undefined,
    ]);

    // Without a port, calls are never offered: the review is asked as before.
    const plain = new Harness();
    plain.handlers.lookup = () => ({ kind: "failed", error: "no account named Mastercard" });
    const p = port({ action: "stop", note: "No." });
    await executeProcess(
      new FakeStepRunner(),
      plain.context({ oversight: { port: p.port, settings: settings() } }),
      wf([lookup()]),
      {},
    );
    expect(p.requests[0]?.calls).toBeUndefined();
  });

  it("stops calling once the run's moves are used", async () => {
    const h = new Harness();
    const c = callPort({ ok: true, runId: CALLED }, { status: "failed" });
    h.handlers.lookup = () => ({ kind: "failed", error: "no account named Mastercard" });
    // The first review's 11 lookups and its call use the run's 12 moves: no second review.
    const o = port({ ...call, lookups: 11 }, { action: "stop", note: "Never asked." });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() }, ownerCall: c.port }),
      wf([lookup()]),
      {},
    );
    expect(result).toMatchObject({ status: "failed" });
    expect(c.starts).toHaveLength(1);
    expect(o.requests).toHaveLength(1);
  });
});
