// "Get <agent> ready": the client's side of an agent's setup list (docs/agent-setup-plan.md §5,
// AS5). The same items the back office's "Get it live" list holds (`buildAgentSetupItems`), only
// the client's, each a question in the client's words with its answer in place: connect a tool,
// the right company, a seat, who sends it work, one test message, a question of the template's,
// a try, the scope. What is ours never shows; neither does anything of the agent's version beyond
// the items' own words (invariant 11: no bundle, instructions, prompts, models or cost).
//
// Who may answer (§5.3): the client admin anything; a client user what was sent to them (AS7)
// and reads the rest; a viewer reads. Only the admin fills a seat that signs or signs the scope.
// Pure: apps/api gathers the facts and the person reading.

import { z } from "zod";
import { AgentStage } from "../lifecycle/stage";
import { SeatKind } from "../reach/rules";
import {
  type AgentSetupFacts,
  buildAgentSetupItems,
  SetupListHow,
  type SetupListItem,
  SetupListKind,
  SetupListStateIs,
  sendersItemId,
} from "./agent-list";
import { canSendAgain, sentence } from "./send";
import { SetupRowView } from "./view";

/** The groups the client's list shows its items in. */
export const CLIENT_SETUP_GROUPS = ["trial", "live", "optional"] as const;
export const ClientSetupGroup = z.enum(CLIENT_SETUP_GROUPS);
export type ClientSetupGroup = z.infer<typeof ClientSetupGroup>;

/** An item's answer, by kind: what the screen shows in place and what it sends. */
export const ClientSetupAnswer = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("connect"),
    connector: z.string(),
    tool: z.string(),
    connected: z.boolean(),
  }),
  z.object({
    kind: z.literal("account"),
    connector: z.string(),
    tool: z.string(),
    account: z.string(),
  }),
  z.object({
    kind: z.literal("seat"),
    role: z.string(),
    seat: SeatKind,
    required: z.boolean(),
    who: z.array(z.string()),
  }),
  z.object({
    kind: z.literal("senders"),
    /** Whether people can be picked here (the trigger takes a tag or a relationship). */
    pickable: z.boolean(),
    /** "employees", "people tagged cardholder": what a pick marks someone as. */
    marks: z.string().nullable(),
    /** The first few people it takes now, and how many in all. */
    people: z.array(z.string()),
    matches: z.number().int(),
  }),
  z.object({
    kind: z.literal("inbound"),
    channel: z.enum(["email", "sms", "whatsapp"]),
    address: z.string().nullable(),
    received: z.object({ at: z.string(), fromName: z.string().nullable() }).nullable(),
  }),
  z.object({ kind: z.literal("question"), row: SetupRowView }),
  z.object({
    kind: z.literal("try"),
    count: z.number().int(),
    max: z.number().int(),
    last: z.object({ title: z.string(), at: z.string(), byName: z.string().nullable() }).nullable(),
  }),
  z.object({
    kind: z.literal("scope"),
    signed: z.object({ byName: z.string().nullable(), at: z.string() }).nullable(),
  }),
]);
export type ClientSetupAnswer = z.infer<typeof ClientSetupAnswer>;

export const ClientSetupState = z.object({
  is: SetupListStateIs,
  /** Who did it, by name; null when we did (from our call), or nobody did yet. */
  who: z.string().nullable(),
  /** Done by us, for the client to check ("From our call"), or by the platform ("We set this"). */
  by: z.enum(["client", "us", "platform"]).nullable(),
  at: z.string().nullable(),
  how: SetupListHow.nullable(),
  /** `waiting`: on whom (someone else at the client) and since when. */
  waitingOn: z.string().nullable(),
  since: z.string().nullable(),
});
export type ClientSetupState = z.infer<typeof ClientSetupState>;

/** AS7: an item sent to a colleague: to whom, by whom, when, and whether it may be sent again. */
export const ClientSetupSent = z.object({
  to: z.string(),
  /** Sent to the person reading. */
  toMe: z.boolean(),
  by: z.string().nullable(),
  at: z.string(),
  /** Two days without progress: "Send again". */
  again: z.boolean(),
});
export type ClientSetupSent = z.infer<typeof ClientSetupSent>;

