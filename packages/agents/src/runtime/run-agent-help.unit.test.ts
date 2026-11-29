// R3 and §10.26 (v0.26): words of help a workflow step is handed beside its input (the lead's
// answer, or a continuation's words for the step that runs again) are taken out before the input
// is checked against the skill's schema, and reach the model beside the input, as data.

import type { AgentBundle, SkillDefinition } from "@countersign/core";
import { FakeModel, type FakeTurn } from "@countersign/llm";
import { describe, expect, it } from "vitest";
import { SkillCatalog } from "../registry/skills";
import { ToolRegistry } from "../registry/tools";
import { PLATFORM_TOOLS } from "../tools/platform";
import type { RuntimeDeps } from "./context";
import type { PinnedAgent, RunLog, RuntimeStore } from "./ports";
import { runAgent, splitHelp } from "./run-agent";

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

describe("help handed beside a skill step's input", () => {
  it("is taken out of the input unless the skill's input declares it", () => {
    expect(splitHelp(STRICT, { doc: "a", help: "Page 2." })).toEqual({
      input: { doc: "a" },
      help: "Page 2.",
    });
    expect(splitHelp(STRICT, { doc: "a" })).toEqual({ input: { doc: "a" } });
    const own = { type: "object", properties: { help: { type: "string" } } };
    expect(splitHelp(own, { help: "mine" })).toEqual({ input: { help: "mine" } });
    expect(splitHelp(STRICT, "text")).toEqual({ input: "text" });
  });

  it("passes a strict input check and reaches the model beside the input, as data", async () => {
    const model = new FakeModel([finish({ total: "12.00" })]);
    const result = await runAgent(deps(model), {
      tenantId: TENANT,
      agentVersionId: "v1",
      skill: READ_TOTAL.id,
      input: { doc: "invoice 7", help: "The total is on page 2." },
      runId: "r1",
      stepId: "read",
    });
    expect(result.status).toBe("succeeded");
    const sent = JSON.stringify(model.requests[0]?.messages);
    expect(sent).toContain("The total is on page 2.");
    expect(sent).toContain("invoice 7");
    // Never in the instructions (invariant 9).
    expect(JSON.stringify(model.requests[0]?.system ?? "")).not.toContain("page 2");
  });
});
