// The CSV reader's delimiter and text decoding (owner, 2026-11-28).
import { strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { csvDelimiter, csvText, parseCsv } from "./csv";

describe("csvDelimiter and csvText (owner, 2026-11-28)", () => {
  it("finds the delimiter that splits every line evenly", () => {
    expect(csvDelimiter("a,b,c\n1,2,3\n")).toBe(",");
    expect(csvDelimiter("Datum;Betrag;Text\n01.11.2026;1.234,56;Miete\n")).toBe(";");
    expect(csvDelimiter("a\tb\n1\t2\n")).toBe("\t");
    expect(csvDelimiter('a|b\n"x|y"|2\n')).toBe("|");
    expect(csvDelimiter("just one column\nvalue\n")).toBe(",");
  });

  it("reads a semicolon file with its own delimiter", () => {
    const text = 'Date;Amount\n2026-11-01;"1,50"\n';
    expect(parseCsv(text, { delimiter: csvDelimiter(text) })).toEqual([
      ["Date", "Amount"],
      ["2026-11-01", "1,50"],
    ]);
  });

  it("reads UTF-8, and Windows-1252 when the bytes aren't UTF-8", () => {
    expect(csvText(strToU8("\uFEFFCafé,€5"))).toBe("Café,€5");
    expect(csvText(new Uint8Array([0x43, 0x61, 0x66, 0xe9, 0x2c, 0x80, 0x35]))).toBe("Café,€5");
  });
});
