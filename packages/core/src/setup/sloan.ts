// Sloan on each setup item (docs/agent-setup-plan.md §6, AS6). "Ask Sloan" on an item of the
// client's "Get <agent> ready" list opens the chat told which agent and which item it is about
// (`SetupAbout`, carried on the person's message). Sloan reads the item with its read-only setup
// tool (`SloanSetupItem`: the item's words, the seat's use in the agent's SOP, the client's people
// and who may sign, the answers so far: only what the portal shows this person) and may offer
// the item's possible answers as buttons (`SetupOffer`, stored on its answer).
//
// An offer is never Sloan's answer. What a button says and what it sends are made here, by code,
// from the client's own list and people (never from model text), and a click calls the item's own
// portal route as the person, marked `fromSloan` so the item records it as theirs, "chosen in a
// chat with Sloan". Sloan never connects a tool, signs the scope or fills an item itself; for a
// seat that signs only the client admin's click counts (the route's own rule).
// Pure: apps/api gathers the list and the people.

import { z } from "zod";
import { isUuid } from "../ids";
import { AgentStage } from "../lifecycle/stage";
import { SetupListStateIs } from "./agent-list";
import { ClientSetupItem } from "./client-list";
import { SetupItemId } from "./item";

const Id = z.string().refine((v) => isUuid(v), "not an id");

/** What a message to Sloan is about: one item of one agent's setup list. */
export const SetupAbout = z.strictObject({ agentId: Id, itemId: SetupItemId });
export type SetupAbout = z.infer<typeof SetupAbout>;

/** At most this many buttons on one answer. */
export const SETUP_OFFER_MAX = 4;

const Ids = z.array(Id).max(10);

/** The kinds of answer Sloan may offer as a button. */
export const SETUP_OPTION_KINDS = ["seat", "value", "confirm", "senders", "open"] as const;

/**
 * One answer Sloan may offer, by what it is, never by its words: the people (by id) for a seat
 * or "who sends it work", one of a question's own options (or its suggestion), a yes for a
 * confirm or the account check, or "Someone else" (opens the item on the list).
 */
export const SetupOption = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("seat"),
    userIds: Ids.optional(),
    /** Absent: the backups stay as they are; empty: "no backup". */
    backupUserIds: Ids.optional(),
    contactIds: Ids.optional(),
  }),
  z.strictObject({ kind: z.literal("value"), value: z.string().trim().min(1).max(300) }),
  z.strictObject({ kind: z.literal("confirm") }),
  z.strictObject({
    kind: z.literal("senders"),
    userIds: Ids.optional(),
    contactIds: Ids.optional(),
  }),
  z.strictObject({ kind: z.literal("open") }),
]);
export type SetupOption = z.infer<typeof SetupOption>;

/** The buttons on one of Sloan's answers: for one item of one agent. */
export const SetupOffer = z.strictObject({
  agentId: Id,
  itemId: SetupItemId,
  options: z.array(SetupOption).min(1).max(SETUP_OFFER_MAX),
});
export type SetupOffer = z.infer<typeof SetupOffer>;

/**
 * Sent with an answer chosen in a chat with Sloan, on the item's own route: the item, and Sloan's
 * answer the button was on. The route does what it always does, then records how.
 */
export const SetupFromSloan = z.strictObject({
  agentId: Id,
  itemId: SetupItemId,
  messageId: Id,
});
export type SetupFromSloan = z.infer<typeof SetupFromSloan>;

/** `agent.stage_state.setupChosen[itemId]`: an item last answered from a chat with Sloan. */
export const SetupChoiceMark = z.object({
  how: z.literal("sloan"),
  by: z.string().nullable(),
  byName: z.string().nullable(),
  at: z.string().min(1),
  messageId: z.string().nullable(),
});
export type SetupChoiceMark = z.infer<typeof SetupChoiceMark>;

/** The stage-state key the marks are kept under (operational, never in a version). */
export const SETUP_CHOSEN_KEY = "setupChosen";

