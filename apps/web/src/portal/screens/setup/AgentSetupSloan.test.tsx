// Sloan on each setup item (docs/agent-setup-plan.md §6, AS6): "Ask Sloan" on every item, done
// ones too, opens the chat told which item and agent ("About: …"), and each message sent there
// carries the item; Sloan's answer shows the item's answers as buttons, and a click calls the
// item's own route as the person, marked as chosen in a chat with Sloan; only the admin's click
// counts on a seat that signs; the item then reads "Chosen in a chat with Sloan".
import type {
  ClientAgentSetup,
  ClientSetupItem,
  PortalMessage,
  SetupOfferView,
} from "@countersign/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders, AppRoutes } from "../../../App";
import { CLIENT_SESSION, fakeApi } from "../../../test/fixtures";

const SLOW = 15_000;
const AGENT = "00000000-0000-4000-8000-0000000a0001";
const THREAD = "00000000-0000-4000-8000-0000000b0001";
const LUIS = "00000000-0000-4000-8000-00000000d001";
const DANA = "00000000-0000-4000-8000-00000000d002";
const SEAT = "seat-approver";
const M1 = "00000000-0000-4000-8000-0000000e0001";
const M2 = "00000000-0000-4000-8000-0000000e0002";

const nothing = {
  who: null,
  by: null,
  at: null,
  how: null,
  waitingOn: null,
  since: null,
} as const;

const SEAT_ITEM: ClientSetupItem = {
  id: SEAT,
  kind: "seat",
  group: "trial",
  what: "Who approves purchases?",
  why: "This person signs what it drafts before anything is saved.",
  state: { ...nothing, is: "todo" },
  canAnswer: true,
  canSend: false,
  adminOnly: true,
  sendTo: "admins",
  mail: "Say who approves purchases.",
  sent: null,
  minutes: 1,
  answer: { kind: "seat", role: "approver", seat: "signs", required: true, who: [] },
};
const DONE_ITEM: ClientSetupItem = {
  id: "connect-qbo",
  kind: "connect",
  group: "trial",
  what: "Connect QuickBooks",
  why: "",
  state: { ...nothing, is: "done", who: "Dana Reyes", by: "client" },
  canAnswer: true,
  canSend: false,
  adminOnly: false,
  sendTo: "admins",
  mail: "Connect QuickBooks.",
  sent: null,
  minutes: 3,
  answer: { kind: "connect", connector: "qbo", tool: "QuickBooks", connected: true },
};

function setupView(items: ClientSetupItem[]): ClientAgentSetup {
  return {
    agentId: AGENT,
    name: "Receipt coding",
    about: null,
    clientName: "Hartley Millwork",
    stage: "bench",
    lead: { name: "Ana Navarro" },
    items,
    summary: { open: 1, trialOpen: 1, trialTotal: 2, done: 1, total: 2, minutes: 1 },
    viewer: { admin: true, canSign: true, name: "Dana Reyes" },
  };
}

function offer(over: Partial<SetupOfferView> = {}): SetupOfferView {
  return {
    agentId: AGENT,
    itemId: SEAT,
    agent: "Receipt coding",
    item: "Who approves purchases?",
    itemKind: "seat",
    settled: false,
    canChoose: true,
    adminOnly: true,
    choices: [
      {
        kind: "seat",
        names: ["Luis Ortega"],
        backups: ["Dana Reyes"],
        value: null,
        call: {
          route: "seat",
          role: "approver",
          body: { userIds: [LUIS], backupUserIds: [DANA] },
        },
      },
      {
        kind: "seat",
        names: ["Luis Ortega"],
        backups: [],
        value: null,
        call: { route: "seat", role: "approver", body: { userIds: [LUIS], backupUserIds: [] } },
      },
      { kind: "open", names: [], backups: null, value: null, call: { route: "open" } },
    ],
    ...over,
  };
}

const sender = (you: boolean) => ({
  type: you ? ("user" as const) : ("agent" as const),
  name: you ? "Demo admin" : "Sloan, your account agent",
  you,
  lead: false,
});

function message(id: string, text: string, over: Partial<PortalMessage> = {}): PortalMessage {
  return {
    id,
    kind: "text",
    sender: sender(false),
    text,
    command: null,
    sources: [],
    documents: [],
    createdAt: "2026-11-30T10:00:00Z",
    ...over,
  };
}

const THREAD_VIEW = {
  id: THREAD,
  subject: "account",
  service: null,
  startedBy: null,
  owner: null,
  lastMessageAt: null,
  unread: 0,
  createdAt: "2026-11-30T09:00:00Z",
};

