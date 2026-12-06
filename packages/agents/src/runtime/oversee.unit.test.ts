// R6 (docs/plan.md §1.86, §9; ARCHITECTURE §10.14): the owner reviews v4 steps through v0.13's
// `overseeStep`, on the fake model, without a database. The DB-backed review and its record are
// tested in src/log/oversight.test.ts, unchanged.

import {
  ConnectorRegistry,
  createTestkitConnector,
  TESTKIT_QUERY_TOOL,
  TESTKIT_UPDATE_TOOL,
} from "@countersign/connectors";
import {
  type AnomalySignal,
  OversightSettings,
  type OwnerCallable,
  type OwnerWatchedStep,
  processes,
} from "@countersign/core";
import { FakeModel, type LlmRequest } from "@countersign/llm";
import { describe, expect, it } from "vitest";
import type { ModelCallInput } from "../log/model-calls";
import { SkillCatalog } from "../registry/skills";
import { ToolRegistry } from "../registry/tools";
import { PLATFORM_TOOLS } from "../tools/platform";
import type { RuntimeDeps } from "./context";
import {
  CHECKPOINT_PREAMBLE,
  CONCLUSION_PREAMBLE,
  type DecisionRecord,
  OVERSIGHT_PREAMBLE,
  type OverseeRequest,
  type OversightStore,
  overseeStep,
  ownerHistory,
  ownerReadTools,
  readStepPage,
  runPlan,
  WATCH_PREAMBLE,
} from "./oversee";

const NOW = new Date("2026-11-10T12:00:00Z");

const tools = new ToolRegistry({
  platform: PLATFORM_TOOLS,
  connectors: new ConnectorRegistry([createTestkitConnector()]),
  packs: [],
});

const v4 = processes.Process.parse({
  schemaVersion: 4,
  triggers: [{ id: "t", on: { type: "manual", input: {} } }],
  steps: [
    { id: "find", kind: "read", name: "Find it", tool: TESTKIT_QUERY_TOOL, input: { q: "x" } },
    {
      id: "fix",
      kind: "write",
      name: "Fix the amount",
      tool: TESTKIT_UPDATE_TOOL,
      input: { id: "{{trigger.id}}", amount: "1.00" },
      checks: {
        approval: { approvers: [{ who: "lead", deadline: { after: "2 hours" } }] },
      },
    },
    {
      id: "talk",
      kind: "conversation",
      name: "Ask the vendor",
      with: "{{trigger.vendor}}",
      channel: "email",
      goal: "Get the price",
      deadline: { after: "1 day" },
    },
  ],
}).steps as OwnerWatchedStep[];
const [find, fix, talk] = v4 as [OwnerWatchedStep, OwnerWatchedStep, OwnerWatchedStep];

function deps(model: FakeModel, extraTools: string[] = []): RuntimeDeps {
  const definition = {
    identity: { name: "Tester", role: "checks records", mission: "Keep records right." },
    model: { id: "claude-sonnet-5-5", maxTokens: 1024 },
    instructions: "Check records carefully.",
    extraTools,
  };
  return {
    tools,
    catalog: new SkillCatalog([], tools),
    transport: model,
    now: () => NOW,
    ports: {
      store: {
        loadAgentVersion: async () => ({ bundle: { definition } }),
        resolveCustomSkill: async () => null,
      },
      log: { addUsage: async () => {} },
    },
  } as unknown as RuntimeDeps;
}

/** §1.115: the model calls a deps records, to read their action. */
function capture(d: RuntimeDeps): ModelCallInput[] {
  const calls: ModelCallInput[] = [];
  (d.ports as { modelCalls?: unknown }).modelCalls = {
    record: async (_tenantId: string, call: ModelCallInput) => void calls.push(call),
  };
  return calls;
}

function store(actions: { id: string; status: string; error: unknown }[] = []) {
  const records: DecisionRecord[] = [];
  const s: OversightStore = {
    existing: async () => null,
    runTotals: async () => ({ count: 0, costUsd: "0" }),
    stepActions: async () => actions,
    context: async () => ({ earlier: [], history: [] }),
    record: async (_t, d) => {
      records.push(d);
      return {
        id: `dec-${records.length}`,
        action: d.action,
        note: d.note,
        inputAfter: d.inputAfter,
        inboxItemId: d.ask ? "item-1" : null,
      };
    },
  };
  return { s, records };
}

function request(step: OverseeRequest["step"], over: Partial<OverseeRequest> = {}): OverseeRequest {
  return {
    tenantId: "t1",
    runId: "r1",
    agentId: "a1",
    agentVersionId: "v1",
    workflowSlug: "wf",
    mode: "live",
    step,
    nodeId: step.id,
    stepRunId: "sr1",
    seq: 1,
    cause: "failed",
    input: { id: "rec-1 ", amount: "1.00" },
    error: "record rec-1  not found",
    errorKey: `${TESTKIT_UPDATE_TOOL}:not_found`,
    attempts: 1,
    settings: OversightSettings.parse({ review: "failures" }),
    ...over,
  };
}

const finish = (input: Record<string, unknown>) => ({ toolUse: { name: "finish", input } });

function finishEnum(req: LlmRequest | undefined): unknown {
  const tool = req?.tools?.find((t) => "name" in t && t.name === "finish") as
    | { input_schema: { properties: { action: { enum: string[] } } } }
    | undefined;
  return tool?.input_schema.properties.action.enum;
}

function readStep(req: LlmRequest | undefined): Record<string, unknown> {
  const msg = req?.messages[2];
  const block = Array.isArray(msg?.content) ? msg.content[0] : undefined;
  const text = block && "content" in block ? block.content : "{}";
  return JSON.parse(typeof text === "string" ? text : "{}");
}