export const ClientSetupItem = z.object({
  /** The same id the back office's list holds (stable across versions). */
  id: z.string(),
  kind: SetupListKind,
  group: ClientSetupGroup,
  what: z.string(),
  why: z.string(),
  state: ClientSetupState,
  /** Whether the person reading may answer it here. */
  canAnswer: z.boolean(),
  /** Whether it may be sent to someone else (the tick box; AS7 sends it). */
  canSend: z.boolean(),
  /**
   * AS7: who may be sent it: anyone who can sign, or only an admin (a seat, the account check, a
   * tool only an admin connects), as the routes that answer them allow.
   */
  sendTo: z.enum(["anyone", "admins"]),
  /** AS7: the line the email lists it with, written by code from its words. */
  mail: z.string(),
  /** AS7: sent to a colleague; null when it wasn't. */
  sent: ClientSetupSent.nullable(),
  /** Only the client admin may answer it: a seat that signs, the scope. */
  adminOnly: z.boolean(),
  /** Roughly how long it takes, in minutes. */
  minutes: z.number().int(),
  answer: ClientSetupAnswer,
});
export type ClientSetupItem = z.infer<typeof ClientSetupItem>;

export const ClientAgentSetup = z.object({
  agentId: z.string(),
  name: z.string(),
  /** What it does, in the client's words (its client description). */
  about: z.string().nullable(),
  clientName: z.string(),
  stage: AgentStage.nullable(),
  /** The client's Mezonas lead, who writes the note at the top. */
  lead: z.object({ name: z.string() }).nullable(),
  items: z.array(ClientSetupItem),
  summary: z.object({
    /** Open items that hold the trial or going live. */
    open: z.number().int(),
    /** Open items before the trial, and all before the trial. */
    trialOpen: z.number().int(),
    trialTotal: z.number().int(),
    done: z.number().int(),
    total: z.number().int(),
    /** Roughly how long the open items take, in minutes. */
    minutes: z.number().int(),
  }),
  viewer: z.object({ admin: z.boolean(), canSign: z.boolean(), name: z.string().nullable() }),
});
export type ClientAgentSetup = z.infer<typeof ClientAgentSetup>;

/** One agent being set up, for Home's card and the Inbox's item. */
export const ClientSetupLine = z.object({
  agentId: z.string(),
  name: z.string(),
  about: z.string().nullable(),
  /** Open items this person can answer that hold the trial or going live. */
  needs: z.number().int(),
  minutes: z.number().int(),
  lead: z.object({ name: z.string() }).nullable(),
});
export type ClientSetupLine = z.infer<typeof ClientSetupLine>;

/** Who reads the list. */
export interface ClientSetupViewer {
  role: "client_admin" | "client_user";
  /** May sign in this client (an admin always; a client user unless a viewer). */
  canSign: boolean;
  name: string | null;
  /** AS7: the person reading, so the items sent to them are theirs to answer. */
  userId?: string;
  /** AS7: now, for "Send again" (tests). */
  now?: Date;
}

export interface ClientSetupHead {
  agentId: string;
  name: string;
  about: string | null;
  stage: AgentStage | null;
  lead: { name: string } | null;
}

/** Rough minutes per kind (the mock-up's "about 20 minutes" for eight). */
const MINUTES: Partial<Record<SetupListItem["kind"], number>> = {
  connect: 3,
  account: 1,
  seat: 1,
  senders: 2,
  inbound: 2,
  question: 1,
  try: 3,
  scope: 5,
};

const RELATIONSHIP_PLURAL: Readonly<Record<string, string>> = {
  employee: "employees",
  contractor: "contractors",
  customer: "customers",
  vendor: "vendors",
  partner: "partners",
  other: "other contacts",
};

/** "employees who send it work", "people tagged cardholder". */
export function marksWords(marks: { tag: string } | { relationship: string }): string {
  return "tag" in marks
    ? `people tagged ${marks.tag}`
    : (RELATIONSHIP_PLURAL[marks.relationship] ?? marks.relationship);
}

