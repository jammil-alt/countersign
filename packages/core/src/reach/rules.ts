import { z } from "zod";
// P-3: attachments both ways
import {
  CHANNEL_ATTACHMENTS_MAX,
  OUTBOUND_ATTACHMENTS_MAX,
  ReplyAttachmentRefusal,
} from "../attachments";
import { CALL_LANGUAGES, type CallLanguage } from "../calls/rules";
import { languageFor } from "../directory/language";
import { Duration, parseDuration } from "../duration";
import {
  type ContactConsent,
  DEFAULT_QUIET_HOURS,
  hasConsent,
  inQuietHours,
  type QuietHours,
} from "../messaging/rules";
import { evaluateRules } from "../rules/compile";
import type { PermissionLevel } from "../schemas/permissions";
import { Rules } from "../schemas/rules";

// Reach out (docs/plan.md §1.25): an agent contacting the people it works with by email, text,
// WhatsApp or call, under conditions set per role binding. Everything here is checked in code
// before anything is sent, never left to a model: consent, opt-out, hours, caps, the "only if"
// rule, which channels and in what order, and when to escalate. Pure: the API, the runtime and the
// web app share it.

export const REACH_CHANNELS = ["email", "sms", "whatsapp", "voice"] as const;
export const ReachChannel = z.enum(REACH_CHANNELS);
export type ReachChannel = z.infer<typeof ReachChannel>;

export const URGENCIES = ["urgent", "normal", "fyi"] as const;
export const Urgency = z.enum(URGENCIES);
export type Urgency = z.infer<typeof Urgency>;

export const REACH_OUTCOMES = [
  "replied",
  "no_reply",
  "declined",
  "opted_out",
  "not_allowed",
] as const;
export const ReachOutcome = z.enum(REACH_OUTCOMES);
export type ReachOutcome = z.infer<typeof ReachOutcome>;

/** A role label: `purchaser`, `owner`, `vendor-rep`. */
export const RoleName = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:[-_ ][a-z0-9]+)*$/, "lowercase words, e.g. purchaser or vendor-rep")
  .max(40);

/**
 * What a seat is for (docs/setup-plan.md §4.1). `signs`: approvals and person steps that approve,
 * filled by client users who can sign. `answers`: person steps that ask, and a person's confer,
 * filled by client users. `told`: notify, by client users or directory contacts. `reached`:
 * reach-outs and conversations, by directory contacts (every role before seats).
 */
export const SEAT_KINDS = ["signs", "answers", "told", "reached"] as const;
export const SeatKind = z.enum(SEAT_KINDS);
export type SeatKind = z.infer<typeof SeatKind>;

/**
 * A role a template or agent declares (`people` in the bundle): a seat each client fills with its
 * own people. No person in it: who fills the role is bound on the client agent, never in a version
 * (invariant 11). Steps name it as `seat:<role>` (`processes.seatWho`).
 */
// DECISION (setup-plan §4.1): `kind` and `label` are optional with no default, so a bundle made
// before seats parses and hashes as it was; an absent kind is `reached` (`seatKindOf`).
export const PersonRole = z
  .object({
    role: RoleName,
    description: z.string().max(500).default(""),
    /** Activation refuses a required role with nobody bound. */
    required: z.boolean().default(false),
    /** The channels this role may be reached on (default: all). */
    channels: z.array(ReachChannel).optional(),
    /** What the seat is for; absent: `reached`. */
    kind: SeatKind.optional(),
    /** How the client reads it: "Approves bills over $5,000". Absent: the role in words. */
    label: z.string().trim().min(1).max(120).optional(),
  })
  .meta({ id: "PersonRole" });
export type PersonRole = z.infer<typeof PersonRole>;

/** A role's seat kind: `reached` for a role declared before seats. */
export function seatKindOf(role: Pick<PersonRole, "kind">): SeatKind {
  return role.kind ?? "reached";
}

/** Short forms people write in capitals ("ap-approver" → "AP approver"). */
const ROLE_ACRONYMS = new Set([
  "ap",
  "ar",
  "ceo",
  "cfo",
  "coo",
  "cto",
  "hr",
  "it",
  "po",
  "qa",
  "vp",
]);

/**
 * A role's words for the client: its label, else its name with spaces, its short forms in
 * capitals ("bill-approver" → "Bill approver", "ap-approver" → "AP approver", not "Ap approver").
 */
