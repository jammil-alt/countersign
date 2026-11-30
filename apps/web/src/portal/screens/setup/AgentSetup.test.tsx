// "Get <agent> ready" (docs/agent-setup-plan.md §5, AS5): the lead's note, the items one under the
// other in their groups with where each stands, the answer in place (the account check, who sends
// it work), Later and Next, Send to someone else drawn but off until AS7, the Ask Sloan slot for
// AS6, a client user reading only, the last screen, and the way in from Home and the Inbox.
import type { ClientAgentSetup, ClientSetupItem, ClientSetupLine } from "@countersign/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders, AppRoutes } from "../../../App";
import { CLIENT_SESSION, fakeApi, tableService, tableView } from "../../../test/fixtures";

const SLOW = 15_000;
const AGENT = "00000000-0000-4000-8000-0000000a0001";
const MARK = "00000000-0000-4000-8000-00000000d003";
const LEE = "00000000-0000-4000-8000-0000000c0001";

const nothing = {
  who: null,
  by: null,
  at: null,
  how: null,
  waitingOn: null,
  since: null,
} as const;

function item(
  over: Partial<ClientSetupItem> & Pick<ClientSetupItem, "id" | "answer">,
): ClientSetupItem {
  return {
    kind: over.answer.kind,
    group: "trial",
    what: over.id,
    why: "",
    state: { ...nothing, is: "todo" },
    canAnswer: true,
    canSend: true,
    adminOnly: false,
    minutes: 1,
    ...over,
  };
}

const ITEMS: ClientSetupItem[] = [
  item({
    id: "connect-qbo",
    what: "Connect QuickBooks",
    answer: { kind: "connect", connector: "qbo", tool: "QuickBooks", connected: true },
    state: { ...nothing, is: "done", who: "Dana Reyes", by: "client", at: "2026-11-28T10:00:00Z" },
    canSend: false,
    minutes: 3,
  }),
  item({
    id: "account-qbo",
    what: "Is it the right company?",
    why: "It works in Hartley Millwork LLC in your QuickBooks.",
    answer: {
      kind: "account",
      connector: "qbo",
      tool: "QuickBooks",
      account: "Hartley Millwork LLC",
    },
  }),
  item({
    id: "connect-twilio",
    what: "Connect Text messages",
    answer: { kind: "connect", connector: "twilio", tool: "Text messages", connected: false },
    state: { ...nothing, is: "waiting", waitingOn: "Mark Lee", since: "2026-11-30T09:00:00Z" },
    minutes: 3,
  }),
  item({
    id: "senders-receipts.trg-mail",
    what: "Who sends it work?",
    why: "It only takes work from the people you pick here. They're marked as employees.",
    answer: {
      kind: "senders",
      pickable: true,
      marks: "employees",
      people: [],
      matches: 0,
    },
    minutes: 2,
  }),
  item({
    id: "scope",
    what: "Read and sign what it will do",
    answer: { kind: "scope", signed: null },
    adminOnly: true,
    canSend: false,
    minutes: 5,
  }),
  item({
    id: "try",
    group: "optional",
    what: "Try it on a real one",
    answer: { kind: "try", count: 0, max: 3, last: null },
    canSend: false,
    minutes: 3,
  }),
];

function setupView(over: Partial<ClientAgentSetup> = {}): ClientAgentSetup {
  return {
    agentId: AGENT,
    name: "Receipt coding",
    about: "It codes your team's receipts into QuickBooks.",
    clientName: "Hartley Millwork",
    stage: "bench",
    lead: { name: "Ana Navarro" },
    items: ITEMS,
    summary: { open: 4, trialOpen: 4, trialTotal: 5, done: 1, total: 6, minutes: 11 },
    viewer: { admin: true, canSign: true },
    ...over,
  };
}

