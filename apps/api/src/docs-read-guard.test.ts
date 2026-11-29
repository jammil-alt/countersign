// Invariant 9 (Opus review of stream E, 2026-11-25): a skill driven by a model reads untrusted
// documents (a vendor's quote, a bank statement), so none may be offered a tool that records a
// reading on a document, or that takes a reading from its caller. Injected text in a document must
// not be able to plant a reading on another one.
import { afterAll, describe, expect, it } from "vitest";
import { createApiHarness } from "./api.test-helper";

const h = await createApiHarness();
afterAll(() => h?.close());
const RECORDS_A_READING = ["docs.reading.record"];

describe.skipIf(!h)("model-driven skills and readings", () => {
  const platform = () => (h as NonNullable<typeof h>).platform;
  const driven = () =>
    platform()
      .catalog.list()
      .filter((s) => s.mode === "agent" || s.mode === "task");

  it("reads a vendor's quote and a statement with the document attached, not through docs.read", () => {
    expect(driven().filter((s) => s.tools.includes("docs.read"))).toEqual([]);
    for (const id of ["materials.read-quote-document", "bookkeeping.read-statement-document"]) {
      const def = platform().catalog.get(id);
      expect(def?.tools, id).toEqual([]);
      expect(JSON.stringify(def?.input), id).toContain('"x-document":true');
    }
  });

  it("none is offered a tool that records a reading", () => {
    for (const s of driven()) {
      for (const t of RECORDS_A_READING) expect(s.tools, `${s.id} → ${t}`).not.toContain(t);
    }
  });

  it("docs.read takes no reading from its caller", () => {
    const spec = platform().tools.get("docs.read")?.spec;
    expect(spec).toBeDefined();
    const keys = Object.keys(
      (spec?.input as { properties?: object } | undefined)?.properties ?? {},
    ).sort();
    expect(keys).toEqual(["as", "documentId"]);
  });
});