export function seatLabelOf(role: Pick<PersonRole, "role" | "label">): string {
  if (role.label) return role.label;
  const words = role.role
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => (ROLE_ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w))
    .join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** `normal` takes the contact's own order unless the binding names one. */
export const PREFERRED = "preferred" as const;

export const UrgencyChannels = z.object({
  urgent: z.array(ReachChannel).optional(),
  normal: z.union([z.literal(PREFERRED), z.array(ReachChannel)]).optional(),
  fyi: z.array(ReachChannel).optional(),
});
export type UrgencyChannels = z.infer<typeof UrgencyChannels>;

// DECISION: the defaults of §1.25: urgent → call, then text; normal → the contact's preferred
// order; FYI → email only. A normal reach-out to a contact with no preferences goes least
// intrusive first: email, text, WhatsApp, call.
export const DEFAULT_URGENCY_CHANNELS: Required<UrgencyChannels> = {
  urgent: ["voice", "sms"],
  normal: PREFERRED,
  fyi: ["email"],
};
export const DEFAULT_CHANNEL_ORDER: readonly ReachChannel[] = ["email", "sms", "whatsapp", "voice"];

// Owner, 2026-11-30: 25 a day, the default and the most a binding may set (it was 3, at most 20).
export const REACH_MAX_PER_DAY = 25;
export const DEFAULT_MAX_PER_DAY = 25;
export const DEFAULT_ESCALATE_AFTER: Duration = "2 hours";
export const DEFAULT_REACH_TIMEOUT: Duration = "2 days";

/**
 * The conditions on one role binding (or a contact reached directly), set by the operator or the
 * client admin. Anything left out takes the default.
 */
export const ReachConditions = z
  .strictObject({
    /** The channels this binding may use (default: all). */
    channels: z.array(ReachChannel).optional(),
    urgency: UrgencyChannels.optional(),
    /** Urgent reach-outs may go outside the contact's hours. Off unless set. */
    urgentOutsideHours: z.boolean().optional(),
    /** Reach-outs to one contact per day (UTC), from this client's agents. */
    maxPerDay: z.number().int().min(1).max(REACH_MAX_PER_DAY).optional(),
    /** Only reach out when this rule holds over the step's facts (the fork rules). */
    onlyIf: Rules.optional(),
    /** No reply after this long → the next channel. */
    escalateAfter: Duration.optional(),
  })
  .meta({ id: "ReachConditions" });
export type ReachConditions = z.infer<typeof ReachConditions>;
export type ReachConditionsInput = z.input<typeof ReachConditions>;

/** What the evaluator needs of a contact. */
export interface ReachContact {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  language: string | null;
  preferredChannels: readonly ReachChannel[];
  timezone: string | null;
  quietHours: QuietHours | null;
  consent: ContactConsent;
  optedOutAt: string | Date | null;
  /**
   * The person's autonomy per channel (`contact.autonomy`, v0.12): `off` takes the channel out of
   * every plan; `approval` makes the plan wait for a person's sign. Absent: narrows nothing.
   */
  autonomy?: Partial<Record<ReachChannel, PermissionLevel>> | undefined;
  /**
   * One of the client's own people (`ownForEmail`): they count as agreeing to email, whatever
   * consent is recorded, and keep it when their address changes (docs/agent-setup-plan.md §8).
   * Absent: an outside contact, whose email takes recorded consent.
   */
  ownPerson?: boolean | undefined;
}

/** Why one channel can't be used for this contact now. */
export type ChannelBlock =
  | "opted_out"
  | "no_address"
  | "no_consent"
  | "not_bound"
  | "not_allowed_by_binding"
  | "not_allowed_for_role"
  | "autonomy_off"
  | "quiet_hours"
  // P-3: the channel can't carry the reach-out's attachments (docs/plan.md §1.65).
  | "cannot_carry_attachments";

/** The contact's address on a channel (calls and texts go to `phone`). */
export function channelAddress(c: ReachContact, channel: ReachChannel): string | null {
  switch (channel) {
    case "email":
      return c.email;
    case "sms":
    case "voice":
      return c.phone;
    case "whatsapp":
      return c.whatsapp;
  }
}

/**
 * Whether a person counts as agreeing to email because they are one of the client's own people:
 * an employee in the directory, or a user of the client (a member who signs in to the portal).
 */
