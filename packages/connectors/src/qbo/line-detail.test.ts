// How much line detail a booked expense or bill carries (owner, 2026-11-30).

import { describe, expect, it } from "vitest";
import { shapeLines, spreadTax } from "./line-detail";

const studs = { accountId: "63", customerId: "8", amount: "98.88", description: "Studs" };
const screws = { accountId: "63", customerId: "8", amount: "65.94", description: "Screws" };
const glue = { accountId: "63", customerId: "8", amount: "44.88", description: "Adhesive" };
const tax = { accountId: "63", customerId: "8", amount: "17.30", description: "Tax", tax: true };
const tools = { accountId: "70", customerId: "8", amount: "20.00", description: "Bits" };

function total(lines: { amount: string }[]): string {
  return lines.reduce((s, l) => s + Math.round(Number(l.amount) * 100), 0).toString();
}

describe("shapeLines", () => {
  it("leaves itemized lines, tax line included, as they are", () => {
    const lines = [studs, screws, glue, tax];
    expect(shapeLines(lines, "itemized")).toBe(lines);
    expect(shapeLines(lines, undefined)).toBe(lines);
  });

  it("groups by account and project, folding tax in by amount, and adds up to the same total", () => {
    const out = shapeLines([studs, tools, screws, tax], "by_category");
    expect(out).toEqual([
      {
        accountId: "63",
        customerId: "8",
        amount: "180.25",
        description: "2 items: Studs; Screws",
      },
      { accountId: "70", customerId: "8", amount: "21.87", description: "Bits" },
    ]);
    expect(total(out)).toBe(total([studs, tools, screws, tax]));
  });

  it("books one line on the largest account under single, and by category across two projects", () => {
    const one = shapeLines([studs, tools, screws, tax], "single");
    expect(one).toEqual([
      {
        accountId: "63",
        customerId: "8",
        amount: "202.12",
        description: "3 items: Studs; Bits; Screws",
      },
    ]);
    const otherJob = { ...tools, customerId: "9" };
    expect(shapeLines([studs, otherJob, tax], "single")).toHaveLength(2);
  });

  it("is idempotent: shaped lines shape to themselves", () => {
    for (const d of ["by_category", "single"] as const) {
      const once = shapeLines([studs, tools, screws, glue, tax], d);
      expect(shapeLines(once, d)).toEqual(once);
    }
  });

  it("keeps item lines and a tax line with nothing to spread over", () => {
    const item = { itemId: "5", qty: "2", unitPrice: "10.00", amount: "20.00" };
    expect(shapeLines([item, tax], "by_category")).toEqual([item, tax]);
  });
});

describe("spreadTax", () => {
  it("adds up to the tax exactly, the cent left over on the largest", () => {
    expect(spreadTax(["10.00", "10.00", "10.00"], "1.00")).toEqual(["0.34", "0.33", "0.33"]);
    expect(spreadTax(["0", "0"], "1.00")).toEqual(["0.00", "0.00"]);
  });
});
