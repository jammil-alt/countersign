import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { SideSheet } from "../ui/sheet";
import {
  DataBlock,
  FieldsView,
  StepDataList,
  stepChipState,
  summaryColumns,
  tableColumns,
} from "./StepPanel";

const wrap = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("step panel data", () => {
  it("reads a list of like rows as a table, and anything else as items", () => {
    expect(
      tableColumns([
        { sku: "A", qty: 1 },
        { sku: "B", price: "2.00" },
      ]),
    ).toEqual(["sku", "qty", "price"]);
    expect(tableColumns([{ sku: "A", nested: { x: 1 } }])).toBeNull();
    expect(tableColumns(["a", "b"])).toBeNull();
    expect(tableColumns([])).toBeNull();
  });

  it("shows fields by their labels, ids by their tail, yes and no, and no JSON", () => {
    wrap(
      <FieldsView
        value={{
          vendorName: "Northline",
          recordId: "00000000-0000-4000-8000-0000000f5001",
          paid: false,
          tags: ["oak", "mdf"],
          lines: [{ sku: "MDF-18", amount: "1000.0000" }],
          empty: [],
        }}
      />,
    );
    expect(screen.getByText("Vendor name")).toBeInTheDocument();
    expect(screen.getByTitle("00000000-0000-4000-8000-0000000f5001")).toHaveTextContent("·0f5001");
    expect(screen.getByText("No")).toBeInTheDocument();
    expect(screen.getByRole("table")).toHaveTextContent("MDF-18");
    expect(screen.getByRole("table")).toHaveTextContent("1,000");
    expect(document.body.textContent).toContain("oak, mdf");
    expect(document.body.textContent).not.toContain("{");
  });

  it("cuts a long list and says how many more", () => {
    wrap(<FieldsView value={Array.from({ length: 25 }, (_, i) => [i, { x: i }])} />);
    expect(screen.getByText("and 5 more")).toBeInTheDocument();
  });

  // Staging, 2026-12-01: a step's invoice lines read as one card of nine fields per line.
  it("sums up records with many fields in a short table, the whole a click away", async () => {
    const user = userEvent.setup();
    const line = (n: number) => ({
      qty: 20 + n,
      uom: "sheet",
      page: 1,
      lineNo: n,
      discount: null,
      extPrice: "1296.0000",
      unitPrice: "64.8000",
      vendorSku: `NF-BB3${n}`,
      description: `Baltic birch 3/4 BB/BB 5x5 #${n}`,
      recordId: "00000000-0000-4000-8000-0000000f5001",
    });
    const lines = Array.from({ length: 12 }, (_, i) => line(i + 1));
    expect(summaryColumns(lines, Object.keys(lines[0] ?? {}))).toEqual([
      "description",
      "qty",
      "unitPrice",
      "extPrice",
    ]);
    wrap(<FieldsView value={{ lines }} />);
    const summary = screen.getByTestId("step-data-summary");
    const head = within(summary)
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(head).toEqual(["Description", "Qty", "Unit price", "Ext price"]);
    expect(within(summary).getAllByRole("row")).toHaveLength(11);
    expect(summary).toHaveTextContent("12 rows · Showing 4 of 10 columns");

    await user.click(screen.getByTestId("step-data-open-table"));
    const full = screen.getByTestId("step-data-full-table");
    expect(within(full).getByRole("heading", { name: "Lines" })).toBeInTheDocument();
    const fullHead = within(full)
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(fullHead).toHaveLength(10);
    expect(fullHead.slice(0, 5)).toEqual(["Description", "Qty", "Unit price", "Ext price", "Uom"]);
    expect(within(full).getAllByRole("row")).toHaveLength(13);
    expect(full).toHaveTextContent("NF-BB312");
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("step-data-full-table")).toBeNull();
    await user.click(screen.getByTestId("step-data-open-table"));
    await user.click(screen.getByTestId("step-data-full-table-back"));
    expect(screen.queryByTestId("step-data-full-table")).toBeNull();
  });

  // Staging, 2026-12-01: the page behind scrolled under Sloan's panel.
  it("holds the page still while a sheet is open, and lets it go when it closes", () => {
    const { unmount } = wrap(
      <SideSheet title="Sloan" onClose={() => {}}>
        <p>Hello</p>
      </SideSheet>,
    );
    expect(document.documentElement.style.overflow).toBe("hidden");
    unmount();
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("closes the full table on Esc, not the step's sheet under it", async () => {
    const user = userEvent.setup();
    const closed = vi.fn();
    const lines = Array.from({ length: 3 }, (_, i) => ({
      a: i,
      b: i,
      c: i,
      d: i,
      e: i,
      f: i,
      g: i,
    }));
    wrap(
      <SideSheet title="Step" onClose={closed}>
        <FieldsView value={{ lines }} />
      </SideSheet>,
    );
    await user.click(screen.getByTestId("step-data-open-table"));
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("step-data-full-table")).toBeNull();
    expect(closed).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(closed).toHaveBeenCalledOnce();
  });

  it("puts the raw JSON behind a toggle, and says when nothing was recorded", async () => {
    const user = userEvent.setup();
    wrap(
      <>
        <DataBlock label="What came out" value={{ total: "12.00" }} testId="out" />
        <DataBlock label="What went in" value={null} testId="in" />
      </>,
    );
    expect(screen.getByTestId("in")).toHaveTextContent("Nothing recorded.");
    expect(screen.queryByTestId("in-toggle")).toBeNull();
    await user.click(screen.getByTestId("out-toggle"));
    expect(screen.getByTestId("out-raw")).toHaveTextContent('"total": "12.00"');
    expect(screen.getByTestId("out-toggle")).toHaveTextContent("Hide raw data");
  });

  it("groups what a step touched, with links where a page exists", () => {
    wrap(
      <StepDataList
        testId="d"
        entries={[
          { key: "record-1", kind: "record", label: "Oak board", href: "/records/1" },
          { key: "change-1", kind: "change", label: "Update the bill" },
        ]}
      />,
    );
    expect(screen.getByRole("link", { name: "Oak board" })).toHaveAttribute("href", "/records/1");
    expect(screen.getByTestId("d-change")).toHaveTextContent("Update the bill");
    expect(screen.getByText("Records · 1")).toBeInTheDocument();
    expect(screen.queryByText(/Documents/)).toBeNull();
  });

  it("says when a step touched nothing", () => {
    wrap(<StepDataList testId="d" entries={[]} />);
    expect(screen.getByTestId("d")).toHaveTextContent("made, changed or cited no records");
  });

  it("maps a step's status to a chip", () => {
    expect(stepChipState("succeeded")).toBe("done");
    expect(stepChipState("failed")).toBe("failed");
    expect(stepChipState("pending")).toBe("idle");
  });
});
