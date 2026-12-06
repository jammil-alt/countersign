// Parsing a line into its category and attributes, and comparing two items by their key
// attributes: the deterministic half of matching (ARCHITECTURE §12.3 steps 3, 4 and 7). The same
// comparison scores candidates, decides rule matches and vetoes the model.

import type { Category, StandardUom } from "../schema";
import { type ChargeKind, chargeKind, chargeSpec } from "./charges";
import { type NormalizeOptions, normalize } from "./normalize";
import { type Attributes, CATEGORY_SPECS, detectCategory, keysOf } from "./parsers";

export interface ParsedLine {
  normalized: string;
  category: Category;
  attributes: Attributes;
  standardUom: StandardUom;
  /** Every required key attribute is stated. */
  complete: boolean;
  /** The required key attributes nobody stated. */
  missing: string[];
  /** Who read the attributes: the category parser, or the model's fallback reading. */
  parsedBy: "rules" | "model";
}

/** Parses an already-normalized description. */
export function parseNormalized(normalized: string, category?: Category): ParsedLine {
  const cat = category ?? detectCategory(normalized);
  const spec = CATEGORY_SPECS[cat];
  const attributes = spec.parse(normalized, normalized.split(" ").filter(Boolean));
  return withCompleteness(normalized, cat, attributes, "rules");
}

/**
 * Parses a line that came with the vendor's own SKU. A code in the words that is that SKU, on a
 * hardware line naming no maker, is the vendor's code for the item, not a maker's model: the
 * words are read without it when they still say what the item is.
 */
