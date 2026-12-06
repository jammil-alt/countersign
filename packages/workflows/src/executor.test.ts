import { describe, expect, it } from "vitest";
import {
  FOR_EACH_MAX_ITEMS,
  FOR_EACH_STEP_BUDGET,
  jsonBytes,
  pool,
  STEP_OUTPUT_MAX_BYTES,
} from "./executor";
import { FakeStepRunner } from "./fake-runner";
import { executeProcess, Harness, RUN, SKILL, WRITE_TOOL, wf } from "./fakes.test-helper";
import { inboxEventType } from "./runner";

/** Lets other pending work run (no timers: this package has no Node or DOM types). */
async function later(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

const person = (over: Record<string, unknown> = {}) => ({
  id: "ok",
  kind: "person",
  name: "Approve the order",
  mode: "approve",
  assignee: "client_admin",
  title: "Approve {{trigger.what}}",
  payload: { amount: "{{trigger.amount}}" },
  deadline: { after: "2 days", ifNoAnswer: "stop" },
  ...over,
});

const action = (over: Record<string, unknown> = {}) => ({
  id: "write",
  kind: "write",
  name: "Update the record",
  tool: WRITE_TOOL.id,
  input: { name: "{{trigger.what}}" },
  ...over,
});

describe("skill and action steps", () => {
  it("resolves inputs, passes outputs on, writes step_runs with summaries", async () => {
    const h = new Harness();
    h.handlers.read = () => ({
      kind: "done",
      output: { lines: 3, vendor: "Acme" },
      costUsd: "0.0100",
    });
    h.handlers.write = (req) => ({ kind: "done", output: req.input });
    const runner = new FakeStepRunner();
    const result = await executeProcess(
      runner,
      h.context({
        catalog: { skills: { [SKILL.id]: SKILL }, tools: { [WRITE_TOOL.id]: WRITE_TOOL } },
      }),
      wf([
        {
          id: "read",
          kind: "skill",
          name: "Read",
          skill: SKILL.id,
          input: { doc: "{{trigger.doc}}" },
        },
        action({
          input: { name: "{{steps.read.output.vendor}}", n: "{{steps.read.output.lines}}" },
        }),
      ]),
      { doc: "d-1", what: "x" },
    );
    expect(result).toEqual({ status: "succeeded" });
    expect(h.agentCalls.map((c) => [c.nodeId, c.input])).toEqual([
      ["read", { doc: "d-1" }],
      ["write", { name: "Acme", n: 3 }],
    ]);
    // Steps without an approval setting still pass the default: required.
    expect(h.agentCalls[0]?.approval.required).toBe("required");
    expect(h.agentCalls[1]?.approval.required).toBe("required");
    expect(h.row("read")).toMatchObject({
      nodeType: "skill",
      skillRef: SKILL.id,
      status: "succeeded",
      summary: "Read 3 lines from Acme",
      costUsd: "0.0100",
    });
    expect(h.row("write")?.summary).toBe("Updated Acme");
    expect(runner.names()).toEqual(["read", "write"]);
  });

  it("falls back to the client label when there is no summary template", async () => {
    const h = new Harness();
    await executeProcess(
      new FakeStepRunner(),
      h.context(),
      wf([
        {
          id: "s",
          kind: "skill",
          name: "Check",
          skill: "x.y",
          client: { visible: true, label: "Checked prices" },
        },
      ]),
      {},
    );
    expect(h.row("s")?.summary).toBe("Checked prices: done");
  });

  it("waits for an approval, then resumes the agent with the resolution", async () => {
    const h = new Harness();
    const item = h.approvalItem();
    h.handlers.write = () => ({
      kind: "approval",
      pending: { inboxItemId: item, state: { ea: 1 } },
    });
    const runner = new FakeStepRunner({ onWait: "block" });
    runner.onWaitStarted = (_name, type) => {
      expect(h.row("write")?.status).toBe("waiting");
      runner.deliver(type, { approved: true, by: "u-1" });
    };
    const result = await executeProcess(
      runner,
      h.context(),
      wf([
        action(),
        {
          id: "after",
          kind: "skill",
          name: "After",
          skill: "x.y",
          input: { w: "{{steps.write.output.written}}" },
        },
      ]),
      { what: "x" },
    );
    expect(result.status).toBe("succeeded");
    expect(runner.calls.find((c) => c.kind === "wait")).toMatchObject({
      name: "write:approval:1:wait",
      type: inboxEventType(item),
      timeout: "7 days",
    });
    expect(h.resumeCalls[0]).toMatchObject({
      nodeId: "write",
      pending: { inboxItemId: item, state: { ea: 1 } },
      resolution: { approved: true, by: "u-1" },
    });
    expect(h.row("write")?.status).toBe("succeeded");
    expect(h.agentCalls.at(-1)?.input).toEqual({ w: true });
    // The run records that it took the resolution, so nothing re-sends its event.
    expect(h.items.get(item)?.received).toBe(1);
    expect(runner.names()).toContain("write:approval:1:received");
  });

  it("checks the item before waiting, so an early resolution isn't missed", async () => {
    const h = new Harness();
    const item = h.approvalItem({ approved: true, by: "u-2" });
    h.handlers.write = () => ({ kind: "approval", pending: { inboxItemId: item } });
    const runner = new FakeStepRunner();
    const result = await executeProcess(runner, h.context(), wf([action()]), { what: "x" });
    expect(result.status).toBe("succeeded");
    expect(runner.names("wait")).toEqual([]);
    expect(runner.names()).toContain("write:approval:1:check");
    expect(h.resumeCalls[0]?.resolution).toMatchObject({ approved: true, by: "u-2" });
    expect(h.items.get(item)?.received).toBe(1);
  });

  it("stops the run on a rejected write unless the step continues", async () => {
    for (const onReject of ["stop", "continue"] as const) {
      const h = new Harness();
      const item = h.approvalItem({ approved: false, by: "u-3" });
      h.handlers.write = () => ({ kind: "approval", pending: { inboxItemId: item } });
      const result = await executeProcess(
        new FakeStepRunner(),
        h.context(),
        wf([
          action({ checks: { approval: { onReject } } }),
          {
            id: "next",
            kind: "notify",
            name: "N",
            notify: { to: ["client_admin"], message: "hi" },
          },
        ]),
        { what: "x" },
      );
      expect(h.row("write")).toMatchObject({
        status: "skipped",
        summary: "Update the record: not approved",
      });
      if (onReject === "stop") {
        expect(result).toEqual({ status: "cancelled", reason: "rejected", nodeId: "write" });
        expect(h.sent).toHaveLength(0);
      } else {
        expect(result.status).toBe("succeeded");
        expect(h.sent).toHaveLength(1);
      }
    }
  });

  it("names a waiting or rejected write by what it does, not by the done label", async () => {
    const labelled = action({ client: { visible: true, label: "Updated the record" } });
    const waiting = new Harness();
    waiting.handlers.write = () => ({
      kind: "approval",
      pending: { inboxItemId: waiting.approvalItem() },
    });
    await executeProcess(
      new FakeStepRunner({ onWait: "timeout" }),
      waiting.context(),
      wf([labelled]),
      {
        what: "x",
      },
    );
    expect(waiting.row("write")?.updates.map((u) => u.summary)).toContain(
      "Update the record: waiting for approval",
    );
    expect(waiting.row("write")?.summary).toBe("Update the record: not approved");
  });

  it("treats an approval that times out as not approved and expires the item", async () => {
    const h = new Harness();
    const item = h.approvalItem();
    h.handlers.write = () => ({ kind: "approval", pending: { inboxItemId: item } });
    const runner = new FakeStepRunner({ onWait: "timeout" });
    const result = await executeProcess(
      runner,
      h.context(),
      wf([action({ checks: { approval: { approvers: [{ deadline: { after: "1 hour" } }] } } })]),
      { what: "x" },
    );
    expect(result).toMatchObject({ status: "cancelled", reason: "rejected" });
    expect(runner.calls.find((c) => c.kind === "wait")).toMatchObject({ timeout: "1 hour" });
    expect(h.items.get(item)?.expired).toBe(true);
    expect(h.items.get(item)?.received).toBe(0);
    expect(h.resumeCalls[0]?.resolution.approved).toBe(false);
  });

  it("waits out a yes given inside its undo window when the approval's time runs out", async () => {
    const h = new Harness();
    const item = h.approvalItem();
    h.handlers.write = () => ({ kind: "approval", pending: { inboxItemId: item } });
    // Signed before the deadline, still inside its undo window when the wait ran out.
    let held = true;
    const runner = new FakeStepRunner({ onWait: "timeout" });
    const sleep = runner.sleep.bind(runner);
    runner.sleep = async (name, duration) => {
      await sleep(name, duration);
      held = false;
    };
    const result = await executeProcess(
      runner,
      h.context({
        inbox: {
          ...h.inbox,
          resolution: async () => (held ? null : { approved: true, by: "user-1" }),
          heldFor: async () => (held ? 30 : 0),
        },
      }),
      wf([action({ checks: { approval: { approvers: [{ deadline: { after: "1 hour" } }] } } })]),
      { what: "x" },
    );
    expect(result).toMatchObject({ status: "succeeded" });
    expect(runner.calls.find((c) => c.kind === "sleep")).toMatchObject({
      duration: "31 seconds",
    });
    expect(h.resumeCalls[0]?.resolution).toMatchObject({ approved: true, by: "user-1" });
  });

  it("waits out a second window when a yes is taken back and given again inside the first", async () => {
    const h = new Harness();
    const item = h.approvalItem();
    h.handlers.write = () => ({ kind: "approval", pending: { inboxItemId: item } });
    // Undone and signed again during the first hold: a new window, then the yes stands.
    let sleeps = 0;
    const runner = new FakeStepRunner({ onWait: "timeout" });
    const sleep = runner.sleep.bind(runner);
    runner.sleep = async (name, duration) => {
      await sleep(name, duration);
      sleeps += 1;
    };
    const result = await executeProcess(
      runner,
      h.context({
        inbox: {
          ...h.inbox,
          resolution: async () => (sleeps >= 2 ? { approved: true, by: "user-1" } : null),
          heldFor: async () => (sleeps >= 2 ? 0 : 30),
        },
      }),
      wf([action({ checks: { approval: { approvers: [{ deadline: { after: "1 hour" } }] } } })]),
      { what: "x" },
    );
    expect(result).toMatchObject({ status: "succeeded" });
    expect(sleeps).toBe(2);
    expect(h.resumeCalls[0]?.resolution).toMatchObject({ approved: true, by: "user-1" });
  });

  it("tells a skill step's work when it is the platform's retry of it", async () => {
    const h = new Harness();
    let tries = 0;
    h.handlers.s = () => {
      tries += 1;
      if (tries === 1) throw new Error("the Worker stopped");
      return { kind: "done", output: { ok: true } };
    };
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ stepConfig: { retries: { limit: 2, delay: "1 second" } } }),
      wf([{ id: "s", kind: "skill", name: "Check", skill: SKILL.id, input: {} }]),
      {},
    );
    expect(result).toMatchObject({ status: "succeeded" });
    expect(h.agentCalls.map((c) => (c as { retried?: boolean }).retried)).toEqual([
      undefined,
      true,
    ]);
  });

  it("ends as not approved when a yes inside its undo window is taken back", async () => {
    const h = new Harness();
    const item = h.approvalItem();
    h.handlers.write = () => ({ kind: "approval", pending: { inboxItemId: item } });
    // Undone inside the window: the item is open again once it has passed.
    let resolved = true;
    const runner = new FakeStepRunner({ onWait: "timeout" });
    const sleep = runner.sleep.bind(runner);
    runner.sleep = async (name, duration) => {
      await sleep(name, duration);
      resolved = false;
    };
    let expired = 0;
    const result = await executeProcess(
      runner,
      h.context({
        inbox: {
          ...h.inbox,
          resolution: async () => null,
          heldFor: async () => (resolved ? 30 : null),
          expire: async () => {
            expired += 1;
          },
        },
      }),
      wf([action({ checks: { approval: { approvers: [{ deadline: { after: "1 hour" } }] } } })]),
      { what: "x" },
    );
    expect(result).toMatchObject({ status: "cancelled", reason: "rejected" });
    // Once at the deadline (it was answered then) and again once it was open again.
    expect(expired).toBe(2);
    expect(h.resumeCalls[0]?.resolution.approved).toBe(false);
  });

  it("keeps asking while an agent-mode skill proposes more writes", async () => {
    const h = new Harness();
    const first = h.approvalItem({ approved: true, by: null });
    const second = h.approvalItem({ approved: true, by: null });
    h.handlers.s = () => ({ kind: "approval", pending: { inboxItemId: first } });
    h.resumeHandler = (req) =>
      req.pending.inboxItemId === first
        ? { kind: "approval", pending: { inboxItemId: second } }
        : { kind: "done", output: { writes: 2 } };
    const runner = new FakeStepRunner();
    const result = await executeProcess(
      runner,
      h.context(),
      wf([{ id: "s", kind: "skill", name: "S", skill: "x.y" }]),
      {},
    );
    expect(result.status).toBe("succeeded");
    expect(runner.names().filter((n) => n.endsWith(":resume"))).toEqual([
      "s:approval:1:resume",
      "s:approval:2:resume",
    ]);
    expect(h.row("s")?.output).toEqual({ writes: 2 });
  });

  // P-6 (docs/plan.md §1.68): a conversation taken over withdraws the item it waited on, which is
  // no decision; a person who ends it turns the step down, so its onReject applies.
  it("reads a withdrawn item as no decision, and a step a person declined as its onReject", async () => {
    const h = new Harness();
    const withdrawn = h.approvalItem({ approved: false, by: "u-4", withdrawn: true });
    const answer = h.approvalItem({ approved: true, by: "u-4", answer: { qty: 2 } });
    h.handlers.s = () => ({ kind: "approval", pending: { inboxItemId: withdrawn } });
    h.resumeHandler = (req) =>
      req.pending.inboxItemId === withdrawn
        ? { kind: "approval", pending: { inboxItemId: answer, waitingFor: "answer" } }
        : { kind: "done", output: { result: req.resolution.answer } };
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context(),
      wf([{ id: "s", kind: "skill", name: "S", skill: "x.y" }]),
      {},
    );
    expect(result.status).toBe("succeeded");
    expect(h.row("s")).toMatchObject({ status: "succeeded", output: { result: { qty: 2 } } });

    for (const onReject of ["stop", "continue"] as const) {
      const e = new Harness();
      e.handlers.s = () => ({ kind: "done", output: { outcome: "declined" }, declined: true });
      const ended = await executeProcess(
        new FakeStepRunner(),
        e.context(),
        wf([
          { id: "s", kind: "skill", name: "S", skill: "x.y", checks: { approval: { onReject } } },
          {
            id: "next",
            kind: "notify",
            name: "N",
            notify: { to: ["client_admin"], message: "hi" },
          },
        ]),
        {},
      );
      expect(e.row("s")?.status).toBe("skipped");
      if (onReject === "stop") {
        expect(ended).toEqual({ status: "cancelled", reason: "rejected", nodeId: "s" });
        expect(e.sent).toHaveLength(0);
      } else {
        expect(ended.status).toBe("succeeded");
        expect(e.sent).toHaveLength(1);
      }
    }
  });

  it("in a test run never waits on a write: it records what would have happened", async () => {
    const h = new Harness({ ...RUN, mode: "test" });
    const item = h.approvalItem();
    h.handlers.write = (req) => {
      expect(req.run.mode).toBe("test");
      return { kind: "approval", pending: { inboxItemId: item }, output: { wouldUpdate: "x" } };
    };
    const runner = new FakeStepRunner();
    const result = await executeProcess(runner, h.context(), wf([action()]), { what: "x" });
    expect(result.status).toBe("succeeded");
    expect(runner.names("wait")).toEqual([]);
    expect(h.resumeCalls).toHaveLength(0);
    expect(h.row("write")).toMatchObject({
      status: "succeeded",
      output: { wouldUpdate: "x" },
      summary: "Would update the record (test run, not written)",
    });
  });

  // Owner, 2026-11-27: a Sandbox test run with people in it ("Ask me").
  describe("a test run with people in it", () => {
    const PEOPLE: typeof RUN = { ...RUN, mode: "test", testPeople: { by: "u-op" } };
    // As apps/api answers it: the write asked of the test person, and once approved, not made.
    const asked = (h: Harness, resolution: { approved: boolean; by: string | null } | null) => {
      const item = h.approvalItem(resolution);
      h.handlers.write = () => ({
        kind: "approval",
        pending: { inboxItemId: item },
        output: { wouldHaveDone: true },
      });
      h.resumeHandler = (req) =>
        req.resolution.approved === true
          ? { kind: "done", output: { wouldHaveDone: true, actionId: "ea-1" }, notWritten: true }
          : { kind: "done", output: null };
      return item;
    };

    it("waits for the test person's approval, and an approved write is still not written", async () => {
      const h = new Harness(PEOPLE);
      // Open until the test person answers, while the run waits.
      const item = asked(h, null);
      const runner = new FakeStepRunner({ onWait: "block" });
      runner.onWaitStarted = (_name, type) =>
        runner.deliver(type, { approved: true, answer: null, by: "u-op" });
      const result = await executeProcess(
        runner,
        h.context({ catalog: { tools: { [WRITE_TOOL.id]: WRITE_TOOL } } }),
        wf([
          action({
            checks: {
              approval: { approvers: [{ who: "client_admin" }, { who: "operator" }], mode: "all" },
            },
          }),
        ]),
        { what: "x" },
      );
      expect(result.status).toBe("succeeded");
      // It waited for the answer, and the one answer decided for every approver.
      expect(runner.calls.filter((c) => c.kind === "wait").map((c) => c.type)).toEqual([
        inboxEventType(item),
      ]);
      expect(runner.names().filter((n) => n.endsWith(":resume"))).toEqual([
        "write:approval:1:resume",
      ]);
      expect(h.resumeCalls).toHaveLength(1);
      expect(h.resumeCalls[0]?.pending.inboxItemId).toBe(item);
      expect(h.row("write")).toMatchObject({
        status: "succeeded",
        output: { wouldHaveDone: true },
        summary: "Would update the record (test run, not written)",
      });
    });

    it("takes the rejected path when the test person rejects", async () => {
      const h = new Harness(PEOPLE);
      asked(h, { approved: false, by: "u-op" });
      const runner = new FakeStepRunner();
      const result = await executeProcess(
        runner,
        h.context(),
        wf([
          action({ checks: { approval: { onReject: "continue" } } }),
          {
            id: "next",
            kind: "notify",
            name: "N",
            notify: { to: ["client_admin"], message: "hi" },
          },
        ]),
        { what: "x" },
      );
      expect(result.status).toBe("succeeded");
      expect(h.row("write")).toMatchObject({
        status: "skipped",
        summary: "Update the record: not approved",
      });
      // A stop on reject cancels the run, as live.
      const s = new Harness(PEOPLE);
      asked(s, { approved: false, by: "u-op" });
      const stopped = await executeProcess(new FakeStepRunner(), s.context(), wf([action()]), {
        what: "x",
      });
      expect(stopped).toMatchObject({ status: "cancelled", reason: "rejected", nodeId: "write" });
    });

    it("without people, reads the approval as given, as before", async () => {
      const h = new Harness({ ...RUN, mode: "test" });
      asked(h, { approved: false, by: "u-op" });
      const runner = new FakeStepRunner();
      const result = await executeProcess(runner, h.context(), wf([action()]), { what: "x" });
      expect(result.status).toBe("succeeded");
      expect(runner.names("wait")).toEqual([]);
      expect(h.resumeCalls).toHaveLength(0);
    });

    it("is never read in a live run", async () => {
      const h = new Harness({ ...RUN, testPeople: { by: "u-op" } });
      asked(h, { approved: true, by: "u-op" });
      h.resumeHandler = () => ({ kind: "done", output: { written: true } });
      await executeProcess(new FakeStepRunner(), h.context(), wf([action()]), { what: "x" });
      expect(h.row("write")).toMatchObject({ status: "succeeded", output: { written: true } });
    });
  });

  it("says a test run's write would have been made, whatever the tool's summary", async () => {
    const h = new Harness({ ...RUN, mode: "test" });
    // As apps/api answers a test run's write: done, recorded as proposed, never made.
    h.handlers.write = () => ({
      kind: "done",
      output: { wouldHaveDone: true, actionId: "ea-1", before: null },
      notWritten: true,
    });
    await executeProcess(
      new FakeStepRunner(),
      h.context({ catalog: { tools: { [WRITE_TOOL.id]: WRITE_TOOL } } }),
      wf([action({ client: { visible: true, label: "Updated the record" } })]),
      { what: "x" },
    );
    expect(h.row("write")?.summary).toBe("Would update the record (test run, not written)");
  });

  it("never reads a live write as not written", async () => {
    const h = new Harness();
    h.handlers.write = (req) => ({ kind: "done", output: req.input, notWritten: true });
    await executeProcess(
      new FakeStepRunner(),
      h.context({ catalog: { tools: { [WRITE_TOOL.id]: WRITE_TOOL } } }),
      wf([action()]),
      { what: "Acme" },
    );
    expect(h.row("write")?.summary).toBe("Updated Acme");
  });

  describe("a test run's steps on what an unmade write would have returned", () => {
    const READ_TOOL = { ...WRITE_TOOL, id: "testkit.thing.get", sideEffect: "none" as const };
    // A create, then a dependent write on its id, then a read of that record.
    const chain = () =>
      wf([
        action({ id: "create", name: "Create the bill", input: { name: "{{trigger.what}}" } }),
        action({
          id: "attach",
          name: "Attach the invoice",
          input: { billId: "{{steps.create.output.id}}" },
        }),
        action({
          id: "look",
          name: "Read the bill",
          tool: READ_TOOL.id,
          input: { ids: ["{{steps.attach.output.billId}}"] },
        }),
      ]);
    const catalog = { tools: { [WRITE_TOOL.id]: WRITE_TOOL, [READ_TOOL.id]: READ_TOOL } };
    // As apps/api answers a test run's write: recorded as proposed, never made.
    const proposed = (output: Record<string, unknown> = {}) => ({
      kind: "done" as const,
      output: { wouldHaveDone: true, actionId: "ea-1", before: null, ...output },
      notWritten: true,
    });

    it("tells the dependent write's port, and both say they were not written", async () => {
      const h = new Harness({ ...RUN, mode: "test" });
      h.handlers.create = () => ({ ...proposed({ id: "0", standIn: true }), standIn: true });
      h.handlers.attach = (req) => proposed({ billId: (req.input as { billId: string }).billId });
      const result = await executeProcess(new FakeStepRunner(), h.context({ catalog }), chain(), {
        what: "x",
      });
      expect(result).toEqual({ status: "succeeded" });
      const calls = h.agentCalls as { nodeId: string; afterUnwritten?: boolean }[];
      expect(calls.map((c) => [c.nodeId, c.afterUnwritten === true])).toEqual([
        ["create", false],
        ["attach", true],
        // A read rests on it too (it reads the stand-in id the attach was given).
        ["look", true],
      ]);
      expect(h.row("create")?.summary).toBe(
        "Would create the bill (test run, not written; stand-in values)",
      );
      expect(h.row("attach")).toMatchObject({
        status: "succeeded",
        summary: "Would attach the invoice (test run, not written)",
      });
    });

    it("records a dependent step that fails on the stand-in as what it would have done", async () => {
      const h = new Harness({ ...RUN, mode: "test" });
      // A create with no stand-in hands on nothing; the attach can't take that, nor the read.
      h.handlers.create = () => proposed();
      h.handlers.attach = () => ({ kind: "failed", error: "invalid input: ✖ Invalid UUID" });
      h.handlers.look = () => ({ kind: "failed", error: "bill 0 not found" });
      const result = await executeProcess(new FakeStepRunner(), h.context({ catalog }), chain(), {
        what: "x",
      });
      expect(result).toEqual({ status: "succeeded" });
      expect(h.row("attach")).toMatchObject({
        status: "succeeded",
        output: {
          wouldHaveDone: true,
          afterUnwritten: ["create"],
          error: "invalid input: ✖ Invalid UUID",
        },
        summary: "Would attach the invoice (test run, not written)",
      });
      expect(h.row("look")).toMatchObject({
        status: "succeeded",
        output: { wouldHaveDone: true, afterUnwritten: ["attach"], error: "bill 0 not found" },
        summary: "Would read the bill (test run, after a change not written)",
      });
    });

    it("still fails a test run's step that reads no unmade write", async () => {
      const h = new Harness({ ...RUN, mode: "test" });
      h.handlers.create = () => ({ kind: "failed", error: "the vendor isn't the company's" });
      const result = await executeProcess(new FakeStepRunner(), h.context({ catalog }), chain(), {
        what: "x",
      });
      expect(result).toMatchObject({ status: "failed", nodeId: "create" });
      expect(h.agentCalls.map((c) => c.nodeId)).toEqual(["create"]);
    });

    it("leaves a live run unchanged: nothing rests on an unmade write, a failure fails", async () => {
      const h = new Harness();
      h.handlers.create = () => ({ kind: "done", output: { id: "41" } });
      h.handlers.attach = () => ({ kind: "failed", error: "bill 41 not found" });
      const result = await executeProcess(new FakeStepRunner(), h.context({ catalog }), chain(), {
        what: "x",
      });
      expect(result).toMatchObject({ status: "failed", nodeId: "attach" });
      const calls = h.agentCalls as { nodeId: string; afterUnwritten?: boolean }[];
      expect(calls.map((c) => [c.nodeId, c.afterUnwritten])).toEqual([
        ["create", undefined],
        ["attach", undefined],
      ]);
      expect(h.row("attach")?.status).toBe("failed");
    });
  });

  it("falls back to the label when the summary can't fill a slot", async () => {
    const h = new Harness();
    h.handlers.write = () => ({ kind: "done", output: { id: "1" } });
    await executeProcess(
      new FakeStepRunner(),
      h.context({ catalog: { tools: { [WRITE_TOOL.id]: WRITE_TOOL } } }),
      wf([action({ client: { visible: true, label: "Updated the record" } })]),
      { what: "x" },
    );
    // Never "Updated " with nothing after it.
    expect(h.row("write")?.summary).toBe("Updated the record: done");
  });

  it("fails the run on escalation, failure or a thrown error, and records why", async () => {
    const cases = [
      [() => ({ kind: "escalated", reason: "budget" }) as const, "escalated: budget"],
      [() => ({ kind: "failed", error: "bad input" }) as const, "bad input"],
      [
        () => {
          throw new Error("boom");
        },
        "boom",
      ],
    ] as const;
    for (const [handler, reason] of cases) {
      const h = new Harness();
      h.handlers.s = handler;
      const result = await executeProcess(
        new FakeStepRunner(),
        h.context(),
        wf([
          { id: "s", kind: "skill", name: "S", skill: "x.y" },
          { id: "never", kind: "skill", name: "N", skill: "x.y" },
        ]),
        {},
      );
      expect(result).toEqual({
        status: "failed",
        reason,
        nodeId: "s",
        errorKey: reason.startsWith("escalated") ? "skill:escalated" : "skill:failed",
      });
      expect(h.row("s")?.status).toBe("failed");
      expect(h.row("never")).toBeUndefined();
    }
  });

  it("retries a step per its config", async () => {
    const h = new Harness();
    let tries = 0;
    h.handlers.s = () => {
      tries++;
      if (tries < 3) throw new Error("flaky");
      return { kind: "done", output: {} };
    };
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ stepConfig: { retries: { limit: 2, delay: "1 second" } } }),
      wf([{ id: "s", kind: "skill", name: "S", skill: "x.y" }]),
      {},
    );
    expect(result.status).toBe("succeeded");
    expect(tries).toBe(3);
    // v0.14 W4-B: the step's one row counts every try.
    expect(h.rows.size).toBe(1);
    expect(h.row("s")?.attempt).toBe(3);
  });

  it("counts one attempt for a step that works the first time", async () => {
    const h = new Harness();
    h.handlers.s = () => ({ kind: "done", output: {} });
    await executeProcess(
      new FakeStepRunner(),
      h.context({ stepConfig: { retries: { limit: 2, delay: "1 second" } } }),
      wf([{ id: "s", kind: "skill", name: "S", skill: "x.y" }]),
      {},
    );
    expect(h.row("s")?.attempt ?? 1).toBe(1);
  });
});

