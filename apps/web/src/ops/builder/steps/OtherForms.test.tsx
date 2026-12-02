import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { StepFormEnv } from "./form-kit";
import { newStep } from "./model";
import { ForEachForm, ForkForm, HandoffForm, LoopForm, RepeatForm, WaitForm } from "./OtherForms";
import { indexCatalog, inputOptions, NO_USES_CONTEXT } from "./options";
import type { Step, Workflow } from "./types";

let n = 0;
const id = () => `f${++n}`;

const read = {
  ...(newStep("do", id) as Extract<Step, { kind: "do" }>),
  name: "Read the invoice",
  doneBy: "ai" as const,
  output: [{ name: "lines", type: "list" as const, required: true, of: [] }],
};

function env(extra: Partial<StepFormEnv> = {}): StepFormEnv {
  const workflow = {
    schemaVersion: 5,
    triggers: [],
    outputs: [],
    steps: [],
  } as unknown as Workflow;
  return {
    workflow,
    uses: {
      ...NO_USES_CONTEXT,
      actions: indexCatalog([
        {
          type: "connector",
          id: "qbo",
          name: "QuickBooks",
          actions: [
            {
              id: "qbo.vendor.query",
              label: "Find vendors",
              description: "",
              kind: "get",
              input: [],
              output: [],
            },
            {
              id: "qbo.bill.create",
              label: "Create bill",
              description: "",
              kind: "change",
              input: [],
              output: [],
            },
          ],
        },
      ]),
    },
    trigger: [],
    people: { members: [], people: [] },
    suggest: vi.fn(),
    models: [],
    ...extra,
  };
}

