// KpiStrip's even rows (staging, 2026-11-30): an agent's six figures dropped one tile to a second
// row on a 14" laptop (1467px wide, the sidebar open: a 1147px strip).
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KpiStrip, StatTile } from "./figures";

// The tiles' labels; jsdom writes the strip's inline columns back as `minmax(0px, 1fr)`.
const SIX = ["Runs", "Done", "Waiting", "Failed", "Cost per run", "Time per run"];

function strip(even: boolean) {
  return (
    <KpiStrip testId="strip" even={even}>
      {SIX.map((label) => (
        <StatTile key={label} label={label} value="0" />
      ))}
    </KpiStrip>
  );
}

describe("KpiStrip", () => {
  let width = 0;
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("puts six figures in one row on a 14-inch laptop, with or without a scrollbar", () => {
    for (const w of [1147, 1132]) {
      width = w;
      const { unmount } = render(strip(true));
      expect(screen.getByTestId("strip")).toHaveClass("ui-kpis", "ui-kpis--even");
      expect(screen.getByTestId("strip").style.gridTemplateColumns).toBe(
        "repeat(6, minmax(0px, 1fr))",
      );
      unmount();
    }
  });

  it("folds six into even rows when they don't fit: three and three, two a row on a phone", () => {
    width = 900;
    const { unmount } = render(strip(true));
    expect(screen.getByTestId("strip").style.gridTemplateColumns).toBe(
      "repeat(3, minmax(0px, 1fr))",
    );
    unmount();
    width = 343;
    render(strip(true));
    expect(screen.getByTestId("strip").style.gridTemplateColumns).toBe(
      "repeat(2, minmax(0px, 1fr))",
    );
  });

  it("leaves every other strip to the grid's own fit", () => {
    width = 1147;
    render(strip(false));
    expect(screen.getByTestId("strip")).not.toHaveClass("ui-kpis--even");
    expect(screen.getByTestId("strip").style.gridTemplateColumns).toBe("");
  });
});
