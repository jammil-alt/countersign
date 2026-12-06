import { describe, expect, it } from "vitest";
import { clientStepData, stepDocumentIds } from "./step-data";

describe("clientStepData", () => {
  it("keeps business data and drops prompts, models, cost and secrets at any depth", () => {
    const out = clientStepData({
      bill: { number: "20418", total: "1250.0000", lines: [{ sku: "MDF-18", costUsd: "0.01" }] },
      instructions: "Read the bill",
      prompt: "You are…",
      model: "claude-x",
      models: ["claude-x"],
      tokensIn: 120,
      nested: { systemPrompt: "x", accessToken: "secret", note: "Matched by SKU" },
      syncToken: "3",
      modelName: "x",
    });
    expect(out).toEqual({
      bill: { number: "20418", total: "1250.0000", lines: [{ sku: "MDF-18" }] },
      nested: { note: "Matched by SKU" },
    });
  });

  it("is undefined when nothing is left", () => {
    expect(clientStepData(null)).toBeUndefined();
    expect(clientStepData({ prompt: "x" })).toBeUndefined();
    expect(clientStepData("Done")).toBe("Done");
    expect(clientStepData([{ cost: 1 }, 2])).toEqual([null, 2]);
  });
});

describe("stepDocumentIds", () => {
  it("finds documentId and documentIds once each, in order", () => {
    expect(
      stepDocumentIds(
        { documentId: "d1", bill: { documentIds: ["d2", "d1"] } },
        { unextractedDocumentIds: ["d9"], items: [{ documentId: "d3" }] },
      ),
    ).toEqual(["d1", "d2", "d3"]);
    expect(stepDocumentIds(null, "x", [])).toEqual([]);
  });

  it("finds the ids in a documents list (a reply's files), and only ids", () => {
    const a = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
    const b = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c";
    expect(
      stepDocumentIds(
        { result: { documents: [a] }, transcript: [{ direction: "in", documents: [a, b] }] },
        { documents: ["{{trigger.documents}}", { documentId: "d4" }] },
      ),
    ).toEqual([a, b, "d4"]);
  });
});
