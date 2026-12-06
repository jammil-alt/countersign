// Supervisor audit (owner, 2026-12-06): the owner reviews a write whose action input its tool
// refused, any other step kind that fails (to say why), and a loop's same step once.

import { OversightSettings, type processes } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { FakeStepRunner } from "./fake-runner";
import { executeProcess, Harness, SKILL } from "./fakes.test-helper";
import type { OversightPort, OversightRequest, OversightVerdict } from "./ports";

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

function proc(steps: unknown[]): processes.Process {
  return {
    schemaVersion: 4,
    triggers: [{ id: "t", on: { type: "manual", input: {} } }],
    steps,
  } as unknown as processes.Process;
}

describe("a write whose action input the tool refused", () => {
  it("is reviewed with the action's input, and a corrected one is mapped to the tool's", async () => {
    const h = new Harness();
    h.agent.resolveAction = async () => ({ tool: "resend.send", connector: "resend" });
    h.handlers.mail = () => ({ kind: "done", output: { sent: true } });
    const o = port({
      action: "retry_with",
      input: { to: "a@b.co", subject: "Hello", body: "Shipped" },
      note: "The input had a key Send email doesn't take: dropped it.",
    });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      proc([
        {
          id: "mail",
          kind: "write",
          name: "Send email",
          action: "send_email",
          input: { to: "a@b.co", subject: "Hello", body: "Shipped", text: "stray" },
        },
      ]),
      {},
    );
    expect(result.status).toBe("succeeded");
    expect(o.requests).toHaveLength(1);
    expect(o.requests[0]).toMatchObject({
      cause: "failed",
      actionInput: true,
      input: { to: "a@b.co", subject: "Hello", body: "Shipped", text: "stray" },
    });
    expect(o.requests[0]?.error).toMatch(/^refused: Send email/);
    // The corrected action input ran as the tool's.
    expect(h.agentCalls.at(-1)?.input).toEqual({ to: "a@b.co", subject: "Hello", text: "Shipped" });
  });
});

describe("a failure of a step the owner doesn't watch", () => {
  const notAList = () =>
    proc([
      {
        id: "each",
        kind: "for_each",
        name: "Each manager",
        over: "{{trigger.managers}}",
        steps: [
          { id: "noop", kind: "notify", name: "Tell", notify: { to: ["lead"], message: "y" } },
        ],
      },
    ]);

  it("is reviewed once, to stop with why, and the run carries the diagnosis", async () => {
    const h = new Harness();
    const o = port({ action: "stop", note: "managers is a text, not a list: group them first." });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings() } }),
      notAList(),
      { managers: "Dana" },
    );
    expect(result).toMatchObject({
      status: "failed",
      nodeId: "each",
      diagnosis: "managers is a text, not a list: group them first.",
    });
    expect(o.requests).toHaveLength(1);
    expect(o.requests[0]).toMatchObject({
      cause: "failed",
      allowed: ["stop"],
      step: { kind: "for_each" },
    });
  });

  it("isn't reviewed when the owner reviews nothing", async () => {
    const h = new Harness();
    const o = port({ action: "stop", note: "unused" });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings({ review: "off" }) } }),
      notAList(),
      { managers: "Dana" },
    );
    expect(result.status).toBe("failed");
    expect(result.diagnosis).toBeUndefined();
    expect(o.requests).toHaveLength(0);
  });
});

describe("the same step failing on every item of a loop", () => {
  it("counts once toward the run's interventions", async () => {
    const h = new Harness();
    h.handlers.material = (req) => {
      const v = (req.input as { value: unknown }).value;
      return typeof v === "number"
        ? { kind: "done", output: { value: v } }
        : { kind: "failed", error: "invalid output: expected number" };
    };
    const items = ["1", "2", "3", "4", "5"];
    const o = port(
      ...items.map((v) => ({
        action: "retry_with" as const,
        input: { value: Number(v) },
        note: "The value is text: sent as a number.",
      })),
    );
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: o.port, settings: settings({ maxPerRun: 2 }) } }),
      proc([
        {
          id: "each",
          kind: "for_each",
          name: "Each filing",
          over: "{{trigger.values}}",
          steps: [
            {
              id: "material",
              kind: "skill",
              name: "Is it material",
              skill: SKILL.id,
              input: { value: "{{item}}" },
            },
          ],
        },
      ]),
      { values: items },
    );
    expect(result.status).toBe("succeeded");
    expect(o.requests).toHaveLength(5);
  });
});

describe("the run's conclusion", () => {
  const one = () =>
    proc([{ id: "lookup", kind: "skill", name: "Find it", skill: SKILL.id, input: { q: "x" } }]);

  function conclusionPort(answer: () => Promise<unknown> | unknown) {
    const asked: unknown[] = [];
    return {
      asked,
      port: {
        conclude: async (req: unknown) => {
          asked.push(req);
          return answer() as never;
        },
      },
    };
  }

  it("is made once as the run ends, with every step's output, and kept on the result", async () => {
    const h = new Harness();
    h.handlers.lookup = () => ({ kind: "done", output: { total: "12.50" } });
    const c = conclusionPort(() => ({ verdict: "passed", reviewed: true, note: "Adds up." }));
    const runner = new FakeStepRunner();
    const result = await executeProcess(
      runner,
      h.context({
        oversight: { port: port().port, settings: settings() },
        conclusion: c.port,
      }),
      one(),
      {},
    );
    expect(result).toMatchObject({ status: "succeeded", conclusion: { verdict: "passed" } });
    expect(c.asked).toEqual([
      expect.objectContaining({
        status: "succeeded",
        outputs: { lookup: expect.objectContaining({ output: { total: "12.50" } }) },
      }),
    ]);
    expect(runner.names()).toContain("run:conclusion");
  });

  it("concludes a failed run with where and why, and never changes how it ended", async () => {
    const h = new Harness();
    h.handlers.lookup = () => ({ kind: "failed", error: "nothing found" });
    const c = conclusionPort(() => {
      throw new Error("the store is down");
    });
    const result = await executeProcess(
      new FakeStepRunner(),
      h.context({ oversight: { port: port().port, settings: settings() }, conclusion: c.port }),
      one(),
      {},
    );
    expect(result).toMatchObject({ status: "failed", nodeId: "lookup" });
    expect(result.conclusion).toBeUndefined();
    expect(c.asked[0]).toMatchObject({ status: "failed", nodeId: "lookup" });
  });

  it("isn't made when the supervisor is off", async () => {
    const h = new Harness();
    h.handlers.lookup = () => ({ kind: "done", output: {} });
    const c = conclusionPort(() => ({ verdict: "passed", reviewed: false, note: "" }));
    await executeProcess(
      new FakeStepRunner(),
      h.context({
        oversight: { port: port().port, settings: settings({ review: "off" }) },
        conclusion: c.port,
      }),
      one(),
      {},
    );
    expect(c.asked).toHaveLength(0);
  });
});
