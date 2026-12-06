// docs/sop-plan.md S1: the agent's SOP tab in the portal (in the Manual tab's place). It reads the
// portal's view made by code: document control with the revision, its date and what changed; the
// procedure as a list with how each step works (rules, AI with its model, a person) and why it is
// there; people and agents told apart by icon; nothing that waits on anyone. Find and the filters
// narrow it; "This is wrong" sends a request about a step; the old manual address opens the SOP.

import type { SopView } from "@countersign/core";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders, AppRoutes } from "../App";
import { CLIENT_SESSION, fakeApi, Reply } from "../test/fixtures";

const SVC = "00000000-0000-4000-8000-00000000b501";
const ADA = { key: "ada", kind: "person" as const, name: "Ada Ruiz" };
const BEN = { key: "ben", kind: "person" as const, name: "Ben Ortiz" };
const CARA = { key: "cara", kind: "person" as const, name: "Cara Lin" };
const PIA = { key: "owner:purchasing", kind: "agent" as const, name: "Pia" };
const ME = { key: "agent:bills-in", kind: "agent" as const, name: "Bills in" };

const step = (
  s: Partial<SopView["procedure"][number] & { line: "step" }> & {
    id: string;
    number: string;
    name: string;
  },
) => ({
  line: "step" as const,
  depth: 0,
  workflow: null,
  kindWords: "Works it out",
  method: "rules" as const,
  model: null,
  purpose: "",
  purposeWritten: true,
  who: null,
  approval: null,
  told: [],
  systems: [],
  data: [],
  controls: [],
  onError: null,
  byWhen: null,
  ...s,
});

const REV = {
  number: "7.2",
  at: "2026-11-18T10:00:00.000Z",
  changes: [
    {
      section: "procedure" as const,
      ref: "6",
      words: "Step 6 is approved by Ada Ruiz over $5,000, Ben Ortiz up to $5,000",
      was: "Ada Ruiz over $10,000, Ben Ortiz up to $10,000",
    },
  ],
  by: "Ada Ruiz",
  where: "Approval rules",
};