const SEAT_WHY: Readonly<Record<z.infer<typeof SeatKind>, string>> = {
  signs:
    "This person signs what it drafts before anything is saved. During the trial, that's every one.",
  answers: "This person answers its questions when it isn't sure.",
  told: "This person is told what it did.",
  reached: "It gets in touch with this person when the work needs them.",
};

/** The item's words for the client: what we need and why, with "you" and "your". */
function clientWords(
  item: SetupListItem,
  facts: AgentSetupFacts,
): { what: string; why: string } | null {
  switch (item.kind) {
    case "connect": {
      const t = facts.tools.find((x) => item.id === (x.checklist?.id ?? `connect-${x.connector}`));
      if (!t) return null;
      const allow = t.gaps.filter((g) => g.fixBy === "client");
      if (t.connected > 0 && allow.length > 0) {
        return {
          what: `${t.name}: ${allow.map((g) => g.words).join("; ")}`,
          why: `Allowed on your ${t.name} connection. Every change still asks you first.`,
        };
      }
      return {
        what: t.checklist?.label ?? `Connect ${t.name}`,
        why:
          t.connected > 0
            ? `Connected. What it reads and changes there is set on your connection.`
            : t.any > 0
              ? `Your ${t.name} connection needs you to sign in again. You sign in yourself; we never see your password.`
              : `So it can work in your ${t.name}. You sign in yourself; we never see your password.`,
      };
    }
    case "account": {
      const t = facts.tools.find((x) => item.id === `account-${x.connector}`);
      if (!t?.account) return null;
      return {
        what:
          item.state.is === "done"
            ? `Right company: ${t.account.name}`
            : "Is it the right company?",
        why: `It works in ${t.account.name} in your ${t.name}. Say yes if that's the company it should use.`,
      };
    }
    case "seat": {
      const s = facts.seats.find((x) => item.id === `seat-${x.role}`);
      if (!s) return null;
      return {
        what: s.who.length > 0 ? `${s.label}: ${s.who.join(", ")}` : s.label,
        why: s.description?.trim() || SEAT_WHY[s.kind ?? "reached"],
      };
    }
    case "senders": {
      const s = facts.senders.find((x) => item.id === sendersItemId(x.id));
      if (!s || s.who.length === 0) return null;
      const many = facts.senders.length > 1 ? ` (${s.workflowName})` : "";
      return {
        what: `Who sends it work${many}?`,
        why: s.marks
          ? `It only takes work from the people you pick here. They're marked as ${marksWords(s.marks)}.`
          : "We set who sends it work. Ask Sloan if it should be someone else.",
      };
    }
    case "inbound": {
      const i = facts.inbound.find((x) => item.id === `inbound-${x.channel}`);
      if (!i) return null;
      if (item.side === "client" && i.address) {
        const verb = i.channel === "email" ? "Email" : i.channel === "sms" ? "Text" : "Send";
        return {
          what: item.words.what,
          why: `${verb} anything to ${i.address} from your own ${i.channel === "email" ? "address" : "phone"}. We'll show you when it arrives.`,
        };
      }
      return {
        what: item.words.what,
        why:
          i.ready === "at_start"
            ? "We make it when the trial starts."
            : i.ready === "yes"
              ? "Work sent here starts it."
              : "We're setting it up.",
      };
    }
    case "question":
      return { what: item.words.what, why: item.setup?.hint || "" };
    case "try":
      return {
        what: "Try it on a real one",
        why: "Pick one of your documents and watch each step. It writes nothing and asks nobody.",
      };
    case "scope":
      return {
        what: "Read and sign what it will do",
        why:
          item.state.is === "done"
            ? "Signed. You can read it again any time."
            : facts.scope.signed
              ? "It changed since it was signed, so it is signed again. Only your admin signs."
              : "One page in your words: what it reads, what it may change (asking first) and who signs. Only your admin signs.",
      };
    default:
      return null;
  }
}