describe("the owner reviews v4 steps", () => {
  it("corrects a v4 write's input, checked against its tool's schema", async () => {
    const model = new FakeModel([
      finish({
        action: "retry_with",
        input: { id: "rec-1", amount: "1.00" },
        note: "A trailing space in the id.",
        sources: [],
      }),
    ]);
    const { s, records } = store();
    const verdict = await overseeStep(deps(model), s, request(fix));
    expect(verdict).toEqual({
      action: "retry_with",
      input: { id: "rec-1", amount: "1.00" },
      note: "A trailing space in the id.",
    });
    const sent = model.requests[0];
    expect(String(sent?.system)).toContain(OVERSIGHT_PREAMBLE);
    expect(String(sent?.system)).toContain(`calls the tool ${TESTKIT_UPDATE_TOOL}`);
    expect(String(sent?.system)).not.toContain("## Already in the client's tool");
    expect(finishEnum(sent)).toEqual(["retry", "retry_with", "ask", "stop"]);
    expect(records[0]).toMatchObject({
      action: "retry_with",
      inputAfter: { id: "rec-1", amount: "1.00" },
    });
  });

  // Staging, 2026-11-28: "doc_8f3a1c2e…" was "corrected" into the UUID "8f3a1c2e-7b4d-…".
  it("refuses a corrected input that reshapes an id into one the data doesn't hold", async () => {
    const model = new FakeModel([
      finish({
        action: "retry_with",
        input: { id: "8f3a1c2e-7b4d-4a96-b5e0-c1d2a7f94b31", amount: "1.00" },
        note: "Removed the doc_ prefix and formatted it as a UUID.",
        sources: [],
      }),
    ]);
    const { s, records } = store();
    const verdict = await overseeStep(
      deps(model),
      s,
      request(fix, {
        input: { id: "doc_8f3a1c2e7b4d4a96b5e0c1d2a7f94b31", amount: "1.00" },
        error: "id must be a UUID",
      }),
    );
    expect(verdict).toMatchObject({ action: "none" });
    expect((verdict as { reason: string }).reason).toContain(
      "names an id the run's data doesn't hold: 8f3a1c2e-7b4d-4a96-b5e0-c1d2a7f94b31",
    );
    // Migration 0105: kept as not used, with why, and nothing else.
    expect(records.map((r) => [r.action, r.note.includes("Not used: ")])).toEqual([
      ["not_used", true],
    ]);
    expect(String(model.requests[0]?.system)).toContain("Never reshape an id");
  });

  // v0.25 (§10.26): the owner's loop in a review.
  it("may look things up with the agent's read tools before it decides", async () => {
    const lookupName = TESTKIT_QUERY_TOOL.replaceAll(".", "__");
    const model = new FakeModel([
      { toolUse: { name: lookupName, input: { q: "liability accounts" } } },
      finish({ action: "stop", note: "No account fits; a person must decide.", sources: [] }),
    ]);
    const { s } = store();
    const verdict = await overseeStep(
      deps(model, [TESTKIT_QUERY_TOOL, TESTKIT_UPDATE_TOOL]),
      s,
      request(fix),
    );
    expect(verdict).toMatchObject({ action: "stop" });
    const offered = (model.requests[0]?.tools ?? []).map((t) => ("name" in t ? t.name : ""));
    // Its read tool, never its write tool.
    expect(offered).toContain(lookupName);
    expect(offered).not.toContain(TESTKIT_UPDATE_TOOL.replaceAll(".", "__"));
    // The second call carries what the lookup returned (here, the error of a port the test lacks).
    expect(model.requests).toHaveLength(2);
    const last = model.requests[1]?.messages.at(-1);
    expect(Array.isArray(last?.content) && last.content[0]).toMatchObject({ type: "tool_result" });
  });

  // §10.26 "Where the conversation happens": the question that follows a lookup keeps which read
  // it was, for the run's conversation; never the lookup's input or result.
  it("keeps its lookups on the question it then asks", async () => {
    const lookupName = TESTKIT_QUERY_TOOL.replaceAll(".", "__");
    const model = new FakeModel([
      { toolUse: { name: lookupName, input: { q: "liability accounts" } } },
      finish({ action: "ask", question: "Which account?", note: "Three fit.", sources: [] }),
    ]);
    const { s, records } = store();
    const verdict = await overseeStep(
      deps(model, [TESTKIT_QUERY_TOOL, TESTKIT_UPDATE_TOOL]),
      s,
      request(fix),
    );
    expect(verdict).toMatchObject({ action: "ask", lookups: 1 });
    // The port the test lacks makes the lookup fail: no count.
    expect(records[0]?.ask?.lookups).toEqual([{ tool: TESTKIT_QUERY_TOOL, count: null }]);
    expect(JSON.stringify(records[0]?.ask)).not.toContain("liability accounts");
  });

  it("keeps no lookups on a question it asks without looking anything up", async () => {
    const model = new FakeModel([
      finish({ action: "ask", question: "Which record?", note: "Two match.", sources: [] }),
    ]);
    const { s, records } = store();
    await overseeStep(deps(model), s, request(fix));
    expect(records[0]?.ask).not.toHaveProperty("lookups");
  });

  it("offers every read of the connections the agent is bound to, never a write", async () => {
    const d = deps(new FakeModel([]));
    const agent = {
      bundle: { definition: { extraTools: [], skills: [] }, workflows: [] },
      bindings: { testkit: "conn-1" },
    } as never;
    const tools = await ownerReadTools(d, "t1", agent);
    expect(tools).toContain(TESTKIT_QUERY_TOOL);
    expect(tools).not.toContain(TESTKIT_UPDATE_TOOL);
    // Not bound: nothing of that connector.
    expect(
      await ownerReadTools(d, "t1", { ...(agent as object), bindings: {} } as never),
    ).not.toContain(TESTKIT_QUERY_TOOL);
  });

  it("reads its conversation about the step when it reviews after an answer", async () => {
    const model = new FakeModel([
      finish({
        action: "retry_with",
        input: { id: "rec-1", amount: "1.00" },
        note: "Named.",
        sources: [],
      }),
    ]);
    const { s } = store();
    const conversation = [{ question: "Which record?", answer: "rec-1" }];
    await overseeStep(deps(model), s, request(fix, { seq: 2, conversation }));
    expect(readStep(model.requests[0])).toMatchObject({ conversation });
    expect(String(model.requests[0]?.system)).toContain("`conversation`");
  });

  it("hands an AI step an instruction beside its input, as a retry with that input", async () => {
    const [code] = processes.Process.parse({
      schemaVersion: 4,
      triggers: [{ id: "t", on: { type: "manual", input: {} } }],
      steps: [
        { id: "code", kind: "skill", name: "Code each receipt", skill: "custom:code", input: {} },
      ],
    }).steps as OwnerWatchedStep[];
    const model = new FakeModel([
      finish({
        action: "retry",
        instruction: "Book it as a bill to the employee.",
        note: "She answered.",
        sources: [],
      }),
    ]);
    const { s, records } = store();
    const verdict = await overseeStep(
      deps(model),
      s,
      request(code as OwnerWatchedStep, { input: { paidWith: "own card", help: "old" } }),
    );
    expect(verdict).toMatchObject({
      action: "retry_with",
      input: { paidWith: "own card", help: "Book it as a bill to the employee." },
    });
    expect(records[0]?.note).toContain(
      "Instruction to the step: Book it as a bill to the employee.",
    );
    // A tool step takes none: a plain retry.
    const plain = new FakeModel([
      finish({ action: "retry", instruction: "Anything.", note: "Again.", sources: [] }),
    ]);
    expect(await overseeStep(deps(plain), store().s, request(find))).toMatchObject({
      action: "retry",
    });
  });

  // v0.26: a step's question: the owner may answer it, pass it on, or stop; never ask itself.
  // AP tests, 2026-12-02: on "Could not process image" the owner retried the same file.
  it("never offers a retry of a failure running again can't get past", async () => {
    const model = new FakeModel([
      finish({
        action: "ask",
        question: "Can you send the invoice again as a PDF?",
        note: "The image can't be read.",
        sources: [],
      }),
    ]);
    const { s } = store();
    const verdict = await overseeStep(
      deps(model),
      s,
      request(fix, {
        error: "model call failed: 400 invalid_request_error: Could not process image",
      }),
    );
    expect(verdict).toMatchObject({ action: "ask" });
    expect(finishEnum(model.requests[0])).toEqual(["ask", "stop"]);
    // A passing failure keeps them.
    const again = new FakeModel([finish({ action: "retry", note: "Again.", sources: [] })]);
    await overseeStep(deps(again), store().s, request(fix, { error: "connection reset" }));
    expect(finishEnum(again.requests[0])).toEqual(["retry", "retry_with", "ask", "stop"]);
  });

  it("decides only what the executor allows for a step's question", async () => {
    const model = new FakeModel([
      finish({ action: "ask", question: "Which?", note: "Ask.", sources: [] }),
    ]);
    const { s, records } = store();
    const verdict = await overseeStep(
      deps(model),
      s,
      request(find, {
        cause: "checkpoint",
        error: "",
        errorKey: "",
        output: { needsHelp: { question: "Which account?" } },
        signals: [{ kind: "asked_for_help", question: "Which account?" }],
        allowed: ["continue", "retry_with", "stop"],
      }),
    );
    expect(finishEnum(model.requests[0])).toEqual(["continue", "retry_with", "stop"]);
    expect(verdict).toMatchObject({ action: "none" });
    // Migration 0105: kept as not used, with why, and nothing else.
    expect(records.map((r) => [r.action, r.note.includes("Not used: ")])).toEqual([
      ["not_used", true],
    ]);
  });

  // v0.26: `correct`, checked against what the step declares it gives.
  it("corrects a reading step's result, checked against its output, never a write's", async () => {
    const good = new FakeModel([
      finish({ action: "correct", output: { records: [] }, note: "Nothing matched.", sources: [] }),
    ]);
    const { s, records } = store();
    const checkpoint = { cause: "checkpoint" as const, error: "", errorKey: "", output: { x: 1 } };
    const verdict = await overseeStep(deps(good), s, request(find, checkpoint));
    expect(finishEnum(good.requests[0])).toContain("correct");
    expect(verdict).toMatchObject({ action: "correct", output: { records: [] } });
    expect(records[0]).toMatchObject({
      action: "correct",
      inputBefore: { x: 1 },
      inputAfter: { records: [] },
    });
    // A result that isn't what the step gives is refused.
    const bad = new FakeModel([
      finish({ action: "correct", output: { records: "none" }, note: "x", sources: [] }),
    ]);
    expect(await overseeStep(deps(bad), store().s, request(find, checkpoint))).toMatchObject({
      action: "none",
    });
    // Never offered on a step that writes.
    const w = new FakeModel([finish({ action: "continue", note: "Fine.", sources: [] })]);
    await overseeStep(deps(w), store().s, request(fix, checkpoint));
    expect(finishEnum(w.requests[0])).not.toContain("correct");
  });

  it("never acts on a decision cut off at max_tokens", async () => {
    const model = new FakeModel([
      {
        toolUse: { name: "finish", input: { action: "retry_with", input: { id: "rec-1" } } },
        cutOff: true,
      },
    ]);
    const { s, records } = store();
    const verdict = await overseeStep(deps(model), s, request(fix));
    expect(verdict).toMatchObject({ action: "none" });
    expect((verdict as { reason: string }).reason).toMatch(/cut off at max_tokens/);
    // Migration 0105: kept as not used, with why, and nothing else.
    expect(records.map((r) => [r.action, r.note.includes("Not used: ")])).toEqual([
      ["not_used", true],
    ]);
  });

  it("records its model call on the step as oversight (§1.115)", async () => {
    const d = deps(new FakeModel([finish({ action: "retry", note: "Try again.", sources: [] })]));
    const calls = capture(d);
    const { s } = store();
    await overseeStep(
      d,
      s,
      request(fix, {
        runId: "0195f1a2-0000-7000-8000-0000000000b1",
        stepRunId: "0195f1a2-0000-7000-8000-0000000000b2",
      }),
    );
    expect(calls).toEqual([expect.objectContaining({ action: "oversight", agentVersionId: "v1" })]);
  });

  it("stops a v4 write whose change reached the client's tool, without asking the model", async () => {
    const model = new FakeModel([]);
    const { s, records } = store([{ id: "ea-1", status: "done", error: null }]);
    const verdict = await overseeStep(deps(model), s, request(fix));
    expect(verdict).toMatchObject({ action: "stop" });
    expect(model.requests).toHaveLength(0);
    expect(records[0]).toMatchObject({ model: "none", sources: ["ea-1"] });
  });

  it("never offers a conversation a corrected input, and refuses one", async () => {
    const model = new FakeModel([
      finish({ action: "retry_with", input: {}, note: "Start over.", sources: [] }),
    ]);
    const { s, records } = store();
    const verdict = await overseeStep(
      deps(model),
      s,
      request(talk, { input: { with: "Acme", goal: "Get the price" } }),
    );
    expect(verdict.action).toBe("none");
    expect(finishEnum(model.requests[0])).toEqual(["retry", "ask", "stop"]);
    expect(String(model.requests[0]?.system)).toContain("holds a conversation by email");
    // Migration 0105: kept as not used, with why, and nothing else.
    expect(records.map((r) => [r.action, r.note.includes("Not used: ")])).toEqual([
      ["not_used", true],
    ]);
  });

  it("asks a v4 step's first approver, on that approver's deadline", async () => {
    const model = new FakeModel([
      finish({ action: "ask", question: "Which record?", note: "Two match.", sources: [] }),
    ]);
    const { s, records } = store();
    const verdict = await overseeStep(deps(model), s, request(fix));
    expect(verdict).toEqual({
      action: "ask",
      inboxItemId: "item-1",
      note: "Two match.",
      question: "Which record?",
    });
    expect(records[0]?.ask).toMatchObject({
      approver: "lead",
      stepLabel: "Fix the amount",
      dueAt: new Date(NOW.getTime() + 2 * 3_600_000),
    });
  });

  it("reviews a watched result with the watch's words and its signals as data", async () => {
    const signals: AnomalySignal[] = [{ kind: "empty_output" }];
    const model = new FakeModel([
      finish({ action: "continue", note: "Nothing matched; that is the answer.", sources: [] }),
    ]);
    const { s } = store();
    const verdict = await overseeStep(
      deps(model),
      s,
      request(find, { cause: "checkpoint", error: "", errorKey: "", output: [], signals }),
    );
    expect(verdict.action).toBe("continue");
    const sent = model.requests[0];
    expect(String(sent?.system)).toContain(WATCH_PREAMBLE);
    expect(readStep(sent)).toMatchObject({ output: [], signals });
    // v0.26: a step that only reads may have its result corrected.
    expect(finishEnum(sent)).toEqual(["continue", "retry_with", "ask", "stop", "correct"]);
  });

  it("reviews a checkpoint without signals in its own words, with no signals in the data", async () => {
    const model = new FakeModel([finish({ action: "continue", note: "Right.", sources: [] })]);
    const { s } = store();
    await overseeStep(
      deps(model),
      s,
      request(fix, { cause: "checkpoint", error: "", errorKey: "", output: { ok: true } }),
    );
    const sent = model.requests[0];
    expect(String(sent?.system)).toContain(CHECKPOINT_PREAMBLE);
    expect(String(sent?.system)).not.toContain(WATCH_PREAMBLE);
    expect(readStep(sent)).not.toHaveProperty("signals");
    // Staging, R-a21c0d: before the write, it checks what it would add isn't there already.
    expect(String(sent?.system)).toContain("## Already in the client's tool");
  });
});

