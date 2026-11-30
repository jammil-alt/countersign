// Read table finds the header when no header row is given (owner, 2026-11-28): past title rows,
// over two rows with a merged group name, and skips the header where a report repeats it.
import { describe, expect, it } from "vitest";
import type { XlsxCell } from "../desktop/a1";
import type { TableColumnInput } from "../schemas/table";
import { type ReadTableOptions, readTableOptions, tableFromGrid } from "./files";

const COLUMNS: TableColumnInput[] = [
  { field: "invoice", headers: ["Invoice", "Invoice number"], type: "text", required: true },
  { field: "amount", headers: ["Amount", "Invoice amount"], type: "money", required: true },
  { field: "date", headers: ["Date", "Invoice date"], type: "date", dateStyle: "mdy" },
];

function options(params: Record<string, unknown> = {}): ReadTableOptions {
  const r = readTableOptions({ columns: COLUMNS, ...params });
  if (!r.ok) throw new Error(r.error);
  return r.options;
}

describe("the header, when none is given", () => {
  it("is found past title rows, and repeated headers are skipped", () => {
    const grid: XlsxCell[][] = [
      ["Open invoices report", null, null],
      ["Printed 2026-11-02", null, null],
      [null, null, null],
      ["Invoice", "Amount", "Date"],
      ["INV-1", "100.00", "11/01/2026"],
      ["Invoice", "Amount", "Date"],
      ["INV-2", "250.00", "11/03/2026"],
      ["Total", "350.00", null],
    ];
    const read = tableFromGrid(grid, options());
    expect(read.failure).toBeNull();
    expect(read.rows.map((r) => r.invoice)).toEqual(["INV-1", "INV-2"]);
    expect(read.rowNumbers).toEqual([5, 7]);
    expect(read.problems).toEqual([]);
    expect(read.totals).toHaveLength(1);
  });

  it("is read over two rows, a merged group name carried over its columns", () => {
    const grid: XlsxCell[][] = [
      ["Invoice", null, "Customer"],
      ["Number", "Amount", "Name"],
      ["INV-9", "75.00", "Northwind"],
    ];
    const cols: TableColumnInput[] = [
      { field: "invoice", headers: ["Invoice number"], type: "text", required: true },
      { field: "amount", headers: ["Invoice amount"], type: "money", required: true },
      { field: "customer", headers: ["Customer name"], type: "text" },
    ];
    const r = readTableOptions({ columns: cols });
    if (!r.ok) throw new Error(r.error);
    const read = tableFromGrid(grid, r.options);
    expect(read.failure).toBeNull();
    expect(read.rows).toEqual([{ invoice: "INV-9", amount: "75.00", customer: "Northwind" }]);
    expect(read.columns.map((c) => c.header)).toEqual([
      "Invoice Number",
      "Invoice Amount",
      "Customer Name",
    ]);
  });

  it("is row 1 when row 1 reads best, as before", () => {
    const grid: XlsxCell[][] = [
      ["Invoice", "Amount"],
      ["INV-1", "10.00"],
    ];
    const read = tableFromGrid(grid, options());
    expect(read.rowNumbers).toEqual([2]);
  });

  it("is found when the step says 0", () => {
    const grid: XlsxCell[][] = [
      ["Open invoices report", null],
      ["Invoice", "Amount"],
      ["INV-1", "10.00"],
    ];
    expect(tableFromGrid(grid, options({ header_row: 0 })).rowNumbers).toEqual([3]);
  });

  it("is the row given, when one is given, title or not", () => {
    const grid: XlsxCell[][] = [
      ["Open invoices report", null],
      ["Invoice", "Amount"],
      ["INV-1", "10.00"],
    ];
    expect(tableFromGrid(grid, options({ header_row: 1 })).failure).toContain("no column");
    expect(tableFromGrid(grid, options({ header_row: 2 })).rowNumbers).toEqual([3]);
  });

  it("without expected columns, is the first row of names past a title", () => {
    const grid: XlsxCell[][] = [
      ["Bank statement", null, null],
      ["Date", "Description", "Amount"],
      ["2026-11-01", "Deposit", 50],
    ];
    const r = readTableOptions({});
    if (!r.ok) throw new Error(r.error);
    const read = tableFromGrid(grid, r.options);
    expect(read.columns.map((c) => c.field)).toEqual(["date", "description", "amount"]);
    expect(read.rows).toEqual([{ date: "2026-11-01", description: "Deposit", amount: 50 }]);
  });
});
