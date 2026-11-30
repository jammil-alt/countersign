// Sloan on each setup item (docs/agent-setup-plan.md §6, AS6): what Sloan reads about an item, the
// answers it may offer as buttons (checked against the client's own list and people, worded and
// sent by code), who may click one, and the item recording it as "chosen in a chat with Sloan".
import { describe, expect, it } from "vitest";
import { type AgentSetupFacts, buildAgentSetupItems } from "./agent-list";
import { buildClientSetup, type ClientSetupViewer } from "./client-list";
import {
  offerKinds,
  type SetupOffer,
  type SetupPeople,
  SetupOption,
  setupChoiceMarks,
  setupOfferChoices,
  setupOfferView,
  sloanSetupItem,
  withSetupChoice,
} from "./sloan";

const A = "11111111-1111-4111-8111-111111111111";
const LUIS = "22222222-2222-4222-8222-222222222222";
const DANA = "33333333-3333-4333-8333-333333333333";
const TOM = "44444444-4444-4444-8444-444444444444";
const MARK = "55555555-5555-4555-8555-555555555555";

const ADMIN: ClientSetupViewer = { role: "client_admin", canSign: true, name: "Dana Reyes" };
const USER: ClientSetupViewer = { role: "client_user", canSign: true, name: "Luis Ortega" };
const HEAD = {
  agentId: A,
  name: "Receipt coding",
  about: "Codes your team's receipts into QuickBooks.",
  stage: "bench" as const,
  lead: { name: "Ana Navarro" },
};
const PEOPLE: SetupPeople = {
  team: [
    { id: DANA, name: "Dana Reyes", admin: true, canSign: true },
    { id: LUIS, name: "Luis Ortega", admin: false, canSign: true },
    { id: TOM, name: "Tom Baker", admin: false, canSign: false },
  ],
  directory: [{ id: MARK, name: "Mark Lee" }],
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
    ],
    packsOff: [],
    current: null,
    checks: { steps: 9, problems: [] },
    test: { version: 1, passed: null, going: null, failed: null, earlier: false },
    seats: [
      {
        role: "approver",
        label: "Who approves purchases?",
        required: true,
        kind: "signs",
        who: [],
      },
      { role: "watcher", label: "Who is told?", required: false, kind: "told", who: [] },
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
    inbound: [],
    setup: {
      items: [
        {
          id: "cutoff",
          label: "When does your month close?",
          kind: "answer",
          hint: "",
          guards: "trial",
          done: false,
          byConnection: false,
          setsValue: false,
          suggested: null,
          options: ["The 1st", "The 15th"],
          min: null,
          max: null,
          connector: null,
          value: null,
          files: 0,
          byName: null,
          side: null,
          at: null,
        },
        {
          id: "codes",
          label: "Your expense codes are in QuickBooks",
          kind: "confirm",
          hint: "",
          guards: "trial",
          done: false,
          byConnection: false,
          setsValue: false,
          suggested: null,
          options: null,
          min: null,
          max: null,
          connector: null,
          value: null,
          files: 0,
          byName: null,
          side: null,
          at: null,
        },
      ],
      holds: { trial: "", live: "" },
      done: 0,
      total: 2,
    },
    scope: { version: 1, signed: null },
    tries: { count: 0, max: 3, last: null },
    ...over,
  };
}

const setupFor = (viewer: ClientSetupViewer, over: Partial<AgentSetupFacts> = {}) =>
  buildClientSetup(facts(over), HEAD, viewer);
const itemOf = (viewer: ClientSetupViewer, id: string) => {
  const item = setupFor(viewer).items.find((i) => i.id === id);
  if (!item) throw new Error(`no ${id}`);
  return item;
};