describe("person steps", () => {
  it("creates an inbox item, waits for it, and exposes the answer to a later fork", async () => {
    const h = new Harness();
    const runner = new FakeStepRunner({ onWait: "block" });
    runner.onWaitStarted = (name, type) => {
      expect(name).toBe("ok:wait");
      const id = h.itemFor("ok");
      expect(type).toBe(inboxEventType(id));
      expect(h.items.get(id)?.item).toMatchObject({
        kind: "approval",
        title: "Approve sheet goods",
        payload: { amount: "120.5000" },
      });
      runner.deliver(type, { approved: true, by: "u-9" });
    };
    const result = await executeProcess(
      runner,
      h.context(),
      wf([
        person(),
        {
          id: "f",
          kind: "if",
          name: "Approved?",
          paths: [
            {
              id: "p-yes",
              name: "Yes",
              when: {
                match: "all",
                rules: [{ field: "{{steps.ok.output.approved}}", op: "is", value: true }],
              },
              steps: [],
            },
          ],
          otherwise: { id: "o", steps: [] },
        },
      ]),
      { what: "sheet goods", amount: "120.5000" },
    );
    expect(result.status).toBe("succeeded");
    expect(h.row("ok")).toMatchObject({
      status: "succeeded",
      output: { approved: true, answer: null, by: "u-9" },
      summary: "Approve the order: approved",
    });
    expect(h.row("f")?.output).toEqual({ pathId: "p-yes", pathName: "Yes" });
    expect(h.items.get(h.itemFor("ok"))?.received).toBe(1);
  });

  it("skips the wait when the item was already resolved", async () => {
    const h = new Harness();
    const runner = new FakeStepRunner();
    // Resolve the item as soon as it exists, before the executor checks.
    const create = h.inbox.createForPerson;
    h.inbox.createForPerson = async (item) => {
      const made = await create(item);
      const entry = h.items.get(made.id);
      if (entry) entry.resolution = { approved: true, by: "u-1" };
      return made;
    };
    const result = await executeProcess(runner, h.context(), wf([person()]), { what: "x" });
    expect(result.status).toBe("succeeded");
    expect(runner.names("wait")).toEqual([]);
  });

  it("handles a rejection per onReject", async () => {
    for (const onReject of ["stop", "continue"] as const) {
      const h = new Harness();
      const runner = new FakeStepRunner({ onWait: "block" });
      runner.onWaitStarted = (_n, type) => runner.deliver(type, { approved: false, by: "u-1" });
      const result = await executeProcess(runner, h.context(), wf([person({ onReject })]), {
        what: "x",
      });
      expect(h.row("ok")?.summary).toBe("Approve the order: not approved");
      expect(result.status).toBe(onReject === "stop" ? "cancelled" : "succeeded");
    }
  });

  it("handles a timeout per its deadline's ifNoAnswer", async () => {
    // Skip goes on with the step skipped (nobody said yes); tell the operator and stop.
    const DEADLINES = {
      stop: { after: "2 days", ifNoAnswer: "stop" },
      continue: { after: "2 days", ifNoAnswer: "skip" },
      notify_operator: { after: "2 days", ifNoAnswer: "stop", tell: ["operator"] },
    } as const;
    for (const onTimeout of ["stop", "continue", "notify_operator"] as const) {
      const h = new Harness();
      const runner = new FakeStepRunner({ onWait: "timeout" });
      const result = await executeProcess(
        runner,
        h.context(),
        wf([
          person({ deadline: DEADLINES[onTimeout] }),
          {
            id: "n",
            kind: "notify",
            name: "N",
            notify: { to: ["client_admin"], message: "approved={{steps.ok.output.approved}}" },
          },
        ]),
        { what: "x" },
      );
      expect(h.items.get(h.itemFor("ok"))?.expired).toBe(true);
      expect(h.row("ok")?.summary).toBe("Approve the order: no answer in time");
      if (onTimeout === "continue") {
        expect(result.status).toBe("succeeded");
        expect(h.sent[0]?.text).toBe("approved=false");
      } else {
        expect(result).toEqual({
          status: "failed",
          reason: "timeout",
          nodeId: "ok",
          errorKey: "person:timeout",
        });
        expect(h.sent).toHaveLength(0);
      }
      expect(h.operatorNotices).toHaveLength(onTimeout === "notify_operator" ? 1 : 0);
    }
  });

  it("handles a declined question per onReject", async () => {
    for (const onReject of ["stop", "continue"] as const) {
      const h = new Harness();
      const runner = new FakeStepRunner({ onWait: "block" });
      runner.onWaitStarted = (_n, type) => runner.deliver(type, { approved: false, by: "u-1" });
      const result = await executeProcess(
        runner,
        h.context(),
        wf([person({ mode: "ask", title: "Which?", onReject })]),
        {},
      );
      expect(h.row("ok")?.output).toMatchObject({ approved: false, answer: null });
      expect(result.status).toBe(onReject === "stop" ? "cancelled" : "succeeded");
    }
  });

  it("asks a question and returns the answer", async () => {
    const h = new Harness();
    const runner = new FakeStepRunner({ onWait: "block" });
    runner.onWaitStarted = (_n, type) => runner.deliver(type, { answer: "use the oak", by: "u-2" });
    const result = await executeProcess(
      runner,
      h.context(),
      wf([person({ mode: "ask", title: "Which?" })]),
      {},
    );
    expect(result.status).toBe("succeeded");
    expect(h.items.get(h.itemFor("ok"))?.item?.kind).toBe("request");
    expect(h.row("ok")?.output).toEqual({ approved: true, answer: "use the oak", by: "u-2" });
  });
});

