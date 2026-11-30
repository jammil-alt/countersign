import { describe, expect, it } from "vitest";
import {
  agentCode,
  clientCode,
  codeMatches,
  formatAddress,
  formatRunStep,
  numberOf,
  parseAddress,
  stepAt,
  stepNumbers,
} from "./address";

const CLIENT = "019a2b3c-0000-7000-8000-0000004f2a91";
const AGENT = "019a2b3c-0000-7000-8000-0000009b1c3e";

const workflow = {
  steps: [
    { id: "read", kind: "do" },
    {
      id: "check",
      kind: "fork",
      paths: [
        {
          id: "big",
          steps: [
            { id: "ask", kind: "do" },
            { id: "wait", kind: "wait" },
          ],
        },
        { id: "small", steps: [] },
      ],
      otherwise: { id: "else", steps: [{ id: "note", kind: "do" }] },
    },
    {
      id: "each",
      kind: "for_each",
      steps: [
        { id: "line", kind: "do" },
        { id: "save", kind: "do" },
      ],
    },
    { id: "end", kind: "end" },
  ],
};

describe("step addresses", () => {
  it("codes a client and an agent by their ids' last 6 hex characters", () => {
    expect(clientCode(CLIENT)).toBe("C-4f2a91");
    expect(agentCode(AGENT)).toBe("A-9b1c3e");
    expect(codeMatches("A-9B1C3E", AGENT)).toBe(true);
    expect(codeMatches("C-4f2a91", AGENT)).toBe(false);
  });

  it("numbers steps as the chart does, the closing End left out", () => {
    expect(stepNumbers(workflow)).toEqual([
      { number: "1", id: "read" },
      { number: "2", id: "check" },
      { number: "2 A1", id: "ask" },
      { number: "2 A2", id: "wait" },
      { number: "2 C1", id: "note" },
      { number: "3", id: "each" },
      { number: "3.1", id: "line" },
      { number: "3.2", id: "save" },
    ]);
    expect(stepAt(workflow, "2a2")).toBe("wait");
    expect(stepAt(workflow, "2 C1")).toBe("note");
    expect(stepAt(workflow, "4")).toBeNull();
    expect(numberOf(workflow, "save")).toBe("3.2");
  });

  it("writes and reads an address and a run step reference", () => {
    const a = formatAddress({ clientId: CLIENT, agentId: AGENT, version: 7, step: "2 A1" });
    expect(a).toBe("C-4f2a91/A-9b1c3e/v7/2A1");
    expect(parseAddress(a)).toEqual({
      kind: "step",
      client: "4f2a91",
      agent: "9b1c3e",
      version: 7,
      workflow: null,
      step: "2A1",
    });
    expect(parseAddress(" c-4F2A91 / a-9b1c3e / w2 / 3.1 ")).toMatchObject({
      client: "4f2a91",
      workflow: 2,
      step: "3.1",
    });
    expect(parseAddress("A-9b1c3e/v3")).toMatchObject({ client: null, version: 3, step: null });
    expect(formatRunStep("R-1a2b3c", "2 A1")).toBe("R-1a2b3c/2A1");
    expect(parseAddress("R-1a2b3c/2A1")).toEqual({
      kind: "run",
      run: "1a2b3c",
      workflow: null,
      step: "2A1",
    });
  });

  it("refuses what isn't an address", () => {
    for (const bad of [
      "",
      "orders",
      "C-4f2a91",
      "C-4f2a91/orders/2",
      "A-9b1c3e/2/3",
      "A-9b1c3e/v7/v8",
      "R-1a2b3c/v7/2",
      "A-zzzzzz/2",
    ]) {
      expect(parseAddress(bad), bad).toBeNull();
    }
  });
});
