// What an agent needs (docs/environments-plan.md §6). Tests:
// - tools (extra tools, Do actions, Loop reads, output actions), step kinds, every model picked
// - built-in skills listed by id; custom: skills listed apart (they travel in the file)
// - connectors and packs from the source's tool specs and the skills' own requirements; a merged
//   action names no connector
// - the browser scripts a bundle runs, by site and fixed script name
// - the Sandbox's AP invoice booking: its step kinds and its QuickBooks write

import { describe, expect, it } from "vitest";
import type { SkillDefinition } from "../schemas/skill";
import type { ToolSpec } from "../schemas/tool";
import { bundleBrowserScripts, bundleNeeds, combineNeeds, customSkillRefs } from "./needs";
import { agent, end, parsed, SANDBOX, take } from "./test-agents";

const spec = (id: string, source: string, connector?: string): ToolSpec =>
  ({ id, source, sideEffect: "none", ...(connector ? { connector } : {}) }) as ToolSpec;

describe("bundleNeeds", () => {
  const bundle = agent({
    steps: [
      take("lookup", [], { uses: { type: "action", action: "qbo.bill.query" } }),
      take("price", [], { uses: { type: "action", action: "materials.price-check" } }),
      take("mail", [], { uses: { type: "action", action: "email.send" } }),
      take("note", [], { doneBy: "ai", uses: { type: "skill", skill: "custom:vendor-note@2" } }),
      take("read", [], { doneBy: "ai", uses: { type: "skill", skill: "docs.extract" } }),
      {
        id: "think",
        kind: "loop",
        name: "Think",
        goal: "Find it",
        reads: ["qbo.vendor.query"],
        model: { id: "claude-opus-4-1" },
      },
      take("ask", [], { doneBy: "ai", ai: { model: { id: "openai:gpt-5" } } }),
      end("end"),
    ],
  });
  bundle.definition.extraTools = ["docs.split"];
  const tools = {
    "qbo.bill.query": spec("qbo.bill.query", "qbo", "qbo"),
    "qbo.vendor.query": spec("qbo.vendor.query", "qbo"),
    "materials.price-check": spec("materials.price-check", "materials"),
    "docs.split": spec("docs.split", "platform"),
  };
  const skills = {
    "custom:vendor-note@2": {
      tools: ["gmail.message.get"],
      requiresConnectors: ["gmail"],
      requiresPacks: [],
      model: { id: "claude-haiku-4-5" },
    } as unknown as SkillDefinition,
  };

  it("lists tools, step kinds and every model", () => {
    const n = bundleNeeds(bundle);
    expect(n.tools).toEqual([
      "docs.split",
      "email.send",
      "materials.price-check",
      "qbo.bill.query",
      "qbo.vendor.query",
    ]);
    expect(n.stepKinds).toEqual(["do", "end", "loop"]);
    expect(n.models).toEqual(["claude-opus-4-1", "claude-sonnet-4-5", "openai:gpt-5"]);
  });

  it("lists built-in skills by id and keeps custom: ones apart", () => {
    expect(bundleNeeds(bundle).skills).toEqual(["docs.extract"]);
    expect(customSkillRefs(bundle)).toEqual(["custom:vendor-note@2"]);
  });

  it("reads connectors and packs from the tools' specs and the skills; a merged action names none", () => {
    const n = bundleNeeds(bundle, { tools, skills, connectors: new Set(["qbo", "gmail"]) });
    expect(n.connectors).toEqual(["gmail", "qbo"]);
    expect(n.packs).toEqual(["materials"]);
    expect(n.tools).toContain("gmail.message.get");
    expect(n.models).toContain("claude-haiku-4-5");
    expect(combineNeeds([n, bundleNeeds(agent())]).stepKinds).toEqual(["do", "end", "loop"]);
  });

  it("finds the browser scripts a bundle runs", () => {
    const b = agent({
      steps: [
        take("stock", [], {
          uses: { type: "action", action: "browser.script.read" },
          input: { site: "supplier", script: "stock", inputs: {} },
        }),
        take("any", [], {
          uses: { type: "action", action: "browser.script.read" },
          input: { site: "supplier", script: "{{trigger.script}}" },
        }),
        end("end"),
      ],
    });
    expect(bundleBrowserScripts(b)).toEqual([{ site: "supplier", script: "stock" }]);
  });

  it("reads the Sandbox's AP invoice booking", () => {
    const n = bundleNeeds(parsed(SANDBOX.ap as never));
    expect(n.stepKinds).toEqual(expect.arrayContaining(["do", "end", "for_each", "handoff"]));
    expect(n.tools).toContain("inbound.get");
    expect(n.models.length).toBeGreaterThan(0);
  });
});