// Owner, 2026-11-27: "it should be more goal oriented… understand the goal of the full run".
describe("the run's goal and plan in a review", () => {
  const wf = {
    schemaVersion: 5,
    triggers: [{ id: "t", on: { type: "manual", input: {} } }],
    outputs: [
      { id: "o", name: "Receipts booked", about: "each receipt as an expense", kind: "nothing" },
    ],
    steps: [
      {
        id: "s_code",
        kind: "do",
        name: "Code each receipt",
        doneBy: "rules",
        uses: { type: "action", action: "testkit.thing.read" },
        purpose: "Chooses the account and project for each receipt.",
      },
      { id: "s_end", kind: "end", name: "Done", outputs: ["o"] },
    ],
  };

  it("lists what the run delivers and every step with its purpose, this one marked", () => {
    const plan = runPlan(
      { workflows: [{ slug: "wf", name: "Book receipts", workflow: wf }] } as never,
      "wf",
      "s_code",
    );
    expect(plan).toContain('This run is the workflow "Book receipts".');
    expect(plan).toContain(
      "It is done when it delivers: Receipts booked: each receipt as an expense.",
    );
    expect(plan).toContain(
      "- Code each receipt: Chooses the account and project for each receipt.  ← the step you are reviewing",
    );
    expect(plan).toContain("- Done");
    // Not a step-model workflow: nothing to show.
    expect(runPlan({ workflows: [] } as never, "wf", "s_code")).toBeNull();
  });

  it("puts the plan and the step's purpose in the review's instructions, and judges by the goal", async () => {
    const model = new FakeModel([finish({ action: "continue", note: "Right.", sources: [] })]);
    const d = deps(model);
    const base = (
      d.ports.store as unknown as {
        loadAgentVersion: () => Promise<{ bundle: Record<string, unknown> }>;
      }
    ).loadAgentVersion;
    (d.ports.store as { loadAgentVersion: unknown }).loadAgentVersion = async () => {
      const { bundle } = await base();
      return {
        bundle: { ...bundle, workflows: [{ slug: "wf", name: "Book receipts", workflow: wf }] },
      };
    };
    const { s } = store();
    await overseeStep(
      d,
      s,
      request({ ...fix, id: "s_code" } as OwnerWatchedStep, {
        cause: "checkpoint",
        error: "",
        errorKey: "",
        output: { count: 0 },
      }),
    );
    const system = String(model.requests[0]?.system);
    expect(system).toContain("## The run's goal and plan");
    expect(system).toContain("← the step you are reviewing");
    expect(system).toContain("What it is for: Chooses the account and project for each receipt.");
    expect(system).toContain("leaves the goal out of reach");
  });
});

