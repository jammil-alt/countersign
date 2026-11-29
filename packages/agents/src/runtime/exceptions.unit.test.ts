// Exceptions handled by instruction (owner, 2026-11-28), in the runtime with no database: a
// workflow's AI step may ask how to handle a case its plan doesn't cover, runs again with the
// answer as data, and is shown the instructions kept from earlier answers for its skill.

import { PERSON_ANSWERED, personAnswer, type SkillDefinition } from "@countersign/core";
import { FakeModel, type FakeTurn, type LlmRequest } from "@countersign/llm";
import { describe, expect, it } from "vitest";
import { SkillCatalog } from "../registry/skills";
import { IN_A_STEP } from "../registry/step-skills";
import { ToolRegistry } from "../registry/tools";
import { PLATFORM_TOOLS } from "../tools/platform";
import { EXCEPTION_SUBJECT, keepExceptionAnswer } from "./call-tool";
import type { RuntimeDeps, StepContext } from "./context";
import {
  EXCEPTION_NOTE_SCOPE,
  EXCEPTION_TEST_NOTE_SCOPE,
  exceptionInstructions,
  exceptionNote,
  exceptionTag,
  isExceptionTag,
  QUESTION_MAX,
  shorten,
} from "./exceptions";
import type { MemoryNoteRecord, PinnedAgent, RunLog, RuntimeStore } from "./ports";
import { runAgent } from "./run-agent";

const TENANT = "11111111-1111-4111-8111-111111111111";

const CODE: SkillDefinition = {
  schemaVersion: 1,
  id: "custom:code-receipts",
  name: "Code each receipt",
  description: "Lays out each receipt's expense",
  // The skill stored behind a workflow's AI step: the only kind that may ask.
  category: IN_A_STEP,
  mode: "task",
  model: { id: "claude-haiku-4-5" },
  instructions: "Book each receipt from a Bank or Credit Card account.",
  tools: [],
  // Strict, so an answer added to the input would be refused if it reached the check.
  input: {
    type: "object",
    properties: { paidWith: { type: "string" } },
    required: ["paidWith"],
    additionalProperties: false,
  },
  output: { type: "object", properties: { count: { type: "number" } }, required: ["count"] },
  settings: [],
  requiresConnectors: [],
  requiresPacks: [],
  producesAlerts: false,
};

const TAG = exceptionTag(`${CODE.id}@6`);

function setUp(
  notes: Record<string, string[]> = {},
  mode: "live" | "test" = "live",
  definition: SkillDefinition = CODE,
) {
  const read: string[] = [];
  const pinned: PinnedAgent = {
    agentId: "a1",
    agentVersionId: "v1",
    tenantId: TENANT,
    slug: "clerk",
    version: 1,
    bundle: {
      schemaVersion: 1,
      definition: {
        schemaVersion: 2,
        identity: { name: "Clerk", role: "bookkeeper", mission: "Book receipts." },
        kind: "functional",
        model: { id: "claude-sonnet-5-5", maxTokens: 1024 },
        instructions: "Work carefully.",
        skills: [{ skill: CODE.id, settings: {} }],
        extraTools: [],
        canCommand: [],
        permissions: { mode: "suggest_only" },
        budgets: { maxSteps: 5, maxCostUsd: "1" },
        memory: { enabled: false },
      },
      workflows: [],
    },
    bindings: {},
    approver: null,
  };
  const store = {
    loadAgentVersion: async () => pinned,
    resolveCustomSkill: async (_t: string, ref: string) => ({
      ref,
      definition,
      source: "client",
      versionId: null,
      version: null,
    }),
    memoryNotes: async (
      _t: string,
      _a: string,
      _n: number,
      scope = "agent",
    ): Promise<MemoryNoteRecord[]> => {
      read.push(scope);
      return (notes[scope] ?? []).map((note, i) => ({
        id: `${scope}-${i}`,
        note,
        scope,
        createdAt: new Date(Date.UTC(2026, 10, 20 - i)),
      }));
    },
    run: async () => ({ mode, agentId: "a1" }),
  } as unknown as RuntimeStore;
  const log = {
    startStepRun: async () => "step-1",
    finishStepRun: async () => undefined,
    addUsage: async () => undefined,
    startToolCall: async () => "tc",
    finishToolCall: async () => undefined,
  } as unknown as RunLog;
  const tools = new ToolRegistry({ platform: PLATFORM_TOOLS });
  const deps = (model: FakeModel): RuntimeDeps => ({
    ports: { store, log, modelCalls: { record: async () => undefined } } as never,
    tools,
    catalog: new SkillCatalog([], tools),
    transport: model,
    now: () => new Date("2026-11-28T12:00:00Z"),
  });
  return { deps, read };
}