// DECISION (staging, 2026-12-04, invoice BCS-3107): "Pull BCSPL96 96mm brushed nickel" read as an
// exact pull with model BCSPL96, so it missed the commodity pull it is. A line that names a maker
// (Blum 563H5330B) keeps its model.
export function parseWithVendorSku(
  normalized: string,
  vendorSku: string | null | undefined,
): ParsedLine {
  const parsed = parseNormalized(normalized);
  const bare = (vendorSku ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (
    bare.length === 0 ||
    parsed.category !== "hardware" ||
    parsed.attributes.brand ||
    parsed.attributes.model !== bare.toLowerCase()
  ) {
    return parsed;
  }
  const words = normalized
    .split(" ")
    .filter((t) => t.length > 0 && t.replace(/[^A-Z0-9]/g, "") !== bare);
  const without = parseNormalized(words.join(" "), "hardware");
  return without.complete ? without : parsed;
}

/** Normalizes and parses a vendor's description. */
export function parseLine(raw: string, options: NormalizeOptions = {}): ParsedLine {
  return parseNormalized(normalize(raw, options));
}

export function withCompleteness(
  normalized: string,
  category: Category,
  attributes: Attributes,
  parsedBy: ParsedLine["parsedBy"],
): ParsedLine {
  const spec = CATEGORY_SPECS[category];
  spec.derive?.(attributes);
  const missing = spec.required(attributes).filter((k) => !attributes[k]);
  return {
    normalized,
    category,
    attributes,
    standardUom: spec.standardUom(attributes),
    complete: missing.length === 0,
    missing,
    parsedBy,
  };
}

/** The key attributes a line states: what a candidate must contain (jsonb `@>`). */
export function statedKeys(category: Category, attributes: Attributes): Attributes {
  const out: Attributes = {};
  for (const k of keysOf(category, attributes)) {
    const v = attributes[k];
    if (v) out[k] = v;
  }
  return out;
}

/**
 * The required key attributes a line states (with a hardware item's `class`): what an item that
 * records fewer optional details than the line must still contain, to be found and scored.
 */
// DECISION (quote agent tests, 2026-12-03): a request for "flat head" #8 x 1-1/4 screws must find
// the commodity screw that records no head; the rules then score it (one-sided, never a veto).
export function requiredStated(category: Category, attributes: Attributes): Attributes {
  const stated = statedKeys(category, attributes);
  const out: Attributes = {};
  for (const k of [...CATEGORY_SPECS[category].required(attributes), "class"]) {
    const v = stated[k];
    if (v) out[k] = v;
  }
  return out;
}

/**
 * The category and every key attribute in order, `?` for an optional one nobody stated; null
 * unless every required one is stated. Unique per client among live items (migration 0006).
 */
export function keySignature(category: Category, attributes: Attributes): string | null {
  const spec = CATEGORY_SPECS[category];
  if (spec.required(attributes).some((k) => !attributes[k])) return null;
  return [
    category,
    ...keysOf(category, attributes).map((k) => `${k}=${attributes[k] ?? "?"}`),
  ].join("|");
}

export interface KeyComparison {
  sameCategory: boolean;
  /** Key attributes both state, with the same value. */
  equal: string[];
  /** Key attributes both state, with different values: a hard-rule veto. */
  differ: string[];
  /** Key attributes only one side states. */
  oneSided: string[];
  /** Required key attributes either side lacks. */
  missingRequired: string[];
}

/**
 * A model number as it compares: case, spaces, underscores and hyphens aside, so one product
 * keyed by two parser versions (`strongbolt2`, `strong_bolt_2`) is the same model.
 */
// DECISION (AP tests, 2026-12-02): only the model is compared this way; other keys are words a
// parser already writes one way (a species, a finish), where `_` can matter.
const modelKey = (v: string) => v.toLowerCase().replace(/[\s_-]/g, "");

/**
 * A size as it compares: spaces, underscores and an inch mark aside, so `1/4x6`, `1/4x6in` and
 * `1/4_x_6` are one size. A hyphen stays (`5-1/2` is five and a half).
 */
// DECISION (AP tests, 2026-12-02, run 84da942e): items keyed by an earlier parser or by the model
// wrote sizes so; the never-the-same rule ruled out the very item the line was.
const sizeKey = (v: string) =>
  v
    .toLowerCase()
    .replace(/[\s_]/g, "")
    .replace(/(\d)(?:in|inch|inches|")(?=x|$)/g, "$1");

export function compareKeys(
  a: { category: Category; attributes: Attributes },
  b: { category: Category; attributes: Attributes },
): KeyComparison {
  if (a.category !== b.category) {
    return {
      sameCategory: false,
      equal: [],
      differ: ["category"],
      oneSided: [],
      missingRequired: [],
    };
  }
  const spec = CATEGORY_SPECS[a.category];
  const out: KeyComparison = {
    sameCategory: true,
    equal: [],
    differ: [],
    oneSided: [],
    missingRequired: [],
  };
  // Both sides' keys: a commodity and an exact item differ on `class` (a veto); an item keyed
  // before classes existed states none, so it compares on its own keys as it always did.
  const keys = new Set([...keysOf(a.category, a.attributes), ...keysOf(b.category, b.attributes)]);
  for (const k of spec.keys) {
    if (!keys.has(k)) continue;
    const x = a.attributes[k];
    const y = b.attributes[k];
    const same =
      x && y && k === "model"
        ? modelKey(x) === modelKey(y)
        : x && y && (k === "size" || k === "length" || k === "diameter")
          ? sizeKey(x) === sizeKey(y)
          : x === y;
    if (x && y) (same ? out.equal : out.differ).push(k);
    else if (x || y) out.oneSided.push(k);
  }
  const required = new Set([...spec.required(a.attributes), ...spec.required(b.attributes)]);
  out.missingRequired = [...required].filter((k) => !a.attributes[k] || !b.attributes[k]);
  return out;
}

/** Hard rule (ARCHITECTURE §12.3 step 7): never match when any key attribute differs. */
export function vetoReason(comparison: KeyComparison): string | null {
  return comparison.differ[0] ?? null;
}

// DECISION: rule confidences. Every key attribute stated by both and equal: 0.97 (above the 0.90
// default threshold, so the match is automatic). A key attribute only one side states: 0.75,
// for the model or a person. A required one missing: 0.5. Any difference: 0, a veto.
export const RULE_CONFIDENCE = { exact: 0.97, oneSided: 0.75, incomplete: 0.5, veto: 0 } as const;

export interface PairScore {
  confidence: number;
  /** The attribute the score turned on, when one did. */
  hinge: string | null;
  comparison: KeyComparison;
}

/** How sure the rules alone are that two parsed lines are one item. */
export function scorePair(
  a: { category: Category; attributes: Attributes },
  b: { category: Category; attributes: Attributes },
): PairScore {
  const comparison = compareKeys(a, b);
  const veto = vetoReason(comparison);
  if (veto) return { confidence: RULE_CONFIDENCE.veto, hinge: veto, comparison };
  if (comparison.missingRequired.length > 0) {
    return {
      confidence: RULE_CONFIDENCE.incomplete,
      hinge: comparison.missingRequired[0] ?? null,
      comparison,
    };
  }
  if (comparison.oneSided.length > 0) {
    return {
      confidence: RULE_CONFIDENCE.oneSided,
      hinge: comparison.oneSided[0] ?? null,
      comparison,
    };
  }
  return { confidence: RULE_CONFIDENCE.exact, hinge: null, comparison };
}

/** The catalog's name for a parsed line. */
export function canonicalName(
  category: Category,
  attributes: Attributes,
  fallback: string,
): string {
  const name = CATEGORY_SPECS[category].name(attributes).trim();
  if (category === "other" || name.length < 3) {
    const text = fallback.toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  return name;
}

/**
 * Whether a line is a charge, not goods we compare (owner, 2026-12-02): freight, delivery,
 * shipping, fuel and other surcharges, fees, handling, pallets, tax, discounts, rebates, credits,
 * returns and restocking. Such a line is never goods: it is recorded against the charge item for
 * its kind (../pricing/charges.ts `recordCharge`), never compared like goods.
 */
// DECISION: read from the line's words (and, for a bill, its QuickBooks item and account names)
// by the charge rules, which also say its kind: one set of words finds and files a charge.
export function notComparable(...texts: readonly (string | null | undefined)[]): ChargeKind | null {
  return chargeKind(...texts);
}

/** Why such a line is left out, for an answer or an error. */
export const notComparableReason = (kind: ChargeKind) =>
  `a charge (${chargeSpec(kind).name.toLowerCase()}), not goods we compare: recorded against its charge item, never as goods`;