// DECISION (AS8, owner 2026-11-30, docs/agent-setup-plan.md §8): "the client's own people" is the
// `employee` relationship or a client membership (client admin or client user), matched by email.
// Contractors, and people only filed under the client's own organization, are left out: the owner
// named employees and users, and a contractor is a business of their own. Texts, WhatsApp and
// calls are unchanged: texts keep recorded express consent (US 10DLC, TCPA).
export function ownForEmail(p: {
  relationship?: string | null | undefined;
  member?: boolean | undefined;
}): boolean {
  return p.relationship === "employee" || p.member === true;
}

/** Opt-out, address and consent: whether this contact may ever be reached on this channel. */
export function consentBlockFor(c: ReachContact, channel: ReachChannel): ChannelBlock | null {
  if (c.optedOutAt) return "opted_out";
  if (!channelAddress(c, channel)) return "no_address";
  // AS8: the client's own people count as agreeing to email; an opt-out still stops it.
  if (channel === "email" && c.ownPerson === true) return null;
  if (!hasConsent(c.consent, channel)) return "no_consent";
  return null;
}

export interface ReachHours {
  timezone: string;
  quietHours: QuietHours;
}

/** The contact's hours: their own timezone and quiet hours, else the client's. */
export function contactHours(c: ReachContact, client: Partial<ReachHours>): ReachHours {
  return {
    timezone: c.timezone ?? client.timezone ?? "UTC",
    quietHours: c.quietHours ?? client.quietHours ?? DEFAULT_QUIET_HOURS,
  };
}

// DECISION: email waits for nobody: it goes at any hour, since it is read when the person chooses.
// Quiet hours hold texts, WhatsApp and calls in the contact's timezone; an urgent reach-out goes
// through them only when its binding allows it. The client's own quiet hours (§1.22) still hold at
// Twilio's sends, whatever the binding says.
export function hoursBlock(
  channel: ReachChannel,
  urgency: Urgency,
  hours: ReachHours,
  conditions: ReachConditions,
  now: Date,
): ChannelBlock | null {
  if (channel === "email") return null;
  if (urgency === "urgent" && conditions.urgentOutsideHours) return null;
  return inQuietHours(now, hours.timezone, hours.quietHours) ? "quiet_hours" : null;
}

/** The channels urgency asks for, in order, before any filter. */
export function urgencyOrder(
  c: ReachContact,
  urgency: Urgency,
  conditions: ReachConditions,
): ReachChannel[] {
  const configured = conditions.urgency?.[urgency] ?? DEFAULT_URGENCY_CHANNELS[urgency];
  if (configured !== PREFERRED) return [...new Set(configured)];
  const preferred = c.preferredChannels.length ? c.preferredChannels : DEFAULT_CHANNEL_ORDER;
  return [...new Set(preferred)];
}

export interface PlanInput {
  contact: ReachContact;
  conditions: ReachConditions;
  /** The role's channels from the bundle's `people`, when reached by role. */
  roleChannels?: readonly ReachChannel[] | undefined;
  urgency: Urgency;
  /** The channels the agent has bound to a connection. */
  boundChannels: ReadonlySet<ReachChannel>;
  client: Partial<ReachHours>;
  /** The step's facts for the "only if" rule (the run context: trigger, steps). */
  facts: unknown;
  /** Whether a reach-out to this contact about this subject is already open. */
  openForSubject: boolean;
  /** Reach-outs to this contact today (UTC), any agent of the client. */
  sentToday: number;
  now: Date;
  // P-3
  /** How many documents go with the message; a channel that can't carry them is left out. */
  attachments?: number;
}

export interface ChannelCheck {
  channel: ReachChannel;
  block: ChannelBlock | null;
}

export interface ReachPlanOk {
  ok: true;
  /** In order; the first is tried now, each next one after `escalateAfter` without a reply. */
  channels: ReachChannel[];
  escalateAfter: Duration;
  checks: ChannelCheck[];
  /** A channel in the plan needs a person's sign for this contact (their autonomy). */
  needsSignature: boolean;
}

export type ReachPlan =
  | ReachPlanOk
  | {
      ok: false;
      outcome: "not_allowed" | "opted_out";
      reason: string;
      checks: ChannelCheck[];
      /**
       * Owner, 2026-11-30: the daily cap is the only refusal. This is the plan as if the cap
       * allowed it: the caller holds it until the count resets (`nextUtcMidnight`) or the contact
       * replies RESET to the day's notice. Absent for every other refusal.
       */
      held?: ReachPlanOk;
    };