describe("forks", () => {
  const fork = {
    id: "f",
    kind: "if",
    name: "By size",
    paths: [
      {
        id: "big",
        name: "Big",
        when: { match: "all", rules: [{ field: "{{trigger.total}}", op: ">", value: 1000 }] },
        steps: [{ id: "a", kind: "skill", name: "A", skill: "x.y" }],
      },
      {
        id: "mid",
        name: "Mid",
        when: { match: "all", rules: [{ field: "{{trigger.total}}", op: ">", value: 100 }] },
        steps: [{ id: "b", kind: "skill", name: "B", skill: "x.y" }],
      },
    ],
    otherwise: { id: "rest", steps: [{ id: "c", kind: "skill", name: "C", skill: "x.y" }] },
  };
  const after = {
    id: "z",
    kind: "skill",
    name: "Z",
    skill: "x.y",
    input: { path: "{{steps.f.output.pathId}}", inner: "{{steps.a.output}}" },
  };

  it("runs the first matching path, then joins", async () => {
    const h = new Harness();
    const result = await executeProcess(new FakeStepRunner(), h.context(), wf([fork, after]), {
      total: 5000,
    });
    expect(result.status).toBe("succeeded");
    // 5000 matches both paths; only the first runs.
    expect(h.agentCalls.map((c) => c.nodeId)).toEqual(["a", "z"]);
    // Inside-path outputs are not visible after the join; the fork's own output is.
    expect(h.agentCalls[1]?.input).toEqual({ path: "big", inner: undefined });
  });

  it("takes the next path, or otherwise", async () => {
    let h = new Harness();
    await executeProcess(new FakeStepRunner(), h.context(), wf([fork]), { total: 500 });
    expect(h.agentCalls.map((c) => c.nodeId)).toEqual(["b"]);
    h = new Harness();
    await executeProcess(new FakeStepRunner(), h.context(), wf([fork]), { total: 5 });
    expect(h.agentCalls.map((c) => c.nodeId)).toEqual(["c"]);
    // The fork's row keeps what its path's last step gave beside the path (owner, 2026-11-27).
    expect(h.row("f")?.output).toEqual({ echo: {}, pathId: "rest", pathName: "Otherwise" });
  });
});

