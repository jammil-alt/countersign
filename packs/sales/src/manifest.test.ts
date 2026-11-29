// The Sales pack's manifest (docs/plan.md §1.164): it parses, its tools are the pack's and the Sales
// area's reads, none calls a model (the match is the CRM records profile, run by core's Match
// engine), and it names the connection it needs.

import { PackManifest } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { SALES_HANDLERS, SALES_SKILLS, salesManifest } from "./manifest";

describe("the Sales pack's manifest", () => {
  it("parses, with its tools, skills and the Zoho CRM connection", () => {
    const m = PackManifest.parse(salesManifest);
    expect(m.id).toBe("sales");
    expect(m.name).toBe("Sales");
    expect(m.tools.map((t) => t.id).sort()).toEqual([
      "sales.matches.confirmed",
      "sales.records.lookup",
    ]);
    expect(m.connections).toEqual([expect.objectContaining({ connectors: ["zoho_crm"] })]);
    expect(Object.keys(SALES_HANDLERS).sort()).toEqual(m.tools.map((t) => t.id).sort());
  });

  it("puts every tool in the Sales area, and says which call a model", () => {
    for (const t of salesManifest.tools) {
      expect(t.source).toBe("sales");
      expect(t.area).toBe("sales");
    }
    const usesModel = salesManifest.tools.filter((t) => t.usesModel).map((t) => t.id);
    expect(usesModel).toEqual([]);
    for (const id of ["sales.records.lookup", "sales.matches.confirmed"]) {
      const read = salesManifest.tools.find((t) => t.id === id);
      expect(read, id).toMatchObject({ sideEffect: "none", verb: "read" });
    }
  });

  it("ships no agent template until Spreadsheet to Zoho is built again in the step model", () => {
    expect(salesManifest.templates).toEqual([]);
  });

  it("asks the Sales area's own intake questions", () => {
    expect(salesManifest.intakeSection).toMatchObject({ kind: "area", area: "sales" });
  });

  it("matches with the CRM records profile, not a skill of its own", () => {
    expect(SALES_SKILLS).toEqual([]);
    expect(salesManifest.matchProfiles?.map((p) => p.id)).toEqual(["crm-records"]);
  });
});
