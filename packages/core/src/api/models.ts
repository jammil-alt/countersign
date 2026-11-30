import { z } from "zod";
import { defineRoute } from "./contract";

// v0.13 W2-H: the models a task skill or a skill step may name (ARCHITECTURE §10.11, docs/plan.md
// §1.53). Operator only: prices are cost, which no portal route returns (invariant 11).

// ── Providers ───────────────────────────────────────────────────────────────────────────────────

/**
 * Who answers a model id. A prefix names the provider (`openai:gpt-5.5`, `xai:grok-4.7`,
 * `google:gemini-3.1-pro`); an id with none is Anthropic's. packages/llm routes calls by it,
 * compliance names the vendor by it, and the back office shows its name.
 */
export const MODEL_PROVIDERS = ["anthropic", "openai", "xai", "google"] as const;
export type ModelProvider = (typeof MODEL_PROVIDERS)[number];

/** The prefix of each provider's ids; Anthropic's ids have none. */
export const MODEL_PREFIXES: Readonly<Record<Exclude<ModelProvider, "anthropic">, string>> = {
  openai: "openai:",
  xai: "xai:",
  google: "google:",
};

/** How people see each provider. */
export const MODEL_PROVIDER_NAMES: Readonly<Record<ModelProvider, string>> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  xai: "xAI",
  google: "Google",
};

const PREFIXED = Object.entries(MODEL_PREFIXES) as [Exclude<ModelProvider, "anthropic">, string][];

/** A model id's provider: the one its prefix names, else Anthropic. */
export function modelProvider(modelId: string): ModelProvider {
  return PREFIXED.find(([, prefix]) => modelId.startsWith(prefix))?.[0] ?? "anthropic";
}

/** The id the provider knows the model by: the platform id without its prefix. */
export function providerModelName(modelId: string): string {
  const provider = modelProvider(modelId);
  return provider === "anthropic" ? modelId : modelId.slice(MODEL_PREFIXES[provider].length);
}

const CLAUDE_ID =
  /^claude-(?:(opus|sonnet|haiku)-(\d+)(?:-(\d{1,2}))?|(\d+)(?:-(\d))?-(opus|sonnet|haiku))(?:-\d{8})?$/;

/**
 * A Claude id's name, any version, dated or not: "claude-sonnet-4-5-20250929" and
 * "claude-sonnet-4-5" are both "Claude Sonnet 4.5"; the older order ("claude-3-5-haiku-20241022")
 * is "Claude Haiku 3.5". Null for an id that isn't a Claude model's.
 */
export function claudeModelName(id: string): string | null {
  const m = CLAUDE_ID.exec(id);
  if (!m) return null;
  const family = m[1] ?? m[6] ?? "";
  const major = m[2] ?? m[4];
  const minor = m[2] ? m[3] : m[5];
  return `Claude ${family.charAt(0).toUpperCase()}${family.slice(1)} ${major}${minor ? `.${minor}` : ""}`;
}

const capitalise = (w: string) => (w ? `${w.charAt(0).toUpperCase()}${w.slice(1)}` : w);

/**
 * A model by the name people know it by, for the back office's screens (QA2 US1): "Claude Sonnet
 * 4.5", "GPT-5.5", "Grok 4.7", "Gemini 3.5 Flash-Lite". An id we can't name reads as the
 * provider's own id (no prefix). Never a price or a tier; the raw id stays for a tooltip.
 */
export function modelDisplayName(modelId: string): string {
  const claude = claudeModelName(modelId);
  if (claude) return claude;
  const name = providerModelName(modelId);
  const gpt = /^gpt-(.+)$/.exec(name);
  if (gpt) return `GPT-${gpt[1]}`;
  const grok = /^grok-(.+)$/.exec(name);
  if (grok) return `Grok ${grok[1]}`;
  // "gemini-3.5-flash-lite" → "Gemini 3.5 Flash-Lite": the version, then the variant's words.
  const gemini = /^gemini-([\d.]+)-(.+)$/.exec(name);
  if (gemini)
    return `Gemini ${gemini[1]} ${(gemini[2] ?? "").split("-").map(capitalise).join("-")}`;
  return name;
}

export const ModelOption = z.object({
  id: z.string(),
  /**
   * The builder's label: Fast (Haiku), Standard (Sonnet), Strong (Opus), and the other providers'
   * models by provider and name (OpenAI (GPT), xAI (Grok 4.7), Google (Gemini 3.1 Pro)).
   */
  label: z.string(),
  /** USD per million tokens, as decimal strings. */
  inputPerMtok: z.string(),
  outputPerMtok: z.string(),
});
export type ModelOption = z.infer<typeof ModelOption>;

export const modelRoutes = {
  opsModels: defineRoute({
    method: "GET",
    path: "/api/ops/models",
    auth: "session",
    roles: ["operator"],
    summary: "Models a task skill or a skill step may run on, cheapest first, with prices",
    response: z.object({ models: z.array(ModelOption) }),
  }),
} as const;