describe("the watch's history", () => {
  it("is each step's earlier totals by step path, or nothing while the store can't read it", async () => {
    expect(await ownerHistory({}, "t1", { agentId: "a1", workflowSlug: "wf" })).toEqual({});
    const asked: unknown[] = [];
    const history = await ownerHistory(
      {
        recentOutputs: async (_t, input) => {
          asked.push(input);
          return [
            { nodeId: "each:3:put", output: { total: "10" } },
            { nodeId: "each:2:put", output: { total: "12" } },
            { nodeId: "find", output: { items: [] } },
          ];
        },
      },
      "t1",
      { agentId: "a1", workflowSlug: "wf" },
    );
    expect(history).toEqual({
      "each:put": [
        { amount: "10", currency: null },
        { amount: "12", currency: null },
      ],
    });
    expect(asked).toEqual([{ agentId: "a1", workflowSlug: "wf", limit: 500 }]);
  });
});

// v0.25 (ARCHITECTURE §10.26): the owner may propose one of the agent's writes, which a person
// approves before it is made, so a step can finish.
describe("the owner proposes a change", () => {
  function bound(model: FakeModel): RuntimeDeps {
    const d = deps(model);
    const store0 = d.ports.store as unknown as { loadAgentVersion: () => Promise<unknown> };
    const load = store0.loadAgentVersion;
    store0.loadAgentVersion = async () => ({
      ...((await load()) as object),
      bindings: { testkit: "conn-1" },
    });
    return d;
  }
  const change = (input: Record<string, unknown>) =>
    finish({
      action: "change",
      tool: TESTKIT_UPDATE_TOOL,
      input,
      note: "The record's amount must be set before the step can find it.",
      sources: ["rec-1"],
    });

  it("offers the writes of the connections the agent is bound to, only when changes are", async () => {
    const offered = new FakeModel([change({ id: "rec-1", amount: "2.00" })]);
    const { s, records } = store();
    const verdict = await overseeStep(
      bound(offered),
      s,
      request(find, { input: { q: "rec-1" }, error: "nothing found", changes: { left: 3 } }),
    );
    expect(finishEnum(offered.requests[0])).toContain("change");
    expect(String(offered.requests[0]?.system)).toContain("## Changes you may propose");
    expect(String(offered.requests[0]?.system)).toContain(TESTKIT_UPDATE_TOOL);
    expect(verdict).toEqual({
      action: "change",
      tool: TESTKIT_UPDATE_TOOL,
      input: { id: "rec-1", amount: "2.00" },
      note: "The record's amount must be set before the step can find it.",
    });
    // Recorded as a decision, with what it proposed in its note; nothing is written here.
    expect(records[0]).toMatchObject({ action: "change", inputAfter: null });
    expect(records[0]?.note).toContain(`Proposed change: ${TESTKIT_UPDATE_TOOL}`);

    // Without `changes` (a step's question, or the run's used up), it isn't offered at all.
    const plain = new FakeModel([finish({ action: "stop", note: "No.", sources: [] })]);
    await overseeStep(bound(plain), store().s, request(find, { input: { q: "rec-1" } }));
    expect(finishEnum(plain.requests[0])).not.toContain("change");
    expect(String(plain.requests[0]?.system)).not.toContain("Changes you may propose");
    const none = new FakeModel([finish({ action: "stop", note: "No.", sources: [] })]);
    await overseeStep(deps(none), store().s, request(find, { changes: { left: 3 } }));
    expect(finishEnum(none.requests[0])).not.toContain("change");
  });

  it("refuses a change it wasn't offered, one its tool can't take, and an invented id", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ amount: "2.00" }, "the change's input is not valid"],
      [{ id: "rec-999", amount: "2.00" }, "names an id the run's data doesn't hold"],
    ];
    for (const [input, reason] of cases) {
      const model = new FakeModel([change(input)]);
      const verdict = await overseeStep(
        bound(model),
        store().s,
        request(find, { input: { q: "rec-1" }, error: "nothing found", changes: { left: 1 } }),
      );
      expect(verdict).toMatchObject({ action: "none" });
      expect((verdict as { reason: string }).reason).toContain(reason);
    }
    const other = new FakeModel([
      finish({
        action: "change",
        tool: TESTKIT_QUERY_TOOL,
        input: { q: "x" },
        note: "n",
        sources: [],
      }),
    ]);
    const verdict = await overseeStep(
      bound(other),
      store().s,
      request(find, { input: { q: "rec-1" }, changes: { left: 1 } }),
    );
    expect(verdict).toMatchObject({ action: "none" });
  });
});

