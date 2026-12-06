// Unit conversion (ARCHITECTURE §12.3): each invoice unit to the item's standard unit, and no price
// without a rule (invariant 7).

import { describe, expect, it } from "vitest";
import { parseLine } from "../catalog/keys";
import { rfqLineText } from "../purchasing/rfq";
import {
  convert,
  convertLine,
  packsIn,
  readUom,
  statedPack,
  unitInWords,
  withBilledUnit,
} from "./uom";

describe("units", () => {
  it("reads invoice spellings", () => {
    expect(readUom("SHT")).toBe("sheet");
    expect(readUom("bd. ft.")).toBe("board_foot");
    expect(readUom("Gal")).toBe("gallon");
    expect(readUom("FURLONG")).toBeNull();
  });

  it("writes a unit in words for people, for its quantity", () => {
    expect(unitInWords("linear_foot", "500")).toBe("linear feet");
    expect(unitInWords("board_foot", "150.0000")).toBe("board feet");
    expect(unitInWords("BF", "1")).toBe("board foot");
    expect(unitInWords("sheets", "1.0000")).toBe("sheet");
    expect(unitInWords("SHT", "12")).toBe("sheets");
    expect(unitInWords("ea", "500")).toBe("each");
    // A vendor's box stays its word; an unknown unit as written; none is none.
    expect(unitInWords("BX", "5")).toBe("BX");
    expect(unitInWords("bundle", "2")).toBe("bundle");
    expect(unitInWords("square_yard", "2")).toBe("square yard");
    expect(unitInWords(null, "2")).toBeNull();
    // The RFQ's words (and its PDF's unit column) read it so.
    const line = { lineNo: 1, description: "1x6 poplar", vendorDescription: null, vendorSku: null };
    expect(rfqLineText({ ...line, qty: "500.0000", unit: "linear_foot" })).toBe(
      "1. 1x6 poplar: 500 linear feet",
    );
  });

  it("reads common spellings of one unit as that unit, not a conversion", () => {
    const same = (unit: string, spellings: string[]) =>
      expect(spellings.map(readUom)).toEqual(spellings.map(() => unit));
    same("board_foot", ["BF", "bd ft", "board feet", "Board Foot", "board_foot", "bd-ft"]);
    same("sheet", ["sheet", "sheets", "sh", "SHT", "panels"]);
    same("each", ["each", "ea", "pcs", "pieces", "units"]);
    same("linear_foot", ["linear foot", "lf", "linear feet", "ft", "lin ft", "linear_foot"]);
    // "150 board feet" asked is 150 in the item's board feet, as "$5.80/BF" quoted is.
    const asked = convertLine("board feet", "board_foot", { text: "red oak", attributes: {} }, {});
    expect(asked.ok && asked.factor.toString()).toBe("1");
  });

  const cases: [string | null, string, Record<string, string>, string | null][] = [
    ["SHT", "sheet", {}, "1"],
    ["EA", "sheet", {}, "1"],
    [null, "sheet", {}, "1"],
    ["BF", "board_foot", {}, "1"],
    ["MBF", "board_foot", {}, "1000"],
    ["LF", "linear_foot", {}, "1"],
    ["ROLL", "linear_foot", { length_ft: "500" }, "500"],
    ["ROLL", "linear_foot", {}, null],
    ["BX", "each", { pack_size: "100" }, "100"],
    ["BX", "each", {}, null],
    ["PR", "each", {}, "2"],
    ["QT", "gallon", {}, "0.25"],
    ["EA", "gallon", { container: "5 gallon" }, "5"],
    ["PAIL", "gallon", { container: "1 quart" }, "0.25"],
    ["EA", "gallon", {}, null],
    ["GAL", "quart", {}, "4"],
    ["BF", "sheet", {}, null],
    ["SHT", "board_foot", {}, null],
    ["FURLONG", "sheet", {}, null],
  ];
  it.each(cases)("%s → %s %j: %s", (raw, std, attrs, factor) => {
    const c = convert(raw, std as Parameters<typeof convert>[1], attrs);
    if (factor === null) {
      expect(c.ok).toBe(false);
    } else {
      expect(c.ok && c.factor.toString()).toBe(factor);
    }
  });

  it("marks a missing unit as assumed", () => {
    const c = convert("", "sheet", {});
    expect(c.ok && c.assumed).toBe(true);
  });
});