describe("the other forms", () => {
  it("a Loop offers read actions only, and says goal and limit", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const loop = newStep("loop", id) as Extract<Step, { kind: "loop" }>;
    render(
      <MemoryRouter>
        <LoopForm step={loop} env={env()} issues={[]} onChange={onChange} />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Find vendors")).toBeTruthy();
    expect(screen.queryByLabelText("Create bill")).toBeNull();
    await user.click(screen.getByLabelText("Find vendors"));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ reads: ["qbo.vendor.query"] }));
    expect(screen.getByText(/A Loop only reads/)).toBeTruthy();
  });

  it("a Fork adds a path with its own id and lets rules or the AI decide", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const fork = newStep("fork", id) as Extract<Step, { kind: "fork" }>;
    render(<ForkForm step={fork} env={env()} issues={[]} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "Add a path" }));
    const next = onChange.mock.calls[0]?.[0] as typeof fork;
    expect(next.paths).toHaveLength(2);
    expect(next.paths[1]?.id).toBeTruthy();
    expect(next.paths[1]?.id).not.toBe(next.paths[0]?.id);
    await user.selectOptions(screen.getByLabelText("Decided by"), "agent");
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ decide: "agent" }));
  });

  it("For each offers the lists the steps before it hand on", () => {
    const each = newStep("for_each", id) as Extract<Step, { kind: "for_each" }>;
    const workflow = {
      schemaVersion: 5,
      triggers: [],
      outputs: [],
      steps: [read, each],
    } as unknown as Workflow;
    render(<ForEachForm step={each} env={env({ workflow })} issues={[]} onChange={vi.fn()} />);
    expect(screen.getByRole("option", { name: "Read the invoice › lines" })).toBeTruthy();
  });

  it("Repeat switches between rules and a goal; Wait and Hand off say what they need", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const repeat = newStep("repeat", id) as Extract<Step, { kind: "repeat" }>;
    render(<RepeatForm step={repeat} env={env()} issues={[]} onChange={onChange} />);
    await user.selectOptions(screen.getByLabelText("Until"), "rules");
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ until: { rules: { match: "all", rules: [] } } }),
    );
    render(
      <WaitForm
        step={newStep("wait", id) as Extract<Step, { kind: "wait" }>}
        env={env()}
        issues={[]}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByTestId("form-wait")).toBeTruthy();
    render(
      <HandoffForm
        step={newStep("handoff", id) as Extract<Step, { kind: "handoff" }>}
        env={env({ agents: [{ slug: "ap", name: "AP clerk" }] })}
        issues={[
          { at: "x", code: "handoff_target_missing", message: "Pick who this hands off to." },
        ]}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/Pick who this hands off to/)).toBeTruthy();
    expect(screen.getByRole("option", { name: "AP clerk" })).toBeTruthy();
  });

  // Hand off and wait (owner, 2026-12-01).
  it("a Hand off picks the other agent's step and can wait for its reply", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const hand = {
      ...(newStep("handoff", id) as Extract<Step, { kind: "handoff" }>),
      to: { agent: "vendor-manager", step: "" },
    };
    const agents = [
      {
        slug: "vendor-manager",
        name: "Vendor manager",
        steps: [{ id: "s_match", name: "Match the vendor" }],
        outputs: [{ name: "vendorId", type: "text" as const, required: true }],
      },
    ];
    render(<HandoffForm step={hand} env={env({ agents })} issues={[]} onChange={onChange} />);
    await user.selectOptions(screen.getByLabelText("At step"), "s_match");
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ to: { agent: "vendor-manager", step: "s_match" } }),
    );
    await user.click(screen.getByTestId("handoff-wait"));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ wait: { after: "7 days", ifNoAnswer: "stop" } }),
    );
  });

  it("a waiting Hand off hands on how the run ended and the other workflow's output fields", () => {
    const hand = {
      ...(newStep("handoff", id) as Extract<Step, { kind: "handoff" }>),
      name: "Set up the vendor",
      to: { agent: "vendor-manager", step: "s_match" },
      wait: { after: "7 days", ifNoAnswer: "stop" as const },
    };
    const next = newStep("wait", id);
    const workflow = { schemaVersion: 5, triggers: [], outputs: [], steps: [hand, next] };
    const uses = {
      ...NO_USES_CONTEXT,
      agents: [
        {
          slug: "vendor-manager",
          outputs: [{ name: "vendorId", type: "text" as const, required: true }],
        },
      ],
    };
    const labels = inputOptions(workflow as unknown as Workflow, next.id, uses).map((o) => o.ref);
    expect(labels).toEqual([
      `{{steps.${hand.id}.output.status}}`,
      `{{steps.${hand.id}.output.runId}}`,
      `{{steps.${hand.id}.output.vendorId}}`,
    ]);
    // Without waiting it hands on nothing to wire to.
    const { wait: _, ...plain } = hand;
    const none = { ...workflow, steps: [plain, next] } as unknown as Workflow;
    expect(inputOptions(none, next.id, uses)).toEqual([]);
  });

  it("a waiting Hand off to @self hands on its own other workflow's output fields", () => {
    const hand = {
      ...(newStep("handoff", id) as Extract<Step, { kind: "handoff" }>),
      name: "Book it",
      to: { agent: "@self", workflow: "main", step: "s_book" },
      wait: { after: "1 day", ifNoAnswer: "stop" as const },
    };
    const next = newStep("wait", id);
    const workflow = { schemaVersion: 5, triggers: [], outputs: [], steps: [hand, next] };
    const uses = {
      ...NO_USES_CONTEXT,
      // Another agent of the same slug as the workflow is never taken for it.
      agents: [
        { slug: "main", outputs: [{ name: "wrong", type: "text" as const, required: true }] },
      ],
      workflows: [
        { slug: "intake", outputs: [] },
        { slug: "main", outputs: [{ name: "billId", type: "text" as const, required: true }] },
      ],
    };
    const labels = inputOptions(workflow as unknown as Workflow, next.id, uses).map((o) => o.ref);
    expect(labels).toEqual([
      `{{steps.${hand.id}.output.status}}`,
      `{{steps.${hand.id}.output.runId}}`,
      `{{steps.${hand.id}.output.billId}}`,
    ]);
  });
});