function answerOf(item: SetupListItem, facts: AgentSetupFacts): ClientSetupAnswer | null {
  switch (item.kind) {
    case "connect": {
      const t = facts.tools.find((x) => item.id === (x.checklist?.id ?? `connect-${x.connector}`));
      return t
        ? { kind: "connect", connector: t.connector, tool: t.name, connected: t.connected > 0 }
        : null;
    }
    case "account": {
      const t = facts.tools.find((x) => item.id === `account-${x.connector}`);
      return t?.account
        ? { kind: "account", connector: t.connector, tool: t.name, account: t.account.name }
        : null;
    }
    case "seat": {
      const s = facts.seats.find((x) => item.id === `seat-${x.role}`);
      return s
        ? {
            kind: "seat",
            role: s.role,
            seat: s.kind ?? "reached",
            required: s.required,
            who: s.who,
          }
        : null;
    }
    case "senders": {
      const s = facts.senders.find((x) => item.id === sendersItemId(x.id));
      return s
        ? {
            kind: "senders",
            pickable: !!s.marks,
            marks: s.marks ? marksWords(s.marks) : null,
            people: s.people ?? [],
            matches: s.matches,
          }
        : null;
    }
    case "inbound": {
      const i = facts.inbound.find((x) => item.id === `inbound-${x.channel}`);
      return i
        ? {
            kind: "inbound",
            channel: i.channel,
            address: i.address,
            received: i.received ?? null,
          }
        : null;
    }
    case "question":
      return item.setup ? { kind: "question", row: item.setup } : null;
    case "try":
      return facts.tries
        ? { kind: "try", count: facts.tries.count, max: facts.tries.max, last: facts.tries.last }
        : null;
    case "scope": {
      const sc = facts.scope;
      const signed = sc.signed && sc.signed.version === sc.version ? sc.signed : null;
      return {
        kind: "scope",
        signed: signed ? { byName: signed.byName, at: signed.at } : null,
      };
    }
    default:
      return null;
  }
}

/**
 * AS7: who an item may be sent to, as its answer's route allows: a seat, the account check and a
 * tool only an admin connects stay with admins; the rest goes to anyone who can sign.
 */
function sendToOf(item: SetupListItem, facts: AgentSetupFacts): "anyone" | "admins" {
  if (item.kind === "seat" || item.kind === "account") return "admins";
  if (item.kind === "connect") {
    const t = facts.tools.find((x) => item.id === (x.checklist?.id ?? `connect-${x.connector}`));
    return t?.personal ? "anyone" : "admins";
  }
  return "anyone";
}

/** AS7: the line the email lists an item with, from its own words. */
function mailOf(what: string, answer: ClientSetupAnswer): string {
  switch (answer.kind) {
    case "connect":
      return answer.connected
        ? sentence(what)
        : `${sentence(what)} You sign in to ${answer.tool} yourself; we never see your password.`;
    case "account":
      return `Confirm ${answer.account} is the right company in ${answer.tool}.`;
    case "senders":
      return "Say who on the team sends it work.";
    case "inbound":
      return answer.address ? `${what.trim()} to ${answer.address}.` : sentence(what);
    default:
      return sentence(what);
  }
}

const groupOf = (i: SetupListItem): ClientSetupGroup =>
  i.before === "live" ? "live" : i.before === null ? "optional" : "trial";

/** The order the client reads the groups in. */
const GROUP_ORDER: Record<ClientSetupGroup, number> = { trial: 0, live: 1, optional: 2 };