const BLOCK_WORDS: Record<ChannelBlock, string> = {
  opted_out: "opted out",
  no_address: "no address",
  no_consent: "no consent",
  not_bound: "the agent has no channel",
  not_allowed_by_binding: "not allowed for this person",
  not_allowed_for_role: "not allowed for this role",
  autonomy_off: "turned off for this person",
  quiet_hours: "quiet hours",
  // P-3
  cannot_carry_attachments: "can't carry the attachments",
};

/** "sms: no consent; voice: quiet hours". */
export function describeChecks(checks: readonly ChannelCheck[]): string {
  return checks
    .filter((c) => c.block)
    .map((c) => `${c.channel}: ${BLOCK_WORDS[c.block as ChannelBlock]}`)
    .join("; ");
}

/**
 * Every condition, in order: opt-out, the "only if" rule, one open reach-out per subject, the
 * daily cap, then each channel urgency asks for, filtered by the binding, the role, the person's
 * autonomy (`off`), the agent's bound channels, consent and hours. The channels that pass, in
 * order, are the plan; none passing is `not_allowed` with the reasons.
 */
export function planReachOut(input: PlanInput): ReachPlan {
  const { contact, conditions } = input;
  if (contact.optedOutAt) {
    return { ok: false, outcome: "opted_out", reason: "the contact opted out", checks: [] };
  }
  if (conditions.onlyIf && !evaluateRules(conditions.onlyIf, input.facts)) {
    return {
      ok: false,
      outcome: "not_allowed",
      reason: "the binding's only-if rule doesn't hold",
      checks: [],
    };
  }
  if (input.openForSubject) {
    return {
      ok: false,
      outcome: "not_allowed",
      reason: "a reach-out to this contact about this is already open",
      checks: [],
    };
  }
  const cap = conditions.maxPerDay ?? DEFAULT_MAX_PER_DAY;
  if (input.sentToday >= cap) {
    // Owner, 2026-11-30: when nothing but the cap refuses, the plan it holds back comes with it.
    // DECISION: the cap and any other reason (no channel now, quiet hours included) still refuse,
    // with the cap's reason and no checks, as before.
    const rest = planReachOut({ ...input, sentToday: 0 });
    return {
      ok: false,
      outcome: "not_allowed",
      reason: `already reached ${input.sentToday} times today (the limit is ${cap})`,
      checks: [],
      ...(rest.ok ? { held: rest } : {}),
    };
  }
  const hours = contactHours(contact, input.client);
  const checks: ChannelCheck[] = urgencyOrder(contact, input.urgency, conditions).map((channel) => {
    let block: ChannelBlock | null = null;
    if (conditions.channels && !conditions.channels.includes(channel)) {
      block = "not_allowed_by_binding";
    } else if (input.roleChannels && !input.roleChannels.includes(channel)) {
      block = "not_allowed_for_role";
    } else if (contact.autonomy?.[channel] === "off") {
      block = "autonomy_off";
    } else if (!input.boundChannels.has(channel)) {
      block = "not_bound";
    } else if ((input.attachments ?? 0) > CHANNEL_ATTACHMENTS_MAX[channel]) {
      // P-3: a call can't carry a file, a WhatsApp message carries one.
      block = "cannot_carry_attachments";
    } else {
      block =
        consentBlockFor(contact, channel) ??
        hoursBlock(channel, input.urgency, hours, conditions, input.now);
    }
    return { channel, block };
  });
  // Hours only hold back the start: a channel in quiet hours stays in the plan when an earlier one
  // goes now, since escalation comes later (and is checked again then).
  const first = checks.findIndex((c) => c.block === null);
  if (first < 0) {
    const why = describeChecks(checks);
    return {
      ok: false,
      outcome: "not_allowed",
      reason: why ? `no channel can be used: ${why}` : "no channel can be used",
      checks,
    };
  }
  const channels = checks
    .filter((c, i) => c.block === null || (i > first && c.block === "quiet_hours"))
    .map((c) => c.channel);
  return {
    ok: true,
    channels,
    escalateAfter: conditions.escalateAfter ?? DEFAULT_ESCALATE_AFTER,
    checks,
    // v0.12 W1-G: a channel the person set to `approval` makes the whole plan wait for a sign,
    // even when the step runs without one (docs/plan.md §1.42).
    needsSignature: channels.some((ch) => contact.autonomy?.[ch] === "approval"),
  };
}