const VIEW: SopView = {
  agent: { id: SVC, name: "Bills in", key: ME.key },
  format: 1,
  code: "SOP-PUR-03",
  client: "Harbor Millwork",
  area: { id: "purchasing", words: "Purchasing" },
  stage: { id: "live", words: "Live" },
  paused: false,
  asOf: "2026-11-21T09:14:00.000Z",
  revision: REV,
  previous: { number: "7.1", at: "2026-11-15T10:00:00.000Z" },
  accountable: [ADA],
  owner: { party: PIA, model: "Claude Opus 5.5" },
  lead: { key: "lead", kind: "person", name: "Sam Patel" },
  purpose: "Enter every vendor bill into QuickBooks.",
  scope: {
    covers: ["A document arrives"],
    notCovered: ["Bills in another currency. A person handles it."],
    never: ["Moves money"],
  },
  roles: [
    {
      role: "Does the work",
      party: ME,
      words: "Does every step unless a step names a person or another agent.",
    },
  ],
  matrix: {
    parties: [PIA, ADA, BEN, CARA],
    rows: [
      {
        step: "1",
        name: "Read the bill",
        cells: ["checks", "", "", ""],
        notes: [null, null, null, null],
      },
      {
        step: "2 A1",
        name: "Review the price alert",
        cells: ["", "", "", "does"],
        notes: [null, null, null, null],
      },
      {
        step: "3",
        name: "Create the bill",
        cells: ["checks", "approves", "approves", ""],
        notes: [null, "Over $5,000", "Up to $5,000", null],
      },
    ],
  },
  start: {
    triggers: ["A document arrives"],
    hours: "Monday to Friday, 08:00 to 18:00 (America/Chicago)",
    runByHand: null,
  },
  summary: { steps: 4, rules: 2, ai: 1, rulesThenAi: 0, person: 1, writesByRules: true },
  procedure: [
    step({
      id: "read",
      number: "1",
      name: "Read the bill",
      method: "ai",
      model: "Claude Sonnet 5.5",
      purpose: "Turns the PDF into lines and totals.",
    }),
    step({
      id: "look",
      number: "2",
      name: "Does a person need to look first?",
      purpose: "Sends a flagged bill to a person first.",
    }),
    {
      line: "path",
      depth: 1,
      label: "if",
      letter: "A",
      words: "a price alert or a new vendor",
      empty: false,
    },
    step({
      id: "review",
      number: "2 A1",
      depth: 1,
      name: "Review the price alert",
      method: "person",
      who: CARA,
      purpose: "Cara decides whether it goes ahead.",
      byWhen: "1 business day; if nobody answers, Sam Patel is asked",
    }),
    { line: "path", depth: 1, label: "otherwise", letter: "B", words: "", empty: true },
    step({
      id: "create",
      number: "3",
      name: "Create the bill in QuickBooks",
      purpose: "Writes the bill exactly as approved.",
      purposeWritten: false,
      approval: {
        level: "ask",
        approvers: [
          { party: ADA, condition: "over $5,000" },
          { party: BEN, condition: "up to $5,000" },
        ],
        byWhen: "2 business days",
        ifNoAnswer: "the run stops",
        ifRejected: "the change isn't made and the run stops",
      },
      systems: [{ id: "S1", name: "QuickBooks Online", verb: "Create", level: "ask" }],
      data: [{ id: "D1", words: "Creates bills" }],
      controls: ["C1", "C2"],
    }),
  ],
  // docs/sop-plan.md §6a: the shape the Workflow tab draws.
  outline: [
    {
      id: "read",
      number: "1",
      workflow: null,
      kind: "skill",
      container: "root",
      depth: 0,
      paths: null,
    },
    {
      id: "look",
      number: "2",
      workflow: null,
      kind: "if",
      container: "root",
      depth: 0,
      paths: [
        {
          id: "pa",
          letter: "A",
          name: "Flagged",
          words: "a price alert or a new vendor",
          otherwise: false,
        },
        { id: "po", letter: "B", name: "", words: "", otherwise: true },
      ],
    },
    {
      id: "review",
      number: "2 A1",
      workflow: null,
      kind: "person",
      container: "path:pa",
      depth: 1,
      paths: null,
    },
    {
      id: "create",
      number: "3",
      workflow: null,
      kind: "write",
      container: "root",
      depth: 0,
      paths: null,
    },
  ],
  controls: [
    {
      id: "C1",
      key: "approval:create",
      name: 'A person approves before "Create the bill in QuickBooks" changes QuickBooks Online',
      kind: "prevents",
      how: "person",
      model: null,
      steps: ["3"],
      allSteps: false,
      owner: BEN,
      evidence: "The approval in each run's audit trail",
    },
    {
      id: "C2",
      key: "owner",
      name: "Pia reviews failed steps and steps that lead to a change",
      kind: "catches",
      how: "ai",
      model: "Claude Opus 5.5",
      steps: ["1", "3"],
      allSteps: false,
      owner: PIA,
      evidence: "Pia's decisions in each run",
    },
  ],
  systems: [
    {
      id: "S1",
      key: "qbo",
      name: "QuickBooks Online",
      account: "Harbor Millwork LLC",
      connected: true,
      connectedBy: "Ada Ruiz",
      read: "auto",
      create: "ask",
      update: "auto",
      delete: "off",
      steps: ["3"],
    },
  ],
  data: [
    {
      id: "D1",
      key: "bill",
      record: "Bill",
      livesIn: "Your QuickBooks Online",
      agentDoes: "Changes",
      steps: ["3"],
      readByAi: null,
      kept: "In QuickBooks Online",
    },
  ],
  learned: null,
  exceptions: [{ id: "fails", words: "A step fails: the run stops and your team is told." }],
  decisions: [
    {
      id: "freight",
      what: "Freight stays out of the catalog",
      value: null,
      kind: "assumption",
      step: "1",
      setBy: "Us",
    },
  ],
  setup: [],
  settings: [],
  measures: [{ label: "Bills entered, this month", value: "142" }],
  references: {
    follows: ["How Mezonas agents work"],
    handsOverTo: [],
    takesOverFrom: [],
    knowledge: [],
  },
  history: [
    REV,
    {
      number: "7.1",
      at: "2026-11-15T10:00:00.000Z",
      changes: [{ section: "decisions", ref: null, words: "Price tolerance: 3%", was: "2%" }],
      by: "Ada Ruiz",
      where: "This agent's settings",
    },
  ],
};

