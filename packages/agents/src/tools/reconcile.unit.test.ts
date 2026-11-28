import { steps } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { RECONCILE_TOOL, reconcileLists, reconcileTool } from "./reconcile";

const bank = (rows: Record<string, unknown>[], extra: Record<string, unknown> = {}) => ({
  name: "Bank",
  rows,
  ...extra,
});
const books = (rows: Record<string, unknown>[], extra: Record<string, unknown> = {}) => ({
  name: "Books",
  rows,
  ...extra,
});

describe("reconcile.compare", () => {
  it("balances two lists that match item for item", () => {
    const r = reconcileLists({
      sides: [
        bank(
          [
            { id: "b1", date: "2026-10-03", amount: "1200.00", reference: "DEP 881" },
            { id: "b2", date: "2026-10-09", amount: "-45.10" },
          ],
          { opening: "1000.00", closing: "2154.90" },
        ),
        books(
          [
            { id: "g1", date: "2026-10-02", amount: 1200, reference: "dep881" },
            { id: "g2", date: "2026-10-10", amount: "-45.10" },
          ],
          { opening: "1000.00", closing: "2154.90" },
        ),
      ],
    });
    expect(r.status).toBe("balanced");
    expect(r.matchedCount).toBe(2);
    expect(r.unexplained).toBe("0.0000");
    expect(r.pairs[0]?.matches.map((m) => [m.a, m.b])).toEqual(
      expect.arrayContaining([
        [["b1"], ["g1"]],
        [["b2"], ["g2"]],
      ]),
    );
    expect(r.sources).toEqual(["b1", "b2", "g1", "g2"]);
  });

  it("explains a difference by what is left, labelled", () => {
    const r = reconcileLists({
      sides: [
        bank([{ id: "b1", date: "2026-10-03", amount: "500.00" }], { closing: "500.00" }),
        books(
          [
            { id: "g1", date: "2026-10-03", amount: "500.00" },
            { id: "g2", date: "2026-10-30", amount: "250.00" },
          ],
          { closing: "750.00" },
        ),
      ],
      asOf: "2026-10-31",
    });
    expect(r.status).toBe("explained");
    const p = r.pairs[0];
    expect(p?.difference).toBe("-250.0000");
    expect(p?.residual).toBe("0.0000");
    expect(p?.unmatchedB).toEqual([expect.objectContaining({ id: "g2", label: "timing" })]);
    expect(r.summary).toContain("explained by 1 unmatched item");
  });

  it("says how much isn't explained", () => {
    const r = reconcileLists({
      sides: [
        bank([{ id: "b1", date: "2026-10-03", amount: "500.00" }], { closing: "510.00" }),
        books([{ id: "g1", date: "2026-10-03", amount: "500.00" }], { closing: "500.00" }),
      ],
    });
    expect(r.status).toBe("unexplained");
    expect(r.unexplained).toBe("10.0000");
    expect(r.summary).toContain("$10.00 isn't explained");
  });

  it("compares nothing when a side doesn't add up, naming it", () => {
    const r = reconcileLists({
      sides: [
        bank([{ date: "2026-10-03", amount: "500.00" }], { opening: "0", closing: "450.00" }),
        books([{ date: "2026-10-03", amount: "500.00" }]),
      ],
    });
    expect(r.status).toBe("incomplete");
    expect(r.sides[0]?.rollForwardGap).toBe("50.0000");
    expect(r.pairs[0]?.problem).toContain("Bank doesn't add up");
    expect(r.matchedCount).toBe(0);
  });

  it("reads debit and credit, text amounts, and a flipped side", () => {
    const r = reconcileLists({
      sides: [
        {
          name: "Bank",
          rows: [
            { Date: "2026-10-01", Debit: "1,250.00", Credit: "", Ref: "INV-7" },
            { Date: "2026-10-02", Debit: "", Credit: "12.50", Ref: "FEE" },
          ],
          fields: { date: "Date", debit: "Debit", credit: "Credit", reference: "Ref" },
        },
        books(
          [
            { date: "2026-10-01", amount: "(1,250.00)", reference: "inv7" },
            { date: "2026-10-02", amount: "12.50", reference: "fee" },
          ],
          { flip: true },
        ),
      ],
    });
    expect(r.sides[0]?.total).toBe("1237.5000");
    expect(r.sides[1]?.total).toBe("1237.5000");
    expect(r.status).toBe("balanced");
  });

  it("matches invoices across two systems by invoice number", () => {
    const r = reconcileLists({
      config: "invoice_two_systems",
      sides: [
        {
          name: "Our books",
          rows: [
            {
              date: "2026-10-05",
              amount: "880.00",
              reference: "INV-000042",
              counterparty: "Northwind Supply Inc",
            },
          ],
        },
        {
          name: "Their report",
          rows: [
            {
              date: "2026-10-20",
              amount: "880.00",
              reference: "42",
              counterparty: "NORTHWIND SUPPLY",
            },
          ],
        },
      ],
    });
    expect(r.status).toBe("balanced");
    expect(r.pairs[0]?.matches[0]?.rule).toBe("reference");
  });

  it("compares chained sides as pairs, each tied out on its own", () => {
    const r = reconcileLists({
      sides: [
        { name: "Processor", rows: [{ date: "2026-10-01", amount: "300.00", reference: "PO-1" }] },
        bank([{ date: "2026-10-02", amount: "300.00", reference: "PO-1" }]),
        books([{ date: "2026-10-03", amount: "300.00" }]),
      ],
      pairs: [
        { a: "Processor", b: "Bank" },
        { a: "Bank", b: "Books" },
      ],
    });
    expect(r.pairs.map((p) => [p.a, p.b, p.status])).toEqual([
      ["Processor", "Bank", "balanced"],
      ["Bank", "Books", "balanced"],
    ]);
  });

  it("lets the input narrow the tolerance, never widen it", () => {
    const sides = [
      bank([{ date: "2026-10-01", amount: "100.00", reference: "INV1042" }]),
      books([{ date: "2026-10-01", amount: "101.00", reference: "INV1042" }]),
    ];
    const widened = reconcileLists({ sides, tolerance: "5" });
    expect(widened.pairs[0]?.matches.filter((m) => m.rule === "reference")).toHaveLength(0);
    const set = reconcileLists({ sides }, { settings: { tolerance: "5" } });
    expect(set.pairs[0]?.matches[0]?.rule).toBe("reference");
    expect(set.pairs[0]?.residual).toBe("-1.0000");
    expect(set.status).toBe("unexplained");
  });

  it("refuses a date it can't read, naming the row", () => {
    expect(() =>
      reconcileLists({
        sides: [bank([{ date: "10/03/2026", amount: "1" }]), books([])],
      }),
    ).toThrow("Bank row 1: date isn't a date");
  });

  it("doesn't compare two currencies", () => {
    const r = reconcileLists({
      sides: [
        bank([{ date: "2026-10-01", amount: { amount: "10", currency: "usd" } }]),
        books([{ date: "2026-10-01", amount: "10" }], { currency: "CAD" }),
      ],
    });
    expect(r.status).toBe("incomplete");
    expect(r.pairs[0]?.problem).toContain("we don't convert currencies");
  });

  it("holds the fuzzy tier's pairs for a person, out of the tie-out", () => {
    const r = reconcileLists({
      config: "bill_to_po",
      sides: [
        {
          name: "Bills",
          rows: [{ date: "2026-10-01", amount: "410.00", counterparty: "Acme Supply Co" }],
        },
        {
          name: "Purchase orders",
          rows: [
            { date: "2026-09-20", amount: "410.00", counterparty: "Acme Supply" },
            { date: "2026-09-21", amount: "999.00", counterparty: "Other Vendor" },
          ],
        },
      ],
    });
    const p = r.pairs[0];
    for (const m of [...(p?.matches ?? []), ...(p?.proposals ?? [])]) {
      if (m.tier === "fuzzy") expect(p?.proposals).toContainEqual(m);
    }
    expect(r.matchedCount + r.proposalCount).toBeGreaterThan(0);
  });

  it("gives the same answer twice", () => {
    const input = {
      sides: [
        bank([
          { date: "2026-10-01", amount: "50.00" },
          { date: "2026-10-01", amount: "50.00" },
          { date: "2026-10-04", amount: "75.00" },
        ]),
        books([
          { date: "2026-10-01", amount: "50.00" },
          { date: "2026-10-02", amount: "50.00" },
          { date: "2026-10-04", amount: "75.00" },
        ]),
      ],
    };
    const first = reconcileLists(input);
    expect(reconcileLists(input)).toEqual(first);
    // Every item is matched or unmatched once, never twice.
    const p = first.pairs[0];
    const seen = [
      ...(p?.matches.flatMap((m) => [...m.a, ...m.b]) ?? []),
      ...(p?.unmatchedA.map((i) => i.id) ?? []),
      ...(p?.unmatchedB.map((i) => i.id) ?? []),
    ];
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toHaveLength(6);
  });

  it("is a Get action any step may use, Loops included", () => {
    expect(reconcileTool.spec.id).toBe(RECONCILE_TOOL);
    expect(reconcileTool.spec.sideEffect).toBe("none");
    expect(steps.actionKind(reconcileTool.spec)).toBe("get");
    expect(steps.isOfferedAction(reconcileTool.spec)).toBe(true);
  });
});
