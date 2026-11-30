// The client's side of an agent's setup list (docs/agent-setup-plan.md §5, AS5): only the client's
// items, in their words, grouped before the trial, before going live and optional; who may answer;
// the test message and the try; and routes the portal reaches with nothing of ours.
import { describe, expect, it } from "vitest";
import { checkRouteContract, forbiddenPortalFields, routeFamily } from "../api/contract";
import { setupRoutes } from "../api/setup";
import { type AgentSetupFacts, buildAgentSetupItems } from "./agent-list";
import {
  buildClientSetup,
  type ClientSetupViewer,
  clientSetupItems,
  clientSetupLine,
} from "./client-list";

const ADMIN: ClientSetupViewer = { role: "client_admin", canSign: true, name: "Dana Reyes" };
const USER: ClientSetupViewer = {
  role: "client_user",
  canSign: true,
  name: "Mark Lee",
  userId: "u-mark",
};
const VIEWER: ClientSetupViewer = { role: "client_user", canSign: false, name: "Tom Baker" };
const HEAD = {
  agentId: "a",
  name: "Receipt coding",
  about: "Codes your team's receipts into QuickBooks.",
  stage: "bench" as const,
  lead: { name: "Ana Navarro" },
};

function facts(over: Partial<AgentSetupFacts> = {}): AgentSetupFacts {
  return {
    clientName: "Hartley Millwork",
    agentName: "Receipt coding",
    firstWorkflow: "main",
    copy: { template: "Receipt coding", templateVersion: 23, at: null, byName: null },
    area: { area: "purchasing", how: "declared", name: "Purchasing" },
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
        checklist: null,
        account: null,
        askedOf: { name: "Mark Lee", at: "2026-11-30T09:00:00Z" },
      },
    ],
    packsOff: [],
    current: null,
    checks: { steps: 9, problems: [] },
    test: { version: 1, passed: null, going: null, failed: null, earlier: false },
    seats: [
      {
        role: "approver",
        label: "Who approves new purchases?",
        required: true,
        kind: "signs",
        who: [],
      },
    ],
    senders: [
      {
        id: "main.t1",
        workflow: "main",
        workflowName: "Receipts",
        who: ["employees"],
        matches: 0,
        marks: { relationship: "employee" },
        people: [],
      },
    ],
    inbound: [
      {
        channel: "email",
        address: "receipts.hartley@in.example.com",
        ready: "yes",
        received: null,
      },
    ],
    setup: null,
    scope: { version: 1, signed: null },
    tries: { count: 0, max: 3, last: null },
    ...over,
  };
}

