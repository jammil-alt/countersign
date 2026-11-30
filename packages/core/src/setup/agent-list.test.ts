import { describe, expect, it } from "vitest";
import { checkRouteContract } from "../api/contract";
import { setupRoutes } from "../api/setup";
import {
  type AgentSetupFacts,
  buildAgentSetupItems,
  buildAgentSetupList,
  placeLabel,
  setupListSummary,
  stepPlaces,
  withoutIds,
} from "./agent-list";

const ID = "01a2185c-4d1e-4c8e-9f2a-6b7c8d9e0f11";

function facts(over: Partial<AgentSetupFacts> = {}): AgentSetupFacts {
  return {
    clientName: "Hartley Millwork",
    agentName: "Receipt coding",
    firstWorkflow: "main",
    copy: {
      template: "Receipt coding",
      templateVersion: 23,
      at: "2026-11-30T10:00:00Z",
      byName: null,
    },
    area: { area: "purchasing", how: "declared", name: "Purchasing" },
    tools: [],
    packsOff: [],
    current: null,
    checks: { steps: 9, problems: [] },
    test: { version: 1, passed: null, going: null, failed: null, earlier: false },
    seats: [],
    senders: [],
    inbound: [],
    setup: null,
    scope: { version: 1, signed: null },
    ...over,
  };
}

describe("stepPlaces and withoutIds", () => {
  const bundle = {
    workflows: [
      {
        slug: "main",
        name: "Receipts",
        workflow: {
          schemaVersion: 5,
          triggers: [{ id: "t1" }],
          outputs: [{ id: "o1", name: "Done" }],
          steps: [
            { id: "a", kind: "do", name: "Read the receipt" },
            {
              id: ID,
              kind: "fork",
              name: "Which kind",
              paths: [{ id: "p1", name: "Meals", steps: [{ id: "c", kind: "do", name: "" }] }],
              otherwise: { id: "o", steps: [] },
            },
            { id: "d", kind: "do", name: "Reply to the employee" },
          ],
        },
      },
    ],
  } as never;

  it("numbers steps in reading order and names paths, triggers and outputs", () => {
    const places = stepPlaces(bundle);
    expect(placeLabel(places.get("d") as never, false)).toBe("Reply to the employee (step 4)");
    expect(placeLabel(places.get("c") as never, false)).toBe("A step with no name (step 3)");
    expect(placeLabel(places.get("p1") as never, false)).toBe("Meals (a path)");
    expect(placeLabel(places.get("t1") as never, true)).toBe("What starts it (Receipts)");
    expect(placeLabel(places.get(ID) as never, true)).toBe("Which kind (step 2 in Receipts)");
  });

  it("says ids and skill references by name, never as they are", () => {
    const names = new Map([
      [ID, "Which kind"],
      [`custom:step-a1-${ID}`, "Which kind"],
    ]);
    expect(withoutIds(`Step ${ID}: no qbo connection is bound`, names)).toBe(
      'Step "Which kind": no qbo connection is bound',
    );
    expect(withoutIds(`skill custom:step-a1-${ID}@2 not found`, names)).toBe(
      'skill "Which kind"@2 not found',
    );
    expect(withoutIds("skill custom:step-zz@2 not found", new Map())).toBe(
      "skill one of its skills not found",
    );
    expect(withoutIds("Step 9f0e1d2c-3b4a-4c5d-8e7f-001122334455: x", new Map())).toBe("x");
  });
});

