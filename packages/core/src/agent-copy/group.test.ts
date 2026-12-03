// The handoff group walk (docs/environments-plan.md §4). Tests:
// - a chain A → B → C → D: from B, the group is B, A, C and D (both directions, transitively)
// - a cycle A → B → C → A: every agent once, and the walk ends
// - a hand-off that waits for the reply joins its target; a hand-off trigger joins its source
// - a Do step done by another agent joins it; so does an agent it may ask (canCommand)
// - a platform agent in the path: left out and not walked through; starting at one gives nothing
// - a link to a slug no agent has is ignored
// - the Sandbox's five AP agents are one group, from any of them, without Sloan

import { describe, expect, it } from "vitest";
import { agentLinks, type CopyAgent, handoffGroup, isPlatformAgent } from "./group";
import { agent, end, handoff, parsed, pickupTrigger, SANDBOX, take } from "./test-agents";

const a = (id: string, bundle = agent()): CopyAgent => ({ id, slug: id, bundle });
const to = (slug: string, step = "start") =>
  agent({ steps: [handoff(`to-${slug}`, { agent: slug, step }), end("end")] });
const ids = (g: CopyAgent[]) => g.map((x) => x.id);

describe("handoffGroup", () => {
  it("walks a chain A → B → C → D both ways, from the middle", () => {
    const agents = [a("a", to("b")), a("b", to("c")), a("c", to("d")), a("d")];
    expect(ids(handoffGroup("b", agents))).toEqual(["b", "a", "c", "d"]);
    expect(ids(handoffGroup("d", agents))).toEqual(["d", "a", "b", "c"]);
  });

  it("walks a cycle A → B → C → A once", () => {
    const agents = [a("a", to("b")), a("b", to("c")), a("c", to("a")), a("x")];
    expect(ids(handoffGroup("a", agents))).toEqual(["a", "b", "c"]);
  });

  it("joins the target of a hand-off that waits for the reply, and the source a trigger picks up from", () => {
    const waits = agent({
      steps: [handoff("ask", { agent: "b", step: "start" }, {}, true), end("end")],
    });
    const picks = agent({ triggers: [pickupTrigger("from-b", "b")] });
    const agents = [a("a", waits), a("b"), a("c", picks), a("d")];
    expect(agentLinks(waits)[0]).toMatchObject({ kind: "handoff_step", agent: "b", waits: true });
    expect(ids(handoffGroup("a", agents))).toEqual(["a", "b", "c"]);
  });

  it("joins an agent that does one of the steps", () => {
    const delegates = agent({ steps: [take("work", [], { agent: "b" }), end("end")] });
    expect(ids(handoffGroup("a", [a("a", delegates), a("b"), a("c")]))).toEqual(["a", "b"]);
  });

  it("joins an agent it may ask (canCommand)", () => {
    const asks = agent();
    asks.definition.canCommand = ["b"];
    expect(ids(handoffGroup("a", [a("a", asks), a("b"), a("c")]))).toEqual(["a", "b"]);
  });

  it("leaves platform agents out and doesn't walk through them", () => {
    const platform = agent({
      platform: true,
      steps: [handoff("on", { agent: "b", step: "s" }), end("end")],
    });
    const agents = [a("a", to("sloan")), a("sloan", platform), a("b")];
    expect(isPlatformAgent(platform)).toBe(true);
    expect(ids(handoffGroup("a", agents))).toEqual(["a"]);
    expect(handoffGroup("sloan", agents)).toEqual([]);
    expect(handoffGroup("nobody", agents)).toEqual([]);
  });

  it("ignores a link to a slug no agent has", () => {
    expect(ids(handoffGroup("a", [a("a", to("gone")), a("b")]))).toEqual(["a"]);
  });

  it("finds the Sandbox's five AP agents as one group, without Sloan", () => {
    const agents: CopyAgent[] = Object.values(SANDBOX).map((s) => ({
      id: s.agentId,
      slug: s.slug,
      bundle: parsed(s),
    }));
    const five = [SANDBOX.ap, SANDBOX.analyst, SANDBOX.items, SANDBOX.vendors, SANDBOX.nightly].map(
      (s) => s?.agentId,
    );
    for (const start of five) {
      const group = ids(handoffGroup(start as string, agents));
      expect(group[0]).toBe(start);
      expect([...group].sort()).toEqual([...five].sort());
    }
    // The links as staging holds them: AP waits on the Vendor manager and hands to the analyst,
    // which waits on the Master item manager; the nightly catch-up hands to the analyst.
    const links = (s: keyof typeof SANDBOX) =>
      agentLinks(parsed(SANDBOX[s] as never)).map(
        (l) => `${l.kind}:${l.agent}${l.waits ? ":waits" : ""}`,
      );
    expect(links("ap")).toEqual([
      "handoff_step:vendor-manager:waits",
      "handoff_step:invoice-price-review",
    ]);
    expect(links("nightly")).toEqual(["handoff_step:invoice-price-review"]);
    expect(links("analyst")).toEqual([
      "handoff_step:master-item-manager:waits",
      "handoff_step:master-item-manager:waits",
    ]);
  });
});