/** The client's items, in their words, for the person reading. */
export function clientSetupItems(
  facts: AgentSetupFacts,
  viewer: ClientSetupViewer,
): ClientSetupItem[] {
  const admin = viewer.role === "client_admin";
  const now = viewer.now ?? new Date();
  const out: ClientSetupItem[] = [];
  for (const item of buildAgentSetupItems(facts)) {
    // The client's own, and the platform's that are about them (where work comes in).
    if (item.side === "ours" || (item.side === "auto" && item.kind !== "inbound")) continue;
    const words = clientWords(item, facts);
    const answer = answerOf(item, facts);
    if (!words || !answer) continue;
    const adminOnly = item.kind === "scope" || (answer.kind === "seat" && answer.seat === "signs");
    const done = item.state.is === "done" || item.state.is === "not_needed";
    const platform = item.side === "auto";
    const sendTo = sendToOf(item, facts);
    const stored = facts.sent?.[item.id];
    const toMe = !!stored && !!viewer.userId && stored.userId === viewer.userId;
    // DECISION (§5.3): a try follows See it work's rule, anyone who can sign; an item sent to a
    // client user is theirs to answer (AS7), never one only the admin may answer.
    const canAnswer = platform
      ? false
      : item.kind === "try"
        ? viewer.canSign
        : admin || (toMe && !adminOnly && sendTo === "anyone" && viewer.canSign);
    const s = item.state;
    // "Waiting on Hartley" is waiting on you, the client, to the client: only a named colleague
    // asked stays someone else's, and an item sent to you is yours.
    const onUs =
      s.is === "waiting" &&
      (s.waitingOn === facts.clientName || toMe || (!stored && s.waitingOn === viewer.name));
    out.push({
      id: item.id,
      kind: item.kind,
      group: groupOf(item),
      what: words.what,
      why: words.why,
      state: {
        is: onUs ? "todo" : s.is,
        who: s.by === "operator" ? null : s.who,
        by:
          platform || s.by === "platform"
            ? "platform"
            : s.by === "operator"
              ? "us"
              : s.is === "done"
                ? "client"
                : null,
        at: s.at,
        how: s.how,
        waitingOn: onUs ? null : s.waitingOn,
        since: onUs ? null : s.since,
      },
      canAnswer,
      // DECISION: an item can be sent while it is open and someone else could answer it: never
      // the scope or a seat that signs (the admin's alone), the platform's, or a try (it is
      // optional, and anyone who can sign may start one). AS7: a client user may pass on what
      // was sent to them (to someone who can sign in; only the admin invites).
      canSend: (admin || canAnswer) && !done && !platform && !adminOnly && item.kind !== "try",
      sendTo,
      adminOnly,
      minutes: MINUTES[item.kind] ?? 1,
      mail: mailOf(words.what, answer),
      sent: stored
        ? {
            to: stored.name,
            toMe,
            by: stored.byName,
            at: stored.at,
            again: !done && canSendAgain(stored.at, now),
          }
        : null,
      answer,
    });
  }
  return out
    .map((item, n) => ({ item, n }))
    .sort((a, b) => GROUP_ORDER[a.item.group] - GROUP_ORDER[b.item.group] || a.n - b.n)
    .map(({ item }) => item);
}

const isOpen = (i: Pick<ClientSetupItem, "state">) =>
  i.state.is !== "done" && i.state.is !== "not_needed";

/** The client's list for one agent, with its summary. */
export function buildClientSetup(
  facts: AgentSetupFacts,
  head: ClientSetupHead,
  viewer: ClientSetupViewer,
): ClientAgentSetup {
  const items = clientSetupItems(facts, viewer);
  const counted = items.filter((i) => i.state.is !== "not_needed" && i.state.by !== "platform");
  const holding = counted.filter((i) => i.group !== "optional");
  const open = holding.filter(isOpen);
  const trial = counted.filter((i) => i.group === "trial");
  return {
    ...head,
    clientName: facts.clientName,
    items,
    summary: {
      open: open.length,
      trialOpen: trial.filter(isOpen).length,
      trialTotal: trial.length,
      done: counted.filter((i) => i.state.is === "done").length,
      total: counted.length,
      minutes: open.reduce((n, i) => n + i.minutes, 0),
    },
    viewer: { admin: viewer.role === "client_admin", canSign: viewer.canSign, name: viewer.name },
  };
}

/** Home's and the Inbox's line: how many open items this person can answer. */
export function clientSetupLine(setup: ClientAgentSetup): ClientSetupLine {
  // AS7: what was sent to someone else waits on them, not on you.
  const mine = setup.items.filter(
    (i) => i.group !== "optional" && isOpen(i) && i.canAnswer && !(i.sent && !i.sent.toMe),
  );
  return {
    agentId: setup.agentId,
    name: setup.name,
    about: setup.about,
    needs: mine.length,
    minutes: mine.reduce((n, i) => n + i.minutes, 0),
    lead: setup.lead,
  };
}
