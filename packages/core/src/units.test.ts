import { describe, expect, it } from "vitest";
import { dec } from "./money";
import { convertUnits, unitOf } from "./units";

describe("units", () => {
  it("reads common spellings of one unit as that unit", () => {
    for (const s of ["BF", "bd ft", "board feet", "board foot", "board_foot"]) {
      expect(unitOf(s)).toEqual({ kind: "board", unit: "board_foot" });
    }
    for (const s of ["lf", "linear feet", "lin ft", "ft"]) {
      expect(unitOf(s)).toEqual({ kind: "length", unit: "ft" });
    }
    expect(convertUnits(dec("150"), "board feet", "BF")?.toString()).toBe("150");
    expect(convertUnits(dec("1"), "board feet", "ft")).toBeNull();
  });
});