const toolNames = (req: LlmRequest | undefined) =>
  (req?.tools ?? []).map((t) => ("name" in t ? t.name : ""));

function taskData(req: LlmRequest | undefined): Record<string, unknown> {
  const msg = req?.messages[2];
  const block = Array.isArray(msg?.content) ? msg.content[0] : undefined;
  const text = block && "content" in block ? block.content : "{}";
  return JSON.parse(typeof text === "string" ? text : "{}");
}

const call = (name: string, input: unknown): FakeTurn => ({ toolUse: { name, input } });

describe("exceptions handled by instruction", () => {
  it("lets a workflow step ask how to handle a case its plan doesn't cover", async () => {
    const { deps } = setUp();
    const model = new FakeModel([
      call("need_help", {
        question: "Dana paid with her own card. Which account should these be booked through?",
        tried: ["Looked for a personal-card account: there is none"],
      }),
    ]);
    const result = await runAgent(deps(model), {
      tenantId: TENANT,
      agentVersionId: "v1",
      skill: `${CODE.id}@6`,
      input: { paidWith: "own card" },
      runId: "r1",
      stepId: "code",
      exceptions: true,
    });
    expect(toolNames(model.requests[0])).toContain("need_help");
    expect(result).toMatchObject({
      status: "succeeded",
      output: {
        needsHelp: {
          question: "Dana paid with her own card. Which account should these be booked through?",
          tried: ["Looked for a personal-card account: there is none"],
          remember: "[exception skill=custom:code-receipts]",
        },
      },
    });
  });

  it("never offers it to a step outside a workflow", async () => {
    const { deps } = setUp();
    const model = new FakeModel([call("finish", { count: 0 })]);
    await runAgent(deps(model), {
      tenantId: TENANT,
      agentVersionId: "v1",
      skill: CODE.id,
      input: { paidWith: "own card" },
      runId: "r1",
      stepId: "code",
    });
    expect(toolNames(model.requests[0])).not.toContain("need_help");
  });

  // Staging tests, 2026-11-28: a pack skill copied into a client (`custom:semantic-match-vendor`)
  // was offered it, which changed its recorded requests.
  it("never offers it to a library or pack skill, even in a workflow", async () => {
    const { deps } = setUp({}, "live", { ...CODE, category: "materials" });
    const model = new FakeModel([call("finish", { count: 0 })]);
    await runAgent(deps(model), {
      tenantId: TENANT,
      agentVersionId: "v1",
      skill: CODE.id,
      input: { paidWith: "own card" },
      runId: "r1",
      stepId: "code",
      exceptions: true,
    });
    expect(toolNames(model.requests[0])).not.toContain("need_help");
  });

  it("runs again with the answer as data, beside the input, and can't ask twice", async () => {
    const { deps } = setUp();
    const model = new FakeModel([call("finish", { count: 2 })]);
    const result = await runAgent(deps(model), {
      tenantId: TENANT,
      agentVersionId: "v1",
      skill: CODE.id,
      input: { paidWith: "own card", help: "Book it as a bill to the employee." },
      runId: "r1",
      stepId: "code",
      exceptions: true,
    });
    expect(result).toMatchObject({ status: "succeeded", output: { count: 2 } });
    expect(toolNames(model.requests[0])).not.toContain("need_help");
    expect(taskData(model.requests[0])).toMatchObject({
      input: { paidWith: "own card" },
      instructions: { answerToYourQuestion: "Book it as a bill to the employee." },
    });
  });

  it("says a person's answer came from a person (staging, R-96be18)", async () => {
    const { deps } = setUp();
    const model = new FakeModel([call("finish", { count: 2 })]);
    await runAgent(deps(model), {
      tenantId: TENANT,
      agentVersionId: "v1",
      skill: CODE.id,
      input: { paidWith: "own card", help: personAnswer("Book it as a bill to the employee.") },
      runId: "r1",
      stepId: "code",
      exceptions: true,
    });
    expect(taskData(model.requests[0])).toMatchObject({
      input: { paidWith: "own card" },
      instructions: {
        answerToYourQuestion: {
          from: PERSON_ANSWERED,
          answer: "Book it as a bill to the employee.",
        },
      },
    });
  });

  it("shows the instructions kept for its skill; a live run reads live ones only", async () => {
    const kept = exceptionNote(TAG, "Paid with own card?", "Book a bill to the employee.");
    const other = exceptionNote("[exception skill=custom:other]", "Q", "Not this one.");
    const test = exceptionNote(TAG, "Test case?", "From a test.");
    const { deps, read } = setUp({
      [EXCEPTION_NOTE_SCOPE]: [kept, other],
      [EXCEPTION_TEST_NOTE_SCOPE]: [test],
    });
    const model = new FakeModel([call("finish", { count: 1 })]);
    await runAgent(deps(model), {
      tenantId: TENANT,
      agentVersionId: "v1",
      skill: CODE.id,
      input: { paidWith: "own card" },
      runId: "r1",
      stepId: "code",
      exceptions: true,
    });
    expect(read).toEqual([EXCEPTION_NOTE_SCOPE]);
    expect(taskData(model.requests[0]).instructions).toMatchObject({
      kept: [{ case: "Paid with own card?", instruction: "Book a bill to the employee." }],
    });
    expect(toolNames(model.requests[0])).toContain("need_help");
  });

  it("lets a test run read what earlier test runs were told, as well as live ones", async () => {
    const { deps, read } = setUp(
      { [EXCEPTION_TEST_NOTE_SCOPE]: [exceptionNote(TAG, "Test case?", "From a test.")] },
      "test",
    );
    const model = new FakeModel([call("finish", { count: 1 })]);
    await runAgent(deps(model), {
      tenantId: TENANT,
      agentVersionId: "v1",
      skill: CODE.id,
      input: { paidWith: "own card" },
      runId: "r1",
      stepId: "code",
      exceptions: true,
    });
    expect(read).toEqual([EXCEPTION_NOTE_SCOPE, EXCEPTION_TEST_NOTE_SCOPE]);
    expect(taskData(model.requests[0]).instructions).toMatchObject({
      kept: [{ case: "Test case?", instruction: "From a test." }],
    });
  });

  it("keeps an instruction as a tagged note and reads it back by its tag", () => {
    expect(TAG).toBe("[exception skill=custom:code-receipts]");
    expect(isExceptionTag(TAG)).toBe(true);
    expect(isExceptionTag("[browse-help skill=x sites=a.com]")).toBe(false);
    const note = exceptionNote(TAG, " Which\\naccount? ", "Use a bill. Case: not a case.");
    expect(exceptionInstructions(TAG, [note, "an agent's own note"])).toEqual([
      { case: "Which\\naccount?", instruction: "Use a bill. Case: not a case." },
    ]);
  });

  it("keeps a person's answer in the agent's memory and proposes it to the operator", async () => {
    for (const mode of ["live", "test"] as const) {
      const notes: { scope: string; note: string }[] = [];
      const items: { kind: string; subjectType?: string; payload: unknown }[] = [];
      const deps = {
        ports: {
          log: { startToolCall: async () => "tc", finishToolCall: async () => undefined },
          platform: {
            writeMemory: async (_t: string, n: { scope: string; note: string }) => {
              notes.push(n);
              return { id: "note-1" };
            },
            createInboxItem: async (_t: string, item: (typeof items)[number]) => {
              items.push(item);
              return { id: "item-1" };
            },
          },
        },
      } as unknown as RuntimeDeps;
      const step = {
        tenantId: TENANT,
        agent: {
          agentId: "a1",
          agentVersionId: "v1",
          bundle: { definition: { identity: { name: "Clerk" } } },
        },
        runId: "r1",
        stepRunId: "sr1",
        stepId: "code",
        mode,
      } as unknown as StepContext;
      await keepExceptionAnswer(deps, step, {
        remember: TAG,
        question: "Paid with own card?",
        answer: "Book a bill to the employee.",
        stepName: "Code each receipt",
      });
      expect(notes).toEqual([
        {
          agentId: "a1",
          scope: mode === "test" ? EXCEPTION_TEST_NOTE_SCOPE : EXCEPTION_NOTE_SCOPE,
          note: `${TAG} Case: Paid with own card? Instruction: Book a bill to the employee.`,
        },
      ]);
      expect(items).toEqual([
        expect.objectContaining({
          kind: "review",
          subjectType: EXCEPTION_SUBJECT,
          assigneeRole: "operator",
          payload: expect.objectContaining({
            case: "Paid with own card?",
            instruction: "Book a bill to the employee.",
          }),
        }),
      ]);
    }
    await expect(
      keepExceptionAnswer({} as RuntimeDeps, {} as StepContext, {
        remember: "[browse-help skill=x sites=a.com]",
        question: "q",
        answer: "a",
        stepName: "s",
      }),
    ).rejects.toThrow("not an exception's tag");
  });

  // Staging, 2026-11-28: a 500-character cut ended the question mid-word.
  it("keeps a long question whole up to its limit, and cuts a longer one at a word", () => {
    const long = `${"Which account? ".repeat(80)}`.trim();
    expect(long.length).toBeGreaterThan(QUESTION_MAX);
    const cut = shorten(long, QUESTION_MAX);
    expect(cut.length).toBeLessThanOrEqual(QUESTION_MAX);
    expect(cut.endsWith("account?…") || cut.endsWith("Which…")).toBe(true);
    expect(shorten("Short.", QUESTION_MAX)).toBe("Short.");
  });
});
