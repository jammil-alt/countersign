import { describe, expect, it } from "vitest";
import { claudeModelName, modelDisplayName, providerModelName } from "./models";

describe("model names (QA2 US1)", () => {
  it("names a Claude id by its base model, dated or not", () => {
    expect(modelDisplayName("claude-sonnet-4-5-20250929")).toBe("Claude Sonnet 4.5");
    expect(modelDisplayName("claude-sonnet-4-5")).toBe("Claude Sonnet 4.5");
    expect(modelDisplayName("claude-sonnet-4-20250514")).toBe("Claude Sonnet 4");
    expect(modelDisplayName("claude-opus-5-5")).toBe("Claude Opus 5.5");
    expect(modelDisplayName("claude-haiku-4-5-20251001")).toBe("Claude Haiku 4.5");
    expect(modelDisplayName("claude-3-5-haiku-20241022")).toBe("Claude Haiku 3.5");
    expect(modelDisplayName("claude-3-opus-20240229")).toBe("Claude Opus 3");
    expect(claudeModelName("gpt-5.5")).toBeNull();
  });

  it("names the other providers' models", () => {
    expect(modelDisplayName("openai:gpt-5.5")).toBe("GPT-5.5");
    expect(modelDisplayName("xai:grok-4.7")).toBe("Grok 4.7");
    expect(modelDisplayName("google:gemini-3.1-pro")).toBe("Gemini 3.1 Pro");
    expect(modelDisplayName("google:gemini-3.5-flash-lite")).toBe("Gemini 3.5 Flash-Lite");
  });

  it("falls back to the provider's own id", () => {
    expect(modelDisplayName("openai:text-embedding-3-large")).toBe("text-embedding-3-large");
    expect(modelDisplayName("mystery-model")).toBe(providerModelName("mystery-model"));
  });
});
