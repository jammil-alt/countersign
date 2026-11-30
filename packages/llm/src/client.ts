// The model client the platform calls: one request in, one message out, with usage and cost
// worked out at call time and handed to `onCall` (successes and failures alike) so the caller can
// write it on the step run (ARCHITECTURE §13).

import { z } from "zod";
import {
  checkEmbeddings,
  DEFAULT_EMBEDDING_MODEL,
  EMBEDDING_DIMENSIONS,
  EMBEDDING_PRICES,
  EmbeddingsNotSupportedError,
  type EmbedRequest,
  type EmbedResponse,
  embeddingCostOf,
} from "./embeddings";
import type * as Anthropic from "./messages";
import { currentModel, DEFAULT_MODEL, type ModelId } from "./models";
import { costOf, type ModelPrice, PRICES, priceFor } from "./pricing";
import { providerOf } from "./route";
import type { LlmMessage, LlmRequest, LlmTransport } from "./transport";
import { type LlmUsage, partialUsageOf, usageOf, ZERO_USAGE } from "./usage";

export interface LlmCallRecord {
  readonly model: ModelId;
  readonly ok: boolean;
  readonly usage: LlmUsage;
  /** USD, 6 places; null when the model has no price or the call failed before an answer. */
  readonly costUsd: string | null;
  readonly durationMs: number;
  readonly stopReason: string | null;
  readonly error?: string;
  /** Free-form label from the caller (skill id, step id, …) carried through to `onCall`. */
  readonly label?: string;
}

/**
 * What was sent and what came back, for callers that keep model calls (v0.12 W1-E: `model_call`
 * rows with their bodies, ARCHITECTURE §10.10). `response` is null when the call failed.
 */
export interface LlmExchange {
  readonly request: LlmRequest;
  readonly response: LlmMessage | null;
}

export interface LlmCallResult {
  readonly message: LlmMessage;
  readonly record: LlmCallRecord;
}

export interface LlmClientOptions {
  readonly transport: LlmTransport;
  readonly defaultModel?: ModelId;
  readonly defaultMaxTokens?: number;
  readonly prices?: Readonly<Record<ModelId, ModelPrice>>;
  readonly onCall?: (record: LlmCallRecord, exchange: LlmExchange) => void | Promise<void>;
  /**
   * §1.88: an embedding call's record (input tokens and cost; no output). Kept apart from
   * `onCall`, whose exchange is a message call's request and answer.
   */
  readonly onEmbed?: (record: LlmCallRecord) => void | Promise<void>;
  readonly embeddingPrices?: Readonly<Record<ModelId, string>>;
  /** Monotonic-ish milliseconds, for durations. Tests pass a fixed clock. */
  readonly clock?: () => number;
}

export type MessageInput = Omit<LlmRequest, "model" | "max_tokens"> & {
  readonly model?: ModelId;
  readonly max_tokens?: number;
};

export interface CallToolInput<T> {
  readonly model?: ModelId;
  readonly system?: string | Anthropic.TextBlockParam[];
  readonly messages: Anthropic.MessageParam[];
  readonly tool: {
    readonly name: string;
    readonly description: string;
    readonly schema: z.ZodType<T>;
    /** Ask the API to keep arguments schema-valid. Only for schemas strict mode accepts. */
    readonly strict?: boolean;
  };
  readonly maxTokens?: number;
  readonly effort?: "low" | "medium" | "high" | "xhigh" | "max";
  readonly label?: string;
  readonly signal?: AbortSignal;
}

export interface CallToolResult<T> extends LlmCallResult {
  readonly value: T;
}

export type LlmToolErrorCode = "no_tool_call" | "invalid_input" | "refusal" | "max_tokens";

/**
 * Models sometimes send a nested object or list as its JSON text (`"fitgap": "{\"rows\": …}"`).
 * Where the schema wanted an object or a list and got a string that parses to one, the parsed
 * value is put in its place; the caller validates again. The input itself is left as it was: a
 * copy comes back, or the same input when there was nothing to repair.
 */
