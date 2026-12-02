import { describe, expect, it } from "vitest";
import { ReportTemplates, readHtmlSlots, reportTemplateKindOf } from "./report-template";

describe("readHtmlSlots", () => {
  it("reads values and lists with their columns, each once", () => {
    const html = `<h1>{{ title }}</h1><p>{{period}} · {{title}}</p>
      <table>{{#lines}}<tr><td>{{customer}}</td><td>{{amount}}</td><td>{{customer}}</td></tr>{{/lines}}</table>
      <p>Total {{total}}</p>`;
    expect(readHtmlSlots(html)).toEqual({
      slots: [
        { name: "title", kind: "value" },
        { name: "period", kind: "value" },
        { name: "total", kind: "value" },
        { name: "lines", kind: "table", columns: ["customer", "amount"] },
      ],
      problems: [],
    });
  });

  it("says what can't be filled", () => {
    const read = readHtmlSlots(
      "{{total | money}} {{#a}}{{#b}}{{x}}{{/b}} {{/c}} {{#empty}}{{/empty}} {{a}} {{#open}}{{y}}",
    );
    expect(read.problems).toEqual([
      "{{total | money}} isn't a place we can fill: use a name like {{total}}",
      "{{#b}} is inside {{#a}}: lists can't be inside lists",
      "{{/b}} closes a list that isn't open",
      "{{/c}} closes a list that isn't open",
      "{{#empty}} is inside {{#a}}: lists can't be inside lists",
      "{{/empty}} closes a list that isn't open",
      "{{#open}} is inside {{#a}}: lists can't be inside lists",
      "{{#a}} has no {{/a}}",
    ]);
  });

  it("finds a list with nothing inside it, and a name used both ways", () => {
    expect(readHtmlSlots("{{#rows}}{{/rows}} {{x}} {{#x}}{{y}}{{/x}}").problems).toEqual([
      "x is both a value and a list",
      "the list {{#rows}} has no {{…}} inside it",
    ]);
  });
});

describe("report templates on a version", () => {
  const t = {
    id: "monthly",
    name: "Monthly",
    kind: "html",
    asset: { scope: "platform", sha256: "a".repeat(64), filename: "m.html", size: 10 },
    slots: [{ name: "total", kind: "value" }],
  };

  it("refuses two with the same id", () => {
    expect(ReportTemplates.safeParse([t]).success).toBe(true);
    expect(ReportTemplates.safeParse([t, { ...t, name: "Again" }]).success).toBe(false);
  });

  it("knows a template by its file name", () => {
    expect(reportTemplateKindOf("Sales.XLSX")).toBe("xlsx");
    expect(reportTemplateKindOf("page.htm")).toBe("html");
    expect(reportTemplateKindOf("old.xls")).toBeNull();
  });
});