describe("the agent's setup list", () => {
  it("puts ours first, then the client's, each with what it holds", () => {
    const items = buildAgentSetupItems(
      facts({
        tools: [
          {
            connector: "qbo",
            name: "QuickBooks",
            linked: { account: "Hartley Millwork LLC", usable: true, status: "connected" },
            connected: 1,
            any: 1,
            gaps: [],
            checklist: null,
            account: { name: "Hartley Millwork LLC", confirmed: null },
            askedOf: null,
          },
          {
            connector: "twilio",
            name: "Text messages",
            linked: null,
            connected: 0,
            any: 0,
            gaps: [],
            checklist: { id: "form-texts", label: "Connect your texts" },
            askedOf: { name: "Dana Reyes", at: "2026-11-30T09:00:00Z" },
            account: null,
          },
        ],
        current: {
          template: "Receipt coding",
          linked: true,
          behind: 1,
          templateVersion: 24,
          releaseNote: "A check for duplicate receipts.",
        },
        checks: {
          steps: 9,
          problems: [
            {
              where: "Reply to the employee (step 8)",
              words: "pick the email account it sends from",
              workflow: "main",
              code: "connection_missing",
            },
          ],
        },
        seats: [{ role: "approver", label: "Who approves", required: true, who: [] }],
        senders: [
          {
            id: "main.t1",
            workflow: "main",
            workflowName: "Receipts",
            who: ["employees"],
            matches: 0,
          },
        ],
        inbound: [{ channel: "email", address: null, ready: "at_start" }],
      }),
    );
    expect(items.map((i) => [i.id, i.side, i.holds, i.state.is])).toEqual([
      ["copy", "auto", null, "done"],
      ["area", "ours", null, "done"],
      ["link", "ours", "trial", "waiting"],
      ["current", "ours", "publish", "todo"],
      ["checks", "ours", "publish", "todo"],
      ["test", "ours", "trial", "todo"],
      ["connect-qbo", "client", null, "done"],
      ["account-qbo", "client", "trial", "waiting"],
      ["form-texts", "client", "trial", "waiting"],
      ["seat-approver", "client", "trial", "waiting"],
      ["senders-main.t1", "client", "trial", "waiting"],
      ["inbound-email", "auto", null, "done"],
      ["scope", "client", "trial", "waiting"],
    ]);
    const link = items.find((i) => i.id === "link");
    // A tool the client hasn't connected points at their item.
    expect(link?.lines[1]).toMatchObject({
      label: "Text messages",
      done: false,
      fix: { kind: "item", item: "form-texts" },
    });
    // The person asked, and since when.
    expect(items.find((i) => i.id === "form-texts")?.state).toMatchObject({
      waitingOn: "Dana Reyes",
      since: "2026-11-30T09:00:00Z",
    });
    // A check about a connection points at the tools; others open the workflow.
    expect(items.find((i) => i.id === "checks")?.lines[0]).toMatchObject({
      label: "Reply to the employee (step 8)",
      fix: { kind: "item", item: "link" },
    });
    expect(items.find((i) => i.id === "current")?.words.what).toBe("Receipt coding v24 is out");

    const summary = setupListSummary(items, "Hartley Millwork");
    expect(summary.doneWords).toBe("4 of 13 done.");
    expect(summary.holdWords).toBe(
      "The trial waits on 4 of ours and 5 of Hartley Millwork's. 2 hold publishing.",
    );
  });

  it("never lets the area fall to General unseen, and says a step's problems by name", () => {
    const items = buildAgentSetupItems(
      facts({ area: { area: "general", how: "default", name: "General" } }),
    );
    expect(items.find((i) => i.id === "area")).toMatchObject({
      holds: "trial",
      state: { is: "todo" },
      fix: { kind: "link", to: "area" },
    });
  });

  it("takes the setup checklist's questions, and records them in place", () => {
    const row = {
      id: "decision-floor",
      label: "How sure must a check be?",
      kind: "answer" as const,
      hint: "",
      guards: "setup" as const,
      done: false,
      byConnection: false,
      setsValue: true,
      suggested: "0.8",
      options: null,
      min: "0",
      max: "1",
      connector: null,
      value: null,
      files: 0,
      byName: null,
      side: null,
      at: null,
    };
    const items = buildAgentSetupItems(
      facts({
        setup: {
          items: [
            row,
            { ...row, id: "connect-testkit", kind: "connect", connector: "testkit" },
            {
              ...row,
              id: "go-date",
              guards: "live",
              done: true,
              byName: "Sam",
              side: "operator",
              at: "2026-11-29T00:00:00Z",
            },
          ],
          holds: { trial: "", live: "" },
          done: 1,
          total: 3,
        },
      }),
    );
    const q = items.filter((i) => i.kind === "question");
    expect(q.map((i) => [i.id, i.holds, i.state.is, i.state.how])).toEqual([
      ["decision-floor", "trial", "waiting", null],
      ["go-date", null, "done", "call"],
    ]);
    expect(q[0]?.fix).toEqual({ kind: "action", action: "record", label: "Answer on a call" });
    expect(q[0]?.setup?.id).toBe("decision-floor");
  });

  it("reads a passing test of this version, and says so when it changed since", () => {
    const passed = buildAgentSetupItems(
      facts({
        test: {
          version: 3,
          passed: { runId: "r", at: "2026-11-30T00:00:00Z" },
          going: null,
          failed: null,
          earlier: false,
        },
      }),
    ).find((i) => i.id === "test");
    expect(passed).toMatchObject({
      holds: null,
      state: { is: "done" },
      fix: null,
      test: { is: "tested", version: 3, runId: "r" },
      lines: [{ label: "Passed", done: true, fix: { kind: "run", runId: "r" } }],
    });
    const changed = buildAgentSetupItems(
      facts({ test: { version: 4, passed: null, going: null, failed: null, earlier: true } }),
    ).find((i) => i.id === "test");
    expect(changed?.words.why).toContain("Changed since its test");
    expect(changed?.test).toMatchObject({ is: "changed", version: 4, runId: null });
    expect(changed?.holds).toBe("trial");
    // AS4: tested in place, on the list.
    expect(changed?.fix).toEqual({
      kind: "action",
      action: "test",
      label: "Test this version",
    });
    const going = buildAgentSetupItems(
      facts({
        test: { version: 4, passed: null, going: { runId: "g" }, failed: null, earlier: false },
      }),
    ).find((i) => i.id === "test");
    expect(going).toMatchObject({
      holds: "trial",
      fix: null,
      state: { is: "waiting" },
      test: { is: "going", runId: "g" },
    });
    const failed = buildAgentSetupItems(
      facts({
        test: { version: 4, passed: null, going: null, failed: { runId: "f" }, earlier: true },
      }),
    ).find((i) => i.id === "test");
    expect(failed?.test?.is).toBe("failed");
    expect(failed?.fix).toMatchObject({ kind: "action", action: "test" });
  });

  it("is a whole list with its header", () => {
    const list = buildAgentSetupList(facts(), {
      agentId: "a",
      stage: "bench",
      version: { id: "v", number: 1, status: "draft" },
    });
    expect(list.summary.total).toBe(list.items.length);
    expect(list.clientName).toBe("Hartley Millwork");
  });
});

describe("the list's route", () => {
  it("is the operator's alone: no portal role reaches it", () => {
    expect(setupRoutes.opsAgentSetupList.roles).toEqual(["operator"]);
    expect(checkRouteContract({ list: setupRoutes.opsAgentSetupList })).toEqual([]);
  });
});