// v0.25 (§10.26): the owner may ask the agents its operator lets the agent ask (`canCommand`).
describe("the owner consults another agent", () => {
  const LEV = "0192f7a0-0000-7000-8000-0000000000e1";
  function consulting(model: FakeModel, canCommand: string[]): RuntimeDeps {
    const d = deps(model);
    const s = d.ports.store as unknown as { loadAgentVersion: () => Promise<unknown> };
    const load = s.loadAgentVersion;
    s.loadAgentVersion = async () => {
      const a = (await load()) as { bundle: { definition: object } };
      return {
        ...a,
        agentId: "a1",
        bundle: { definition: { ...a.bundle.definition, canCommand } },
      };
    };
    (d.ports as { health?: unknown }).health = {
      agents: async () =>
        [
          { id: LEV, slug: "bookkeeping-owner", name: "Lev" },
          { id: "0192f7a0-0000-7000-8000-0000000000e2", slug: "sales", name: "Sal" },
        ].map((a) => ({
          ...a,
          status: "active",
          runStatus: "idle",
          liveVersionId: null,
          liveVersion: null,
          lastRun: null,
          lastTest: null,
        })),
    };
    (d.ports.log as unknown as Record<string, unknown>).startToolCall = async () => "tc";
    (d.ports.log as unknown as Record<string, unknown>).finishToolCall = async () => undefined;
    return d;
  }
  const consultTool = (req: LlmRequest | undefined) =>
    req?.tools?.find((t) => "name" in t && t.name === "consult") as
      | { description: string; input_schema: { properties: { agentId: { enum: string[] } } } }
      | undefined;

  it("offers only the agents it may ask, and refuses any other", async () => {
    const model = new FakeModel([
      {
        toolUse: {
          name: "consult",
          input: { agentId: "0192f7a0-0000-7000-8000-0000000000e2", question: "Which account?" },
        },
      },
      finish({ action: "stop", note: "Nobody could say.", sources: [] }),
    ]);
    await overseeStep(consulting(model, ["bookkeeping-owner"]), store().s, request(fix));
    const tool = consultTool(model.requests[0]);
    expect(tool?.input_schema.properties.agentId.enum).toEqual([LEV]);
    expect(tool?.description).toContain("Lev");
    expect(tool?.description).not.toContain("Sal");
    // An agent it may not ask is refused, as data, without asking it.
    const results = JSON.stringify(model.requests[1]?.messages.at(-1));
    expect(results).toContain("that agent isn't one you may ask");
  });

  it("offers no consult when the agent may ask nobody", async () => {
    const model = new FakeModel([finish({ action: "stop", note: "No.", sources: [] })]);
    await overseeStep(consulting(model, []), store().s, request(fix));
    expect(consultTool(model.requests[0])).toBeUndefined();
  });
});

