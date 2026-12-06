// Think harder (owner, 2026-12-06): a step that names a stronger model (`model.harder`) offers
// `think_harder`; once called, the rest of the step runs on the stronger model, with all it read.

import type { AgentBundle, SkillDefinition } from "@countersign/core";
import { FakeModel, type FakeTurn } from "@countersign/llm";
import { describe, expect, it } from "vitest";
import { SkillCatalog } from "../registry/skills";
import { ToolRegistry } from "../registry/tools";
import { PLATFORM_TOOLS } from "../tools/platform";
import type { RuntimeDeps } from "./context";
import type { PinnedAgent, RunLog, RuntimeStore } from "./ports";
import { runAgent, THINK_HARDER_TOOL } from "./run-agent";

const TENANT = "11111111-1111-4111-8111-111111111111";

// An input schema that allows no field but its own, as Zod writes one.
const STRICT = {
  type: "object",
  properties: { doc: { type: "string" } },
  required: ["doc"],
  additionalProperties: false,
};

const READ_TOTAL = {
  schemaVersion: 1,
  id: "custom:read-total",
  name: "Read the total",
  description: "Read an invoice's total",
  category: "receivables",
  mode: "task",
  model: { id: "claude-haiku-5-5" },
  instructions: "Read the total.",
  tools: [],
  input: STRICT,
  output: { type: "object", properties: { total: { type: "string" } }, required: ["total"] },
  settings: [],
  requiresConnectors: [],
  requiresPacks: [],
  producesAlerts: false,
} as unknown as SkillDefinition;

function deps(model: FakeModel): RuntimeDeps {
  const pinned = {
    agentId: "a1",
    agentVersionId: "v1",
    tenantId: TENANT,
    slug: "clerk",
    version: 1,
    bundle: {
      schemaVersion: 1,
      definition: {
        schemaVersion: 2,
        identity: { name: "Clerk", role: "receivables clerk", mission: "Keep receivables tidy." },
        kind: "functional",
        model: { id: "claude-sonnet-5-5", maxTokens: 1024 },
        instructions: "Work carefully.",
        skills: [{ skill: READ_TOTAL.id, settings: {} }],
        extraTools: [],
        canCommand: [],
        permissions: { mode: "suggest_only" },
        budgets: { maxSteps: 5, maxCostUsd: "1" },
        memory: { enabled: false },
      },
      workflows: [],
    } as unknown as AgentBundle,
    bindings: {},
    approver: null,
  } as PinnedAgent;
  const store = {
    loadAgentVersion: async () => pinned,
    resolveCustomSkill: async (_t: string, ref: string) => ({
      ref,
      definition: READ_TOTAL,
      source: "client",
      versionId: null,
      version: null,
    }),
    memoryNotes: async () => [],
    run: async () => ({ mode: "live", agentId: "a1" }),
  } as unknown as RuntimeStore;
  const log = {
    startStepRun: async () => "step-1",
    finishStepRun: async () => undefined,
    addUsage: async () => undefined,
    startToolCall: async () => "tc",
    finishToolCall: async () => undefined,
  } as unknown as RunLog;
  const tools = new ToolRegistry({ platform: PLATFORM_TOOLS });
  return {
    ports: { store, log, modelCalls: { record: async () => undefined } } as never,
    tools,
    catalog: new SkillCatalog([], tools),
    transport: model,
    now: () => new Date("2026-11-20T12:00:00Z"),
  };
}

const finish = (input: unknown): FakeTurn => ({ toolUse: { name: "finish", input } });
const harder: FakeTurn = { toolUse: { name: THINK_HARDER_TOOL, input: { why: "a pattern" } } };

const step = (model: { id: string; harder?: string }) => ({
  tenantId: TENANT,
  agentVersionId: "v1",
  skill: READ_TOTAL.id,
  input: { doc: "invoice 7" },
  model,
  runId: "r1",
  stepId: "read",
});

describe("think harder", () => {
  it("switches the rest of the step to the stronger model, once", async () => {
    const model = new FakeModel([harder, harder, finish({ total: "12.00" })]);
    const result = await runAgent(
      deps(model),
      step({ id: "claude-haiku-5-5", harder: "claude-sonnet-5-5" }),
    );
    expect(result.status).toBe("succeeded");
    expect(model.requests.map((r) => r.model)).toEqual([
      "claude-haiku-5-5",
      "claude-sonnet-5-5",
      "claude-sonnet-5-5",
    ]);
    expect(model.requests[0]?.tools?.map((t) => t.name)).toContain(THINK_HARDER_TOOL);
    // What the cheap model read goes on with the strong one; asking again changes nothing.
    expect(JSON.stringify(model.requests[1]?.messages)).toContain("invoice 7");
    expect(JSON.stringify(model.requests[2]?.messages)).toContain("already the stronger model");
  });

  it("isn't offered without a stronger model, or when the step already runs on it", async () => {
    for (const choice of [
      { id: "claude-haiku-5-5" },
      { id: "claude-sonnet-5-5", harder: "claude-sonnet-5-5" },
    ]) {
      const model = new FakeModel([finish({ total: "12.00" })]);
      await runAgent(deps(model), step(choice));
      expect(model.requests[0]?.tools?.map((t) => t.name)).not.toContain(THINK_HARDER_TOOL);
    }
  });
});