function renderAt(path: string, routes: Parameters<typeof fakeApi>[0]) {
  const api = fakeApi({
    "GET /api/session": () => CLIENT_SESSION,
    "GET /api/feedback/status": () => ({ enabled: false }),
    "GET /api/getting-started/people": () => ({
      people: { seats: [], members: [], contacts: [], canEdit: true, confirmed: null },
    }),
    [`POST /api/threads/${THREAD}/read`]: () => ({ ok: true }),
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

describe("Sloan on a setup item", () => {
  it(
    "opens the chat about the item, and a button answers it as the person, from Sloan",
    async () => {
      let items = [DONE_ITEM, SEAT_ITEM];
      let thread: PortalMessage[] = [];
      let currentOffer = offer();
      const posted: unknown[] = [];
      const seat: unknown[] = [];
      renderAt(`/getting-started/agents/${AGENT}`, {
        [`GET /api/getting-started/agents/${AGENT}`]: () => ({ setup: setupView(items) }),
        "GET /api/threads": () => ({ lead: null, threads: thread.length ? [THREAD_VIEW] : [] }),
        "POST /api/threads": () => ({ thread: THREAD_VIEW }),
        [`POST /api/threads/${THREAD}/messages`]: ({ init }) => {
          const body = JSON.parse(String(init.body));
          posted.push(body);
          const mine = message(M1, body.text, {
            sender: sender(true),
            about: {
              agentId: AGENT,
              itemId: SEAT,
              agent: "Receipt coding",
              item: "Who approves purchases?",
            },
          });
          thread = [mine, message(M2, "The approver signs each purchase. Who should it be?")];
          return { messages: [mine] };
        },
        [`GET /api/threads/${THREAD}/messages`]: () => ({
          thread: THREAD_VIEW,
          messages: thread.map((m) => (m.id === M2 ? { ...m, offer: currentOffer } : m)),
        }),
        "PUT /api/getting-started/people/approver": ({ init }) => {
          seat.push(JSON.parse(String(init.body)));
          items = [
            DONE_ITEM,
            {
              ...SEAT_ITEM,
              what: "Who approves purchases?: Luis Ortega",
              state: { ...nothing, is: "done", who: "Demo admin", by: "client", how: "sloan" },
            },
          ];
          currentOffer = offer({ settled: true, canChoose: false, choices: [] });
          return {
            people: { seats: [], members: [], contacts: [], canEdit: true, confirmed: null },
          };
        },
      });

      // Ask Sloan sits in every item's right column, done ones too.
      await screen.findByTestId(`agent-setup-item-${SEAT}`);
      for (const i of [DONE_ITEM, SEAT_ITEM]) {
        expect(
          within(screen.getByTestId(`agent-setup-sloan-${i.id}`)).getByRole("button", {
            name: `Ask Sloan about “${i.what}”`,
          }),
        ).toBeTruthy();
      }
      await userEvent.click(screen.getByTestId(`agent-setup-ask-sloan-${SEAT}`));
      const panel = await screen.findByTestId("portal-sloan-panel");
      expect(within(panel).getByTestId("portal-sloan-panel-about")).toHaveTextContent(
        "About: Who approves purchases? · Receipt coding",
      );
      // "What does this mean?" is enough; the message carries the item.
      const input = within(panel).getByTestId("portal-sloan-input");
      expect(input).toHaveValue("What does this mean?");
      await userEvent.click(within(panel).getByTestId("portal-sloan-send"));
      await waitFor(() =>
        expect(posted).toEqual([
          {
            text: "What does this mean?",
            documents: [],
            about: { agentId: AGENT, itemId: SEAT },
          },
        ]),
      );

      // Sloan's answer carries the item's answers as buttons, worded by the platform; the
      // conversation the item started stays about it.
      const buttons = await screen.findByTestId(`portal-sloan-offer-${M2}`);
      expect(screen.getByTestId("portal-sloan-panel-about")).toHaveTextContent(
        "About: Who approves purchases? · Receipt coding",
      );
      expect(
        within(buttons)
          .getAllByRole("button")
          .map((b) => b.textContent),
      ).toEqual(["Luis Ortega, backup Dana Reyes", "Luis Ortega, no backup", "Someone else"]);
      await userEvent.click(within(buttons).getByTestId("portal-sloan-offer-choice-0"));
      await waitFor(() =>
        expect(seat).toEqual([
          {
            userIds: [LUIS],
            backupUserIds: [DANA],
            fromSloan: { agentId: AGENT, itemId: SEAT, messageId: M2 },
          },
        ]),
      );
      // The buttons go once it is answered; the list behind reads it again.
      expect(await screen.findByTestId(`portal-sloan-offer-settled-${M2}`)).toHaveTextContent(
        "This one is done.",
      );
      await waitFor(() =>
        expect(screen.getByTestId(`agent-setup-state-${SEAT}`)).toHaveTextContent(
          "Done by Demo admin · Chosen in a chat with Sloan",
        ),
      );
    },
    SLOW,
  );

  it("shows no buttons to someone whose click doesn't count", async () => {
    const thread = [
      message(M2, "Only your admin fills this one.", {
        offer: offer({ canChoose: false }),
      }),
    ];
    renderAt(`/sloan/${THREAD}`, {
      "GET /api/threads": () => ({ lead: null, threads: [THREAD_VIEW] }),
      [`GET /api/threads/${THREAD}/messages`]: () => ({ thread: THREAD_VIEW, messages: thread }),
      "GET /api/inbox": () => ({ items: [], total: 0 }),
      "GET /api/overview": () => ({}),
      "GET /api/sloan/reach": () => ({}),
    });
    expect(await screen.findByTestId(`portal-sloan-offer-cant-${M2}`)).toHaveTextContent(
      "Only your admin can choose this one.",
    );
    expect(screen.queryByTestId("portal-sloan-offer-choice-0")).toBeNull();
  });
});