/** The marks kept on an agent's stage state, read leniently. */
export function setupChoiceMarks(stageState: unknown): Record<string, SetupChoiceMark> {
  const raw = (stageState as Record<string, unknown> | null | undefined)?.[SETUP_CHOSEN_KEY];
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, SetupChoiceMark> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const m = SetupChoiceMark.safeParse(v);
    if (m.success) out[id] = m.data;
  }
  return out;
}

/** The stage state with one item's mark set, or cleared (null). */
export function withSetupChoice<T extends Record<string, unknown>>(
  stageState: T,
  itemId: string,
  mark: SetupChoiceMark | null,
): T {
  const marks = { ...setupChoiceMarks(stageState) };
  if (mark) marks[itemId] = mark;
  else delete marks[itemId];
  return { ...stageState, [SETUP_CHOSEN_KEY]: marks };
}

/** What a click calls: the item's own portal route and its body. */
export const SetupOptionCall = z.discriminatedUnion("route", [
  z.object({
    route: z.literal("seat"),
    role: z.string(),
    body: z.object({
      userIds: z.array(z.string()).optional(),
      backupUserIds: z.array(z.string()).optional(),
      contactIds: z.array(z.string()).optional(),
    }),
  }),
  z.object({
    route: z.literal("item"),
    itemId: z.string(),
    body: z.object({ value: z.string().optional() }),
  }),
  z.object({ route: z.literal("account"), connector: z.string() }),
  z.object({
    route: z.literal("senders"),
    itemId: z.string(),
    body: z.object({
      userIds: z.array(z.string()).optional(),
      contactIds: z.array(z.string()).optional(),
    }),
  }),
  z.object({ route: z.literal("open") }),
]);
export type SetupOptionCall = z.infer<typeof SetupOptionCall>;

/** One button, in parts the screen words in the reader's language. */
export const SetupOfferChoice = z.object({
  kind: z.enum(["seat", "value", "confirm", "account", "senders", "open"]),
  /** Who, by name (a seat, who sends it work). */
  names: z.array(z.string()),
  /** A seat's backups by name; empty: "no backup"; null: not said. */
  backups: z.array(z.string()).nullable(),
  /** The answer (a question), or the company (the account check). */
  value: z.string().nullable(),
  call: SetupOptionCall,
});
export type SetupOfferChoice = z.infer<typeof SetupOfferChoice>;

/** An offer as the person reading the conversation sees it. */
export const SetupOfferView = z.object({
  agentId: z.string(),
  itemId: z.string(),
  /** The agent's and the item's names, for "About: …". */
  agent: z.string(),
  item: z.string(),
  itemKind: z.string(),
  /** The item is done or not needed now: the buttons are gone. */
  settled: z.boolean(),
  /** Whether this person's click counts: who may answer the item (§5.3). */
  canChoose: z.boolean(),
  /** Only the client admin may answer it (a seat that signs). */
  adminOnly: z.boolean(),
  choices: z.array(SetupOfferChoice),
});
export type SetupOfferView = z.infer<typeof SetupOfferView>;

/** The client's people, as the item's own answer would pick them. */
export interface SetupPeople {
  team: { id: string; name: string; admin: boolean; canSign: boolean }[];
  directory: { id: string; name: string }[];
}

/** What Sloan reads about one item (its read-only setup tool). */
export const SloanSetupItem = z.object({
  agent: z.object({
    id: z.string(),
    name: z.string(),
    about: z.string().nullable(),
    stage: AgentStage.nullable(),
  }),
  item: ClientSetupItem,
  /** The rest of this person's list in a line each: where each stands and who did it. */
  list: z.array(
    z.object({
      id: z.string(),
      what: z.string(),
      state: SetupListStateIs,
      who: z.string().nullable(),
      waitingOn: z.string().nullable(),
    }),
  ),
  /** A seat's use in the agent's SOP: the agent's purpose, and each step that names the seat. */
  seat: z
    .object({
      purpose: z.string().nullable(),
      steps: z.array(z.object({ step: z.string(), does: z.string(), note: z.string().nullable() })),
    })
    .nullable(),
  /** The client's team (who is an admin, who may sign) and directory, as the item picks them. */
  people: z.object({
    team: z.array(
      z.object({ id: z.string(), name: z.string(), admin: z.boolean(), canSign: z.boolean() }),
    ),
    directory: z.array(z.object({ id: z.string(), name: z.string() })),
  }),
  /** What account.setup_reply may offer for this item, by option kind; empty: no buttons. */
  offers: z.array(z.enum(SETUP_OPTION_KINDS)),
  /** The person asking: whether their click counts on it. */
  asker: z.object({ admin: z.boolean(), canSign: z.boolean(), canAnswer: z.boolean() }),
});
export type SloanSetupItem = z.infer<typeof SloanSetupItem>;

