import { describe, expect, it } from "vitest";
import answerJson from "../../../../fixtures/lookalike/invoice-answer.json";
import sourceJson from "../../../../fixtures/lookalike/invoice-source.json";
import { testCaseProblems } from "./case";
import {
  caseLeaks,
  LookalikeAnswer,
  type LookalikeSource,
  lookalikeFields,
  shapeProblems,
} from "./lookalike";

const source = sourceJson as LookalikeSource;
const answer = LookalikeAnswer.parse(answerJson);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe("a lookalike of a run (E6)", () => {
  it("keeps the structure: lines, steps and reads", () => {
    expect(shapeProblems(source, answer)).toEqual([]);
    const fields = lookalikeFields(source, answer);
    expect(Object.keys(fields.expected)).toEqual(["read", "match"]);
    expect(fields.fixtures.map((f) => f.tool)).toEqual([
      "materials.find_vendor_item",
      "materials.find_vendor_item",
    ]);
    expect(testCaseProblems("template", { ...fields, matcher: {} as never })).toEqual([]);
  });

  it("leaks nothing from the recorded answer", () => {
    expect(caseLeaks(source, lookalikeFields(source, answer))).toEqual([]);
  });

  it("notices a changed structure", () => {
    const fewer = clone(answer) as { payload: { lines: unknown[] } };
    fewer.payload.lines.pop();
    expect(shapeProblems(source, fewer as LookalikeAnswer)).toEqual([
      "the trigger data's structure changed",
    ]);
    expect(shapeProblems(source, { ...answer, steps: {} })).toContain(
      "the steps' outputs' structure changed",
    );
  });

  // The run's values would leak: each kind is caught, and none is echoed back.
  const leaky = (edit: (a: any) => void) => {
    const a = clone(answer) as any;
    edit(a);
    return caseLeaks(source, lookalikeFields(source, a));
  };
  it.each([
    ["a name", (a: any) => (a.payload.vendor = "Northwind Steel Supply")],
    ["a name word", (a: any) => (a.steps.read.vendor = "The Northwind company")],
    ["an email address", (a: any) => (a.payload.from = "billing@northwind-steel.example")],
    ["an email domain", (a: any) => (a.payload.from = "ann@northwind-steel.example")],
    ["a phone number", (a: any) => (a.payload.phone = "call 415 555 0142")],
    ["an address", (a: any) => (a.payload.address = "1200 Harbor Street, Tacoma")],
    ["an amount", (a: any) => (a.payload.total = "1,843.50")],
    ["an amount as a number", (a: any) => (a.steps.read.total = 472.83)],
    ["a document number", (a: any) => (a.payload.documentNumber = "INV-48213")],
    ["a sku in a fixture", (a: any) => (a.reads[0].input.sku = "NW-BOLT-M8")],
    ["a line's words", (a: any) => (a.payload.lines[0].description = "hex bolt m8")],
  ])("catches %s", (_what, edit) => {
    const leaks = leaky(edit);
    expect(leaks.length).toBeGreaterThan(0);
    expect(JSON.stringify(leaks)).not.toMatch(/northwind|48213|1843|472/i);
  });

  it("lets kind words and small numbers repeat", () => {
    expect(leaky((a) => (a.steps.match.status = "matched"))).toEqual([]);
    expect(leaky((a) => (a.payload.lines[0].qty = 3))).toEqual([]);
  });
});
