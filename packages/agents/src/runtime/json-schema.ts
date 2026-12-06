// Validating values against the JSON Schemas skills and tools declare (invariant 5). Zod reads the
// JSON Schema, so there is one validator in the codebase.

import type { JsonSchema } from "@countersign/core";
import { z } from "zod";

const cache = new WeakMap<object, z.ZodType | { unreadable: string }>();

// DECISION (PLATFORM_QA AI-3, replacing the earlier one): a schema Zod can't read (a keyword it
// doesn't support, such as `unevaluatedProperties` or `if`/`then`) fails every check against it
// rather than accepting any value (invariant 5). The platform's schemas all come from Zod, which
// reads them back; an operator skill with one is refused when it is saved (`schemaProblem`).
function compile(schema: JsonSchema): z.ZodType | { unreadable: string } {
  let compiled = cache.get(schema);
  if (!compiled) {
    try {
      compiled = z.fromJSONSchema(schema as Parameters<typeof z.fromJSONSchema>[0]);
    } catch (error) {
      compiled = { unreadable: error instanceof Error ? error.message : String(error) };
    }
    cache.set(schema, compiled);
  }
  return compiled;
}

/** Why a schema can't be checked against (Zod can't read it), or null when it can. */
export function schemaProblem(schema: JsonSchema | undefined): string | null {
  if (!schema || Object.keys(schema).length === 0) return null;
  const compiled = compile(schema);
  return "unreadable" in compiled ? compiled.unreadable : null;
}

export type SchemaCheck = { ok: true; value: unknown } | { ok: false; message: string };

export function checkAgainst(schema: JsonSchema | undefined, value: unknown): SchemaCheck {
  if (!schema || Object.keys(schema).length === 0) return { ok: true, value };
  const compiled = compile(schema);
  if ("unreadable" in compiled) {
    return { ok: false, message: `the schema can't be checked: ${compiled.unreadable}` };
  }
  const r = compiled.safeParse(value);
  return r.success ? { ok: true, value: r.data } : { ok: false, message: z.prettifyError(r.error) };
}

/**
 * `checkAgainst` for what a step produced (a skill's output, Reshape data's): a value that doesn't
 * fit is read again with its scalars turned into the type the schema names, where nothing is lost.
 */
// Staging, 2026-12-05 (R-01a248): a spreadsheet's 183388 where the step said text, a model's "12"
// where it said number. DECISION: outputs only; what a person or another step hands in (an API
// body, a tool's input) is held to its schema as given. It fits then, or the first error stands.
export function checkOutputAgainst(schema: JsonSchema | undefined, value: unknown): SchemaCheck {
  const first = checkAgainst(schema, value);
  if (first.ok || !schema) return first;
  const again = checkAgainst(schema, coerceScalars(schema, value));
  return again.ok ? again : first;
}

const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/** `value` with each scalar turned into the one type its schema names, where nothing is lost. */
export function coerceScalars(schema: unknown, value: unknown): unknown {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return value;
  const s = schema as Record<string, unknown>;
  const type = s.type;
  if (Array.isArray(value)) {
    return s.items ? value.map((v) => coerceScalars(s.items, v)) : value;
  }
  if (value && typeof value === "object") {
    const props = s.properties;
    if (!props || typeof props !== "object") return value;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = Object.hasOwn(props, k)
        ? coerceScalars((props as Record<string, unknown>)[k], v)
        : v;
    }
    return out;
  }
  if (type === "string" && typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if ((type === "number" || type === "integer") && typeof value === "string") {
    const t = value.trim();
    if (!PLAIN_NUMBER.test(t)) return value;
    // At most 15 digits: a double holds them exactly.
    if (t.replace(/[-.]/g, "").replace(/^0+/, "").length > 15) return value;
    const n = Number(t);
    return type === "integer" && !Number.isInteger(n) ? value : n;
  }
  return value;
}

/** An object schema for a model tool's input: the API takes only `type: object` schemas. */
export function objectSchema(schema: JsonSchema | undefined): Record<string, unknown> {
  const s = { ...(schema ?? {}) };
  delete s.$schema;
  if (s.type !== "object") return { type: "object", properties: {}, additionalProperties: true };
  return s;
}