/** The option kinds an item takes. */
export function offerKinds(item: ClientSetupItem): SetupOption["kind"][] {
  const a = item.answer;
  switch (a.kind) {
    case "seat":
      return ["seat", "open"];
    case "senders":
      return a.pickable ? ["senders", "open"] : [];
    case "account":
      return ["confirm", "open"];
    case "question":
      if (a.row.kind === "confirm") return ["confirm", "open"];
      if (a.row.kind === "answer" && (a.row.options?.length || a.row.suggested)) {
        return ["value", "open"];
      }
      return ["open"];
    default:
      // Sloan never connects a tool, tries, signs the scope or sends the test message: those
      // are done on the item.
      return [];
  }
}

const SEAT_WORDS = { signs: "signs", answers: "answers", told: "is told", reached: "is reached" };

/** One option checked against the item and the client's people; a choice, or why not. */
function choiceOf(
  option: SetupOption,
  item: ClientSetupItem,
  people: SetupPeople,
): SetupOfferChoice | string {
  const a = item.answer;
  if (!offerKinds(item).includes(option.kind)) {
    return `"${item.what}" takes no ${option.kind} option`;
  }
  const team = new Map(people.team.map((p) => [p.id, p]));
  const directory = new Map(people.directory.map((p) => [p.id, p]));
  const base = { names: [] as string[], backups: null, value: null };
  switch (option.kind) {
    case "open":
      return { kind: "open", ...base, call: { route: "open" } };
    case "seat": {
      if (a.kind !== "seat") return "not a seat";
      const userIds = [...new Set(option.userIds ?? [])];
      const backupUserIds = option.backupUserIds ? [...new Set(option.backupUserIds)] : undefined;
      const contactIds = [...new Set(option.contactIds ?? [])];
      if (userIds.length + contactIds.length === 0) return "a seat option names someone";
      for (const id of [...userIds, ...(backupUserIds ?? [])]) {
        const p = team.get(id);
        if (!p) return "someone in it isn't on the client's team";
        // DECISION: a seat that signs takes only people who may sign, as its editor offers them.
        if (a.seat === "signs" && !p.canSign) return `${p.name} can't sign here`;
      }
      if (contactIds.length > 0) {
        if (a.seat === "signs" || a.seat === "answers") {
          return `a seat that ${SEAT_WORDS[a.seat]} takes people on the team only`;
        }
        for (const id of contactIds)
          if (!directory.has(id)) return "a contact isn't in the directory";
      }
      return {
        kind: "seat",
        names: [
          ...userIds.map((id) => team.get(id)?.name ?? id),
          ...contactIds.map((id) => directory.get(id)?.name ?? id),
        ],
        backups: backupUserIds ? backupUserIds.map((id) => team.get(id)?.name ?? id) : null,
        value: null,
        call: {
          route: "seat",
          role: a.role,
          body: {
            ...(userIds.length > 0 || contactIds.length === 0 ? { userIds } : {}),
            ...(backupUserIds ? { backupUserIds } : {}),
            ...(contactIds.length > 0 ? { contactIds } : {}),
          },
        },
      };
    }
    case "senders": {
      if (a.kind !== "senders" || !a.pickable) return "who sends it work isn't picked here";
      const userIds = [...new Set(option.userIds ?? [])];
      const contactIds = [...new Set(option.contactIds ?? [])];
      if (userIds.length + contactIds.length === 0) return "a senders option names someone";
      for (const id of userIds) if (!team.has(id)) return "someone isn't on the client's team";
      for (const id of contactIds)
        if (!directory.has(id)) return "a contact isn't in the directory";
      return {
        kind: "senders",
        names: [
          ...userIds.map((id) => team.get(id)?.name ?? id),
          ...contactIds.map((id) => directory.get(id)?.name ?? id),
        ],
        backups: null,
        value: null,
        call: {
          route: "senders",
          itemId: item.id,
          body: {
            ...(userIds.length > 0 ? { userIds } : {}),
            ...(contactIds.length > 0 ? { contactIds } : {}),
          },
        },
      };
    }
    case "confirm":
      if (a.kind === "account") {
        return {
          kind: "account",
          ...base,
          value: a.account,
          call: { route: "account", connector: a.connector },
        };
      }
      if (a.kind === "question" && a.row.kind === "confirm") {
        return { kind: "confirm", ...base, call: { route: "item", itemId: a.row.id, body: {} } };
      }
      return "nothing to confirm";
    case "value": {
      if (a.kind !== "question" || a.row.kind !== "answer") return "not a question";
      // DECISION: Sloan offers one of the question's own options, or its suggestion; any other
      // answer is typed on the item, so a button never records words the client didn't see
      // offered by the item itself.
      const value = option.value.trim();
      const allowed = a.row.options ?? (a.row.suggested ? [a.row.suggested] : []);
      const match = allowed.find((o) => o.trim().toLowerCase() === value.toLowerCase());
      if (!match) return `"${value}" isn't one of its answers`;
      return {
        kind: "value",
        ...base,
        value: match,
        call: { route: "item", itemId: a.row.id, body: { value: match } },
      };
    }
  }
}

