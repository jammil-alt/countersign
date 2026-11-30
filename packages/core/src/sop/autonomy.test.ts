import { describe, expect, it } from "vitest";
import { AutonomyView, autonomyView } from "./autonomy";
import { sopView } from "./build";
import { input } from "./fixtures.test-helper";

// The Autonomy tab (docs/plan.md §1.253): read from the SOP's own step lines, so it says what the
// gate decides. The fixture: read, find the vendor, match (own), a person reviews an alert, create
// the bill (asks Ben), attach the PDF (not_required, and the connection allows updates).

const groups = (view: AutonomyView, reading: "now" | "live") =>
  Object.fromEntries((view[reading]?.items ?? []).map((i) => [i.stepId, i.group]));

const version = { id: "0199a000-0000-7000-8000-0000000000e1", number: 3 };

describe("the Autonomy tab (§1.253)", () => {
  it("in trial, every change waits; once live, the attach runs on its own", () => {
    const now = sopView(input({ stage: "trial" }));
    const live = sopView(input({ stage: "live" }));
    const view = AutonomyView.parse(autonomyView({ now, live, version }));
    expect(groups(view, "now")).toEqual({
      read: "own",
      vendor: "own",
      match: "own",
      look: "own",
      review: "waits",
      create: "waits",
      attach: "waits",
    });
    expect(groups(view, "live")).toMatchObject({ create: "waits", attach: "own", review: "waits" });
    expect(view.moves).toEqual([{ stepId: "attach", from: "waits", to: "own" }]);
    expect(view.now.counts).toEqual({ waits: 3, own: 4, off: 0 });
    expect(view.stage.id).toBe("trial");
  });

  it("names who signs, the deadline and what a person step waits on", () => {
    const view = autonomyView({ now: sopView(input()), live: null, version });
    const create = view.now.items.find((i) => i.stepId === "create");
    expect(create?.approvers.map((a) => a.party.name)).toContain("Ben Ortiz");
    expect(create?.ifRejected).toBeTruthy();
    const review = view.now.items.find((i) => i.stepId === "review");
    expect(review?.doneBy?.name).toBe("Cara Lin");
    expect(review?.byWhen).toBeTruthy();
    // A step it does on its own carries no approver.
    expect(view.now.items.find((i) => i.stepId === "attach")?.approvers).toEqual([]);
  });

  it("is live already: one reading, nothing moves", () => {
    const view = autonomyView({ now: sopView(input({ stage: "live" })), live: null, version });
    expect(view.live).toBeNull();
    expect(view.moves).toEqual([]);
  });

  it("puts a change the connection refuses under never", () => {
    const off = sopView(
      input({ matrix: { read: "auto", create: "off", update: "auto", delete: "off" } }),
    );
    const view = autonomyView({ now: off, live: null, version });
    expect(groups(view, "now").create).toBe("off");
    expect(view.now.counts.off).toBe(1);
    expect(view.never).toContain("Deletes anything in your tools");
    expect(view.never).toContain("Creates anything in QuickBooks Online: off on its connection");
  });

  it("carries no instructions", () => {
    const view = autonomyView({ now: sopView(input()), live: null, version });
    expect(JSON.stringify(view)).not.toContain("SECRET INSTRUCTIONS");
  });
});