// v0.26 (ARCHITECTURE §10.26, build stage 3): when the plan can't reach the run's goal, the owner
// may draft a fix to the flow; offered only where the executor offers it.
describe("the owner drafts a fix to the flow", () => {
  const fixFlow = finish({
    action: "fix_flow",
    fix: "Add a step before booking that makes the card account when it doesn't exist.",
    note: "The plan has no path for a card account that doesn't exist yet.",
    sources: ["run-0"],
    proposal: { summary: "Ignored", change: "The fix is the proposal." },
  });
  const plain = () => new FakeModel([finish({ action: "stop", note: "No.", sources: [] })]);

  it("is offered after a failure only when asked, then parsed and kept under its own name", async () => {
    const offered = new FakeModel([fixFlow]);
    const { s, records } = store();
    const verdict = await overseeStep(deps(offered), s, request(fix, { flowFix: { left: 1 } }));
    expect(finishEnum(offered.requests[0])).toContain("fix_flow");
    expect(String(offered.requests[0]?.system)).toContain(
      "## When the plan itself can't reach the goal",
    );
    expect(verdict).toEqual({
      action: "fix_flow",
      fix: "Add a step before booking that makes the card account when it doesn't exist.",
      note: "The plan has no path for a card account that doesn't exist yet.",
      sources: ["run-0"],
    });
    // Kept under its own name (migration 0104) with its words in the note, and no proposal
    // item: the operator's item comes once the draft passed.
    expect(records[0]).toMatchObject({ action: "fix_flow", proposal: null, inputAfter: null });
    expect(records[0]?.proposalItem).toBeUndefined();
    expect(records[0]?.note).toContain("Draft fix to the flow: Add a step");
  });

  it("isn't offered without the executor's offer, with none left, or on a plain checkpoint", async () => {
    for (const over of [
      {},
      { flowFix: { left: 0 } },
      // A checkpoint with no signal that the run ends short.
      { cause: "checkpoint" as const, output: { ok: true }, flowFix: { left: 1 } },
    ]) {
      const model = plain();
      await overseeStep(deps(model), store().s, request(fix, over));
      expect(finishEnum(model.requests[0])).not.toContain("fix_flow");
      expect(String(model.requests[0]?.system)).not.toContain("the plan itself");
      const finishTool = model.requests[0]?.tools?.find(
        (t) => "name" in t && t.name === "finish",
      ) as { input_schema: { properties: Record<string, unknown> } } | undefined;
      expect(finishTool?.input_schema.properties).toBeDefined();
      expect(finishTool?.input_schema.properties.fix).toBeUndefined();
    }
    // Not on a conversation.
    const talking = plain();
    await overseeStep(deps(talking), store().s, request(talk, { flowFix: { left: 1 } }));
    expect(finishEnum(talking.requests[0])).not.toContain("fix_flow");
  });

  it("is offered on a result about to end the run short of its goal", async () => {
    const ends: AnomalySignal = {
      kind: "ends_short",
      fork: "Anything to book?",
      path: "Nothing could be coded",
      end: "Needs a person",
    };
    const model = new FakeModel([fixFlow]);
    const verdict = await overseeStep(
      deps(model),
      store().s,
      request(find, {
        cause: "checkpoint",
        input: { q: "x" },
        output: { rows: [] },
        error: "",
        errorKey: "",
        signals: [ends],
        flowFix: { left: 1 },
      }),
    );
    expect(finishEnum(model.requests[0])).toContain("fix_flow");
    expect(verdict).toMatchObject({ action: "fix_flow" });
  });

  it("refuses a fix_flow it wasn't offered", async () => {
    const model = new FakeModel([fixFlow]);
    const verdict = await overseeStep(deps(model), store().s, request(fix));
    expect(verdict).toMatchObject({ action: "none" });
  });
});

