// Rate rules (docs/plan.md §1.254): how a contract's agreed rate changes for one invoice line. A
// line's price is expected to be the agreed rate × the multipliers its wording names (multiplied
// together, up to the contract's cap) × each premium it names × the uplift of the state it names.
// What a line names is read from its wording only: nothing is inferred from its hours, its dates
// or its price (deterministic first). When the price fits only conditions the line doesn't name
// (a weekend rate on a line that doesn't say weekend, a California uplift on a line naming no
// state), that is said apart, never accepted silently.

import { type Decimal, dec } from "@countersign/core";
import type { RateRule } from "../schema";

/** One rule as it bore on a line. */
export interface AppliedRule {
  kind: RateRule["kind"];
  name: string;
  value: string;
  /** An uplift's state, as the line named it (or as the price implied). */
  state?: string;
}

/** One way a line's rate can come out: its factor on the agreed rate and the rules behind it. */
export interface RateOption {
  factor: Decimal;
  applied: AppliedRule[];
  /** The multipliers came to more than the cap and were held to it. */
  capped: boolean;
}

/** The line a rate is worked out for. */
export interface RateLine {
  /** The agreed item it is compared with. */
  vendorItemId: string;
  /** The line is priced per hour or day: a rule naming no items applies to it. */
  perTime: boolean;
  /** The line's wording as printed. */
  text: string;
}

// DECISION: the most combinations tried to explain a price (2^multipliers × 2^premiums × uplifts);
// a contract has at most 12 rules (`RateRuleIn`), and only those that apply to the line count.
const MAX_OPTIONS = 4096;

const STATES: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
};
export const STATE_CODES = Object.keys(STATES);

/** Lower case, every run of other characters one space, padded: "After-Hours" → " after hours ". */
function words(text: string): string {
  return ` ${text
    .slice(0, 1000)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

/** Whether the line's wording has the word or phrase, whole. */
export function says(text: string, word: string): boolean {
  const w = words(word).trim();
  return w !== "" && words(text).includes(` ${w} `);
}

// DECISION: a state is named by its two-letter code in capitals as a word of its own ("Fresno, CA
// 93721"), or by its full name in any case; a lower-case "in" or "or" is never a state.
export function statesNamed(text: string): string[] {
  const t = text.slice(0, 1000);
  return STATE_CODES.filter(
    (code) =>
      new RegExp(`(^|[^A-Za-z])${code}([^A-Za-z]|$)`).test(t) || says(t, STATES[code] as string),
  );
}

/** The rules that bear on this line's item. */
function rulesFor(rules: readonly RateRule[], line: RateLine): RateRule[] {
  return rules.filter((r) =>
    r.vendorItemIds.length > 0 ? r.vendorItemIds.includes(line.vendorItemId) : line.perTime,
  );
}

function option(
  multipliers: readonly RateRule[],
  premiums: readonly RateRule[],
  uplift: { rule: RateRule; state: string } | null,
  cap: Decimal | null,
): RateOption {
  const product = multipliers.reduce((f, r) => f.times(r.value), dec("1"));
  const capped = cap !== null && product.greaterThan(cap);
  let factor = capped ? (cap as Decimal) : product;
  for (const p of premiums) factor = factor.times(dec("1").plus(dec(p.value).dividedBy(100)));
  if (uplift) factor = factor.times(dec("1").plus(dec(uplift.rule.value).dividedBy(100)));
  return {
    factor,
    capped,
    applied: [
      ...multipliers.map((r) => ({ kind: r.kind, name: r.name, value: r.value })),
      ...premiums.map((r) => ({ kind: r.kind, name: r.name, value: r.value })),
      ...(uplift
        ? [
            {
              kind: uplift.rule.kind,
              name: uplift.rule.name,
              value: uplift.rule.value,
              state: uplift.state,
            },
          ]
        : []),
    ],
  };
}

/** Every subset of a list, the empty one first. */
function subsets<T>(list: readonly T[]): T[][] {
  return list.reduce<T[][]>((all, x) => [...all, ...all.map((s) => [...s, x])], [[]]);
}

/**
 * The line's rate as its wording names it: the multipliers and premiums whose words it has, and
 * the uplift of a state it names (the first such, when it names several).
 */
export function namedRate(
  rules: readonly RateRule[],
  cap: string | null | undefined,
  line: RateLine,
): RateOption {
  const mine = rulesFor(rules, line);
  const said = (r: RateRule) => r.words.some((w) => says(line.text, w));
  const named = statesNamed(line.text);
  const uplift =
    mine
      .filter((r) => r.kind === "uplift")
      .flatMap((rule) =>
        named.filter((s) => rule.states.includes(s)).map((state) => ({ rule, state })),
      )[0] ?? null;
  return option(
    mine.filter((r) => r.kind === "multiplier" && said(r)),
    mine.filter((r) => r.kind === "premium" && said(r)),
    uplift,
    cap ? dec(cap) : null,
  );
}

/**
 * Every way the rules could make the line's rate, whatever its wording names, the plainest first
 * (fewest rules): to tell whether a price fits conditions the line doesn't name.
 */
export function possibleRates(
  rules: readonly RateRule[],
  cap: string | null | undefined,
  line: RateLine,
): RateOption[] {
  const mine = rulesFor(rules, line);
  const multipliers = subsets(mine.filter((r) => r.kind === "multiplier"));
  const premiums = subsets(mine.filter((r) => r.kind === "premium"));
  // A line that names its state can only have that state's uplift; one naming none, any.
  const named = statesNamed(line.text);
  const uplifts = [
    null,
    ...mine
      .filter((r) => r.kind === "uplift")
      .flatMap((rule) =>
        rule.states
          .filter((state) => named.length === 0 || named.includes(state))
          .map((state) => ({ rule, state })),
      ),
  ];
  const out: RateOption[] = [];
  const capD = cap ? dec(cap) : null;
  for (const m of multipliers)
    for (const p of premiums)
      for (const u of uplifts) {
        if (out.length >= MAX_OPTIONS) break;
        out.push(option(m, p, u, capD));
      }
  // Fewest rules first; among as many, multipliers before premiums before an uplift.
  const weight = (o: RateOption) =>
    o.applied.reduce(
      (w, a) => w + (a.kind === "multiplier" ? 1 : a.kind === "premium" ? 10 : 100),
      0,
    );
  return out.sort((a, b) => a.applied.length - b.applied.length || weight(a) - weight(b));
}

/** "× 1.5 Weekend × 1.2 California prevailing wage (CA)", or "" for the plain rate. */
export function rateWords(o: RateOption, cap: string | null | undefined): string {
  const parts = o.applied.map((a) => {
    const f =
      a.kind === "multiplier"
        ? dec(a.value)
        : dec("1").plus(dec(a.value).dividedBy(100)).toDecimalPlaces(4);
    return `× ${f.toString()} ${a.name}${a.state ? ` (${a.state})` : ""}`;
  });
  return `${parts.join(" ")}${o.capped && cap ? `, multipliers held to ${dec(cap).toString()}` : ""}`;
}
