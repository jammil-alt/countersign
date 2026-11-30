import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AnthropicError } from "./anthropic";
import {
  createLlmClient,
  type LlmCallRecord,
  LlmToolError,
  toolInputSchema,
  UnpricedModelError,
  unstringified,
} from "./client";
import { FakeModel, type FakeTurn, fakeMessage } from "./fake";
import type * as Anthropic from "./messages";

const Verdict = z.object({
  same: z.boolean(),
  confidence: z.number().min(0).max(1),
  reason: z.string(),
});

const tool = {
  name: "record_verdict",
  description: "Record whether two lines match",
  schema: Verdict,
};

function setup(...turns: FakeTurn[]) {
  const model = new FakeModel(turns);
  const records: LlmCallRecord[] = [];
  const llm = createLlmClient({ transport: model, onCall: (r) => void records.push(r) });
  return { model, records, llm };
}

describe("callTool", () => {
  it("returns the validated tool input", async () => {
    const { llm, model, records } = setup({
      toolUse: {
        name: "record_verdict",
        input: { same: true, confidence: 0.9, reason: "same SKU" },
      },
    });
    const { value } = await llm.callTool({
      model: "claude-haiku-5-5",
      system: "Compare the lines.",
      messages: [{ role: "user", content: "A vs B" }],
      tool,
    });
    expect(value).toEqual({ same: true, confidence: 0.9, reason: "same SKU" });

    const sent = model.requests[0];
    expect(sent?.model).toBe("claude-haiku-5-5");
    expect(sent?.tool_choice).toEqual({ type: "auto", disable_parallel_tool_use: true });
    expect(sent?.tools?.[0]).toMatchObject({ name: "record_verdict" });
    expect(JSON.stringify(sent?.system)).toContain("record_verdict");
    expect(records).toHaveLength(1);
    expect(records[0]?.ok).toBe(true);
  });

  it("throws invalid_input with the issues when the input fails the schema", async () => {
    const { llm, records } = setup({
      toolUse: { name: "record_verdict", input: { same: "yes", confidence: 2 } },
    });
    const error = await llm
      .callTool({ messages: [{ role: "user", content: "A vs B" }], tool })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmToolError);
    const e = error as LlmToolError;
    expect(e.code).toBe("invalid_input");
    expect(e.input).toEqual({ same: "yes", confidence: 2 });
    expect(e.issues.map((i) => i.path.join("."))).toEqual(
      expect.arrayContaining(["same", "confidence", "reason"]),
    );
    // The call was still paid for and recorded.
    expect(records).toHaveLength(1);
    expect(e.result.record.costUsd).not.toBeNull();
  });

  it("parses a nested object or list the model sent as JSON text", async () => {
    const Turn = z.object({
      text: z.string(),
      plan: z.object({ rows: z.array(z.object({ id: z.string() })) }).optional(),
      tags: z.array(z.string()).default([]),
      note: z.string().optional(),
    });
    const input = {
      text: "Here it is.",
      plan: JSON.stringify({ rows: [{ id: "r1" }] }),
      tags: '["a","b"]',
      note: '{"stays":"a string"}',
    };
    const { llm } = setup({ toolUse: { name: "turn", input } });
    const { value } = await llm.callTool({
      messages: [{ role: "user", content: "go" }],
      tool: { name: "turn", description: "A turn", schema: Turn },
    });
    expect(value).toEqual({
      text: "Here it is.",
      plan: { rows: [{ id: "r1" }] },
      tags: ["a", "b"],
      note: '{"stays":"a string"}',
    });
    // The model's own input is left as it sent it.
    expect(typeof input.plan).toBe("string");
  });

  it("never repairs through or onto a prototype", () => {
    const Rec = z.object({ notes: z.record(z.string(), z.object({ a: z.string() })) });
    const input = JSON.parse('{"notes": {"__proto__": "{\\"polluted\\": \\"yes\\"}"}}');
    const parsed = Rec.safeParse(input);
    const issues = parsed.success ? [] : parsed.error.issues;
    const out = unstringified(input, [
      ...issues,
      { code: "invalid_type", expected: "object", path: ["notes", "__proto__"], message: "x" },
      { code: "invalid_type", expected: "object", path: ["__proto__", "polluted"], message: "x" },
    ] as never);
    const notes = (out as { notes: Record<string, unknown> }).notes;
    expect(Object.getPrototypeOf(notes)).toBe(Object.prototype);
    expect(notes.polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty("polluted");
  });

  it("still refuses JSON text that isn't the object the schema wants", async () => {
    const Turn = z.object({ plan: z.object({ rows: z.array(z.string()) }) });
    const { llm } = setup({ toolUse: { name: "turn", input: { plan: '["not", "an object"]' } } });
    await expect(
      llm.callTool({
        messages: [{ role: "user", content: "go" }],
        tool: { name: "turn", description: "A turn", schema: Turn },
      }),
    ).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("says max_tokens when a call cut off mid-input fails the schema", async () => {
    const { llm } = setup({
      message: fakeMessage(
        "claude-sonnet-5-5",
        [
          {
            type: "tool_use",
            id: "toolu_cut",
            name: "record_verdict",
            input: {},
            caller: { type: "direct" },
          } as Anthropic.ToolUseBlock,
        ],
        "max_tokens",
      ),
    });
    const error = await llm
      .callTool({ messages: [{ role: "user", content: "A vs B" }], tool })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmToolError);
    expect(error).toMatchObject({ code: "max_tokens" });
    expect((error as Error).message).toContain("cut off at max_tokens");
  });

  it("throws no_tool_call when the model answers in text", async () => {
    const { llm } = setup({ text: "They look the same to me." });
    await expect(
      llm.callTool({ messages: [{ role: "user", content: "A vs B" }], tool }),
    ).rejects.toMatchObject({ code: "no_tool_call" });
  });

  it("throws max_tokens, not the input, when the call was cut off at max_tokens", async () => {
    const { llm } = setup({
      toolUse: { name: "record_verdict", input: { same: true, confidence: 0.9, reason: "s" } },
      cutOff: true,
    });
    const error = await llm
      .callTool({ messages: [{ role: "user", content: "A vs B" }], tool })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmToolError);
    expect((error as LlmToolError).code).toBe("max_tokens");
    expect((error as Error).message).toMatch(/cut off at max_tokens/);
  });

  it("asks the default models for the tool without forcing it", async () => {
    for (const model of ["claude-sonnet-5-5", "claude-opus-5-5"]) {
      const { llm } = setup({
        toolUse: { name: "record_verdict", input: { same: true, confidence: 1, reason: "r" } },
      });
      await expect(
        llm.callTool({ model, messages: [{ role: "user", content: "A vs B" }], tool }),
      ).resolves.toMatchObject({ value: { same: true } });
    }
  });

  it("throws refusal on a refusal stop", async () => {
    const { llm } = setup({ refusal: true });
    await expect(
      llm.callTool({ messages: [{ role: "user", content: "A vs B" }], tool }),
    ).rejects.toMatchObject({ code: "refusal" });
  });
});

