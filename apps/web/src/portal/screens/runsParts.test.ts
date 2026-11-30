// Staging, 2026-11-30: one day of runs drew one bar the chart's whole width. The chart draws every
// day from at least two weeks before the latest, the days with no runs empty.
import { describe, expect, it } from "vitest";
import { chartDays } from "./runsParts";

describe("runs per day: the days drawn", () => {
  it("fills two weeks back from one day of runs, the others empty", () => {
    const days = chartDays([{ day: "2026-11-30", runs: 3, failed: 1, done: 1, stopped: 1 }]);
    expect(days).toHaveLength(14);
    expect(days[0]?.day).toBe("2026-11-17");
    expect(days.at(-1)).toMatchObject({ day: "2026-11-30", runs: 3 });
    expect(days.slice(0, -1).every((d) => d.runs === 0)).toBe(true);
  });

  it("keeps every day of a longer stretch, up to about a month, with the gaps filled", () => {
    const days = chartDays([
      { day: "2026-10-01", runs: 1, failed: 0 },
      { day: "2026-11-01", runs: 2, failed: 0 },
      { day: "2026-11-03", runs: 1, failed: 0 },
    ]);
    expect(days).toHaveLength(30);
    expect(days[0]?.day).toBe("2026-10-05");
    expect(days.find((d) => d.day === "2026-11-02")?.runs).toBe(0);
  });

  it("draws nothing without runs", () => {
    expect(chartDays([])).toEqual([]);
  });
});
