// docs/plan.md §1.253: the Autonomy tab, read as the API sends it (made by code from the SOP).
import type { AutonomyItem, AutonomyView } from "@countersign/core";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AutonomyBody, autonomySummary } from "./AutonomyTab";

const item = (over: Partial<AutonomyItem> & Pick<AutonomyItem, "stepId" | "number" | "name">) =>
  ({
    purpose: "",
    kindWords: "Works it out",
    method: "rules",
    model: null,
    group: "own",
    doneBy: null,
    approvers: [],
    byWhen: null,
    ifNoAnswer: null,
    ifRejected: null,
    systems: [],
    told: [],
    ...over,
  }) satisfies AutonomyItem;

const DANA = { key: "u1", kind: "person" as const, name: "Dana Ortiz" };

const read = item({
  stepId: "read",
  number: "1",
  name: "Read the invoice",
  method: "ai",
  model: "Claude Sonnet 5.5",
});
const bill = item({
  stepId: "bill",
  number: "2",
  name: "Create the bill",
  group: "waits",
  method: "rules",
  approvers: [{ party: DANA, condition: null }],
  ifRejected: "the change isn't made and the run stops",
  systems: [{ name: "QuickBooks Online", verb: "Create", level: "ask" }],
});
const attachNow = item({
  stepId: "attach",
  number: "3",
  name: "Attach the invoice",
  group: "waits",
  approvers: [{ party: DANA, condition: null }],
  systems: [{ name: "QuickBooks Online", verb: "Update", level: "ask" }],
});
const attachLive = { ...attachNow, group: "own" as const, approvers: [] };

const VIEW: AutonomyView = {
  agent: { id: "a1", name: "Invoices" },
  version: { id: "v1", number: 7 },
  stage: { id: "trial", words: "Trial: every change is signed" },
  now: { items: [read, bill, attachNow], counts: { waits: 2, own: 1, off: 0 } },
  live: { items: [read, bill, attachLive], counts: { waits: 1, own: 2, off: 0 } },
  moves: [{ stepId: "attach", from: "waits", to: "own" }],
  never: ["Deletes anything in your tools", "Moves money"],
};

function show(view: AutonomyView = VIEW) {
  return render(
    <MemoryRouter>
      <AutonomyBody view={view} stepLink={(id) => `/base/workflows/main#step-${id}`} />
    </MemoryRouter>,
  );
}

describe("the Autonomy tab (§1.253)", () => {
  it("lists what waits for a person, what it does on its own and what it never does", () => {
    show();
    expect(screen.getByTestId("autonomy-summary")).toHaveTextContent(
      "3 steps. 2 wait for a person, 1 runs on its own. 2 things it never does.",
    );
    const waits = screen.getByTestId("autonomy-waits");
    expect(within(waits).getByTestId("autonomy-step-bill")).toHaveTextContent("Dana Ortiz");
    expect(within(waits).getByTestId("autonomy-step-bill")).toHaveTextContent("Signs");
    expect(within(waits).getByTestId("autonomy-step-attach")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("autonomy-own")).getByTestId("autonomy-step-read"),
    ).toHaveTextContent("AI · Claude Sonnet 5.5");
    expect(screen.getByTestId("autonomy-never")).toHaveTextContent("Moves money");
    expect(screen.getByTestId("autonomy-banner")).toHaveTextContent(
      "1 step will stop asking once it's live.",
    );
    expect(screen.getByTestId("autonomy-open-bill")).toHaveAttribute(
      "href",
      "/base/workflows/main#step-bill",
    );
    expect(screen.queryByTestId("autonomy-off")).toBeNull();
  });

  it("shows it once live, with the step that stops asking marked", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByTestId("autonomy-live"));
    expect(screen.getByTestId("autonomy-live")).toHaveAttribute("aria-pressed", "true");
    const own = screen.getByTestId("autonomy-own");
    expect(within(own).getByTestId("autonomy-step-attach")).toHaveTextContent(
      "No longer asks once live",
    );
    expect(screen.getByTestId("autonomy-summary")).toHaveTextContent("1 waits for a person, 2 run");
  });

  it("has one reading when the agent is live", () => {
    show({ ...VIEW, stage: { id: "live", words: "Live" }, live: null, moves: [] });
    expect(screen.queryByTestId("autonomy-live")).toBeNull();
    expect(screen.queryByTestId("autonomy-banner")).toBeNull();
  });

  it("says its counts in words", () => {
    expect(autonomySummary(VIEW.now, 3)).toBe(
      "3 steps. 2 wait for a person, 1 runs on its own. 3 things it never does.",
    );
  });
});
