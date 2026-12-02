// v0.12 W2-C: one skill test case (ARCHITECTURE §9.10, docs/plan.md §1.46). The skill's definition
// at the version under test runs through `runAgent`, as a run's step would, but every port is in
// memory and every tool answers from the case's fixtures:
// - read tools answer with the first fixture for that tool whose input matches; a call no fixture
//   answers is refused;
// - every write (internal or to a client's tool) is refused, whatever the fixtures say;
// - no connector, connection, credential, database or inbox is reached: nothing is written
//   anywhere, so a case "never touches a client's tools" (invariant 8: test runs never write).
// Model calls go to `transport`: live in the Worker, replayed or faked in tests. Cost and tokens are
// counted here and never reach a client's usage.

import {
  type AgentBundle,
  type Fixture,
  fixtureFor,
  loopReads,
  type SkillDefinition,
  type ToolSpec,
  toolLookup,
} from "@countersign/core";
import { DEFAULT_MODELS, type LlmMessage, type LlmTransport } from "@countersign/llm";
import { z } from "zod";
import type { ModelCallPort } from "../log/model-calls";
import { SkillCatalog } from "../registry/skills";
import { type RegisteredTool, ToolRegistry } from "../registry/tools";
import type { RuntimeDeps } from "../runtime/context";
import type {
  ExternalActionStore,
  PinnedAgent,
  RunLog,
  RuntimeStore,
  ToolCallStatus,
} from "../runtime/ports";
import { runAgent, toolName } from "../runtime/run-agent";
import type { DocumentFile, DocumentsPort, InternalTool, PlatformStore } from "../tools/types";

/** A uuid that names no row: the bench's agent, version and run ids. */
const BENCH_ID = "00000000-0000-4000-8000-00000000be0c";

export const BENCH_REFUSED_WRITE = "the test bench refuses every write";

export class BenchNeverWritesError extends Error {
  override name = "BenchNeverWritesError";
  constructor(what: string) {
    super(`the test bench never writes (${what})`);
  }
}

export interface SkillCaseInput {
  /** The skill's definition at the version under test. */
  definition: SkillDefinition;
  /** The case's client, or null for a shared case. Only ever passed to in-memory ports. */
  tenantId: string | null;
  input: unknown;
  fixtures: readonly Fixture[];
  /**
   * Files the input names by id, held in memory (a skill tried on a sample PDF or image, owner
   * 2026-11-24): an AI skill's `x-document` input reads them. Nothing else reaches a document.
   */
  files?: readonly DocumentFile[];
}

export interface SkillCaseDeps {
  /** The platform's tool registry: specs only (handlers run only when pure). */
  tools: ToolRegistry;
  transport: LlmTransport;
  now?: () => Date;
  /** The bench agent's model for agent-mode skills; default the platform's reasoning model. */
  model?: { id: string; maxTokens?: number };
  /**
   * The operator's switches for a built-in connector's actions (Web), so a test run obeys them as a
   * live run does; without it none is switched off.
   */
  actionSwitches?: (connectorId: string) => Promise<Record<string, boolean> | null>;
  /** Where the bench's model calls are recorded (ours); without it they are only counted. */
  modelCalls?: ModelCallPort;
}

export interface BenchToolCall {
  tool: string;
  status: ToolCallStatus;
  /** Why it was refused or failed; null when it answered. */
  reason: string | null;
  /** What the model asked with, and what came back (long ones cut): the Loop test's turns. */
  input?: unknown;
  output?: unknown;
}

/**
 * One turn of a Loop on the bench (step model §8): what the model said, the tools it called with
 * what came back, and whether it finished. The next turn is what it decided from this one.
 */
export interface BenchTurn {
  n: number;
  /** The model's own words that turn (its reasoning in the open), null when it said none. */
  said: string | null;
  calls: BenchToolCall[];
  /** The model ended the Loop this turn, with its answer. */
  finished: boolean;
  /** The calls it asked for as the model named them, before any was allowed. */
  asked?: { name: string; input: unknown }[];
}

