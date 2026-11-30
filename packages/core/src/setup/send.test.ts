// Sending setup items to a colleague (docs/agent-setup-plan.md §7, AS7): what waits on whom once
// sent, "Done by Mark", Send again after two days, who may be sent what, the email's words (the
// same in the sheet and the email), and the routes the portal reaches with nothing of ours.
import { describe, expect, it } from "vitest";
import { checkRouteContract, forbiddenPortalFields, routeFamily } from "../api/contract";
import { setupRoutes } from "../api/setup";
import { renderSetupSendEmail } from "../email/setup-send";
import { type AgentSetupFacts, buildAgentSetupItems, type SentFact } from "./agent-list";
import {
  buildClientSetup,
  type ClientSetupViewer,
  clientSetupItems,
  clientSetupLine,
} from "./client-list";
import { canSendAgain, SetupSendBody, sentence, setupSendWords } from "./send";

const NOW = new Date("2026-12-02T12:00:00Z");
const ADMIN: ClientSetupViewer = {
  role: "client_admin",
  canSign: true,
  name: "Dana Reyes",
  userId: "u-dana",
  now: NOW,
};
const MARK: ClientSetupViewer = {
  role: "client_user",
  canSign: true,
  name: "Mark Lee",
  userId: "u-mark",
  now: NOW,
};
const TO_MARK: SentFact = {
  userId: "u-mark",
  name: "Mark Lee",
  at: "2026-11-30T09:00:00Z",
  byName: "Dana Reyes",
};