const PEOPLE = {
  seats: [],
  members: [
    {
      userId: MARK,
      name: "Mark Lee",
      email: "mark@hartley.example.com",
      role: "client_user" as const,
      canSign: true,
      joined: true,
      me: false,
    },
  ],
  contacts: [{ id: LEE, name: "Luis Ortega", email: "luis@hartley.example.com", reachable: [] }],
  canEdit: true,
  confirmed: null,
};

function renderAt(path: string, routes: Parameters<typeof fakeApi>[0]) {
  const api = fakeApi({
    "GET /api/session": () => CLIENT_SESSION,
    "GET /api/feedback/status": () => ({ enabled: false }),
    ...routes,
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

describe("Get an agent ready", () => {
  it(
    "shows the lead's note and the items with where each stands, and answers in place",
    async () => {
      const sent: { route: string; body: unknown }[] = [];
      let current = setupView();
      const api = renderAt(`/getting-started/agents/${AGENT}`, {
        [`GET /api/getting-started/agents/${AGENT}`]: () => ({ setup: current }),
        "GET /api/getting-started/people": () => ({ people: PEOPLE }),
        "POST /api/getting-started/tools/qbo/confirm": ({ init }) => {
          sent.push({ route: "account", body: JSON.parse(String(init.body)) });
          current = setupView({
            items: ITEMS.map((i) =>
              i.id === "account-qbo"
                ? { ...i, state: { ...nothing, is: "done", who: "Demo admin", by: "client" } }
                : i,
            ),
          });
          return { tools: [], canEdit: true };
        },
        [`POST /api/getting-started/agents/${AGENT}/senders/senders-receipts.trg-mail`]: ({
          init,
        }) => {
          sent.push({ route: "senders", body: JSON.parse(String(init.body)) });
          current = setupView({
            items: current.items.map((i) =>
              i.id === "senders-receipts.trg-mail"
                ? {
                    ...i,
                    state: { ...nothing, is: "done", by: "client" },
                    answer: {
                      kind: "senders" as const,
                      pickable: true,
                      marks: "employees",
                      people: ["Luis Ortega", "Mark Lee"],
                      matches: 2,
                    },
                  }
                : i,
            ),
          });
          return { setup: current };
        },
      });

      expect(await screen.findByRole("heading", { name: "Get Receipt coding ready" })).toBeTruthy();
      expect(screen.getByTestId("agent-setup-lead")).toHaveTextContent(
        "It codes your team's receipts into QuickBooks.",
      );
      expect(screen.getByTestId("agent-setup-lead")).toHaveTextContent(
        "Ana Navarro, your Mezonas lead",
      );
      expect(screen.getByTestId("agent-setup-group-trial")).toHaveTextContent("Before the trial");
      expect(screen.getByTestId("agent-setup-group-trial")).toHaveTextContent("4 of 5 left");
      expect(screen.getByTestId("agent-setup-group-optional")).toHaveTextContent("Holds nothing");
      expect(screen.getByTestId("agent-setup-state-connect-qbo")).toHaveTextContent(
        "Done by Dana Reyes",
      );
      const texts = screen.getByTestId("agent-setup-item-connect-twilio");
      expect(texts).toHaveTextContent("Waiting on Mark Lee");
      // Connect goes to the connector's own page, for this agent.
      expect(within(texts).getByTestId("agent-setup-connect-connect-twilio")).toHaveAttribute(
        "href",
        `/connectors/twilio?for=${AGENT}`,
      );
      // Sending is drawn, off until it is built; the scope is the admin's alone, never ticked.
      expect(within(texts).getByTestId("agent-setup-send-connect-twilio")).toBeDisabled();
      expect(screen.getByTestId("agent-setup-send-these")).toBeDisabled();
      expect(screen.queryByTestId("agent-setup-tick-scope")).toBeNull();
      expect(screen.getByTestId("agent-setup-item-scope")).toHaveTextContent(
        "Only your admin can fill this",
      );
      // Every item keeps a slot for Ask Sloan (AS6).
      for (const i of ITEMS) expect(screen.getByTestId(`agent-setup-sloan-${i.id}`)).toBeTruthy();

      // The first open item is the current one: the account check, said yes to.
      expect(screen.getByTestId("agent-setup-item-account-qbo")).toHaveAttribute(
        "aria-current",
        "step",
      );
      await userEvent.click(screen.getByTestId("agent-setup-account-yes-account-qbo"));
      await waitFor(() => expect(sent[0]).toEqual({ route: "account", body: { what: "account" } }));
      await waitFor(() =>
        expect(screen.getByTestId("agent-setup-state-account-qbo")).toHaveTextContent(
          "Done by Demo admin",
        ),
      );

      // Who sends it work: picked from the team and the directory, then Done.
      await userEvent.click(screen.getByTestId("agent-setup-open-senders-receipts.trg-mail"));
      const add = await screen.findByTestId("agent-setup-senders-add-senders-receipts.trg-mail");
      await userEvent.selectOptions(add, MARK);
      await userEvent.selectOptions(
        screen.getByTestId("agent-setup-senders-add-senders-receipts.trg-mail"),
        LEE,
      );
      await userEvent.click(screen.getByTestId("agent-setup-done-senders-receipts.trg-mail"));
      await waitFor(() =>
        expect(sent[1]).toEqual({ route: "senders", body: { contactIds: [LEE], userIds: [MARK] } }),
      );
      expect(
        await screen.findByText("2 people can send it work: Luis Ortega, Mark Lee"),
      ).toBeTruthy();
      expect(api.calls).not.toContain("GET /api/ops/agents");
    },
    SLOW,
  );

  it(
    "moves on with Later and Next, then says what happens next",
    async () => {
      renderAt(`/getting-started/agents/${AGENT}`, {
        [`GET /api/getting-started/agents/${AGENT}`]: () => ({ setup: setupView() }),
        "GET /api/getting-started/people": () => ({ people: PEOPLE }),
      });
      await screen.findByTestId("agent-setup-item-account-qbo");
      await userEvent.click(screen.getByTestId("agent-setup-later-account-qbo"));
      expect(screen.getByTestId("agent-setup-item-connect-twilio")).toHaveAttribute(
        "aria-current",
        "step",
      );
      await userEvent.click(screen.getByTestId("agent-setup-next-button"));
      expect(screen.getByTestId("agent-setup-item-senders-receipts.trg-mail")).toHaveAttribute(
        "aria-current",
        "step",
      );
    },
    SLOW,
  );

  it(
    "ends on what happens next: the lead starts the trial, every change waits for a signature",
    async () => {
      const done = setupView({
        items: ITEMS.map((i) => ({ ...i, state: { ...nothing, is: "done" as const } })),
        summary: { open: 0, trialOpen: 0, trialTotal: 5, done: 6, total: 6, minutes: 0 },
      });
      renderAt(`/getting-started/agents/${AGENT}`, {
        [`GET /api/getting-started/agents/${AGENT}`]: () => ({ setup: done }),
      });
      expect(await screen.findByTestId("agent-setup-all-done")).toHaveTextContent(
        "Everything before the trial is done.",
      );
      await userEvent.click(screen.getByTestId("agent-setup-next-button"));
      const next = await screen.findByTestId("agent-setup-what-next");
      expect(
        screen.getByRole("heading", { name: "Receipt coding is ready for its trial" }),
      ).toBeTruthy();
      expect(next).toHaveTextContent("Ana Navarro starts the trial in the next day or so.");
      expect(next).toHaveTextContent("every change it drafts waits for a signature on the Desk");
    },
    SLOW,
  );

  it(
    "lets a client user read it, with no answers or sending",
    async () => {
      const read = setupView({
        viewer: { admin: false, canSign: true },
        items: ITEMS.map((i) => ({ ...i, canAnswer: false, canSend: false })),
      });
      renderAt(`/getting-started/agents/${AGENT}`, {
        "GET /api/session": () => ({
          ...CLIENT_SESSION,
          tenants: CLIENT_SESSION.tenants.map((c) => ({ ...c, role: "client_user" as const })),
        }),
        [`GET /api/getting-started/agents/${AGENT}`]: () => ({ setup: read }),
      });
      expect(await screen.findByTestId("agent-setup-read-only")).toHaveTextContent(
        "Your admin answers these.",
      );
      expect(screen.queryByTestId("agent-setup-account-yes-account-qbo")).toBeNull();
      expect(screen.queryByTestId("agent-setup-send-these")).toBeNull();
      expect(screen.queryByTestId("agent-setup-tick-connect-twilio")).toBeNull();
    },
    SLOW,
  );
});

describe("the way in", () => {
  const line: ClientSetupLine = {
    agentId: AGENT,
    name: "Receipt coding",
    about: "It codes your team's receipts into QuickBooks.",
    needs: 4,
    minutes: 11,
    lead: { name: "Ana Navarro" },
  };

  it(
    "puts a card on Home for an agent being set up, and the same at the top of the Inbox",
    async () => {
      const api = renderAt("/", {
        "GET /api/overview": () => ({
          client: { id: "00000000-0000-4000-8000-00000000a002", name: "Demo client" },
          services: [],
          needsYou: { inbox: 0 },
          recentRuns: [],
        }),
        "GET /api/table": () =>
          tableView({
            services: [
              tableService("00000000-0000-4000-8000-00000000b001", "Bill clerk", { stage: "live" }),
              tableService(AGENT, "Receipt coding", { stage: "bench" }),
            ],
          }),
        "GET /api/access": () => ({ items: [], connections: [] }),
        "GET /api/weekly": () => ({ table: null, weeks: [] }),
        "GET /api/getting-started/agents": () => ({ agents: [line] }),
      });
      const card = await screen.findByTestId(`agent-setup-card-${AGENT}`);
      expect(card).toHaveTextContent("Receipt coding needs 4 things from you");
      expect(card).toHaveTextContent("Ana Navarro, your Mezonas lead, set it up for you.");
      expect(within(card).getByTestId(`agent-setup-card-open-${AGENT}`)).toHaveAttribute(
        "href",
        `/getting-started/agents/${AGENT}`,
      );
      expect(api.calls).toContain("GET /api/getting-started/agents");
    },
    SLOW,
  );

  it(
    "doesn't ask on Home when no agent is being set up",
    async () => {
      const api = renderAt("/", {
        "GET /api/overview": () => ({
          client: { id: "00000000-0000-4000-8000-00000000a002", name: "Demo client" },
          services: [],
          needsYou: { inbox: 0 },
          recentRuns: [],
        }),
        "GET /api/table": () =>
          tableView({
            services: [
              tableService("00000000-0000-4000-8000-00000000b001", "Bill clerk", { stage: "live" }),
            ],
          }),
        "GET /api/access": () => ({ items: [], connections: [] }),
        "GET /api/weekly": () => ({ table: null, weeks: [] }),
      });
      await screen.findByTestId("portal-service-00000000-0000-4000-8000-00000000b001");
      expect(api.calls).not.toContain("GET /api/getting-started/agents");
    },
    SLOW,
  );

  it(
    "shows the item at the top of the Inbox for the client admin",
    async () => {
      renderAt("/inbox", {
        "GET /api/overview": () => ({
          client: { id: "00000000-0000-4000-8000-00000000a002", name: "Demo client" },
          services: [],
          needsYou: { inbox: 0 },
          recentRuns: [],
        }),
        "GET /api/inbox": () => ({ items: [] }),
        "GET /api/team": () => ({ members: [], invites: [] }),
        "GET /api/getting-started/agents": () => ({ agents: [line] }),
      });
      const card = await screen.findByTestId(`agent-setup-card-${AGENT}`);
      expect(card).toHaveTextContent("Getting set up");
      expect(card).toHaveTextContent("Receipt coding needs 4 things from you");
    },
    SLOW,
  );
});
