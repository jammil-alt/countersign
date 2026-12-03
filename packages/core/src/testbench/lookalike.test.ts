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

// A run with one trigger payload, against a case with another: what is caught.
const probe = (real: unknown, made: unknown) => {
  const src: LookalikeSource = { workflow: "w", payload: real, steps: {}, reads: [] };
  return caseLeaks(src, lookalikeFields(src, { payload: made, steps: {}, reads: [] }));
};

describe("what a lookalike must not keep (E6 review)", () => {
  it.each([
    ["a phone, spaces dropped", { p: "+1 415 555 0142" }, { p: "+14155550142" }],
    ["a phone, dashes added", { p: "4155550142" }, { p: "415-555-0142" }],
    ["an amount's decimals", { t: "1234.50" }, { t: "1,234.5" }],
    ["a number's leading zeros", { po: "PO-00481" }, { po: "PO-481" }],
    [
      "a name keyed by it",
      { "Northwind Steel": { total: "a" } },
      { "Northwind Steel": { total: "b" } },
    ],
    ["an email as a key", { "jd@acme.example": 1 }, { "jd@acme.example": 1 }],
    [
      "a name with its email",
      { from: "Jane Doakes <jd@acme.example>" },
      { from: "jane.doakes@other.example" },
    ],
    [
      "a name in a description",
      { description: "Call Priya Raghavan about it" },
      { description: "raghavan wants it" },
    ],
    ["a short surname", { contactName: "Ann Wu Lee" }, { contactName: "Mr Lee" }],
    ["an accented name", { vendorName: "José Müller" }, { vendorName: "Jose Muller" }],
    ["a decomposed name", { vendorName: "José Müller" }, { vendorName: "Jose\u0301 Mu\u0308ller" }],
    ["a non-Latin name", { vendorName: "Иван Петров" }, { vendorName: "г-н Петров" }],
    [
      "a name under reason",
      { reason: "Waiting for Priya Raghavan to reply" },
      { reason: "Raghavan replied" },
    ],
  ])("catches %s", (_w, real, made) => {
    expect(probe(real, made).length).toBeGreaterThan(0);
  });

  it("lets years, short kind words and different data through", () => {
    expect(
      probe(
        { date: "2026-11-03", status: "Booked", total: "55" },
        { date: "2026-12-09", status: "Booked", total: "61" },
      ),
    ).toEqual([]);
    expect(probe({ result: "matched" }, { result: "matched" })).toEqual([]);
    expect(
      probe(
        { state: "needs_review", note: "hex bolt order" },
        { state: "needs_review", note: "a hex bolt shipment" },
      ),
    ).toEqual([]);
  });

  it("compares data keys by position, field names by name", () => {
    const src: LookalikeSource = {
      workflow: "w",
      payload: { "Acme Co": { total: "1" } },
      steps: {},
      reads: [],
    };
    const ok = { payload: { "Zed Ltd": { total: "2" } }, steps: {}, reads: [] };
    expect(shapeProblems(src, ok)).toEqual([]);
    expect(shapeProblems(src, { ...ok, payload: { "Zed Ltd": { sum: "2" } } })).not.toEqual([]);
  });
});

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

  it("leaks nothing from the hand-written answer", () => {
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