function facts(over: Partial<AgentSetupFacts> = {}): AgentSetupFacts {
  return {
    clientName: "Hartley Millwork",
    agentName: "Receipt coding",
    firstWorkflow: "main",
    copy: { template: null, templateVersion: null, at: null, byName: null },
    area: { area: "purchasing", how: "declared", name: "Purchasing" },
    tools: [
      {
        connector: "gmail",
        name: "Gmail",
        linked: null,
        connected: 0,
        any: 0,
        gaps: [],
        checklist: null,
        account: null,
        askedOf: null,
        personal: true,
      },
      {
        connector: "qbo",
        name: "QuickBooks",
        linked: null,
        connected: 0,
        any: 0,
        gaps: [],
        checklist: null,
        account: null,
        askedOf: null,
      },
    ],
    packsOff: [],
    current: null,
    checks: { steps: 3, problems: [] },
    test: { version: 1, passed: null, going: null, failed: null, earlier: false },
    seats: [
      {
        role: "helper",
        label: "Who answers its questions?",
        required: true,
        kind: "answers",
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
      { channel: "email", address: "receipts@hartley.example.com", ready: "yes", received: null },
    ],
    setup: null,
    scope: { version: 1, signed: null },
    ...over,
  };
}

describe("an item sent to a colleague", () => {
  it("waits on them, since it was sent, on both sides", () => {
    const f = facts({ sent: { "senders-main.t1": TO_MARK } });
    const ours = buildAgentSetupItems(f).find((i) => i.id === "senders-main.t1");
    expect(ours?.state).toMatchObject({
      is: "waiting",
      waitingOn: "Mark Lee",
      since: TO_MARK.at,
    });
    const dana = clientSetupItems(f, ADMIN).find((i) => i.id === "senders-main.t1");
    expect(dana).toMatchObject({
      state: { is: "waiting", waitingOn: "Mark Lee" },
      sent: { to: "Mark Lee", toMe: false, by: "Dana Reyes", again: true },
      canAnswer: true,
    });
    // To Mark it is his to do, not something he waits on.
    const mark = clientSetupItems(f, MARK).find((i) => i.id === "senders-main.t1");
    expect(mark).toMatchObject({
      state: { is: "todo", waitingOn: null },
      sent: { toMe: true },
      canAnswer: true,
      canSend: true,
    });
  });

  it("is done by them once done, unless the item says who did it", () => {
    const f = facts({
      sent: { "senders-main.t1": TO_MARK, "inbound-email": TO_MARK },
      senders: [{ ...facts().senders[0], matches: 3 } as AgentSetupFacts["senders"][number]],
      inbound: [
        {
          channel: "email",
          address: "receipts@hartley.example.com",
          ready: "yes",
          received: { at: "2026-12-01T10:00:00Z", fromName: "Tom Baker" },
        },
      ],
    });
    const items = clientSetupItems(f, ADMIN);
    expect(items.find((i) => i.id === "senders-main.t1")).toMatchObject({
      state: { is: "done", who: "Mark Lee", by: "client" },
      sent: { again: false },
      canSend: false,
    });
    expect(items.find((i) => i.id === "inbound-email")?.state).toMatchObject({
      is: "done",
      who: "Tom Baker",
    });
  });

  it("counts on Home for the colleague, not for the sender", () => {
    const head = { agentId: "a", name: "Receipt coding", about: null, stage: null, lead: null };
    const f = facts({ sent: { "senders-main.t1": TO_MARK } });
    const dana = clientSetupLine(buildClientSetup(f, head, ADMIN)).needs;
    const before = clientSetupLine(buildClientSetup(facts(), head, ADMIN)).needs;
    expect(dana).toBe(before - 1);
    expect(clientSetupLine(buildClientSetup(f, head, MARK)).needs).toBe(1);
  });

  it("can be sent again after two days without progress", () => {
    expect(canSendAgain("2026-11-30T12:00:00Z", NOW)).toBe(true);
    expect(canSendAgain("2026-12-01T12:00:01Z", NOW)).toBe(false);
    expect(canSendAgain("not a date", NOW)).toBe(false);
    const today = facts({ sent: { "senders-main.t1": { ...TO_MARK, at: NOW.toISOString() } } });
    expect(
      clientSetupItems(today, ADMIN).find((i) => i.id === "senders-main.t1")?.sent?.again,
    ).toBe(false);
  });

  it("goes to admins only where only an admin can answer it", () => {
    const items = clientSetupItems(facts(), ADMIN);
    const to = Object.fromEntries(items.map((i) => [i.id, i.sendTo]));
    expect(to).toMatchObject({
      "connect-gmail": "anyone",
      "connect-qbo": "admins",
      "seat-helper": "admins",
      "senders-main.t1": "anyone",
      "inbound-email": "anyone",
    });
    // Sent to Mark, an admin's item stays the admin's to answer.
    const f = facts({ sent: { "connect-qbo": TO_MARK, "connect-gmail": TO_MARK } });
    const mark = clientSetupItems(f, MARK);
    expect(mark.find((i) => i.id === "connect-qbo")?.canAnswer).toBe(false);
    expect(mark.find((i) => i.id === "connect-gmail")?.canAnswer).toBe(true);
    // A client user passes on only what they may answer.
    expect(mark.filter((i) => i.canSend).map((i) => i.id)).toEqual(["connect-gmail"]);
  });

  it("is listed in the email by its own words", () => {
    const items = clientSetupItems(facts(), ADMIN);
    const mail = Object.fromEntries(items.map((i) => [i.id, i.mail]));
    expect(mail).toMatchObject({
      "connect-qbo":
        "Connect QuickBooks. You sign in to QuickBooks yourself; we never see your password.",
      "senders-main.t1": "Say who on the team sends it work.",
      "inbound-email": "Send one test email to receipts@hartley.example.com.",
      "seat-helper": "Who answers its questions?",
    });
  });
});

describe("the email", () => {
  const input = {
    askedBy: "Dana Reyes",
    to: "Mark Lee",
    agent: "Receipt coding",
    about: "It codes your team's receipts into QuickBooks",
    lines: ["Say who on the team sends it work.", "Send one test email to r@x.example.com"],
    minutes: 4,
    note: "You know who's on the road. Thanks.",
    lead: "Ana Navarro",
  };

  it("says who asked, what for, and lists each item", () => {
    const w = setupSendWords(input);
    expect(w.subject).toBe("Dana asked you to help set up Receipt coding");
    expect(w.greeting).toBe("Hi Mark,");
    expect(w.intro).toBe(
      "Dana asked you to help set up Receipt coding, a Mezonas agent. It codes your team's receipts into QuickBooks. It needs 2 things from you, about 4 minutes:",
    );
    expect(w.lines[1]).toBe("Send one test email to r@x.example.com.");
    expect(w.note).toEqual({ from: "Dana", text: "You know who's on the road. Thanks." });
    expect(w.footer).toContain("Ana Navarro, your Mezonas lead");
    expect(setupSendWords({ ...input, lines: ["One"], note: "  ", lead: null })).toMatchObject({
      intro: expect.stringContaining("It needs 1 thing from you"),
      note: null,
      footer: "Questions on any item? Ask Sloan there.",
    });
  });

  it("renders in the branded layout, from the lead, with the button to their items", () => {
    const r = renderSetupSendEmail({
      ...input,
      locale: "en",
      link: "https://app.mezonas.test/getting-started/agents/a/mine",
      origin: "https://app.mezonas.test",
    });
    expect(r.subject).toBe("Dana asked you to help set up Receipt coding");
    expect(r.text).toContain("Say who on the team sends it work.");
    expect(r.text).toContain("You know who's on the road. Thanks.");
    expect(r.text).toContain("https://app.mezonas.test/getting-started/agents/a/mine");
    expect(r.html).toContain("Open your items");
    expect(r.text).not.toMatch(/!/);
  });

  it("keeps a sentence's own stop", () => {
    expect(sentence("Who signs?")).toBe("Who signs?");
    expect(sentence(" Connect it ")).toBe("Connect it.");
  });
});

describe("the routes", () => {
  const all = [setupRoutes.portalAgentSetupSendPeople, setupRoutes.portalAgentSetupSend];
  it("are the portal's, with nothing of ours in them", () => {
    expect(checkRouteContract(Object.fromEntries(all.map((r, n) => [`r${n}`, r])))).toEqual([]);
    for (const r of all) {
      expect(routeFamily(r)).toBe("portal");
      expect(forbiddenPortalFields(r.response)).toEqual([]);
      expect(r.roles).toEqual(["client_admin", "client_user"]);
    }
  });

  it("take one to twenty items and one person", () => {
    const ok = { itemIds: ["scope"], to: { userId: "4f0c2a8e-3b1d-4c5e-9f6a-7b8c9d0e1f2a" } };
    expect(SetupSendBody.safeParse(ok).success).toBe(true);
    expect(SetupSendBody.safeParse({ ...ok, itemIds: [] }).success).toBe(false);
    expect(
      SetupSendBody.safeParse({ ...ok, to: { name: "Mark", email: "Mark@Example.com" } }).data?.to,
    ).toEqual({ name: "Mark", email: "mark@example.com" });
    expect(SetupSendBody.safeParse({ ...ok, to: { name: "Mark", email: "nope" } }).success).toBe(
      false,
    );
  });
});
