// How much line detail a booked expense or bill carries in QuickBooks (owner, 2026-11-30): every
// line as on the receipt (`itemized`), one line per account, project and class (`by_category`), or
// one line for the whole receipt (`single`). The coding step codes every line either way; the
// write tool shapes them here, in its input schema, so the approval card and the external action
// hold the lines that will be written. Shaping is arithmetic only, and idempotent: shaped lines
// shape to themselves.

import { type Decimal, dec } from "@countersign/core";
import { z } from "zod";
import type { NewLine } from "./tool-kit";

export const LineDetail = z.enum(["itemized", "by_category", "single"]);
export type LineDetail = z.infer<typeof LineDetail>;

/** The longest description a grouped line gets (QuickBooks takes 4000). */
const GROUP_DESCRIPTION_MAX = 1000;

function keyOf(l: NewLine): string {
  return [l.accountId ?? "", l.customerId ?? "", l.classId ?? "", String(l.billable ?? "")].join(
    "|",
  );
}

function projectKey(l: NewLine): string {
  return [l.customerId ?? "", l.classId ?? "", String(l.billable ?? "")].join("|");
}

/** Cents, rounded half up (core's Decimal rounds that way). */
function money(d: Decimal): string {
  return d.toDecimalPlaces(2).toFixed(2);
}

/** "3 items: a; b; c", or the one line's own description. */
function describe(lines: NewLine[]): string | undefined {
  const words = lines.map((l) => l.description?.trim()).filter((d): d is string => !!d);
  if (lines.length === 1) return lines[0]?.description;
  if (words.length === 0) return undefined;
  const text = `${lines.length} items: ${words.join("; ")}`;
  return text.length > GROUP_DESCRIPTION_MAX
    ? `${text.slice(0, GROUP_DESCRIPTION_MAX - 1)}…`
    : text;
}

/**
 * Spreads `tax` over `amounts` by size, in cents, rounding half up; the cent left over goes to
 * the largest (the first of equals), so the shares add up to `tax` exactly.
 */
export function spreadTax(amounts: string[], tax: string): string[] {
  const total = amounts.reduce((s, a) => s.plus(dec(a)), dec("0"));
  if (total.isZero()) return amounts.map(() => "0.00");
  const shares = amounts.map((a) => dec(tax).times(dec(a)).dividedBy(total).toDecimalPlaces(2));
  const left = dec(tax).minus(shares.reduce((s, x) => s.plus(x), dec("0")));
  let largest = 0;
  amounts.forEach((a, i) => {
    if (dec(a).greaterThan(dec(amounts[largest] as string))) largest = i;
  });
  shares[largest] = (shares[largest] as Decimal).plus(left);
  return shares.map(money);
}

/**
 * The lines as `detail` books them. Item lines (qty × unit price) are never merged or changed.
 * With `by_category` and `single`, account lines marked `tax` are spread over the other account
 * lines by amount (kept as they are when there are none). `by_category` merges account lines with
 * the same account, project, class and billable. `single` merges every account line into one, on
 * the largest group's account, when they share a project, class and billable; otherwise it books
 * by category, so a cost is never moved to another job.
 */
// DECISION (owner, 2026-11-30): sales tax on a purchase is part of its cost, so it is folded into
// the lines when they are grouped, and kept on its own line only when every line is itemized.
// DECISION: a receipt that spans two projects is booked by category under `single`.
export function shapeLines(lines: NewLine[], detail: LineDetail | undefined): NewLine[] {
  if (detail === undefined || detail === "itemized") return lines;
  const accountLines = lines.filter((l) => l.accountId !== undefined);
  const costs = accountLines.filter((l) => l.tax !== true);
  const taxes = accountLines.filter((l) => l.tax === true);
  if (costs.length === 0) return lines;

  // Group the cost lines, in the order each group first appears.
  const groups = new Map<string, NewLine[]>();
  for (const l of costs) {
    const k = keyOf(l);
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }
  let merged = [...groups.values()].map((g) => ({
    line: g[0] as NewLine,
    parts: g,
    amount: g.reduce((s, l) => s.plus(dec(l.amount)), dec("0")),
  }));

  if (detail === "single" && new Set(costs.map(projectKey)).size === 1 && merged.length > 1) {
    const main = merged.reduce((a, b) => (b.amount.greaterThan(a.amount) ? b : a));
    merged = [
      {
        line: main.line,
        parts: costs,
        amount: merged.reduce((s, g) => s.plus(g.amount), dec("0")),
      },
    ];
  }

  const tax = taxes.reduce((s, l) => s.plus(dec(l.amount)), dec("0"));
  const shares = tax.isZero()
    ? merged.map(() => "0.00")
    : spreadTax(
        merged.map((g) => money(g.amount)),
        money(tax),
      );

  const shaped: NewLine[] = merged.map((g, i) => {
    const { tax: _tax, description: _d, ...rest } = g.line;
    const description = describe(g.parts);
    return {
      ...rest,
      ...(description === undefined ? {} : { description }),
      amount: money(g.amount.plus(dec(shares[i] as string))),
    };
  });
  // Item lines keep their place ahead of the grouped account lines.
  return [...lines.filter((l) => l.accountId === undefined), ...shaped];
}