describe("the client's list", () => {
  it("shows only the client's items, in their words, before the trial first", () => {
    const items = clientSetupItems(facts(), ADMIN);
    expect(items.map((i) => [i.id, i.group, i.state.is])).toEqual([
      ["connect-qbo", "trial", "done"],
      ["account-qbo", "trial", "todo"],
      ["connect-twilio", "trial", "waiting"],
      ["seat-approver", "trial", "todo"],
      ["senders-main.t1", "trial", "todo"],
      ["scope", "trial", "todo"],
      ["inbound-email", "optional", "todo"],
      ["try", "optional", "todo"],
    ]);
    // Ours never shows; the words are the client's.
    expect(items.some((i) => ["copy", "area", "link", "checks", "test"].includes(i.id))).toBe(
      false,
    );
    const shown = JSON.stringify(items);
    expect(shown).not.toMatch(/\btheir\b|They sign/);
    expect(items.find((i) => i.id === "account-qbo")).toMatchObject({
      what: "Is it the right company?",
      answer: { kind: "account", account: "Hartley Millwork LLC" },
    });
    // Asked of a colleague: waiting on them, by name, since when.
    expect(items.find((i) => i.id === "connect-twilio")?.state).toMatchObject({
      is: "waiting",
      waitingOn: "Mark Lee",
      since: "2026-11-30T09:00:00Z",
    });
    expect(items.find((i) => i.id === "senders-main.t1")).toMatchObject({
      what: "Who sends it work?",
      answer: { kind: "senders", pickable: true, marks: "employees", matches: 0 },
    });
    expect(items.find((i) => i.id === "inbound-email")).toMatchObject({
      what: "Send one test email",
      answer: { kind: "inbound", address: "receipts.hartley@in.example.com", received: null },
    });
  });

  it("lets the admin answer anything; a client user and a viewer read", () => {
    const admin = clientSetupItems(facts(), ADMIN);
    expect(admin.filter((i) => !i.canAnswer).map((i) => i.id)).toEqual([]);
    // The seat that signs and the scope are the admin's alone: never sent.
    expect(admin.find((i) => i.id === "seat-approver")).toMatchObject({
      adminOnly: true,
      canSend: false,
    });
    expect(admin.find((i) => i.id === "scope")).toMatchObject({ adminOnly: true, canSend: false });
    expect(admin.find((i) => i.id === "connect-twilio")).toMatchObject({ canSend: true });
    // Done items aren't sent.
    expect(admin.find((i) => i.id === "connect-qbo")?.canSend).toBe(false);

    const user = clientSetupItems(facts(), USER);
    // A user who can sign may try it, as on See it work; nothing else until it is sent to them.
    expect(user.filter((i) => i.canAnswer).map((i) => i.id)).toEqual(["try"]);
    expect(user.every((i) => !i.canSend)).toBe(true);
    const to = { userId: "u-mark", name: "Mark Lee", at: "2026-11-30T09:00:00Z", byName: "Dana" };
    const sent = clientSetupItems(
      facts({
        sent: { "connect-twilio": to, "seat-approver": to, "senders-main.t1": to },
      }),
      USER,
    );
    // Sent: theirs, but never a seat that signs, nor a tool only an admin connects.
    expect(sent.filter((i) => i.canAnswer).map((i) => i.id)).toEqual(["senders-main.t1", "try"]);
    expect(clientSetupItems(facts(), VIEWER).filter((i) => i.canAnswer)).toEqual([]);
  });

  it("says the test message and the try are done, by whom", () => {
    const items = clientSetupItems(
      facts({
        inbound: [
          {
            channel: "sms",
            address: "+15550142",
            ready: "yes",
            received: { at: "2026-11-30T10:00:00Z", fromName: "Mark Lee" },
          },
        ],
        tries: {
          count: 1,
          max: 3,
          last: {
            title: "Lumber Liquidators, $412.60",
            at: "2026-11-30T11:00:00Z",
            byName: "Dana",
          },
        },
      }),
      ADMIN,
    );
    expect(items.find((i) => i.id === "inbound-sms")).toMatchObject({
      what: "Send one test text",
      state: { is: "done", who: "Mark Lee", by: "client" },
    });
    expect(items.find((i) => i.id === "try")).toMatchObject({
      state: { is: "done", who: "Dana" },
      answer: { kind: "try", count: 1, last: { title: "Lumber Liquidators, $412.60" } },
    });
  });

  it("shows an address made at the trial's start as ours, holding nothing", () => {
    const items = clientSetupItems(
      facts({ inbound: [{ channel: "email", address: null, ready: "at_start" }] }),
      ADMIN,
    );
    expect(items.find((i) => i.id === "inbound-email")).toMatchObject({
      group: "optional",
      canAnswer: false,
      state: { by: "platform" },
      why: "We make it when the trial starts.",
    });
  });

  it("counts what it needs from you, for Home and the Inbox", () => {
    const setup = buildClientSetup(facts(), HEAD, ADMIN);
    // Before the trial: account, texts, the seat, senders, the scope open; QuickBooks done.
    expect(setup.summary).toMatchObject({ open: 5, trialOpen: 5, trialTotal: 6 });
    expect(setup.summary.minutes).toBe(1 + 3 + 1 + 2 + 5);
    expect(clientSetupLine(setup)).toMatchObject({ agentId: "a", needs: 5 });
    expect(clientSetupLine(buildClientSetup(facts(), HEAD, USER)).needs).toBe(0);
  });

  it("keeps each item's group once it is done", () => {
    const items = buildAgentSetupItems(
      facts({ scope: { version: 1, signed: { byName: "Dana", at: "x", version: 1 } } }),
    );
    expect(items.find((i) => i.id === "scope")).toMatchObject({ holds: null, before: "trial" });
    expect(items.find((i) => i.id === "try")).toMatchObject({ holds: null, before: null });
  });
});

describe("the client's routes", () => {
  const all = [
    setupRoutes.portalAgentSetups,
    setupRoutes.portalAgentSetup,
    setupRoutes.portalAgentSetupSenders,
  ];
  it("are the portal's, with nothing of ours in them", () => {
    expect(checkRouteContract(Object.fromEntries(all.map((r, n) => [`r${n}`, r])))).toEqual([]);
    for (const r of all) {
      expect(routeFamily(r)).toBe("portal");
      expect(forbiddenPortalFields(r.response)).toEqual([]);
    }
    expect(setupRoutes.portalAgentSetup.roles).toEqual(["client_admin", "client_user"]);
    // Marking who sends work changes the client's directory: the admin's, or (AS7) whoever it
    // was sent to, which the handler checks.
    expect(setupRoutes.portalAgentSetupSenders.roles).toEqual(["client_admin", "client_user"]);
    // The back office's list stays the operator's.
    expect(setupRoutes.opsAgentSetupList.roles).toEqual(["operator"]);
  });
});