describe("packsIn", () => {
  it("reads a pack only with its size, in the vendor's word", () => {
    expect(packsIn("#8 SCREW 100/BX")).toEqual([{ word: "box", size: "100" }]);
    expect(packsIn("SCREW CS/1000")).toEqual([{ word: "case", size: "1000" }]);
    expect(packsIn("box of 100 screws")).toEqual([{ word: "box", size: "100" }]);
    expect(packsIn("#10 SCREW CS 100")).toEqual([{ word: "case", size: "100" }]);
    expect(packsIn("16D BOX NAIL")).toEqual([]);
    expect(packsIn("#8 X 1-1/4 WOOD SCREW")).toEqual([]);
    expect(packsIn("BOX 3/4 PLY")).toEqual([]);
  });

  it("never reads a number that another pack or a measure follows as a pack's size", () => {
    expect(packsIn("#8 SCREW 100/BX 10 BX/CS")).toEqual([
      { word: "box", size: "100" },
      { word: "case", size: "1000" },
    ]);
    expect(packsIn("PAIL 5 GAL")).toEqual([]);
    expect(packsIn("CAN 12 OZ")).toEqual([]);
    expect(packsIn("SPRAY PAINT CAN 12OZ")).toEqual([]);
    expect(packsIn("BOX NAIL 16D 50 LB")).toEqual([]);
    expect(packsIn("TAPE BOX 2 IN")).toEqual([]);
    expect(packsIn("TRIM PK 8 FT")).toEqual([]);
    expect(packsIn("JUNCTION BOX 2-1/8")).toEqual([]);
    expect(packsIn("BOX 10 X 3")).toEqual([]);
    expect(packsIn("100 PER BOX")).toEqual([{ word: "box", size: "100" }]);
    expect(packsIn("#10 SCREW BX 100")).toEqual([{ word: "box", size: "100" }]);
  });
});

describe("statedPack", () => {
  it("reads a line's pack size for its own unit only, and none when its sizes disagree", () => {
    const text = "#8 X 1-1/4 WOOD SCREW";
    expect(statedPack("BX", `${text} 1000/CS 100/BX`, "1000").size).toBe("100");
    expect(statedPack("CS", `${text} BX/100 CS/1000`, "100").size).toBe("1000");
    expect(statedPack("CS", `${text} 100/BX 10 BX/CS`, "100").size).toBe("1000");
    expect(statedPack("BX", `${text} 100/BX BOX OF 50`, "100")).toMatchObject({
      size: null,
      sizes: ["100", "50"],
    });
    // The parser's pack size only when no pack is named in any word.
    expect(statedPack("BX", `${text} 100CT`, "100").size).toBe("100");
    expect(statedPack("CS", `${text} 100/BX`, "100")).toMatchObject({ size: null, sizes: [] });
    expect(statedPack("EA", `${text} 100/BX`, "100").size).toBeNull();
    // Any doubt is no size: a count beside a nested pack, a case smaller than its box.
    expect(statedPack("CS", `${text} 100CT 10 BX/CS`, "100")).toMatchObject({
      size: null,
      sizes: [],
    });
    expect(statedPack("BX", `${text} 100PK 10 PK/BX`, "100")).toMatchObject({
      size: null,
      sizes: [],
    });
    expect(statedPack("BX", `${text} 100CT 10 BX`, "100")).toMatchObject({ size: null, sizes: [] });
    // In doubt there is no size to convert at, but what the line can mean stays: ten boxes.
    expect(statedPack("CS", `${text} 100/BX 10/CS`, "100")).toMatchObject({
      size: null,
      sizes: ["1000"],
    });
    expect(statedPack("CS", `${text} 50/BX 10/CS`, "50")).toMatchObject({
      size: null,
      sizes: ["500"],
    });
    expect(statedPack("PK", `${text} 100PK`, "100").size).toBe("100");
  });

  it("converts by that size, else as a line with no pack size does", () => {
    const line = (text: string) => ({ text, attributes: { pack_size: "1000" } });
    const factor = (
      uom: string,
      text: string,
      vi?: { vendorUom: string; stdPerVendorUom: string },
    ) => {
      const c = convertLine(uom, "each", line(text), {}, vi ?? null);
      return c.ok ? c.factor.toString() : null;
    };
    expect(factor("BX", "SCREW 1000/CS 100/BX")).toBe("100");
    expect(factor("CS", "SCREW 100/BX")).toBeNull();
    expect(factor("CS", "SCREW 100/BX", { vendorUom: "pack", stdPerVendorUom: "1000" })).toBe(
      "1000",
    );
    // Sizes that disagree: no size, and not the vendor item's either when one contradicts it.
    expect(
      factor("BX", "SCREW 100/BX BOX OF 50", { vendorUom: "pack", stdPerVendorUom: "100" }),
    ).toBeNull();
  });
});

// AP agents (2026-12-01): rates billed by time or by the load.
describe("rate units", () => {
  it("reads day, hour, month and load in their usual spellings", () => {
    expect(["DAY", "days", "Dy"].map(readUom)).toEqual(["day", "day", "day"]);
    expect(["HR", "hrs", "Hour"].map(readUom)).toEqual(["hour", "hour", "hour"]);
    expect(["MO", "mth", "Months"].map(readUom)).toEqual(["month", "month", "month"]);
    expect(["LOAD", "ld"].map(readUom)).toEqual(["load", "load"]);
  });

  it("keeps an other item's billed rate unit, and never compares a day with an hour", () => {
    const crane = parseLine("CRANE RENTAL 40 TON");
    expect(crane.category).toBe("other");
    expect(withBilledUnit(crane, "DAY").standardUom).toBe("day");
    expect(withBilledUnit(crane, "EA").standardUom).toBe("each");
    expect(withBilledUnit(crane, null).standardUom).toBe("each");
    expect(withBilledUnit(parseLine("4/4 RED OAK FAS"), "HR").standardUom).toBe("board_foot");
    expect(convert("days", "day", {})).toMatchObject({ ok: true, rule: "day = day" });
    expect(convert("HR", "day", {}).ok).toBe(false);
  });
});