const CLIP = 4000;

/** A value kept for the turn view: as is when short, else its first characters as text. */
function clip(value: unknown): unknown {
  if (value === undefined) return undefined;
  const text = JSON.stringify(value);
  if (text === undefined || text.length <= CLIP) return value;
  return `${text.slice(0, CLIP)}…`;
}

export interface SkillCaseRun {
  status: "succeeded" | "failed";
  /** The skill's output (what the case compares); null when it produced none. */
  output: unknown;
  error: string | null;
  costUsd: string;
  tokensIn: number;
  tokensOut: number;
  modelCalls: number;
  toolCalls: BenchToolCall[];
  /** A Loop skill's turns, in order (empty for every other skill). */
  turns: BenchTurn[];
}

/** Every tool answers from the fixtures; a pure handler runs as itself. */
class FixtureToolRegistry extends ToolRegistry {
  constructor(
    private readonly base: ToolRegistry,
    private readonly fixtures: readonly Fixture[],
  ) {
    super({});
  }

  override has(id: string): boolean {
    return this.base.has(id);
  }

  override get(id: string): RegisteredTool | undefined {
    const real = this.base.get(id);
    if (!real) return undefined;
    if (real.kind === "internal" && real.tool.pure === true) return real;
    return { kind: "internal", spec: real.spec, tool: fixtureTool(real.spec, this.fixtures) };
  }

  override list(): RegisteredTool[] {
    return this.base.list().flatMap((t) => this.get(t.spec.id) ?? []);
  }

  override specs(): Record<string, ToolSpec> {
    return this.base.specs();
  }
}

function fixtureTool(spec: ToolSpec, fixtures: readonly Fixture[]): InternalTool {
  return {
    spec,
    input: z.unknown(),
    output: z.unknown(),
    async run(input) {
      // Writes never get here (the policy refuses them first); this is the second lock.
      if (spec.sideEffect !== "none") throw new BenchNeverWritesError(spec.id);
      const f = fixtureFor(fixtures, spec.id, input);
      if (!f) throw new Error(`refused: no fixture answers ${spec.id} with this input`);
      return f.output ?? null;
    },
  };
}

/** The bench's agent: neutral words, the platform's model, no memory, no bindings. */
function benchAgent(def: SkillDefinition, model: { id: string; maxTokens?: number }): AgentBundle {
  // A Loop's turns are its own limit; the bench's agent allows at least as many.
  const maxSteps = Math.max(12, def.loop?.maxTurns ?? 0);
  return {
    schemaVersion: 1,
    definition: {
      schemaVersion: 2,
      identity: {
        name: "Test bench",
        role: "runs one skill on a saved example",
        mission: "Do the task as written, from the tool results you get.",
      },
      kind: "functional",
      model: { id: model.id, maxTokens: model.maxTokens ?? 4096 },
      instructions: "Do the task as written. Use only the tools you are given.",
      skills: [{ skill: def.id, settings: {} }],
      extraTools: [],
      canCommand: [],
      permissions: { mode: "suggest_only" },
      budgets: { maxSteps, maxCostUsd: "0.50" },
      memory: { enabled: false },
    },
    workflows: [],
  };
}

const refuse = (what: string) => () => Promise.reject(new BenchNeverWritesError(what));

const notOnBench = (what: string) => () =>
  Promise.reject(new Error(`${what} isn't available on the test bench`));

/**
 * The bench's documents: only the files the case brought, read from memory. A PDF or an image is a
 * model's (`file`), a table file Read table's (`table`), as the real port splits them.
 */
