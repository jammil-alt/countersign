// "Get <agent> ready" (docs/agent-setup-plan.md §5, AS5): the lead's note, the items one under the
// other in their groups with where each stands, the answer in place (the account check, who sends
// it work), Later and Next, the Ask Sloan slot for AS6, a client user reading only, the last
// screen, and the way in from Home and the Inbox. AS7: sending items to a colleague with the
// email shown first, Send again, and the colleague's own items.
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
    sendTo: "anyone",
    adminOnly: false,
    minutes: 1,
    mail: `${over.what ?? over.id}.`,
    sent: null,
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
    sendTo: "admins",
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
    viewer: { admin: true, canSign: true, name: "Dana Reyes" },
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
      // Send these waits for a tick; the scope is the admin's alone, never ticked.
      expect(within(texts).getByTestId("agent-setup-send-connect-twilio")).toBeEnabled();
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
        viewer: { admin: false, canSign: true, name: "Mark Lee" },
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

const SENDERS = "senders-receipts.trg-mail";
const TOM = "00000000-0000-4000-8000-0000000c0002";
const SEND_PEOPLE = {
  people: [
    {
      id: "u-dana",
      kind: "member",
      name: "Dana Reyes",
      role: "admin",
      login: "yes",
      canSign: true,
      me: true,
    },
    {
      id: MARK,
      kind: "member",
      name: "Mark Lee",
      role: "team",
      login: "invited",
      canSign: true,
      me: false,
    },
    {
      id: TOM,
      kind: "contact",
      name: "Tom Baker",
      role: "employee",
      login: "no",
      canSign: false,
      me: false,
    },
  ],
  canInvite: true,
  admin: "Dana Reyes",
};
const CLIENT_USER_SESSION = {
  ...CLIENT_SESSION,
  tenants: CLIENT_SESSION.tenants.map((c) => ({ ...c, role: "client_user" as const })),
};