// DECISION (QA on staging, 2026-11-16): repair, don't refuse. A whole fit-gap was lost three
// times because the model sent it as text; the content was right, only its encoding wasn't.
export function unstringified(input: unknown, issues: readonly z.core.$ZodIssue[]): unknown {
  let out = input;
  for (const issue of issues) {
    if (issue.code !== "invalid_type") continue;
    if (issue.expected !== "object" && issue.expected !== "array") continue;
    if (issue.path.length === 0) continue;
    const value = valueAt(out, issue.path);
    if (typeof value !== "string") continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      continue;
    }
    const fits =
      issue.expected === "array"
        ? Array.isArray(parsed)
        : typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
    if (!fits) continue;
    if (out === input) out = structuredClone(input);
    setAt(out, issue.path, parsed);
  }
  return out;
}

/** Keys a repair never walks through or writes: they reach an object's prototype. */
const UNSAFE_KEYS: ReadonlySet<PropertyKey> = new Set(["__proto__", "constructor", "prototype"]);

/** The value at `path`, through own properties only (never a prototype's). */
function valueAt(root: unknown, path: readonly PropertyKey[]): unknown {
  let at: unknown = root;
  for (const key of path) {
    if (typeof at !== "object" || at === null) return undefined;
    if (UNSAFE_KEYS.has(key) || !Object.hasOwn(at, key)) return undefined;
    at = (at as Record<PropertyKey, unknown>)[key];
  }
  return at;
}