describe("message", () => {
  it("records a failed call with no cost and rethrows", async () => {
    const { llm, records } = setup({ error: new Error("overloaded") });
    await expect(llm.message({ messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(
      "overloaded",
    );
    expect(records).toEqual([
      expect.objectContaining({ ok: false, costUsd: null, error: "Error: overloaded" }),
    ]);
  });

  it("defaults the model to Sonnet and carries the label", async () => {
    const { llm, model, records } = setup({ text: "ok" });
    await llm.message({ messages: [{ role: "user", content: "hi" }] }, { label: "skill:x" });
    expect(model.requests[0]?.model).toBe("claude-sonnet-5-5");
    expect(records[0]?.label).toBe("skill:x");
  });
});

// Models: xAI and Gemini. A call with no price would count as $0 against every cost limit.
describe("unpriced models", () => {
  it("refuses an unpriced xai: or google: id before calling, so no limit sees it as free", async () => {
    for (const id of ["xai:grok-9", "google:gemini-9-ultra", "openai:gpt-9"]) {
      const { llm, model, records } = setup({ text: "should not be asked" });
      const error = await llm
        .message({ model: id, messages: [{ role: "user", content: "hi" }] })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UnpricedModelError);
      expect((error as Error).message).toBe(
        `no price for ${id}: add it to packages/llm/src/pricing.ts before using it`,
      );
      expect(model.requests).toHaveLength(0);
      expect(records).toHaveLength(0);
      await expect(
        llm.callTool({ model: id, messages: [{ role: "user", content: "hi" }], tool }),
      ).rejects.toBeInstanceOf(UnpricedModelError);
    }
  });

  it("runs the priced ones, and an unpriced Anthropic id as before (recorded with no cost)", async () => {
    const { llm, records } = setup({ text: "a" }, { text: "b" });
    await llm.message({ model: "xai:grok-4.7", messages: [{ role: "user", content: "hi" }] });
    await llm.message({ model: "claude-unknown-1", messages: [{ role: "user", content: "hi" }] });
    expect(records[0]?.costUsd).not.toBeNull();
    expect(records[1]?.costUsd).toBeNull();
  });
});

describe("retired models", () => {
  it("runs a call to a retired Claude id, dated or not, on its successor", async () => {
    const { llm, model, records } = setup({ text: "a" }, { text: "b" }, { text: "c" });
    for (const id of ["claude-sonnet-4-5", "claude-sonnet-4-5-20250929", "claude-haiku-5-5"]) {
      await llm.message({ model: id, messages: [{ role: "user", content: "hi" }] });
    }
    expect(model.requests.map((r) => r.model)).toEqual([
      "claude-sonnet-5-5",
      "claude-sonnet-5-5",
      "claude-haiku-5-5",
    ]);
    expect(records[0]?.model).toBe("claude-sonnet-5-5");
  });
});

describe("FakeModel", () => {
  it("refuses a forced tool choice on the models that always think, as the API does", async () => {
    for (const model of ["claude-sonnet-5-5", "claude-opus-5-5"]) {
      for (const tool_choice of [{ type: "tool", name: "t" }, { type: "any" }] as const) {
        const { llm } = setup({ text: "never sent" });
        const error = await llm
          .message({ model, messages: [{ role: "user", content: "hi" }], tool_choice })
          .catch((e: unknown) => e);
        expect(error).toBeInstanceOf(AnthropicError);
        expect((error as AnthropicError).status).toBe(400);
      }
    }
    // Other models, and auto, are answered.
    const { llm } = setup({ text: "a" }, { text: "b" });
    await llm.message({
      model: "claude-haiku-5-5",
      messages: [{ role: "user", content: "hi" }],
      tool_choice: { type: "tool", name: "t" },
    });
    await llm.message({
      model: "claude-sonnet-5-5",
      messages: [{ role: "user", content: "hi" }],
      tool_choice: { type: "auto", disable_parallel_tool_use: true },
    });
  });
});

describe("toolInputSchema", () => {
  it("is an object schema without $schema", () => {
    const schema = toolInputSchema(Verdict);
    expect(schema.type).toBe("object");
    expect(schema).not.toHaveProperty("$schema");
    expect(() => toolInputSchema(z.string())).toThrow(/object/);
  });
});