/** An offer's buttons for one reader, and the options dropped with why. */
export function setupOfferChoices(
  offer: Pick<SetupOffer, "options">,
  item: ClientSetupItem,
  people: SetupPeople,
): { choices: SetupOfferChoice[]; problems: string[] } {
  const choices: SetupOfferChoice[] = [];
  const problems: string[] = [];
  for (const o of offer.options) {
    const c = choiceOf(o, item, people);
    if (typeof c === "string") problems.push(c);
    else if (!choices.some((x) => JSON.stringify(x.call) === JSON.stringify(c.call))) {
      choices.push(c);
    }
  }
  return { choices, problems };
}

const settled = (i: Pick<ClientSetupItem, "state">) =>
  i.state.is === "done" || i.state.is === "not_needed";

/** An offer as the reader sees it, read against their list now; null if the item is gone. */
export function setupOfferView(
  offer: SetupOffer,
  setup: { name: string; items: readonly ClientSetupItem[] },
  people: SetupPeople,
): SetupOfferView | null {
  const item = setup.items.find((i) => i.id === offer.itemId);
  if (!item) return null;
  const done = settled(item);
  const { choices } = done ? { choices: [] } : setupOfferChoices(offer, item, people);
  return {
    agentId: offer.agentId,
    itemId: item.id,
    agent: setup.name,
    item: item.what,
    itemKind: item.kind,
    settled: done,
    canChoose: !done && item.canAnswer,
    adminOnly: item.adminOnly,
    choices,
  };
}

/** Sloan's view of one item for the person asking. */
export function sloanSetupItem(
  setup: {
    agentId: string;
    name: string;
    about: string | null;
    stage: AgentStage | null;
    items: readonly ClientSetupItem[];
    viewer: { admin: boolean; canSign: boolean };
  },
  itemId: string,
  people: SetupPeople,
  seat: SloanSetupItem["seat"],
): SloanSetupItem | null {
  const item = setup.items.find((i) => i.id === itemId);
  if (!item) return null;
  return {
    agent: { id: setup.agentId, name: setup.name, about: setup.about, stage: setup.stage },
    item,
    list: setup.items
      .filter((i) => i.id !== item.id)
      .map((i) => ({
        id: i.id,
        what: i.what,
        state: i.state.is,
        who: i.state.who,
        waitingOn: i.state.waitingOn,
      })),
    seat: item.kind === "seat" ? seat : null,
    people: {
      team: people.team.slice(0, 50),
      directory: people.directory.slice(0, 50),
    },
    offers: settled(item) || !item.canAnswer ? [] : offerKinds(item),
    asker: { ...setup.viewer, canAnswer: item.canAnswer },
  };
}
