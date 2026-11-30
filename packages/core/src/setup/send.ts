// Sending setup items to a colleague (docs/agent-setup-plan.md §7, AS7): one item, or the ticked
// ones, to one person at the client, in one email written by code from the items' own words
// (never a model), shown first with room for a note. The colleague's link opens their items only.
// Pure: the API, the sheet's preview and the email share these words, so what the sender reads is
// what the colleague gets.

import { z } from "zod";
import { EmailAddress } from "../api/messaging";
import { firstNameOf } from "../email/onboarding";
import { isUuid } from "../ids";

const Id = z.string().refine((v) => isUuid(v), "not an id");

/** "Send again" shows once this many days have passed since an item was sent and it is still open. */
export const SEND_AGAIN_DAYS = 2;

/** At most this many items go in one email. */
export const SETUP_SEND_MAX = 20;

/** Whether an item sent at `at` may be sent again at `now` (two days without progress). */
export function canSendAgain(at: string, now: Date): boolean {
  const sent = Date.parse(at);
  return Number.isFinite(sent) && now.getTime() - sent >= SEND_AGAIN_DAYS * 24 * 60 * 60 * 1000;
}

/** Who it goes to: one of the team, one of the directory, or someone not listed (a new employee). */
export const SetupSendTo = z.union([
  z.strictObject({ userId: Id }),
  z.strictObject({ contactId: Id }),
  z.strictObject({
    name: z.string().trim().min(1).max(200),
    email: EmailAddress,
  }),
]);
export type SetupSendTo = z.infer<typeof SetupSendTo>;

export const SetupSendBody = z.strictObject({
  itemIds: z.array(z.string().min(1).max(100)).min(1).max(SETUP_SEND_MAX),
  to: SetupSendTo,
  note: z.string().trim().max(2000).optional(),
});
export type SetupSendBody = z.infer<typeof SetupSendBody>;

/**
 * One person the items could go to, as the sheet lists them: the client's team first, then the
 * employees in its directory, each saying whether they can sign in.
 */
export const SetupSendPerson = z.object({
  /** A member's user id, or a contact's id. */
  id: z.string(),
  kind: z.enum(["member", "contact"]),
  name: z.string(),
  /** "admin", "team", "employee": what the sheet says beside the name. */
  role: z.enum(["admin", "team", "employee"]),
  /** `yes`: they have signed in; `invited`: invited, not signed in yet; `no`: no login. */
  login: z.enum(["yes", "invited", "no"]),
  /** Whether they may sign (a viewer reads only, so can't be sent anything to answer). */
  canSign: z.boolean(),
  /** The person reading. */
  me: z.boolean(),
});
export type SetupSendPerson = z.infer<typeof SetupSendPerson>;

export const SetupSendPeople = z.object({
  people: z.array(SetupSendPerson),
  /** Whether the person reading may invite someone (the client admin). */
  canInvite: z.boolean(),
  /** The client admin to ask instead, for anyone else: "Ask Dana to invite Mark". */
  admin: z.string().nullable(),
});
export type SetupSendPeople = z.infer<typeof SetupSendPeople>;

export const SetupSendResult = z.object({
  /** Their name, as the list now shows "Waiting on Mark". */
  to: z.string(),
  /** Invited with this send (they had no login). */
  invited: z.boolean(),
  /** The email is on its way (false where email can't go from here). */
  emailed: z.boolean(),
  count: z.number().int(),
});
export type SetupSendResult = z.infer<typeof SetupSendResult>;

// ── The email's words ───────────────────────────────────────────────────────────────────────

export interface SetupSendWordsInput {
  /** Who sent it, by name. */
  askedBy: string;
  /** Who it goes to, by name. */
  to: string;
  /** The agent, by its name for the client. */
  agent: string;
  /** What it does, in the client's words; null when it has none. */
  about: string | null;
  /** One line per item. */
  lines: readonly string[];
  /** Roughly how long the items take. */
  minutes: number;
  note: string | null;
  /** The client's Mezonas lead, by name. */
  lead: string | null;
}

export interface SetupSendWords {
  subject: string;
  greeting: string;
  intro: string;
  lines: string[];
  note: { from: string; text: string } | null;
  button: string;
  footer: string;
}

const things = (n: number) => (n === 1 ? "1 thing" : `${n} things`);
const minutesWords = (n: number) => (n <= 1 ? "about a minute" : `about ${n} minutes`);

/** A sentence: trimmed, ending in its own stop (a question keeps its mark). */
export function sentence(text: string): string {
  const t = text.trim();
  if (!t) return t;
  return /[.?!:]$/.test(t) ? t : `${t}.`;
}

/**
 * The email Dana's colleague gets, in the plan's words (§7): "Dana asked you to help set up
 * Receipt coding", the items one per line, Dana's note, Open your items, and who to ask.
 */
// DECISION: in English, as the items' own words are (the client's list is written in English
// today); the branded layout around it follows the person's language.
export function setupSendWords(input: SetupSendWordsInput): SetupSendWords {
  const by = firstNameOf(input.askedBy) || "A colleague";
  const lines = input.lines.map(sentence).filter(Boolean);
  const about = input.about?.trim() ? ` ${sentence(input.about)}` : "";
  return {
    subject: `${by} asked you to help set up ${input.agent}`,
    greeting: `Hi ${firstNameOf(input.to) || input.to},`,
    intro: `${by} asked you to help set up ${input.agent}, a Mezonas agent.${about} It needs ${things(lines.length)} from you, ${minutesWords(input.minutes)}:`,
    lines,
    note: input.note?.trim() ? { from: by, text: input.note.trim() } : null,
    button: "Open your items",
    footer: input.lead
      ? `Questions on any item? Ask Sloan there, or reply to this email to reach ${input.lead}, your Mezonas lead.`
      : "Questions on any item? Ask Sloan there.",
  };
}