describe("what Sloan may offer", () => {
  it("offers people for a seat, an item's own answers, a yes, never a connect, a try or the scope", () => {
    const kinds = Object.fromEntries(
      setupFor(ADMIN).items.map((i) => [i.id, offerKinds(i)] as const),
    );
    expect(kinds).toMatchObject({
      "seat-approver": ["seat", "open"],
      "senders-main.t1": ["senders", "open"],
      "account-qbo": ["confirm", "open"],
      cutoff: ["value", "open"],
      codes: ["confirm", "open"],
      scope: [],
      try: [],
    });
  });

  it("words and sends each button from the client's own people, never the model's text", () => {
    const seat = itemOf(ADMIN, "seat-approver");
    const { choices, problems } = setupOfferChoices(
      {
        options: [
          { kind: "seat", userIds: [LUIS], backupUserIds: [DANA] },
          { kind: "seat", userIds: [LUIS], backupUserIds: [] },
          { kind: "open" },
        ],
      },
      seat,
      PEOPLE,
    );
    expect(problems).toEqual([]);
    expect(choices).toEqual([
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
    ]);
  });

  it("drops what the item doesn't take: someone who can't sign, a stranger, an answer it hasn't", () => {
    const seat = itemOf(ADMIN, "seat-approver");
    expect(
      setupOfferChoices(
        {
          options: [
            { kind: "seat", userIds: [TOM] },
            { kind: "seat", userIds: ["66666666-6666-4666-8666-666666666666"] },
            { kind: "seat", contactIds: [MARK] },
            { kind: "value", value: "The 1st" },
          ],
        },
        seat,
        PEOPLE,
      ),
    ).toEqual({
      choices: [],
      problems: [
        "Tom Baker can't sign here",
        "someone in it isn't on the client's team",
        "a seat that signs takes people on the team only",
        '"Who approves purchases?" takes no value option',
      ],
    });
    // A seat that is told takes the directory too.
    const told = itemOf(ADMIN, "seat-watcher");
    expect(
      setupOfferChoices({ options: [{ kind: "seat", contactIds: [MARK] }] }, told, PEOPLE).choices,
    ).toMatchObject([{ names: ["Mark Lee"], call: { body: { contactIds: [MARK] } } }]);
    // A question's answer is one of its own options, as the item words it.
    const cutoff = itemOf(ADMIN, "cutoff");
    expect(
      setupOfferChoices(
        {
          options: [
            { kind: "value", value: "the 15th" },
            { kind: "value", value: "Whenever you like" },
          ],
        },
        cutoff,
        PEOPLE,
      ),
    ).toEqual({
      choices: [
        {
          kind: "value",
          names: [],
          backups: null,
          value: "The 15th",
          call: { route: "item", itemId: "cutoff", body: { value: "The 15th" } },
        },
      ],
      problems: ['"Whenever you like" isn\'t one of its answers'],
    });
    // The account check's yes names the company and calls the account check.
    expect(
      setupOfferChoices({ options: [{ kind: "confirm" }] }, itemOf(ADMIN, "account-qbo"), PEOPLE)
        .choices,
    ).toEqual([
      {
        kind: "account",
        names: [],
        backups: null,
        value: "Hartley Millwork LLC",
        call: { route: "account", connector: "qbo" },
      },
    ]);
  });

  it("is read for the person: only the admin's click counts on a seat that signs; done, no buttons", () => {
    const offer: SetupOffer = {
      agentId: A,
      itemId: "seat-approver",
      options: [{ kind: "seat", userIds: [LUIS] }],
    };
    const admin = setupOfferView(offer, setupFor(ADMIN), PEOPLE);
    expect(admin).toMatchObject({
      agent: "Receipt coding",
      item: "Who approves purchases?",
      settled: false,
      canChoose: true,
      adminOnly: true,
    });
    expect(admin?.choices).toHaveLength(1);
    expect(setupOfferView(offer, setupFor(USER), PEOPLE)).toMatchObject({
      canChoose: false,
      adminOnly: true,
    });
    const filled = setupFor(ADMIN, {
      seats: [
        {
          role: "approver",
          label: "Who approves purchases?",
          required: true,
          kind: "signs",
          who: ["Luis Ortega"],
        },
      ],
    });
    expect(setupOfferView(offer, filled, PEOPLE)).toMatchObject({
      settled: true,
      canChoose: false,
      choices: [],
    });
    expect(setupOfferView({ ...offer, itemId: "gone" }, filled, PEOPLE)).toBeNull();
  });

  it("takes options by what they are, never free words", () => {
    expect(SetupOption.safeParse({ kind: "seat", label: "Luis" }).success).toBe(false);
    expect(SetupOption.safeParse({ kind: "connect" }).success).toBe(false);
  });
});

describe("what Sloan reads about an item", () => {
  it("is the item for the person, the rest of their list, the people and what it may offer", () => {
    const seat = {
      words: "Signs each purchase.",
      steps: [{ step: "step 4", does: "approves", note: null }],
    };
    const view = sloanSetupItem(setupFor(USER), "seat-approver", PEOPLE, seat);
    expect(view).toMatchObject({
      agent: { id: A, name: "Receipt coding" },
      item: { id: "seat-approver", adminOnly: true, canAnswer: false },
      seat,
      offers: [],
      asker: { admin: false, canSign: true, canAnswer: false },
    });
    expect(view?.list.map((i) => i.id)).toContain("account-qbo");
    expect(view?.list.map((i) => i.id)).not.toContain("seat-approver");
    expect(sloanSetupItem(setupFor(ADMIN), "seat-approver", PEOPLE, seat)?.offers).toEqual([
      "seat",
      "open",
    ]);
    expect(sloanSetupItem(setupFor(ADMIN), "account-qbo", PEOPLE, seat)?.seat).toBeNull();
    expect(sloanSetupItem(setupFor(ADMIN), "nope", PEOPLE, null)).toBeNull();
    // Nothing of ours: the agent's version, prompts, models or cost never appear.
    expect(JSON.stringify(view)).not.toMatch(/prompt|instructions|model|cost|bundle/i);
  });
});

describe("chosen in a chat with Sloan", () => {
  it("is kept on the stage state and read on the item as the person's own answer", () => {
    const state = withSetupChoice({ trial: undefined }, "seat-approver", {
      how: "sloan",
      by: DANA,
      byName: "Dana Reyes",
      at: "2026-11-30T10:00:00Z",
      messageId: null,
    });
    const marks = setupChoiceMarks(state);
    expect(Object.keys(marks)).toEqual(["seat-approver"]);
    expect(setupChoiceMarks(withSetupChoice(state, "seat-approver", null))).toEqual({});

    const chosen = { "seat-approver": { byName: "Dana Reyes", at: "2026-11-30T10:00:00Z" } };
    const filled = facts({
      chosen,
      seats: [
        {
          role: "approver",
          label: "Who approves purchases?",
          required: true,
          kind: "signs",
          who: ["Luis Ortega"],
        },
      ],
    });
    const item = buildAgentSetupItems(filled).find((i) => i.id === "seat-approver");
    expect(item?.state).toMatchObject({
      is: "done",
      by: "client",
      how: "sloan",
      who: "Dana Reyes",
    });
    // Open items, and what the platform did on its own, keep their own state.
    const open = buildAgentSetupItems(facts({ chosen })).find((i) => i.id === "seat-approver");
    expect(open?.state.how).toBeNull();
    const auto = buildAgentSetupItems(
      facts({ chosen: { "connect-qbo": chosen["seat-approver"] } }),
    );
    expect(auto.find((i) => i.id === "connect-qbo")?.state.how).toBe("auto");
  });
});
