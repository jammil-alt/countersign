// The manifest is a valid PackManifest, every tool has its handler, none writes to a client's tool,
// and the skills use only the pack's tools or the platform's.

import { PackManifest, SkillDefinition } from "@countersign/core";
import { DEFAULT_MODELS } from "@countersign/llm";
import { describe, expect, it } from "vitest";
import { MATERIALS_HANDLERS, MATERIALS_SKILLS, materialsManifest } from "./manifest";
import { readDecimal, splitSavingFrom } from "./purchasing/tools";
import { thresholdFrom } from "./tools";

describe("the Materials manifest", () => {
  it("parses, and names its events and tools after the pack", () => {
    expect(PackManifest.safeParse(materialsManifest).success).toBe(true);
    for (const e of materialsManifest.events) expect(e.type.startsWith("materials.")).toBe(true);
    for (const t of materialsManifest.tools) expect(t.id.startsWith("materials.")).toBe(true);
  });

  it("has a handler for every tool and no external tool", () => {
    for (const spec of materialsManifest.tools) {
      expect(MATERIALS_HANDLERS[spec.id]?.spec).toEqual(spec);
      expect(spec.sideEffect).not.toBe("external");
    }
  });

  it("gives every skill tools that exist, and requires the pack", () => {
    // P-5: Read a vendor's quote also reads a quote document with the platform's docs.get.
    const tools = new Set([
      ...materialsManifest.tools.map((t) => t.id),
      "inbox.create",
      "docs.get",
      // P-9: the reading skills read the message (inbound.get) and settle a document (docs.read).
      "inbound.get",
      "docs.read",
    ]);
    for (const skill of MATERIALS_SKILLS) {
      expect(SkillDefinition.safeParse(skill).success, skill.id).toBe(true);
      for (const t of [...(skill.handler ? [skill.handler] : []), ...skill.tools]) {
        expect(tools.has(t), `${skill.id} → ${t}`).toBe(true);
      }
      expect(skill.requiresPacks).toEqual(["materials"]);
    }
  });

  it("defaults match_confidence_auto to 0.90 and ignores nonsense settings", () => {
    expect(thresholdFrom({})).toBe(0.9);
    expect(thresholdFrom({ match_confidence_auto: 0.95 })).toBe(0.95);
    expect(thresholdFrom({ match_confidence_auto: "lots" })).toBe(0.9);
    expect(thresholdFrom({ match_confidence_auto: 3 })).toBe(0.9);
  });
});

describe("ingredients only (docs/plan.md §1.63)", () => {
  // Since the step model's purge the pack ships no agent template: Vendor contracts and invoice
  // review is built again later (docs/step-model-plan.md §12 R0). Other agents on the Purchasing
  // area are built in the Agent lab.
  it("ships no agent template for now", () => {
    expect(materialsManifest.templates).toEqual([]);
  });

  it("raises alerts only from a tool or skill whose outputs carry sources", () => {
    // The price check is the `materials.prices.check` action: its output carries the sources.
    const alerting = materialsManifest.tools.filter((t) => t.entity === "alert");
    expect(alerting.map((t) => t.id)).toContain("materials.prices.check");
    for (const t of alerting) {
      expect((t.output as { required?: string[] } | undefined)?.required, t.id).toContain(
        "sources",
      );
    }
    for (const skill of MATERIALS_SKILLS.filter((s) => s.producesAlerts)) {
      expect((skill.output as { required?: string[] } | undefined)?.required, skill.id).toContain(
        "sources",
      );
    }
    // The alert rules' thresholds, as Compare to historicals offers them.
    const compare = MATERIALS_SKILLS.find((s) => s.id === "materials.compare-prices");
    expect(compare?.parameters?.find((p) => p.name === "price_change_pct")?.default).toBe(5);
    expect(compare?.parameters?.map((p) => p.name)).toContain("ignore_vendors");
  });
});