describe("a step's output size (audit 4.4)", () => {
  it("measures JSON in UTF-8 bytes", () => {
    // `{"a":"` 6, é 2, € 3, 😀 4, `"}` 2.
    expect(jsonBytes({ a: "é€😀" })).toBe(17);
  });

  it("fails a step whose output is too large to hand on, on its one row, saying why", async () => {
    const h = new Harness();
    h.handlers.read = () => ({ kind: "done", output: { text: "x".repeat(STEP_OUTPUT_MAX_BYTES) } });
    const runner = new FakeStepRunner();
    const result = await executeProcess(
      runner,
      h.context({ catalog: { skills: { [SKILL.id]: SKILL }, tools: {} } }),
      wf([{ id: "read", kind: "skill", name: "Read", skill: SKILL.id, input: {} }]),
      {},
    );
    expect(result).toMatchObject({ status: "failed", nodeId: "read" });
    expect(result.reason).toMatch(/^its output is 901 KiB, over the 900 KiB a step may hand on/);
    const rows = [...h.rows.values()].filter((r) => r.nodeId.startsWith("read"));
    expect(rows.map((r) => r.status)).toEqual(["failed"]);
  });
});

describe("for_each", () => {
  const each = {
    id: "each",
    kind: "for_each",
    name: "Each line",
    over: "{{trigger.lines}}",
    steps: [{ id: "line", kind: "skill", name: "Line", skill: "x.y", input: { i: "{{index}}" } }],
  };

  it("fails at its start, before any item, on a list over the cap", async () => {
    const h = new Harness();
    const lines = Array.from({ length: FOR_EACH_MAX_ITEMS + 1 }, (_, i) => i);
    const result = await executeProcess(new FakeStepRunner(), h.context(), wf([each]), { lines });
    expect(result).toMatchObject({
      status: "failed",
      reason: `Each line: ${FOR_EACH_MAX_ITEMS + 1} items, over the ${FOR_EACH_MAX_ITEMS} one for each may take`,
      nodeId: "each",
    });
    expect(h.agentCalls).toHaveLength(0);
    expect(h.row("each")).toMatchObject({ status: "failed", input: { count: lines.length } });
  });

  it("fails at its start when its items times its steps are over the step budget", async () => {
    const h = new Harness();
    const many = {
      ...each,
      steps: Array.from({ length: 19 }, (_, i) => ({ ...each.steps[0], id: `line${i}` })),
    };
    const lines = Array.from({ length: FOR_EACH_STEP_BUDGET / 20 + 1 }, (_, i) => i);
    const result = await executeProcess(new FakeStepRunner(), h.context(), wf([many]), { lines });
    expect(result).toMatchObject({
      status: "failed",
      reason: `Each line: ${lines.length} items of 20 steps, over the ${FOR_EACH_STEP_BUDGET} steps one for each may run`,
    });
    expect(h.agentCalls).toHaveLength(0);
  });

  it("takes a list at the cap, and a run already past its start goes on (in flight)", async () => {
    const h = new Harness();
    const atCap = Array.from({ length: FOR_EACH_MAX_ITEMS }, (_, i) => i);
    expect(
      (await executeProcess(new FakeStepRunner(), h.context(), wf([each]), { lines: atCap }))
        .status,
    ).toBe("succeeded");
    // A run whose loop started before the cap: its stored start has no refusal, so it goes on.
    const inFlight = new Harness();
    const runner = new FakeStepRunner();
    const started = await runner.do("each", async () => ({
      stepRunId: await inFlight.context().log.start({
        runId: RUN.id,
        nodeId: "each",
        nodeType: "for_each",
        input: { count: 250 },
      }),
    }));
    expect(started.stepRunId).toBeTruthy();
    runner.replay();
    const lines = Array.from({ length: 250 }, (_, i) => i);
    const result = await executeProcess(runner, inFlight.context(), wf([each]), { lines });
    expect(result.status).toBe("succeeded");
    expect(inFlight.agentCalls).toHaveLength(250);
  });

  it("runs each item with bounded concurrency under stepId:index:childId names", async () => {
    const h = new Harness();
    let running = 0;
    let peak = 0;
    h.handlers.line = async (req) => {
      running++;
      peak = Math.max(peak, running);
      await later();
      running--;
      return { kind: "done", output: { seen: req.input } };
    };
    const runner = new FakeStepRunner();
    const result = await executeProcess(
      runner,
      h.context(),
      wf([
        {
          id: "each",
          kind: "for_each",
          name: "Each line",
          over: "{{trigger.lines}}",
          concurrency: 2,
          steps: [
            {
              id: "line",
              kind: "skill",
              name: "Line",
              skill: "x.y",
              input: { sku: "{{item.sku}}", i: "{{index}}" },
            },
          ],
        },
        {
          id: "after",
          kind: "skill",
          name: "After",
          skill: "x.y",
          input: { n: "{{steps.each.output.count}}" },
        },
      ]),
      { lines: [{ sku: "a" }, { sku: "b" }, { sku: "c" }, { sku: "d" }, { sku: "e" }] },
    );
    expect(result.status).toBe("succeeded");
    expect(peak).toBe(2);
    const names = h.agentCalls.map((c) => c.nodeId);
    expect(names.slice(0, 5).sort()).toEqual([
      "each:0:line",
      "each:1:line",
      "each:2:line",
      "each:3:line",
      "each:4:line",
    ]);
    expect(h.agentCalls.find((c) => c.nodeId === "each:3:line")?.input).toEqual({ sku: "d", i: 3 });
    expect(h.agentCalls.at(-1)?.input).toEqual({ n: 5 });
    expect(h.row("each")).toMatchObject({
      status: "succeeded",
      output: { count: 5 },
      summary: "Each line: 5 items",
    });
  });

  it("names nested loops by chaining, and forks inside keep the item's prefix", async () => {
    const h = new Harness();
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context(),
      wf([
        {
          id: "outer",
          kind: "for_each",
          name: "O",
          over: "{{trigger.rows}}",
          steps: [
            {
              id: "inner",
              kind: "for_each",
              name: "I",
              over: "{{item}}",
              steps: [
                {
                  id: "f",
                  kind: "if",
                  name: "F",
                  paths: [
                    {
                      id: "p",
                      name: "P",
                      when: { match: "all", rules: [{ field: "{{item}}", op: ">", value: 1 }] },
                      steps: [{ id: "s", kind: "skill", name: "S", skill: "x.y" }],
                    },
                  ],
                  otherwise: { id: "o", steps: [] },
                },
              ],
            },
          ],
        },
      ]),
      { rows: [[1, 2], [3]] },
    );
    expect(result.status).toBe("succeeded");
    expect(h.agentCalls.map((c) => c.nodeId).sort()).toEqual([
      "outer:0:inner:1:s",
      "outer:1:inner:0:s",
    ]);
  });

  it("stops starting items after one ends the run", async () => {
    const h = new Harness();
    h.handlers.line = (req) =>
      (req.input as { i: number }).i === 1
        ? { kind: "failed", error: "bad line" }
        : { kind: "done", output: {} };
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context(),
      wf([
        {
          id: "each",
          kind: "for_each",
          name: "E",
          over: "{{trigger.lines}}",
          concurrency: 1,
          steps: [
            { id: "line", kind: "skill", name: "L", skill: "x.y", input: { i: "{{index}}" } },
          ],
        },
      ]),
      { lines: [0, 1, 2, 3] },
    );
    expect(result).toEqual({
      status: "failed",
      reason: "bad line",
      nodeId: "each:1:line",
      // The step that failed names the error, not the loop around it.
      errorKey: "skill:failed",
    });
    expect(h.agentCalls).toHaveLength(2);
    expect(h.row("each")?.status).toBe("failed");
  });

  it("fails when `over` is not a list", async () => {
    const h = new Harness();
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context(),
      wf([
        {
          id: "each",
          kind: "for_each",
          name: "E",
          over: "{{trigger.nope}}",
          steps: [{ id: "x", kind: "stop", name: "S", status: "succeeded" }],
        },
      ]),
      {},
    );
    expect(result).toMatchObject({ status: "failed", nodeId: "each" });
    expect(h.row("each")?.status).toBe("failed");
  });
});