/** Replaces the own property at `path`; nothing is written where there is none, or to a prototype. */
function setAt(root: unknown, path: readonly PropertyKey[], value: unknown): void {
  const key = path[path.length - 1];
  if (key === undefined || path.some((k) => UNSAFE_KEYS.has(k))) return;
  const parent = valueAt(root, path.slice(0, -1));
  if (typeof parent === "object" && parent !== null && Object.hasOwn(parent, key)) {
    Object.defineProperty(parent, key, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
}

/** The model's answer could not be used: no call to the tool, input that fails the schema, etc. */
export class LlmToolError extends Error {
  override name = "LlmToolError";
  readonly code: LlmToolErrorCode;
  readonly toolName: string;
  /** The tool input the model sent, when it sent one. */
  readonly input: unknown;
  readonly issues: readonly z.core.$ZodIssue[];
  readonly result: LlmCallResult;
  constructor(
    code: LlmToolErrorCode,
    message: string,
    details: {
      toolName: string;
      result: LlmCallResult;
      input?: unknown;
      issues?: readonly z.core.$ZodIssue[];
    },
  ) {
    super(message);
    this.code = code;
    this.toolName = details.toolName;
    this.input = details.input;
    this.issues = details.issues ?? [];
    this.result = details.result;
  }
}

/** §1.88: texts to embed; the model and size default to the vendor catalog's. */
export interface EmbedInput {
  readonly texts: readonly string[];
  readonly model?: ModelId;
  readonly dimensions?: number;
  readonly label?: string;
  readonly signal?: AbortSignal;
}

export interface EmbedResult {
  readonly embeddings: number[][];
  readonly record: LlmCallRecord;
}

export interface LlmClient {
  message(
    input: MessageInput,
    options?: { label?: string; signal?: AbortSignal },
  ): Promise<LlmCallResult>;
  callTool<T>(input: CallToolInput<T>): Promise<CallToolResult<T>>;
  /**
   * §1.88: one embedding call. Refused before it is made when the model has no price; its cost
   * goes to `onEmbed` (successes and failures alike), as a message's goes to `onCall`.
   */
  embed(input: EmbedInput): Promise<EmbedResult>;
}

/** The JSON Schema the API sees for a Zod schema: its input form, without `$schema`. */
export function toolInputSchema(schema: z.ZodType): Anthropic.ToolInputSchema {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<
    string,
    unknown
  >;
  delete json.$schema;
  if (json.type !== "object") {
    throw new Error("a tool's input schema must be an object schema");
  }
  return json as Anthropic.ToolInputSchema;
}

// DECISION: no forced tool_choice. `{type: "tool"}` and `{type: "any"}` are rejected (400) by
// claude-sonnet-5-5 and claude-opus-5-5, our defaults (they always think), so a call that wants
// its answer as one tool's input sends `auto` with parallel calls off and an instruction naming
// the tool (`answerToolInstruction`), then reads the answer with `answerToolCall`: a missing call
// is an error, not a retry. callTool does this, and so does every runtime call that offers more
// tools than the one that answers (a `read_*` tool already called, then `finish`).
export const ANSWER_TOOL_CHOICE = {
  type: "auto",
  disable_parallel_tool_use: true,
} as const satisfies Anthropic.ToolChoice;

/** The instruction that names the tool an answer must come in. */
export function answerToolInstruction(toolName: string): string {
  return `Give your answer by calling the \`${toolName}\` tool exactly once.`;
}

/**
 * The call to `toolName` in an answer. Throws LlmToolError when there is none: the model declined
 * (`refusal`), answered without it (`no_tool_call`), or ran out of `max_tokens` (`max_tokens`).
 * An answer cut off at max_tokens is never used, even when it holds a call to the tool: the
 * call's input may be incomplete (a cut-off input that doesn't parse reads as `{}`).
 */
export function answerToolCall(result: LlmCallResult, toolName: string): Anthropic.ToolUseBlock {
  const { message: response } = result;
  if (response.stop_reason === "refusal") {
    throw new LlmToolError("refusal", `the model declined to call ${toolName}`, {
      toolName,
      result,
    });
  }
  const call = response.content.find(
    (b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === toolName,
  );
  if (response.stop_reason === "max_tokens") {
    throw new LlmToolError(
      "max_tokens",
      `the answer was cut off at max_tokens ${call ? "while" : "before"} calling ${toolName}: raise the model's max tokens`,
      { toolName, result, ...(call ? { input: call.input } : {}) },
    );
  }
  if (!call) {
    throw new LlmToolError("no_tool_call", `the model answered without calling ${toolName}`, {
      toolName,
      result,
    });
  }
  return call;
}

/**
 * A call to a model of another provider than Anthropic's that has no price. Refused before it is
 * made: its cost would be recorded as nothing, so no run, owner or monthly cost limit could stop
 * it.
 */
export class UnpricedModelError extends Error {
  override name = "UnpricedModelError";
  readonly model: ModelId;
  constructor(model: ModelId) {
    super(`no price for ${model}: add it to packages/llm/src/pricing.ts before using it`);
    this.model = model;
  }
}

export function createLlmClient(options: LlmClientOptions): LlmClient {
  const { transport } = options;
  const prices = options.prices ?? PRICES;
  const clock = options.clock ?? (() => Date.now());
  const defaultModel = options.defaultModel ?? DEFAULT_MODEL;
  const defaultMaxTokens = options.defaultMaxTokens ?? 16_000;

  async function report(record: LlmCallRecord, exchange: LlmExchange) {
    await options.onCall?.(record, exchange);
  }

  async function message(
    input: MessageInput,
    opts: { label?: string; signal?: AbortSignal } = {},
  ): Promise<LlmCallResult> {
    const request = {
      ...input,
      model: currentModel(input.model ?? defaultModel),
      max_tokens: input.max_tokens ?? defaultMaxTokens,
    } as LlmRequest;
    // DECISION (Models: xAI and Gemini): an unpriced Anthropic id still runs and is recorded with
    // no cost, as before; an unpriced id of a prefixed provider is refused here, as validation
    // refuses it in a definition (core's `definitionModelErrors`).
    if (providerOf(request.model) !== "anthropic" && !priceFor(request.model, prices)) {
      throw new UnpricedModelError(request.model);
    }
    const started = clock();
    const label = opts.label === undefined ? {} : { label: opts.label };
    let response: LlmMessage;
    try {
      response = await transport.create(request, opts.signal ? { signal: opts.signal } : {});
    } catch (error) {
      // §1.210: a call that broke after it started was billed for what it used: recorded at that,
      // never at nothing.
      const partial = partialUsageOf(error);
      const model = (partial?.model || request.model) as ModelId;
      await report(
        {
          model,
          ok: false,
          usage: partial?.usage ?? ZERO_USAGE,
          costUsd: partial ? costOf(model, partial.usage, prices) : null,
          durationMs: clock() - started,
          stopReason: null,
          error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
          ...label,
        },
        { request, response: null },
      );
      throw error;
    }
    const usage = usageOf(response);
    const record: LlmCallRecord = {
      // Priced by the model that answered, which is what was billed.
      model: response.model || request.model,
      ok: response.stop_reason !== "refusal",
      usage,
      costUsd: costOf(response.model || request.model, usage, prices),
      durationMs: clock() - started,
      stopReason: response.stop_reason,
      ...label,
    };
    await report(record, { request, response });
    return { message: response, record };
  }

  async function callTool<T>(input: CallToolInput<T>): Promise<CallToolResult<T>> {
    const { tool } = input;
    const instruction: Anthropic.TextBlockParam = {
      type: "text",
      text: answerToolInstruction(tool.name),
    };
    const system =
      input.system === undefined
        ? [instruction]
        : typeof input.system === "string"
          ? [{ type: "text" as const, text: input.system }, instruction]
          : [...input.system, instruction];
    const result = await message(
      {
        ...(input.model ? { model: input.model } : {}),
        max_tokens: input.maxTokens ?? defaultMaxTokens,
        system,
        messages: input.messages,
        tools: [
          {
            name: tool.name,
            description: tool.description,
            input_schema: toolInputSchema(tool.schema),
            ...(tool.strict ? { strict: true } : {}),
          },
        ],
        tool_choice: ANSWER_TOOL_CHOICE,
        ...(input.effort ? { output_config: { effort: input.effort } } : {}),
      },
      {
        ...(input.label === undefined ? {} : { label: input.label }),
        ...(input.signal ? { signal: input.signal } : {}),
      },
    );
    // Refusal, a cut-off answer (even one holding the call) and a missing call all throw here
    // (answerToolCall), so a call that fails the schema below was finished: invalid input.
    const call = answerToolCall(result, tool.name);
    let parsed = tool.schema.safeParse(call.input);
    if (!parsed.success) {
      const repaired = unstringified(call.input, parsed.error.issues);
      if (repaired !== call.input) {
        const again = tool.schema.safeParse(repaired);
        if (again.success) parsed = again;
      }
    }
    if (!parsed.success) {
      throw new LlmToolError(
        "invalid_input",
        `${tool.name} input failed validation: ${z.prettifyError(parsed.error)}`,
        { toolName: tool.name, result, input: call.input, issues: parsed.error.issues },
      );
    }
    return { ...result, value: parsed.data };
  }

  async function embed(input: EmbedInput): Promise<EmbedResult> {
    const model = input.model ?? DEFAULT_EMBEDDING_MODEL;
    const embeddingPrices = options.embeddingPrices ?? EMBEDDING_PRICES;
    // DECISION: every embedding model must be priced, whoever provides it (as a prefixed
    // provider's message model must): an unpriced call could not be stopped by any cost limit.
    if (embeddingPrices[model] === undefined) throw new UnpricedModelError(model);
    if (!transport.embed) {
      throw new EmbeddingsNotSupportedError("this transport offers no embeddings");
    }
    const request: EmbedRequest = {
      model,
      input: input.texts,
      dimensions: input.dimensions ?? EMBEDDING_DIMENSIONS,
    };
    const started = clock();
    const label = input.label === undefined ? {} : { label: input.label };
    let response: EmbedResponse;
    try {
      response = checkEmbeddings(
        request,
        await transport.embed(request, input.signal ? { signal: input.signal } : {}),
      );
    } catch (error) {
      await options.onEmbed?.({
        model,
        ok: false,
        usage: ZERO_USAGE,
        costUsd: null,
        durationMs: clock() - started,
        stopReason: null,
        error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        ...label,
      });
      throw error;
    }
    const record: LlmCallRecord = {
      // Priced by the platform id asked for: the provider answers with its own name.
      model,
      ok: true,
      usage: { ...ZERO_USAGE, inputTokens: response.usage.inputTokens },
      costUsd: embeddingCostOf(model, response.usage.inputTokens, embeddingPrices),
      durationMs: clock() - started,
      stopReason: null,
      ...label,
    };
    await options.onEmbed?.(record);
    return { embeddings: response.embeddings, record };
  }

  return { message, callTool, embed };
}