const DETAIL = {
  service: {
    id: SVC,
    name: "Bills in",
    description: "Bills into QuickBooks",
    status: "active",
    stage: "live",
    templateSlug: null,
    kpis: [],
  },
  thisMonth: {
    from: "2026-11-01",
    to: "2026-11-04",
    runs: { total: 0, succeeded: 0, failed: 0, cancelled: 0, waiting: 0, going: 0 },
    documentsRead: 0,
    actions: 0,
  },
  recentRuns: [],
  packs: [],
};

function portal(path = `/agents/${SVC}/sop`, view: SopView = VIEW, language = "en") {
  const api = fakeApi({
    "GET /api/session": () => ({
      ...CLIENT_SESSION,
      language: { effective: language, user: language === "en" ? null : language, client: null },
    }),
    "GET /api/overview": () => new Reply(404, {}),
    "GET /api/feedback/status": () => ({ enabled: false }),
    [`GET /api/services/${SVC}`]: () => DETAIL,
    [`GET /api/services/${SVC}/sop`]: () => view,
  });
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders client={api.client}>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
  return api;
}

describe("the portal's SOP tab", () => {
  it("replaces the Manual tab, and the manual's old address opens it", async () => {
    const api = portal(`/agents/${SVC}/manual`);
    await screen.findByTestId("sop");
    expect(api.calls).toContain(`GET /api/services/${SVC}/sop`);
    expect(screen.getByRole("link", { name: "SOP" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Manual" })).toBeNull();
  });

  it("heads with its revision, its date and what changed, with nothing waiting on anyone", async () => {
    portal();
    const control = await screen.findByTestId("sop-control");
    expect(within(control).getByTestId("sop-code")).toHaveTextContent("SOP-PUR-03");
    expect(within(control).getByTestId("sop-revision")).toHaveTextContent("7.2");
    expect(within(control).getByTestId("sop-revision-date")).not.toHaveTextContent("–");
    expect(within(control).getByTestId("sop-last-change")).toHaveTextContent(
      "What changed in revision 7.2",
    );
    expect(within(control).getByTestId("sop-last-change")).toHaveTextContent(
      "was Ada Ruiz over $10,000, Ben Ortiz up to $10,000",
    );
    expect(screen.getByTestId("sop")).not.toHaveTextContent(/Waiting on you|Never discussed/);
    expect(screen.getByTestId("sop-history")).toHaveTextContent("Price tolerance: 3%; was 2%");
  });

  it("lists the steps with how each works, its model, its purpose, and who only when not the agent", async () => {
    portal();
    const steps = await screen.findAllByTestId("sop-step");
    expect(steps).toHaveLength(4);
    expect(within(steps[0] as HTMLElement).getByTestId("sop-method")).toHaveTextContent(
      "AIClaude Sonnet 5.5",
    );
    expect(within(steps[0] as HTMLElement).getByTestId("sop-purpose")).toHaveTextContent(
      "Turns the PDF into lines and totals.",
    );
    // The agent's own name is said once, not on its steps.
    expect(within(steps[0] as HTMLElement).queryByText("Bills in")).toBeNull();
    expect(within(steps[2] as HTMLElement).getByTestId("sop-party")).toHaveTextContent("Cara Lin");
    expect(steps[3]).toHaveTextContent("Approves Ada Ruiz over $5,000 Ben Ortiz up to $5,000");
    expect(steps[3]).toHaveTextContent("Create: Ask me first");
    expect(screen.getByTestId("sop-summary")).toHaveTextContent(
      "Bills in does every step unless one names a person or another agent. 4 steps: 2 by rules, 1 by AI, 0 by rules then AI, 1 by a person. Every change to your tools is made by rules.",
    );
    // Who else takes part leaves the agent itself out.
    expect(within(screen.getByTestId("sop-matrix")).queryByText("Bills in")).toBeNull();
  });

  it("filters the procedure by a person, and Find narrows every section", async () => {
    portal();
    await screen.findByTestId("sop");
    const u = userEvent.setup();
    const cara = within(screen.getAllByTestId("sop-step")[2] as HTMLElement).getByTestId(
      "sop-party",
    );
    await u.click(cara);
    expect(screen.getAllByTestId("sop-step")).toHaveLength(1);
    expect(screen.getByTestId("sop-filter-note")).toHaveTextContent(
      "Showing the steps Cara Lin takes part in.",
    );
    await u.click(screen.getByTestId("sop-clear"));
    expect(screen.getAllByTestId("sop-step")).toHaveLength(4);
    await u.type(screen.getByTestId("sop-find"), "quickbooks");
    expect(screen.getAllByTestId("sop-step")).toHaveLength(1);
    expect(screen.getByTestId("sop-filter-note")).toHaveTextContent(/places match “quickbooks”/);
  });

  it("sends 'This is wrong because…' about a step, linked to it", async () => {
    const api = portal();
    let sent: unknown = null;
    api.on(`POST /api/services/${SVC}/manual/feedback`, ({ init }) => {
      sent = JSON.parse(String(init.body));
      return { request: { id: "00000000-0000-4000-8000-0000000d0002", number: 9 } };
    });
    const steps = await screen.findAllByTestId("sop-step");
    const create = steps[3] as HTMLElement;
    const u = userEvent.setup();
    await u.click(within(create).getByTestId("sop-wrong"));
    await u.type(within(create).getByTestId("manual-wrong-input"), "Ben approves up to $2,000.");
    await u.click(within(create).getByTestId("manual-wrong-send"));
    expect(await within(create).findByTestId("manual-wrong-sent")).toHaveTextContent("request #9");
    expect(sent).toEqual({
      section: "how",
      lineId: "create",
      line: "3. Create the bill in QuickBooks",
      because: "Ben approves up to $2,000.",
    });
  });

  it("prints from its own button", async () => {
    portal();
    await screen.findByTestId("sop");
    const printed: string[] = [];
    const original = window.print;
    window.print = () => printed.push("print");
    await userEvent.setup().click(screen.getByTestId("sop-print"));
    window.print = original;
    expect(printed).toEqual(["print"]);
  });
});

describe("the portal's Workflow tab (docs/sop-plan.md §6a)", () => {
  it("draws the process from the SOP, between Runs and SOP, with nothing to edit", async () => {
    const api = portal(`/agents/${SVC}/flow`);
    await screen.findByTestId("workflow-chart");
    // It reads the SOP's own route, never the bundle: no other agent route is called.
    expect(api.calls).toContain(`GET /api/services/${SVC}/sop`);
    expect(api.calls.filter((c) => c.includes("/workflow") || c.includes("/bundle"))).toEqual([]);
    const tabs = screen
      .getAllByRole("link")
      .filter((l) => l.getAttribute("href")?.startsWith(`/agents/${SVC}`))
      .map((l) => l.textContent);
    expect(tabs.indexOf("Workflow")).toBe(tabs.indexOf("Runs") + 1);
    expect(tabs.indexOf("SOP")).toBe(tabs.indexOf("Workflow") + 1);
    expect(screen.getByTestId("workflow-view-only")).toHaveTextContent("View only");
    // Every step of the outline is a box, numbered as the SOP numbers it.
    for (const id of ["read", "review", "create"]) {
      expect(screen.getByTestId(`flow-box-${id}`)).toBeInTheDocument();
    }
    expect(screen.getByTestId("flow-box-review")).toHaveTextContent("2 A1");
    // A path's label is its name, as in the builder.
    expect(screen.getByTestId("flow-path-pa")).toHaveTextContent("Flagged");
    // Who does it, in the client's words: the model in a word, "rules", "person".
    expect(screen.getByTestId("flow-doer-read")).toHaveTextContent("Sonnet");
    expect(screen.getByTestId("flow-doer-create")).toHaveTextContent("rules");
    expect(screen.getByTestId("flow-doer-review")).toHaveTextContent("person");
    expect(screen.getByTestId("flow-box-create")).toHaveTextContent("QuickBooks Online");
    // A box opens its card, so it isn't announced as a disabled draggable.
    expect(screen.getByTestId("flow-box-create")).not.toHaveAttribute("aria-disabled");
    // Read only: no +, no dots to connect, no "add a path".
    expect(screen.queryByTestId(/^flow-insert-/)).toBeNull();
    expect(screen.queryByTestId(/^flow-dot-/)).toBeNull();
    expect(screen.queryByTestId(/^flow-add-path-/)).toBeNull();
  });

  it("opens a step's card from the SOP's line, by keyboard or click, with its links", async () => {
    const user = userEvent.setup();
    portal(`/agents/${SVC}/flow`);
    const box = await screen.findByTestId("flow-box-create");
    box.focus();
    await user.keyboard("{Enter}");
    const card = await screen.findByTestId("workflow-card");
    expect(card).toHaveTextContent("Create the bill in QuickBooks");
    expect(card).toHaveTextContent("Writes the bill exactly as approved.");
    expect(card).toHaveTextContent("Ada Ruiz over $5,000; Ben Ortiz up to $5,000");
    expect(card).toHaveTextContent("2 business days");
    expect(card).toHaveTextContent("Create: Ask me first");
    expect(card).toHaveTextContent("the change isn't made and the run stops");
    expect(card).toHaveTextContent("C1, C2");
    expect(within(card).getByTestId("workflow-card-sop")).toHaveAttribute(
      "href",
      `/agents/${SVC}/sop#sop-step-create`,
    );
    expect(within(card).getByTestId("workflow-card-ask").getAttribute("href")).toContain("ask=");
    // No setting on it is a control.
    expect(within(card).queryByRole("textbox")).toBeNull();
    expect(within(card).queryByRole("combobox")).toBeNull();
    await user.click(within(card).getByTestId("workflow-card-close"));
    expect(screen.queryByTestId("workflow-card")).toBeNull();
    await user.click(screen.getByTestId("flow-box-review"));
    expect(await screen.findByTestId("workflow-card")).toHaveTextContent("Cara Lin");
  });

  it("shows the same steps as a list, and a row opens its card", async () => {
    const user = userEvent.setup();
    portal(`/agents/${SVC}/flow`);
    await screen.findByTestId("workflow-chart");
    await user.click(screen.getByTestId("workflow-shape-list"));
    const list = await screen.findByTestId("workflow-list");
    expect(screen.queryByTestId("workflow-chart")).toBeNull();
    for (const id of ["read", "review", "create"]) {
      expect(within(list).getByTestId(`workflow-list-${id}`)).toBeInTheDocument();
    }
    expect(within(list).getByTestId("workflow-list-create")).toHaveTextContent("Rules");
    expect(within(list).getByTestId("workflow-list-review")).toHaveTextContent("Cara Lin");
    await user.click(within(within(list).getByTestId("workflow-list-create")).getByRole("button"));
    expect(await screen.findByTestId("workflow-card")).toHaveTextContent(
      "Create the bill in QuickBooks",
    );
    await user.click(screen.getByTestId("workflow-shape-chart"));
    expect(await screen.findByTestId("workflow-chart")).toBeInTheDocument();
  });

  it("draws a Collect reports step as itself, with its reports and who sends them", async () => {
    const TOM = { key: "tom", kind: "person" as const, name: "Tom Guerra" };
    const PRIYA = { key: "priya", kind: "person" as const, name: "Priya Shah" };
    const view: SopView = {
      ...VIEW,
      procedure: [
        step({
          id: "reports",
          number: "1",
          name: "Collect the month's reports",
          kindWords: "Waits for 3 reports and checks each",
          purpose: "Waits until every report is in and checked.",
          reports: [
            { name: "Bank statement", owner: TOM },
            { name: "Sales report", owner: PRIYA },
            { name: "Card statement", owner: TOM },
          ],
        }),
        ...VIEW.procedure,
      ],
      outline: [
        {
          id: "reports",
          number: "1",
          workflow: null,
          kind: "collect",
          container: "root",
          depth: 0,
          paths: null,
        },
        ...VIEW.outline,
      ],
    };
    portal(`/agents/${SVC}/flow`, view);
    const box = await screen.findByTestId("flow-box-reports");
    // Its own kind, never "Conversation" or the "Automation" fallback, and drawn without its items.
    expect(box).toHaveAccessibleName("1 Collect the month's reports: Collects reports");
    expect(box).toHaveTextContent("3 reports · Tom Guerra, Priya Shah");
    expect(box).not.toHaveTextContent("Conversation");
    expect(box).not.toHaveTextContent("Automation");
  });

  it("lists a Collect reports step's reports and owners in the SOP", async () => {
    const TOM = { key: "tom", kind: "person" as const, name: "Tom Guerra" };
    const view: SopView = {
      ...VIEW,
      procedure: [
        step({
          id: "reports",
          number: "1",
          name: "Collect the month's reports",
          reports: [{ name: "Bank statement", owner: TOM }],
        }),
        ...VIEW.procedure,
      ],
    };
    portal(`/agents/${SVC}/sop`, view);
    expect(await screen.findByTestId("sop-reports")).toHaveTextContent(
      "Reports Bank statement: Tom Guerra",
    );
  });

  it("says the chart's own words in the reader's language (SOP-W)", async () => {
    portal(`/agents/${SVC}/flow`, VIEW, "de");
    await screen.findByTestId("workflow-chart");
    // The zoom bar, Otherwise and the chips are German; what people wrote stays as written.
    expect(screen.getByTestId("flow-zoom-out")).toHaveAttribute("aria-label", "Verkleinern");
    expect(screen.getByTestId("flow-zoom-in")).toHaveAttribute("aria-label", "Vergrößern");
    expect(screen.getByTestId("flow-zoom-fit")).toHaveTextContent("Einpassen");
    expect(screen.getByTestId("flow-key-toggle")).toHaveTextContent("Legende");
    expect(screen.getByTestId("flow-path-po")).toHaveTextContent("BSonst");
    expect(screen.getByTestId("flow-path-pa")).toHaveTextContent("Flagged");
    expect(screen.getByTestId("flow-doer-review")).toHaveTextContent("Person");
    expect(screen.getByTestId("flow-doer-create")).toHaveTextContent("Regeln");
    expect(screen.getByTestId("flow-badge-read")).toHaveTextContent("KI-Fähigkeit");
    expect(screen.getByTestId("workflow-chart")).not.toHaveTextContent("Otherwise");
  });
});

// docs/sop-plan.md S2: every agent's SOP in a row, with the same filters across all of them.
describe("the portal's Procedures page", () => {
  const OTHER = "00000000-0000-4000-8000-00000000b502";
  const qbo = (create: "auto" | "ask" | "off" | null) => ({
    key: "qbo",
    name: "QuickBooks Online",
    read: "auto" as const,
    create,
    update: null,
    delete: null,
  });
  const row = (id: string, name: string, create: "auto" | "ask" | "off" | null) => ({
    agent: { id, name },
    code: id === SVC ? "SOP-PUR-01" : "SOP-PUR-02",
    area: { id: "purchasing", words: "Purchasing" },
    stage: { id: "live", words: "Live" },
    paused: false,
    purpose: `${name} does its work.`,
    revision: {
      number: "7.1",
      at: "2026-11-18T10:00:00.000Z",
      by: "Ada Ruiz",
      where: "Approval rules",
      changes: [
        { section: "controls" as const, ref: "C1", words: "Ada approves over $5,000", was: null },
      ],
    },
    systems: [qbo(create)],
    parties: [{ key: "user:ada", kind: "person" as const, name: "Ada Ruiz" }],
    steps: { all: 4, ai: 1, person: 1 },
  });

  it("lists each agent's SOP, and filters to the agents that change QuickBooks", async () => {
    const user = userEvent.setup();
    const api = fakeApi({
      "GET /api/session": () => CLIENT_SESSION,
      "GET /api/overview": () => new Reply(404, {}),
      "GET /api/feedback/status": () => ({ enabled: false }),
      "GET /api/sops": () => ({
        sops: [row(SVC, "Bills in", "ask"), row(OTHER, "Vendor check", null)],
      }),
    });
    render(
      <MemoryRouter initialEntries={["/procedures"]}>
        <AppProviders client={api.client}>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    const table = await screen.findByTestId("procedures-table");
    expect(within(table).getByTestId(`procedures-open-${SVC}`)).toHaveAttribute(
      "href",
      `/agents/${SVC}/sop`,
    );
    const mine = screen.getByTestId(`procedures-row-${SVC}`);
    expect(mine).toHaveTextContent("7.1");
    expect(mine).toHaveTextContent("Ada approves over $5,000");
    expect(screen.getByTestId(`procedures-system-${SVC}-qbo`)).toHaveTextContent("Changes");
    expect(screen.getByTestId(`procedures-system-${OTHER}-qbo`)).toHaveTextContent("Reads");
    await user.selectOptions(screen.getByTestId("procedures-system"), "qbo");
    await user.selectOptions(screen.getByTestId("procedures-does"), "changes");
    expect(screen.getByTestId(`procedures-row-${SVC}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`procedures-row-${OTHER}`)).toBeNull();
    expect(screen.getByTestId("procedures-count")).toHaveTextContent("Showing 1 of 2");
    await user.click(screen.getByTestId("procedures-clear"));
    expect(screen.getByTestId(`procedures-row-${OTHER}`)).toBeInTheDocument();
    await user.type(screen.getByTestId("procedures-find"), "vendor");
    expect(screen.queryByTestId(`procedures-row-${SVC}`)).toBeNull();
  });

  it("says Paused, not Live, for a paused agent, and finds it by that word", async () => {
    const user = userEvent.setup();
    const api = fakeApi({
      "GET /api/session": () => CLIENT_SESSION,
      "GET /api/overview": () => new Reply(404, {}),
      "GET /api/feedback/status": () => ({ enabled: false }),
      "GET /api/sops": () => ({
        sops: [{ ...row(SVC, "Bills in", "ask"), paused: true }, row(OTHER, "Vendor check", null)],
      }),
    });
    render(
      <MemoryRouter initialEntries={["/procedures"]}>
        <AppProviders client={api.client}>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    const paused = await screen.findByTestId(`procedures-stage-${SVC}`);
    expect(paused).toHaveTextContent(/^PausedLive$/);
    expect(screen.getByTestId(`procedures-stage-${OTHER}`)).toHaveTextContent(/^Live$/);
    await user.type(screen.getByTestId("procedures-find"), "paused");
    expect(screen.getByTestId(`procedures-row-${SVC}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`procedures-row-${OTHER}`)).toBeNull();
  });

  it("is a link from an agent's SOP tab", async () => {
    portal();
    const link = await screen.findByTestId("sop-all-procedures");
    expect(link).toHaveAttribute("href", "/procedures");
  });
});