describe("sending items to a colleague", () => {
  it(
    "sends the ticked items to one person, with the email shown first, then waits on them",
    async () => {
      const posted: unknown[] = [];
      const now = new Date().toISOString();
      renderAt(`/getting-started/agents/${AGENT}`, {
        [`GET /api/getting-started/agents/${AGENT}`]: () => ({ setup: setupView() }),
        "GET /api/getting-started/people": () => ({ people: PEOPLE }),
        [`GET /api/getting-started/agents/${AGENT}/send/people`]: () => SEND_PEOPLE,
        [`POST /api/getting-started/agents/${AGENT}/send`]: ({ init }) => {
          posted.push(JSON.parse(String(init.body)));
          return {
            setup: setupView({
              items: ITEMS.map((i) =>
                i.id === SENDERS
                  ? {
                      ...i,
                      state: {
                        ...nothing,
                        is: "waiting" as const,
                        waitingOn: "Mark Lee",
                        since: now,
                      },
                      sent: {
                        to: "Mark Lee",
                        toMe: false,
                        by: "Dana Reyes",
                        at: now,
                        again: false,
                      },
                    }
                  : i,
              ),
            }),
            sent: { to: "Mark Lee", invited: false, emailed: true, count: 1 },
          };
        },
      });
      await userEvent.click(await screen.findByTestId(`agent-setup-tick-${SENDERS}`));
      const these = screen.getByTestId("agent-setup-send-these");
      expect(these).toHaveTextContent("Send 1 item");
      await userEvent.click(these);

      const sheet = await screen.findByTestId("agent-setup-send-sheet");
      expect(within(sheet).getByTestId("agent-setup-send-items")).toHaveTextContent(
        "Who sends it work?",
      );
      // Nobody picked yet: nothing goes.
      expect(within(sheet).getByTestId("agent-setup-send-go")).toBeDisabled();
      const to = await within(sheet).findByTestId("agent-setup-send-to");
      // The team first, then the directory's employees, each saying whether they can sign in;
      // never the person sending.
      expect(
        within(to)
          .getAllByRole("option")
          .map((o) => o.textContent),
      ).toEqual([
        "Choose someone",
        "Mark Lee · team · invited",
        "Tom Baker · employee · no login yet",
        "Someone who isn't listed",
      ]);
      await userEvent.selectOptions(to, MARK);
      await userEvent.type(within(sheet).getByTestId("agent-setup-send-note"), "Thanks");
      const preview = within(sheet).getByTestId("agent-setup-send-preview");
      expect(preview).toHaveTextContent("Dana asked you to help set up Receipt coding");
      expect(preview).toHaveTextContent("Hi Mark,");
      expect(preview).toHaveTextContent("It needs 1 thing from you, about 2 minutes:");
      expect(preview).toHaveTextContent("Who sends it work?");
      expect(preview).toHaveTextContent("Dana: “Thanks”");
      expect(preview).toHaveTextContent("reach Ana Navarro, your Mezonas lead");

      await userEvent.click(within(sheet).getByTestId("agent-setup-send-go"));
      await waitFor(() =>
        expect(posted[0]).toEqual({ itemIds: [SENDERS], to: { userId: MARK }, note: "Thanks" }),
      );
      expect(await screen.findByTestId("agent-setup-sent-note")).toHaveTextContent(
        "Sent 1 item to Mark Lee. You'll see it done here.",
      );
      expect(screen.getByTestId(`agent-setup-state-${SENDERS}`)).toHaveTextContent(
        "Waiting on Mark Lee · sent today",
      );
      expect(screen.queryByTestId("agent-setup-send-sheet")).toBeNull();
    },
    SLOW,
  );

  it(
    "says who can't be sent what, and invites someone not listed",
    async () => {
      renderAt(`/getting-started/agents/${AGENT}`, {
        [`GET /api/getting-started/agents/${AGENT}`]: () => ({ setup: setupView() }),
        "GET /api/getting-started/people": () => ({ people: PEOPLE }),
        [`GET /api/getting-started/agents/${AGENT}/send/people`]: () => SEND_PEOPLE,
      });
      // Connecting texts is only an admin's to do.
      await userEvent.click(await screen.findByTestId("agent-setup-send-connect-twilio"));
      const sheet = await screen.findByTestId("agent-setup-send-sheet");
      const to = await within(sheet).findByTestId("agent-setup-send-to");
      await userEvent.selectOptions(to, MARK);
      expect(within(sheet).getByTestId("agent-setup-send-refused")).toHaveTextContent(
        "Only an admin can answer “Connect Text messages”.",
      );
      expect(within(sheet).getByTestId("agent-setup-send-go")).toBeDisabled();
      await userEvent.click(within(sheet).getByTestId("agent-setup-send-sheet-close"));

      await userEvent.click(screen.getByTestId(`agent-setup-send-${SENDERS}`));
      const again = await screen.findByTestId("agent-setup-send-sheet");
      const pick = await within(again).findByTestId("agent-setup-send-to");
      await userEvent.selectOptions(pick, TOM);
      expect(again).toHaveTextContent(
        "Tom Baker has no login yet. Sending invites them to Hartley Millwork's Mezonas",
      );
      await userEvent.selectOptions(pick, "new");
      await userEvent.type(within(again).getByTestId("agent-setup-send-name"), "Luis Ortega");
      expect(within(again).getByTestId("agent-setup-send-go")).toBeDisabled();
      await userEvent.type(
        within(again).getByTestId("agent-setup-send-email"),
        "luis@h.example.com",
      );
      expect(within(again).getByTestId("agent-setup-send-go")).toHaveTextContent("Send to Luis");
      expect(within(again).getByTestId("agent-setup-send-go")).toBeEnabled();
    },
    SLOW,
  );

  it(
    "offers Send again after two days",
    async () => {
      const old = "2026-11-20T09:00:00Z";
      renderAt(`/getting-started/agents/${AGENT}`, {
        [`GET /api/getting-started/agents/${AGENT}`]: () => ({
          setup: setupView({
            items: ITEMS.map((i) =>
              i.id === SENDERS
                ? {
                    ...i,
                    state: {
                      ...nothing,
                      is: "waiting" as const,
                      waitingOn: "Mark Lee",
                      since: old,
                    },
                    sent: { to: "Mark Lee", toMe: false, by: "Dana Reyes", at: old, again: true },
                  }
                : i,
            ),
          }),
        }),
        "GET /api/getting-started/people": () => ({ people: PEOPLE }),
        [`GET /api/getting-started/agents/${AGENT}/send/people`]: () => SEND_PEOPLE,
      });
      expect(await screen.findByTestId(`agent-setup-state-${SENDERS}`)).toHaveTextContent(
        "Waiting on Mark Lee · sent 20 Nov",
      );
      await userEvent.click(screen.getByTestId(`agent-setup-send-again-${SENDERS}`));
      expect(await screen.findByTestId("agent-setup-send-sheet")).toBeTruthy();
    },
    SLOW,
  );

  it(
    "opens the colleague's own items from their link, then thanks them",
    async () => {
      const mine = (done: boolean) =>
        setupView({
          viewer: { admin: false, canSign: true, name: "Mark Lee" },
          items: ITEMS.map((i) =>
            i.id === SENDERS
              ? {
                  ...i,
                  canSend: true,
                  state: done
                    ? { ...nothing, is: "done" as const, who: "Mark Lee", by: "client" as const }
                    : { ...nothing, is: "todo" as const },
                  sent: {
                    to: "Mark Lee",
                    toMe: true,
                    by: "Dana Reyes",
                    at: "2026-11-30T09:00:00Z",
                    again: false,
                  },
                }
              : { ...i, canAnswer: false, canSend: false },
          ),
        });
      let done = false;
      renderAt(`/getting-started/agents/${AGENT}/mine`, {
        "GET /api/session": () => CLIENT_USER_SESSION,
        [`GET /api/getting-started/agents/${AGENT}`]: () => ({ setup: mine(done) }),
        "GET /api/getting-started/people": () => ({ people: PEOPLE }),
        [`POST /api/getting-started/agents/${AGENT}/senders/${SENDERS}`]: () => {
          done = true;
          return { setup: mine(true) };
        },
      });
      expect(
        await screen.findByRole("heading", { name: "Help set up Receipt coding" }),
      ).toBeTruthy();
      expect(screen.getByTestId("agent-setup-mine")).toHaveTextContent(
        "Dana asked you for 1 thing, about 2 minutes.",
      );
      // Their items only, each with Done and Later; nothing to send on, no tick boxes.
      expect(screen.getByTestId(`agent-setup-item-${SENDERS}`)).toBeTruthy();
      expect(screen.queryByTestId("agent-setup-item-account-qbo")).toBeNull();
      expect(screen.queryByTestId(`agent-setup-send-${SENDERS}`)).toBeNull();
      expect(screen.queryByTestId(`agent-setup-tick-${SENDERS}`)).toBeNull();
      expect(screen.getByTestId(`agent-setup-later-${SENDERS}`)).toBeTruthy();

      await userEvent.selectOptions(
        await screen.findByTestId(`agent-setup-senders-add-${SENDERS}`),
        LEE,
      );
      await userEvent.click(screen.getByTestId(`agent-setup-done-${SENDERS}`));
      const thanks = await screen.findByTestId("agent-setup-mine-thanks");
      expect(thanks).toHaveTextContent("Thanks, Mark");
      expect(thanks).toHaveTextContent("Dana can see it's done. Nothing else is needed from you.");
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
            // The agent being set up hasn't started, so it isn't among the services: the table
            // says one is being set up.
            services: [
              tableService("00000000-0000-4000-8000-00000000b001", "Bill clerk", { stage: "live" }),
            ],
            settingUp: true,
          }),
        "GET /api/access": () => ({ items: [], connections: [] }),
        "GET /api/weekly": () => ({ table: null, weeks: [] }),
        "GET /api/getting-started/agents": () => ({ agents: [line] }),
      });
      // On Home, a row of the agent go-live checklist under Needs you (owner, 2026-11-30).
      const card = await screen.findByTestId(`agent-setup-card-${AGENT}`);
      expect(screen.getByTestId("home-golive")).toContainElement(card);
      expect(card).toHaveTextContent("Receipt coding");
      expect(card).toHaveTextContent("Needs 4 things from you. About 11 minutes, in any order.");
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