// v0.25 (ARCHITECTURE §10.26, build stage 4): the owner calls another of the client's processes
// that accepts the call; offered only where the executor offers calls and apps/api found some.
describe("the owner calls another process", () => {
  const ledger: OwnerCallable = {
    id: "ledger/create-account",
    agentId: "0192f7a0-0000-7000-8000-0000000000f1",
    agentSlug: "ledger",
    agentName: "Ledger",
    workflowSlug: "create-account",
    workflowName: "Create an account",
    purpose: "keeps the chart of accounts. Every account the business books to exists.",
    reads: ["name", "type"],
    outputs: ["The account: its id and name"],
  };
  const calls = { left: 3, processes: [ledger] };
  const callIt = (over: Record<string, unknown> = {}) =>
    finish({
      action: "call",
      process: ledger.id,
      input: { name: "Employee reimbursements", type: "liability" },
      note: "The receipt books to a liability account that doesn't exist; Ledger makes accounts.",
      sources: ["rec-1"],
      ...over,
    });
  const plain = () => new FakeModel([finish({ action: "stop", note: "No.", sources: [] })]);
  const finishProps = (req: LlmRequest | undefined) =>
    (
      req?.tools?.find((t) => "name" in t && t.name === "finish") as
        | { input_schema: { properties: Record<string, unknown> } }
        | undefined
    )?.input_schema.properties;

  it("is offered only when asked, with only the processes it may call, then parsed", async () => {
    const model = new FakeModel([callIt()]);
    const { s, records } = store();
    const verdict = await overseeStep(deps(model), s, request(find, { input: { q: "x" }, calls }));
    const sent = model.requests[0];
    expect(finishEnum(sent)).toContain("call");
    expect(finishProps(sent)?.process).toBeDefined();
    const system = String(sent?.system);
    expect(system).toContain("## Processes you may call");
    expect(system).toContain('- ledger/create-account: "Create an account" on Ledger.');
    expect(system).toContain("It reads from its input: name, type.");
    expect(system).toContain("You may call at most 3 more in this run.");
    expect(verdict).toEqual({
      action: "call",
      process: ledger.id,
      agentId: ledger.agentId,
      agentName: "Ledger",
      workflowName: "Create an account",
      input: { name: "Employee reimbursements", type: "liability" },
      note: "The receipt books to a liability account that doesn't exist; Ledger makes accounts.",
    });
    // Kept under its own name (migration 0104), what it called in the note.
    expect(records[0]).toMatchObject({ action: "call", inputAfter: null, proposal: null });
    expect(records[0]?.note).toContain(
      "Called: Create an account on Ledger (ledger/create-account)",
    );
  });

  it("asks exactly as before when not offered: no calls, none left, or none to call", async () => {
    const before = plain();
    await overseeStep(deps(before), store().s, request(find, { input: { q: "x" } }));
    for (const over of [
      { calls: { left: 0, processes: [ledger] } },
      { calls: { left: 3, processes: [] } },
    ]) {
      const model = plain();
      await overseeStep(deps(model), store().s, request(find, { input: { q: "x" }, ...over }));
      // Byte for byte the request a review without calls sends (replay fixtures keep their hash).
      expect(JSON.stringify(model.requests[0])).toBe(JSON.stringify(before.requests[0]));
    }
    expect(finishEnum(before.requests[0])).not.toContain("call");
    expect(finishProps(before.requests[0])?.process).toBeUndefined();
    // Not on a conversation.
    const talking = plain();
    await overseeStep(deps(talking), store().s, request(talk, { calls }));
    expect(finishEnum(talking.requests[0])).not.toContain("call");
  });

  it("refuses a call it wasn't offered, a process it wasn't shown, and an invented id", async () => {
    const unoffered = await overseeStep(
      deps(new FakeModel([callIt()])),
      store().s,
      request(find, { input: { q: "x" } }),
    );
    expect(unoffered).toMatchObject({ action: "none" });
    const cases: [Record<string, unknown>, string][] = [
      [{ process: "sales/close-deal" }, "is not a process this review may call"],
      [{ input: { accountId: "acct-777", name: "x" } }, "names an id the run's data doesn't hold"],
    ];
    for (const [over, reason] of cases) {
      const { s, records } = store();
      const verdict = await overseeStep(
        deps(new FakeModel([callIt(over)])),
        s,
        request(find, { input: { q: "x" }, calls }),
      );
      expect(verdict).toMatchObject({ action: "none" });
      expect((verdict as { reason: string }).reason).toContain(reason);
      // Migration 0105: kept as not used, with why, and nothing else.
      expect(records.map((r) => [r.action, r.note.includes("Not used: ")])).toEqual([
        ["not_used", true],
      ]);
    }
  });
});

// Staging, 2026-11-29 (R-638fc7): a step's second review in the run has the loop's budget.
describe("the loop's budget", () => {
  it("lets a second review of a step spend up to the loop's limit", async () => {
    const spent = (s: OversightStore) => {
      s.runTotals = async () => ({ count: 1, costUsd: "0.23" });
      return s;
    };
    const first = new FakeModel([finish({ action: "stop", note: "No.", sources: [] })]);
    const one = await overseeStep(deps(first), spent(store().s), request(fix, { seq: 1 }));
    // Past the owner's own $0.25 only with the next review: $0.23 is under it, so both review.
    expect(one).toMatchObject({ action: "stop" });
    const over = (s: OversightStore) => {
      s.runTotals = async () => ({ count: 1, costUsd: "0.30" });
      return s;
    };
    const firstOver = new FakeModel([finish({ action: "stop", note: "No.", sources: [] })]);
    expect(
      await overseeStep(deps(firstOver), over(store().s), request(fix, { seq: 1 })),
    ).toMatchObject({ action: "none" });
    const second = new FakeModel([finish({ action: "stop", note: "No.", sources: [] })]);
    expect(
      await overseeStep(deps(second), over(store().s), request(fix, { seq: 2 })),
    ).toMatchObject({ action: "stop" });
  });
});