describe("wait, notify and stop", () => {
  it("sleeps for the step's duration", async () => {
    const h = new Harness();
    const runner = new FakeStepRunner();
    await executeProcess(
      runner,
      h.context(),
      wf([{ id: "w", kind: "wait", name: "Wait", for: "3 days" }]),
      {},
    );
    expect(runner.calls).toContainEqual({ kind: "sleep", name: "w:sleep", duration: "3 days" });
    expect(h.row("w")?.status).toBe("succeeded");
  });

  it("renders and sends a notification", async () => {
    const h = new Harness();
    await executeProcess(
      new FakeStepRunner(),
      h.context(),
      wf([
        {
          id: "n",
          kind: "notify",
          name: "Tell",
          notify: { channel: "email", to: ["ap@example.com"], message: "Total {{trigger.total}}" },
        },
      ]),
      { who: "ap@example.com", total: "12.00" },
    );
    expect(h.sent[0]).toMatchObject({
      channel: "email",
      to: "ap@example.com",
      text: "Total 12.00",
      run: RUN,
      sources: [],
    });
  });

  it("in a test run sends nothing, keeps the text on the step and says it wasn't sent", async () => {
    const h = new Harness({ ...RUN, mode: "test" });
    for (const channel of ["inbox", "email", "sms"] as const) {
      await executeProcess(
        new FakeStepRunner(),
        h.context(),
        wf([
          {
            id: `n-${channel}`,
            kind: "notify",
            name: "Say what changed",
            notify: {
              channel,
              to: ["client_admin"],
              message: "Bill {{trigger.bill}} now has 6 lines.",
              sources: ["{{trigger.doc}}"],
            },
            client: { visible: true, label: "Told you what changed" },
          },
        ]),
        { bill: "20418", doc: "d1" },
      );
      expect(h.row(`n-${channel}`)).toMatchObject({
        status: "succeeded",
        input: { channel, text: "Bill 20418 now has 6 lines.", sources: ["d1"] },
        output: { sent: false },
        summary: "Would say what changed (test run, not sent)",
      });
    }
    // Nothing reached the notify port: no thread message, no email, nothing a client could see.
    expect(h.sent).toEqual([]);
  });

  it("cites its sources: ids and lists of ids, flattened, without blanks or repeats", async () => {
    const h = new Harness();
    await executeProcess(
      new FakeStepRunner(),
      h.context(),
      wf([
        {
          id: "n",
          kind: "notify",
          name: "Tell",
          notify: {
            to: ["client_admin"],
            message: "Done",
            sources: ["{{trigger.doc}}", "{{trigger.more}}", "{{trigger.missing}}", "fixed-id"],
          },
        },
      ]),
      { doc: "d1", more: ["t1", "d1", "", 7, "t2"] },
    );
    expect(h.sent[0]?.sources).toEqual(["d1", "t1", "t2", "fixed-id"]);
    expect(h.row("n")?.input).toMatchObject({ sources: ["d1", "t1", "t2", "fixed-id"] });
  });

  it("ends the run with the stop step's status", async () => {
    const h = new Harness();
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context(),
      wf([
        { id: "s", kind: "stop", name: "Done early", status: "cancelled" },
        { id: "x", kind: "skill", name: "X", skill: "x.y" },
      ]),
      {},
    );
    expect(result).toEqual({ status: "cancelled", reason: "stop", nodeId: "s" });
    expect(h.agentCalls).toHaveLength(0);
  });
});