function benchDocuments(files: readonly DocumentFile[]): DocumentsPort {
  const find = (id: string) => {
    const f = files.find((x) => x.documentId === id);
    if (!f) throw new Error(`document ${id} isn't one this try brought`);
    return f;
  };
  const isTable = (mime: string) =>
    mime === "text/csv" ||
    mime === "application/json" ||
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return {
    get: async () => null,
    extract: notOnBench("reading a stored document"),
    findSupport: notOnBench("finding a document"),
    matchBill: notOnBench("matching a bill"),
    async file(_tenant, id) {
      const f = find(id);
      if (isTable(f.mimeType)) throw new Error(`${f.filename} is a table: Read table reads it`);
      return f;
    },
    async table(_tenant, id) {
      const f = find(id);
      if (!isTable(f.mimeType)) throw new Error(`${f.filename} isn't a table`);
      return f;
    },
  };
}

/** Runs one skill case. Never throws for the skill's own failures: they come back as `failed`. */
export async function runSkillCase(
  deps: SkillCaseDeps,
  input: SkillCaseInput,
): Promise<SkillCaseRun> {
  const def = input.definition;
  const tenantId = input.tenantId ?? BENCH_ID;
  const calls: BenchToolCall[] = [];
  const turns: BenchTurn[] = [];
  const empty = (): SkillCaseRun => ({
    status: "failed",
    output: null,
    error: null,
    costUsd: "0.000000",
    tokensIn: 0,
    tokensOut: 0,
    modelCalls: 0,
    toolCalls: calls,
    turns,
  });

  // DECISION: a tool-mode skill runs on the bench only when its handler is marked `pure` (reads
  // only its input); any other handler reads a client's data, so its case is an error, not a pass.
  if (def.mode === "tool") {
    const handler = def.handler ? deps.tools.get(def.handler) : undefined;
    if (handler?.kind !== "internal" || handler.tool.pure !== true) {
      return {
        ...empty(),
        error: `${def.id} runs ${def.handler ?? "no handler"}, which reads more than its input: tool skills run on the bench only with a pure handler`,
      };
    }
  }

  const pinned: PinnedAgent = {
    agentId: BENCH_ID,
    agentVersionId: BENCH_ID,
    tenantId,
    slug: "test-bench",
    version: 1,
    bundle: benchAgent(def, deps.model ?? { id: DEFAULT_MODELS.reasoning }),
    bindings: {},
    approver: null,
  };
  const store: RuntimeStore = {
    loadAgentVersion: async () => pinned,
    resolveCustomSkill: async (_tenant, ref) => ({
      ref,
      definition: def,
      source: input.tenantId ? "client" : "shared",
      versionId: null,
      version: null,
    }),
    memoryNotes: async () => [],
    connection: async () => null,
    ...(deps.actionSwitches ? { actionSwitches: deps.actionSwitches } : {}),
    grant: async () => null,
    agentStage: async () => null,
    approvalRouting: async () => ({
      rules: [],
      revision: 0,
      clientDefault: null,
      members: new Set(),
    }),
    run: async () => ({ mode: "test", agentId: BENCH_ID }),
    askTarget: async () => null,
  };
  const toolCalls = new Map<string, number>();
  let seq = 0;
  const log: RunLog = {
    startAskRun: refuse("ask run"),
    finishAskRun: refuse("ask run"),
    startStepRun: async () => BENCH_ID,
    finishStepRun: async () => undefined,
    addUsage: async () => undefined,
    async startToolCall(_tenant, call) {
      seq += 1;
      const id = `call-${seq}`;
      toolCalls.set(id, calls.length);
      const entry: BenchToolCall = {
        tool: call.tool,
        status: "running",
        reason: null,
        input: clip(call.input),
      };
      calls.push(entry);
      turns.at(-1)?.calls.push(entry);
      return id;
    },
    async finishToolCall(_tenant, id, result) {
      const at = toolCalls.get(id);
      const entry = at === undefined ? undefined : calls[at];
      if (!entry) return;
      entry.status = result.status;
      const out = result.output as { refused?: unknown; error?: unknown } | null | undefined;
      const why = out?.refused ?? out?.error;
      entry.reason = typeof why === "string" ? why.slice(0, 300) : null;
      entry.output = clip(result.output);
    },
  };
  const actions: ExternalActionStore = {
    propose: refuse("external action"),
    get: async () => null,
    byKey: async () => null,
    claim: refuse("external action"),
    complete: refuse("external action"),
    fail: refuse("external action"),
    refuse: refuse("external action"),
  };
  // An escalation (a budget hit) opens no inbox item: the case just fails.
  const platform: PlatformStore = {
    createInboxItem: async () => ({ id: BENCH_ID }),
    postMessage: refuse("message"),
    writeMemory: refuse("memory note"),
  };
  const tools = new FixtureToolRegistry(deps.tools, input.fixtures);
  const runtime: RuntimeDeps = {
    ports: {
      store,
      log,
      actions,
      platform,
      ...(deps.modelCalls ? { modelCalls: deps.modelCalls } : {}),
      ...(input.files?.length ? { documents: benchDocuments(input.files) } : {}),
    },
    tools,
    // Every skill reference resolves through `store` to the version under test, built-ins too.
    catalog: new SkillCatalog([]),
    transport: loopTranscript(deps.transport, turns),
    ...(deps.now ? { now: deps.now } : {}),
    policy: {
      refuseTool: ({ toolId }) =>
        tools.get(toolId)?.spec.sideEffect === "none" ? null : BENCH_REFUSED_WRITE,
    },
  };

  try {
    const result = await runAgent(runtime, {
      tenantId,
      agentVersionId: BENCH_ID,
      skill: def.id,
      input: input.input,
      runId: BENCH_ID,
      stepId: "test-case",
      mode: "test",
      // A Loop skill runs as a Loop step would: its own goal, its Get actions, its turns.
      ...(def.loop
        ? {
            loop: {
              goal: def.loop.goal,
              instructions: "",
              reads: loopReads(def, toolLookup(deps.tools.specs())),
              maxTurns: def.loop.maxTurns,
              atLimit: def.loop.atLimit,
            },
          }
        : {}),
    });
    refusedAsks(turns);
    const base = {
      costUsd: result.costUsd,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      modelCalls: result.modelCalls,
      toolCalls: calls,
      turns,
    };
    if (result.status === "succeeded" || result.status === "awaiting_approval") {
      return { ...base, status: "succeeded", output: result.output ?? null, error: null };
    }
    const error =
      result.status === "failed"
        ? result.error
        : result.status === "escalated"
          ? `budget reached: ${result.reason}`
          : `stopped: ${result.status}`;
    return { ...base, status: "failed", output: null, error };
  } catch (error) {
    refusedAsks(turns);
    return { ...empty(), error: error instanceof Error ? error.message : String(error) };
  }
}