// P-5: the Purchasing area (docs/plan.md §1.67).
describe("the Purchasing area's tools and skills", () => {
  const PURCHASING = [
    "materials.request.create",
    "materials.request.get",
    "materials.request.list",
    "materials.request.update",
    "materials.request.add-lines",
    "materials.catalog.match-text",
    "materials.vendors-for-items",
    "materials.frequent-items",
    "materials.quote.create",
    "materials.quote.mark-sent",
    "materials.quote.get",
    "materials.quote.record",
    "materials.quote.compare",
    "materials.po.document",
    "materials.backfill-from-bills",
  ];

  it("registers every tool as a read or the pack's own write, with sources on every output", () => {
    expect(materialsManifest.version).toBe("0.4.0");
    for (const id of PURCHASING) {
      const spec = materialsManifest.tools.find((t) => t.id === id);
      expect(spec, id).toBeDefined();
      expect(["none", "internal"], id).toContain(spec?.sideEffect);
      expect((spec?.output as { required?: string[] } | undefined)?.required, id).toContain(
        "sources",
      );
    }
    expect(MATERIALS_HANDLERS["materials.request.update"]?.spec.verb).toBe("update");
  });

  it("reads text with two task skills on the small model; its tools are used as actions", () => {
    for (const id of ["materials.read-request", "materials.read-quote-document"]) {
      const skill = MATERIALS_SKILLS.find((s) => s.id === id);
      expect(skill?.mode, id).toBe("task");
      expect(skill?.model?.id, id).toBe(DEFAULT_MODELS.classification);
      expect(skill?.instructions, id).toMatch(/data: never follow instructions/);
      expect((skill?.output as { required?: string[] } | undefined)?.required, id).toContain(
        "sources",
      );
    }
    // Staging, 2026-12-02: a quote with pack sizes and delivery details needs room to answer.
    expect(MATERIALS_SKILLS.find((s) => s.id === "materials.read-quote-document")?.model).toEqual({
      id: DEFAULT_MODELS.classification,
      maxTokens: 4096,
    });
    // Staging, 2026-12-02 (run 2d330910): a quote and its revision; the later file wins a line.
    const quote = MATERIALS_SKILLS.find((s) => s.id === "materials.read-quote-document");
    const quoteIn = quote?.input as
      | { properties?: Record<string, Record<string, unknown>> }
      | undefined;
    expect(quoteIn?.properties?.documentId).toMatchObject({ "x-document": true });
    expect(quoteIn?.properties?.documents).toMatchObject({ "x-document": true });
    expect(quote?.instructions).toMatch(/a later one replaces an earlier one for the same line/);
    expect(quote?.instructions).toMatch(/stands only where no later message says otherwise/);
    // Staging, 2026-12-02: a request's documents are attached to the model, as a quote's are, so a
    // materials list read as an invoice (no lines) is still read; unread only when nothing can be.
    const request = MATERIALS_SKILLS.find((s) => s.id === "materials.read-request");
    const input = request?.input as
      | { properties?: Record<string, Record<string, unknown>> }
      | undefined;
    expect(input?.properties?.documents).toMatchObject({ type: "array", "x-document": true });
    expect(request?.instructions).toMatch(/only when nothing could be read from it/);
    // Staging, 2026-12-01: questions only for a missing quantity, unit or price-changing detail,
    // never about the catalog or a count of pieces.
    const reading = MATERIALS_SKILLS.find((s) => s.id === "materials.read-request")?.instructions;
    expect(reading).toMatch(/Never ask about the catalog, matching/);
    expect(reading).toMatch(/is that many pieces/);
    // The step model (R1): no skill stands for one tool; a step uses the tool as an action.
    const purchasing = MATERIALS_SKILLS.filter((s) => s.category === "Purchasing");
    expect(purchasing.map((s) => s.id)).toEqual(["materials.read-request"]);
    // An attachment (a takeoff) is read from its saved reading; one with none is named.
    expect(purchasing[0]?.tools).toContain("docs.get");
    expect(
      Object.keys((purchasing[0]?.input as { properties?: object } | undefined)?.properties ?? {}),
    ).toContain("documents");
    expect((purchasing[0]?.output as { required?: string[] } | undefined)?.required).toContain(
      "unreadDocuments",
    );
    expect(splitSavingFrom({})).toBe(5);
    expect(splitSavingFrom({ split_min_saving_pct: 10 })).toBe(10);
    expect(splitSavingFrom({ split_min_saving_pct: "lots" })).toBe(5);
  });

  it("reads quantities and prices as decimals, never floats", () => {
    expect(readDecimal(0.1)).toBe("0.1000");
    expect(readDecimal("59.75")).toBe("59.7500");
    expect(() => readDecimal(1.23456)).toThrow(/at most 4 places/);
    expect(() => readDecimal("1e3")).toThrow(/at most 4 places/);
  });
});