describe("replay", () => {
  it("a restarted run repeats no side effect and reaches the same end", async () => {
    const h = new Harness();
    const runner = new FakeStepRunner({ onWait: "block" });
    runner.onWaitStarted = (_n, type) => runner.deliver(type, { approved: true, by: "u" });
    const workflow = wf([
      { id: "s", kind: "skill", name: "S", skill: "x.y", input: { v: "{{trigger.v}}" } },
      person(),
      {
        id: "each",
        kind: "for_each",
        name: "E",
        over: "{{trigger.list}}",
        steps: [{ id: "c", kind: "skill", name: "C", skill: "x.y" }],
      },
      {
        id: "n",
        kind: "notify",
        name: "N",
        notify: { to: ["client_admin"], message: "{{steps.s.output.echo.v}}" },
      },
    ]);
    const trigger = { v: 1, what: "x", amount: "1", list: [1, 2] };
    const first = await executeProcess(runner, h.context(), workflow, trigger);
    const calls = h.agentCalls.length;
    const items = h.items.size;
    runner.replay();
    const second = await executeProcess(runner, h.context(), workflow, trigger);
    expect(second).toEqual(first);
    expect(h.agentCalls).toHaveLength(calls);
    expect(h.items.size).toBe(items);
    expect(h.sent).toHaveLength(1);
    expect(runner.calls.every((c) => c.kind !== "do" || c.cached)).toBe(true);
  });
});

describe("pool", () => {
  it("never runs more than the limit at once and covers every index", async () => {
    const seen: number[] = [];
    let running = 0;
    let peak = 0;
    await pool(7, 3, async (i) => {
      running++;
      peak = Math.max(peak, running);
      await later();
      seen.push(i);
      running--;
    });
    expect(peak).toBe(3);
    expect(seen.sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    await pool(0, 3, async () => {
      throw new Error("never");
    });
  });
});