/** Counts each model answer as a turn: its words, and whether it ended the Loop (`finish`). */
function loopTranscript(base: LlmTransport, turns: BenchTurn[]): LlmTransport {
  return {
    ...base,
    async create(request, options) {
      const message: LlmMessage = await base.create(request, options);
      const said = message.content
        .flatMap((b) => (b.type === "text" ? [b.text.trim()] : []))
        .filter(Boolean)
        .join("\n");
      turns.push({
        n: turns.length + 1,
        said: said ? said.slice(0, 2000) : null,
        calls: [],
        finished: message.content.some((b) => b.type === "tool_use" && b.name === "finish"),
        asked: message.content.flatMap((b) =>
          b.type === "tool_use" && b.name !== "finish"
            ? [{ name: b.name, input: clip(b.input) }]
            : [],
        ),
      });
      return message;
    },
  };
}

/**
 * A call the model asked for that the runtime never ran (a tool the Loop was not offered, such as
 * a write) has no tool-call row: it is added to its turn as refused, so the view shows it.
 */
function refusedAsks(turns: BenchTurn[]): void {
  for (const turn of turns) {
    const ran = new Set(turn.calls.map((c) => toolName(c.tool)));
    for (const ask of turn.asked ?? []) {
      if (ran.delete(ask.name)) continue;
      turn.calls.push({
        tool: ask.name.replaceAll("__", "."),
        status: "refused",
        reason: "not an action this Loop may use",
        input: ask.input,
      });
    }
    delete turn.asked;
  }
}