// Supervisor audit (owner, 2026-12-06).
describe("the supervisor audit", () => {
  it("reads past the first 8,000 characters, a page at a time, and may use what it read", async () => {
    const big = { rows: Array.from({ length: 900 }, (_, i) => ({ n: i, id: `rec-${i}` })) };
    const model = new FakeModel([
      { toolUse: { name: "read_step", input: { part: "input", from: 8000 } } },
      finish({ action: "stop", note: "Read it all; the schema is wrong.", sources: [] }),
    ]);
    const { s } = store();
    const verdict = await overseeStep(deps(model), s, request(fix, { input: big }));
    expect(verdict).toMatchObject({ action: "stop" });
    expect(String(readStep(model.requests[0]).input)).toContain('call read_step with part "input"');
    expect(model.requests).toHaveLength(2);
    const last = model.requests[1]?.messages.at(-1);
    const block = Array.isArray(last?.content) ? last.content[0] : undefined;
    expect(block).toMatchObject({ type: "tool_result" });
    expect(String(block && "content" in block ? block.content : "")).toMatch(
      /^input, characters 8000 to 16000 of \d+: Read on from 16000\./,
    );
  });

  it("answers a page out of range, or a part it doesn't have, as an error", () => {
    expect(readStepPage({ input: "abc" }, { part: "input", from: 5 }).error).toBe(true);
    expect(readStepPage({ input: "abc" }, { part: "output", from: 0 }).error).toBe(true);
    expect(readStepPage({ input: "abc" }, { part: "nope" }).error).toBe(true);
    expect(readStepPage({ input: "abc" }, { part: "input", from: 1 })).toEqual({
      text: "input, characters 1 to 3 of 3: That is the end.\nbc",
      error: false,
    });
  });

  it("corrects a refused action input against the action's own schema", async () => {
    const mail = processes.Process.parse({
      schemaVersion: 4,
      triggers: [{ id: "t", on: { type: "manual", input: {} } }],
      steps: [
        {
          id: "mail",
          kind: "write",
          name: "Send email",
          action: "send_email",
          input: { to: "a@b.co", subject: "Hi", body: "Hello" },
        },
      ],
    }).steps[0] as OwnerWatchedStep;
    const model = new FakeModel([
      finish({
        action: "retry_with",
        input: { to: "a@b.co", subject: "Hi", body: "Hello" },
        note: "Dropped the key Send email doesn't take.",
        sources: [],
      }),
    ]);
    const { s } = store();
    const verdict = await overseeStep(
      deps(model),
      s,
      request(mail, {
        input: { to: "a@b.co", subject: "Hi", body: "Hello", text: "x" },
        actionInput: true,
        error: 'refused: Send email: Unrecognized key: "text"',
      }),
    );
    expect(verdict).toMatchObject({ action: "retry_with" });
    expect(String(model.requests[0]?.system)).toContain("does the action Send email");
  });

  it("reviews a failed step it doesn't watch only to stop, with a proposal", async () => {
    const each = processes.Process.parse({
      schemaVersion: 4,
      triggers: [{ id: "t", on: { type: "manual", input: {} } }],
      steps: [
        {
          id: "each",
          kind: "for_each",
          name: "Each manager",
          over: "{{x}}",
          steps: [
            { id: "n", kind: "notify", name: "Tell", notify: { to: ["lead"], message: "y" } },
          ],
        },
      ],
    }).steps[0] as OverseeRequest["step"];
    const model = new FakeModel([
      finish({
        action: "stop",
        note: "x is a text, not a list.",
        proposal: { summary: "Group the managers first", change: "Add a group step." },
        sources: [],
      }),
    ]);
    const { s, records } = store();
    const verdict = await overseeStep(
      deps(model),
      s,
      request(each, { input: null, error: '"{{x}}" is not a list', errorKey: "for_each:failed" }),
    );
    expect(verdict).toMatchObject({ action: "stop" });
    expect(finishEnum(model.requests[0])).toEqual(["stop"]);
    expect(String(model.requests[0]?.system)).toContain("is a for_each step of the plan");
    expect(records[0]).toMatchObject({ action: "stop" });
    expect(records[0]?.proposal).toBeTruthy();
    // A step it doesn't watch is never reviewed after it succeeded.
    const quiet = new FakeModel([]);
    expect(
      await overseeStep(deps(quiet), store().s, request(each, { cause: "checkpoint" })),
    ).toMatchObject({ action: "none" });
  });
});

describe("the content review of a run's result", () => {
  const end = { id: "run:conclusion", kind: "stop", name: "The run's result", status: "succeeded" };
  const ask = (over: Partial<OverseeRequest> = {}) =>
    request(end as unknown as OverseeRequest["step"], {
      nodeId: "run:conclusion",
      cause: "checkpoint",
      input: null,
      error: "",
      errorKey: "",
      output: { delivered: { total: "90.00" }, steps: {}, writes: [] },
      conclusion: true,
      ...over,
    });

  it("reads the result in its own words and may only pass it or flag it", async () => {
    const model = new FakeModel([finish({ action: "continue", note: "Adds up.", sources: [] })]);
    const { s, records } = store();
    const verdict = await overseeStep(deps(model), s, ask());
    expect(verdict).toMatchObject({ action: "continue" });
    expect(String(model.requests[0]?.system)).toContain(CONCLUSION_PREAMBLE);
    expect(String(model.requests[0]?.system)).not.toContain("## Already in the client's tool");
    expect(finishEnum(model.requests[0])).toEqual(["continue", "stop"]);
    expect(readStep(model.requests[0]).output).toMatchObject({ delivered: { total: "90.00" } });
    expect(records[0]).toMatchObject({ action: "continue", nodeId: "run:conclusion" });
  });

  it("opens an item for us when it flags the result", async () => {
    const model = new FakeModel([
      finish({
        action: "stop",
        note: "The total is 90.00 but the lines add to 9.00.",
        sources: [],
      }),
    ]);
    const { s, records } = store();
    await overseeStep(deps(model), s, ask());
    expect(records[0]?.operatorItem?.title).toBe(
      "Check this run's result: The total is 90.00 but the lines add to 9.00.",
    );
  });
});