// ── The daily limit's notice (owner, 2026-11-30) ─────────────────────────────────────────────────

/** When the daily count resets: the next midnight UTC (the count is per UTC day). */
export function nextUtcMidnight(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

const LIMIT_SUBJECT = "limit:";

/** The subject key of the day's notice to one contact: at most one a contact a UTC day. */
export function limitNoticeSubject(now: Date): string {
  return `${LIMIT_SUBJECT}${now.toISOString().slice(0, 10)}`;
}

export function isLimitNoticeSubject(subject: string): boolean {
  return subject.startsWith(LIMIT_SUBJECT);
}

/** The notice's email, in our words. English only for now (docs/open.md). */
export function limitNotice(client: string): { subject: string; text: string } {
  return {
    subject: "We've reached today's limit for contacting you",
    text: `We've reached our limit for contacting you today on behalf of ${client}. If you'd like us to continue, reply RESET. Otherwise we'll pick this up tomorrow.`,
  };
}

/**
 * Whether a reply to the notice asks us to continue: its first word is RESET, in any case, with
 * any punctuation after it. Code, never a model: the reply's words stay data (invariant 9).
 */
export function isResetReply(text: string): boolean {
  // CodeQL (2026-12-01): an anchored test over a short head, never a trailing `+$` scan of
  // their whole text (polynomial on a reply of many "!").
  const first = text.trimStart().slice(0, 32).split(/\s/, 1)[0] ?? "";
  return /^reset[.!,;:]*$/i.test(first);
}

// ── Escalation ───────────────────────────────────────────────────────────────────────────────────

export interface EscalationState {
  channels: readonly ReachChannel[];
  /** Attempts made so far (sent or failed), in order. */
  attempts: number;
  lastAttemptAt: Date | null;
  escalateAfter: Duration;
  replied: boolean;
  optedOut: boolean;
}

export type EscalationStep =
  | { kind: "stop"; why: "replied" | "opted_out" | "last_channel" }
  | { kind: "wait"; until: Date }
  | { kind: "attempt"; channel: ReachChannel; index: number };

/**
 * What the cron does next for an open reach-out: stop at a reply, an opt-out or the last channel;
 * otherwise try the next channel once `escalateAfter` has passed since the last attempt.
 */
export function nextEscalation(s: EscalationState, now: Date): EscalationStep {
  if (s.replied) return { kind: "stop", why: "replied" };
  if (s.optedOut) return { kind: "stop", why: "opted_out" };
  if (s.attempts >= s.channels.length) return { kind: "stop", why: "last_channel" };
  const channel = s.channels[s.attempts] as ReachChannel;
  if (s.attempts === 0 || !s.lastAttemptAt) return { kind: "attempt", channel, index: 0 };
  const due = new Date(s.lastAttemptAt.getTime() + parseDuration(s.escalateAfter));
  if (now < due) return { kind: "wait", until: due };
  return { kind: "attempt", channel, index: s.attempts };
}

/** When the quiet hours holding a channel back end (the next minute outside them), within a day. */
export function quietHoursEnd(hours: ReachHours, now: Date): Date {
  let t = new Date(Math.ceil(now.getTime() / 60_000) * 60_000);
  for (let i = 0; i < 24 * 60 && inQuietHours(t, hours.timezone, hours.quietHours); i++) {
    t = new Date(t.getTime() + 60_000);
  }
  return t;
}

// ── Language, subject and message ───────────────────────────────────────────────────────────────

export type ReachLanguage = CallLanguage;

/** The contact's language, else the client's, else English (§1.18). */
export function reachLanguage(
  contactLanguage: string | null | undefined,
  clientLanguage: string | null | undefined,
): ReachLanguage {
  return languageFor({ person: contactLanguage, client: clientLanguage }).language;
}

/** One open reach-out per contact and subject: its sources, else its purpose. */
export function reachSubject(about: readonly string[], purpose: string): string {
  const ids = [...new Set(about)].sort();
  return ids.length ? `about:${ids.join(",")}`.slice(0, 500) : `purpose:${purpose}`.slice(0, 500);
}

/** A fixed message: one text per language; the contact's language, else English. */
export const MessageTemplate = z
  .partialRecord(z.enum(CALL_LANGUAGES), z.string().trim().min(1).max(1600))
  .refine((t) => typeof t.en === "string", { message: "give the English text", path: ["en"] });
export type MessageTemplate = z.infer<typeof MessageTemplate>;

export function pickMessage(template: MessageTemplate, language: ReachLanguage): string {
  return (template[language] ?? template.en) as string;
}

// ── Channels and the connectors that carry them ─────────────────────────────────────────────────

/**
 * Which connector's tool sends on a channel. An agent's channel is bound to one connection; the
 * reach-out sends through that connection's tool for the channel. Email goes through Mezonas'
 * sending service (`resend`) or a Gmail mailbox the client connected (`gmail`, send only: an
 * agent's own mailbox or a person's). WhatsApp goes through Twilio's sender or the client's own
 * number through Meta (`whatsapp_meta`, v0.14 W4-A), with the same `whatsapp.send`.
 */
// DECISION: both email tools take the same input (`to`, `subject`, `text`, `replyTag`), so the
// reach-out service builds one input whichever connection the agent's email channel is bound to.
export const CHANNEL_TOOLS: Record<string, Partial<Record<ReachChannel, string>>> = {
  resend: { email: "resend.send" },
  gmail: { email: "gmail.send" },
  // v0.12 W3-B: Outlook takes the same input (docs/plan.md §1.52).
  outlook: { email: "outlook.send" },
  twilio: { sms: "sms.send", whatsapp: "whatsapp.send", voice: "call.place" },
  // v0.14 W4-A: WhatsApp on the client's own number through Meta (docs/plan.md §1.57).
  whatsapp_meta: { whatsapp: "whatsapp.send" },
};
/**
 * Tool ids that were renamed, to their new ids: what `external_action.tool` and `tool_call.tool`
 * rows written before the rename still say. Resend's send tool was `email.send` until 2026-11-25,
 * when that id became the merged Email action's (`steps.MERGED_CONNECTORS`).
 */
export const LEGACY_TOOL_IDS: Readonly<Record<string, string>> = { "email.send": "resend.send" };

/** Connectors planned to carry a channel, refused with "isn't built yet" until then. */
export const PLANNED_CHANNEL_CONNECTORS: Record<string, ReachChannel[]> = {};

/** The channels a connector can carry for an agent. */
export function connectorChannels(connector: string): ReachChannel[] {
  return Object.keys(CHANNEL_TOOLS[connector] ?? {}) as ReachChannel[];
}

/** The tool that sends on `channel` through a `connector` connection, if any. */
export function channelTool(connector: string, channel: ReachChannel): string | null {
  return CHANNEL_TOOLS[connector]?.[channel] ?? null;
}

// ── The skill's input and output ────────────────────────────────────────────────────────────────

export const REACH_OUT_SKILL = "comms.reach-out";
export const REACH_PURPOSE_MAX = 500;

export const ReachTo = z.union([
  z.strictObject({ role: RoleName }),
  z.strictObject({ contactId: z.uuid() }),
]);
export type ReachTo = z.infer<typeof ReachTo>;

export const ReachOutInput = z
  .object({
    to: ReachTo,
    /** The records it concerns (ids): the evidence, and its subject. */
    about: z.array(z.string().min(1).max(100)).max(20).default([]),
    /** Why, in plain words: fixed text written in the step (it becomes instructions). */
    purpose: z.string().trim().min(1).max(REACH_PURPOSE_MAX),
    message: z.union([
      z.strictObject({ template: MessageTemplate }),
      z.strictObject({ compose: z.literal(true) }),
    ]),
    /** The email subject line; the purpose when absent. */
    subject: z.string().trim().min(1).max(200).optional(),
    urgency: Urgency.default("normal"),
    expectReply: z.boolean().default(true),
    timeout: Duration.default(DEFAULT_REACH_TIMEOUT),
    // P-3: attachments both ways (docs/plan.md §1.65)
    /**
     * Stored documents of this client (ids) sent with the message: the step's own input (a fixed
     * id or an earlier step's output), never written by a model. PDFs and images, at most five.
     */
    attachments: z
      .array(z.uuid())
      .max(OUTBOUND_ATTACHMENTS_MAX)
      .refine((ids) => new Set(ids).size === ids.length, { message: "each document at most once" })
      .optional(),
  })
  .meta({ id: "ReachOutInput" });
export type ReachOutInput = z.infer<typeof ReachOutInput>;

/** The fields of the step that must be its own fixed text (§1.23's rule). */
export const REACH_OUT_FIXED_INPUTS = ["purpose"] as const;

export const ReachReply = z.object({
  channel: ReachChannel,
  /** What they wrote or said: untrusted data, never instructions (invariant 9). */
  text: z.string(),
  untrusted: z.literal(true),
  rawRecordId: z.string().nullable(),
  at: z.string(),
  // P-3: attachments both ways (docs/plan.md §1.65)
  /** The reply's PDFs and images, stored as this client's documents: ids for later steps. */
  documents: z.array(z.string()).default([]),
  /** Attachments not kept, and why (too large, not a PDF or an image, …): counted, not dropped. */
  refused: z.array(ReplyAttachmentRefusal).optional(),
  /** A text or WhatsApp reply whose attachments are still being fetched: the step waits. */
  pending: z.boolean().optional(),
});
export type ReachReply = z.infer<typeof ReachReply>;

export const ReachOutOutput = z
  .object({
    outcome: ReachOutcome,
    channel: ReachChannel.nullable(),
    reply: ReachReply.nullable(),
    contact: z.object({ id: z.string(), name: z.string() }).nullable(),
    reason: z.string().nullable(),
    attempts: z.number().int(),
    sources: z.array(z.string()),
    reachOutId: z.string().nullable(),
    /** A test run: what would have been sent; nothing was. */
    testRun: z.boolean().optional(),
    plan: z.array(ReachChannel).optional(),
  })
  .meta({ id: "ReachOutOutput" });
export type ReachOutOutput = z.infer<typeof ReachOutOutput>;

// ── An email's subject (staging, 2026-11-27) ─────────────────────────────────────────────────────

/** The most an email subject we make may hold. */
export const SUBJECT_LINE_MAX = 90;

/**
 * One subject line from a text: its first sentence (or line), whitespace and line breaks folded,
 * cut at a word under `SUBJECT_LINE_MAX` with an ellipsis. A reach-out with no subject of its own
 * took its purpose's first 200 characters, and a conversation's purpose is its whole compiled
 * goal, line breaks and all, which Resend refused ("invalid input").
 */
export function emailSubjectFrom(text: string, max = SUBJECT_LINE_MAX): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const firstLine =
    text
      .split(/\r?\n/)
      .find((l) => l.trim() !== "")
      ?.trim() ?? flat;
  const sentence = firstLine.replace(/\s+/g, " ").match(/^.*?[.!?](?=\s|$)/)?.[0] ?? firstLine;
  const one = sentence.replace(/[.]$/, "").trim() || flat;
  if (one.length <= max) return one;
  const cut = one.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 40 ? cut.slice(0, space) : cut).replace(/[\s,;:–-]+$/, "")}…`;
}

// ── An email's reference (owner, 2026-11-30) ──────────────────────────────────────────────────

/** How short a conversation's subject is kept, before its reference. */
export const CONVERSATION_SUBJECT_MAX = 60;

const REF_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * What a reach-out's reference stands for: a conversation's, the same for all its messages (its
 * `converse:` subject), else the reach-out's own id.
 */
export function reachRefKey(row: { id: string; subject: string }): string {
  return row.subject.startsWith("converse:") ? row.subject : row.id;
}

/**
 * An email's short reference, `M-` and six letters and digits, in its subject and under its text,
 * so a reply that lost its reply address (a new email, a forward, a mail system that drops
 * Reply-To) still finds its conversation. It is no secret: a reply is matched by it only when it
 * comes from the contact's own address, and the secret reply tag still decides everything else.
 */
// DECISION: FNV-1a over the key, 30 bits in Crockford's alphabet. A reference is only ever looked
// up among one contact's own reach-outs, so a few dozen, where a clash is about one in a billion.
export function reachRef(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += REF_ALPHABET[h & 31];
    h >>>= 5;
  }
  return `M-${out}`;
}

/** The references written in a text (a subject, an email's words), upper case, each once. */
export function reachRefsIn(text: string): string[] {
  const found = text.toUpperCase().match(/\bM-[0-9A-HJKMNP-TV-Z]{6}\b/g) ?? [];
  return [...new Set(found)];
}

/** A subject with its reference after it, the subject cut to leave room for it. */
export function subjectWithRef(subject: string, ref: string): string {
  const tail = ` · Ref ${ref}`;
  return `${emailSubjectFrom(subject, SUBJECT_LINE_MAX - tail.length)}${tail}`;
}

/** An email's text with its reference on the last line. */
export function textWithRef(text: string, ref: string): string {
  return `${text.trimEnd()}\n\nRef: ${ref}`;
}
