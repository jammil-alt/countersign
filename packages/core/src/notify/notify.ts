// Notifications (ARCHITECTURE §11.3, docs/plan.md §1.37): Mezonas tells people that something
// waits for them; it never sends the thing itself. A notification is a count, a short fixed
// sentence in the person's language (i18n/notify.ts) and one link. This module holds the kinds,
// their dedupe keys, counts and links, and the preferences; the Worker scans rows and sends
// (apps/api/src/notify/).

import { z } from "zod";

export const NOTIFICATION_KINDS = [
  "items_waiting",
  "weekly_table",
  "reconnect",
  "credits",
  "lead_message",
  "signoff",
  // §1.124: the lead replied on a client's request (an issue or an ask), migration 0060.
  "issue_update",
  // Work plan C4.10 (migration 0079): an urgent notice's Seen card, told at once (§1.86).
  "urgent",
] as const;
export const NotificationKind = z.enum(NOTIFICATION_KINDS);
export type NotificationKind = z.infer<typeof NotificationKind>;

/**
 * §1.149: the onboarding emails, written to the same outbox (migration 0066 allows them) but
 * rendered at send from the intake and its person (`apps/api/src/onboarding/emails.ts`), never
 * from `counts`, and never by `renderNotification`. This wave sends the first three; the rest are
 * next wave's (a row of theirs is skipped `unsupported` until then).
 */
export const ONBOARDING_NOTIFICATION_KINDS = [
  "intake_invite",
  "intake_colleague",
  "intake_more_questions",
  "intake_reminder",
  "intake_scope_ready",
  "intake_next",
] as const;
export type OnboardingNotificationKind = (typeof ONBOARDING_NOTIFICATION_KINDS)[number];

export function isOnboardingNotificationKind(kind: string): kind is OnboardingNotificationKind {
  return (ONBOARDING_NOTIFICATION_KINDS as readonly string[]).includes(kind);
}

// §1.116: `push`, to the person's registered phones (migration 0056).
export const NOTIFICATION_CHANNELS = ["email", "sms", "push"] as const;
export const NotificationChannel = z.enum(NOTIFICATION_CHANNELS);
export type NotificationChannel = z.infer<typeof NotificationChannel>;

export const NOTIFICATION_STATUSES = ["queued", "sent", "failed", "skipped"] as const;
export const NotificationStatus = z.enum(NOTIFICATION_STATUSES);
export type NotificationStatus = z.infer<typeof NotificationStatus>;

/** Why a row was skipped, or why it is still queued. */
export const NOTIFICATION_REASONS = {
  /** No Resend key or sending domain: Mezonas sends no email here. */
  notConfigured: "not_configured",
  /** The client's Twilio number can't text now (gone, or A2P not approved). */
  noSender: "no_sender",
  /** The person's quiet hours: held, sent once they end. */
  quietHours: "quiet_hours",
  /** The person turned this channel off after the row was queued. */
  turnedOff: "turned_off",
  /** A send failed and will be tried again (`send_failed:<n>`), or failed for good. */
  sendFailed: "send_failed",
  /**
   * Audit 4.3: a text or phone notification whose pass stopped between the send and recording
   * it: it may have gone, and is not sent again (failed, for a person to look at).
   */
  unconfirmed: "send_unconfirmed",
} as const;

/** A failed send is retried twice, then marked `failed` (ARCHITECTURE §11.3). */
export const NOTIFY_MAX_TRIES = 3;

/** The cron's notification pass runs on minutes divisible by this. */
export const NOTIFY_PASS_MINUTES = 5;

/** At most one items-waiting phone notification an hour per person (on its hourly pace). */
export const ITEMS_WAITING_EVERY_MS = 60 * 60 * 1000;
/**
 * At most one items-waiting email or text a day per person (owner, 2026-12-02: "make it once a
 * day, not hourly"), and only when something is new since the last one.
 */
export const ITEMS_WAITING_EMAIL_EVERY_MS = 24 * 60 * 60 * 1000;
/** A connection in error asks again only after this long. */
export const RECONNECT_EVERY_MS = 24 * 60 * 60 * 1000;
/** A lead-thread message notifies once it has been unread this long. */
export const LEAD_UNREAD_MS = 10 * 60 * 1000;
/** Credits: the client admin is told again for every block this size beyond the included ones. */
export const CREDITS_BLOCK = 2500;

const utcHour = (at: Date) => at.toISOString().slice(0, 13);
const utcDay = (at: Date) => at.toISOString().slice(0, 10);

// The keys of docs/plan.md §1.37. `notification` is unique on (tenant, channel, dedupe_key), so a
// pass that runs twice sends once.
// DECISION: the keys that name no person (reconnect, credits, signoff) end with `:<user>`, since
// they go to every client admin (and, for reconnect, whoever connected it) and the unique key has
// no user column: without it the second person's row would be dropped as a duplicate.
export const dedupeKeys = {
  itemsWaiting: (userId: string, at: Date) => `items:${userId}:${utcHour(at)}`,
  // §1.116: a phone told "right away" may get one each pass (every NOTIFY_PASS_MINUTES).
  itemsWaitingPush: (userId: string, at: Date) =>
    `items-push:${userId}:${at.toISOString().slice(0, 16)}`,
  reconnect: (connectionId: string, at: Date, userId: string) =>
    `reconnect:${connectionId}:${utcDay(at)}:${userId}`,
  weekly: (weekStart: string, userId: string) => `weekly:${weekStart}:${userId}`,
  lead: (messageId: string, userId: string) => `lead:${messageId}:${userId}`,
  credits: (period: string, block: number, userId: string) =>
    `credits:${period}:${block}:${userId}`,
  signoff: (itemId: string, userId: string) => `signoff:${itemId}:${userId}`,
  /** C4.10: one per urgent notice's Seen card and person (each channel once, by the unique key). */
  urgent: (itemId: string, userId: string) => `urgent:${itemId}:${userId}`,
  /** §1.124: one per reply on a request and person. */
  issue: (messageId: string, userId: string) => `issue:${messageId}:${userId}`,
  /**
   * §1.149: one onboarding email per kind and intake person (`intake_person.id`). An email asked
   * again (a colleague asked twice, more questions added twice) names what it is about (`ref`).
   */
  intake: (kind: OnboardingNotificationKind, personId: string, ref?: string) =>
    `${kind}:${personId}${ref ? `:${ref}` : ""}`,
} as const;

/** §1.149: the intake person an onboarding email's key names (`<kind>:<person>[:<ref>]`). */
export function intakePersonOfKey(key: string): string | null {
  const m = /^intake_[a-z_]+:([0-9a-f-]{36})(?::|$)/.exec(key);
  return m?.[1] ?? null;
}

/** The prefix every reconnect key of one connection on one UTC day shares (the remind check). */
/** The week a weekly_table key names (`weekly:<week start>:<user>`). */
export function weekOfKey(key: string): string | undefined {
  return /^weekly:(\d{4}-\d{2}-\d{2}):/.exec(key)?.[1];
}

export const reconnectDayPrefix = (connectionId: string, at: Date) =>
  `reconnect:${connectionId}:${utcDay(at)}:`;

/** What a notification counts (`notification.counts`): whole numbers only, never a record's field. */
export const NotificationCounts = z.strictObject({
  items: z.number().int().min(0).optional(),
  runs: z.number().int().min(0).optional(),
  changes: z.number().int().min(0).optional(),
  messages: z.number().int().min(0).optional(),
  /** Credits: 0 = the included credits ran out; n = another n × 2,500 beyond them. */
  block: z.number().int().min(0).optional(),
  // v0.12 W2-G: the credits beyond the included ones that block stands for, when the client's
  // block (`tenant.settings.billing.creditBlock`) is not 2,500.
  credits: z.number().int().min(0).optional(),
  /**
   * v0.25 (§10.26): items waiting: how many continue a run's conversation with its area owner
   * (a question after one the person already had a part in).
   */
  followUps: z.number().int().min(0).optional(),
  /**
   * Items waiting (owner, 2026-12-02: "add what is waiting in the body"): how many to approve, to
   * answer and to check, and how many each agent asks. An agent's name is the client's own name
   * for it, never a record's field; no item's title goes in an email.
   */
  approve: z.number().int().min(0).optional(),
  answer: z.number().int().min(0).optional(),
  check: z.number().int().min(0).optional(),
  agents: z
    .array(z.strictObject({ name: z.string().min(1).max(120), items: z.number().int().min(1) }))
    .max(10)
    .optional(),
});
export type NotificationCounts = z.infer<typeof NotificationCounts>;

/** The page each kind links to, under APP_ORIGIN (today's web routes where they exist). */
// DECISION: the Desk is today's `/inbox`; the Weekly Table's page is `/weekly?week=` (the owner's
// redesign builds it); the lead thread is the Table (`/`) for the client and the client's page in
// the back office for the lead; credits link to the client's settings.
export function notificationPath(
  kind: NotificationKind,
  input: { weekStart?: string; clientId?: string; forOperator?: boolean; requestId?: string } = {},
): string {
  switch (kind) {
    case "issue_update":
      return input.requestId ? `/requests/${input.requestId}` : "/requests";
    case "items_waiting":
    case "signoff":
    case "urgent":
      return "/inbox";
    case "weekly_table":
      return input.weekStart ? `/weekly?week=${input.weekStart}` : "/weekly";
    case "reconnect":
      return "/connections";
    case "credits":
      return "/settings";
    case "lead_message":
      return input.forOperator && input.clientId ? `/ops/clients/${input.clientId}` : "/";
  }
}

/** The text without its trailing `/`s; linear in the length (no regular expression). */
export function trimTrailingSlashes(text: string): string {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 47) end--;
  return text.slice(0, end);
}

/** APP_ORIGIN + path, without a doubled slash. */
export function notificationLink(origin: string, path: string): string {
  return `${trimTrailingSlashes(origin)}${path}`;
}

// ── Preferences ─────────────────────────────────────────────────────────────────────────────────

/** `tenant.settings.user_notifications[userId]`: each person's own channels (no migration). */
export const USER_NOTIFICATIONS_KEY = "user_notifications";

export const PersonNotificationSettings = z.object({
  email: z.boolean(),
  sms: z.boolean(),
});
export type PersonNotificationSettings = z.infer<typeof PersonNotificationSettings>;

// DECISION: email is on and texts are off until the person turns them on (ARCHITECTURE §11.3:
// texts go "only if the person turned texts on").
export const DEFAULT_PERSON_NOTIFICATIONS: PersonNotificationSettings = { email: true, sms: false };

export function personNotifications(
  settings: Record<string, unknown> | null | undefined,
  userId: string,
): PersonNotificationSettings {
  const map = settings?.[USER_NOTIFICATIONS_KEY];
  const raw =
    map && typeof map === "object" && !Array.isArray(map)
      ? (map as Record<string, unknown>)[userId]
      : undefined;
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    email: typeof r.email === "boolean" ? r.email : DEFAULT_PERSON_NOTIFICATIONS.email,
    sms: typeof r.sms === "boolean" ? r.sms : DEFAULT_PERSON_NOTIFICATIONS.sms,
  };
}

/** Settings with one person's channels written (other people and settings untouched). */
export function withPersonNotifications(
  settings: Record<string, unknown>,
  userId: string,
  value: PersonNotificationSettings,
): Record<string, unknown> {
  const map = settings[USER_NOTIFICATIONS_KEY];
  const current = (map && typeof map === "object" && !Array.isArray(map) ? map : {}) as Record<
    string,
    unknown
  >;
  // §1.116: the person's other keys (their push settings) stay as they are.
  const mine = current[userId];
  const kept = mine && typeof mine === "object" && !Array.isArray(mine) ? mine : {};
  return { ...settings, [USER_NOTIFICATIONS_KEY]: { ...current, [userId]: { ...kept, ...value } } };
}

// ── Phone notifications (§1.116) ─────────────────────────────────────────────────────────────────

export const PersonPushSettings = z.object({
  /** Notifications on the person's registered phones. */
  push: z.boolean(),
  /** Items waiting: within the next pass (`now`) or at most once an hour (`hour`). */
  pushEvery: z.enum(["now", "hour"]),
  /** The lock screen names the business. */
  pushShowsClient: z.boolean(),
});
export type PersonPushSettings = z.infer<typeof PersonPushSettings>;

// DECISION: a person who registers a phone gets its notifications, right away, with a count only
// on the lock screen; each is theirs to change in the app (docs/plan.md §1.116).
export const DEFAULT_PERSON_PUSH: PersonPushSettings = {
  push: true,
  pushEvery: "now",
  pushShowsClient: false,
};

export function personPush(
  settings: Record<string, unknown> | null | undefined,
  userId: string,
): PersonPushSettings {
  const map = settings?.[USER_NOTIFICATIONS_KEY];
  const raw =
    map && typeof map === "object" && !Array.isArray(map)
      ? (map as Record<string, unknown>)[userId]
      : undefined;
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    push: typeof r.push === "boolean" ? r.push : DEFAULT_PERSON_PUSH.push,
    pushEvery:
      r.pushEvery === "now" || r.pushEvery === "hour" ? r.pushEvery : DEFAULT_PERSON_PUSH.pushEvery,
    pushShowsClient:
      typeof r.pushShowsClient === "boolean"
        ? r.pushShowsClient
        : DEFAULT_PERSON_PUSH.pushShowsClient,
  };
}

/** Settings with one person's push settings written (their other keys and everyone else kept). */
export function withPersonPush(
  settings: Record<string, unknown>,
  userId: string,
  value: PersonPushSettings,
): Record<string, unknown> {
  const map = settings[USER_NOTIFICATIONS_KEY];
  const current = (map && typeof map === "object" && !Array.isArray(map) ? map : {}) as Record<
    string,
    unknown
  >;
  const mine = current[userId];
  const kept = mine && typeof mine === "object" && !Array.isArray(mine) ? mine : {};
  return { ...settings, [USER_NOTIFICATIONS_KEY]: { ...current, [userId]: { ...kept, ...value } } };
}

/** Kinds that wait for the person's quiet hours on email too (texts always do). */
// §1.116: a phone notification waits like a text does.
// C4.10: an urgent notice never waits, on any channel: urgent means at once (§1.86).
export function holdsInQuietHours(kind: NotificationKind, channel: NotificationChannel): boolean {
  if (kind === "urgent") return false;
  return channel === "sms" || channel === "push" || kind === "items_waiting";
}

/**
 * C4.10: kinds sent whatever the person's own email and text switches say (their consent for
 * texts and a STOP still hold): an urgent notice reaches its person however they set the rest.
 */
export function overridesSwitches(kind: NotificationKind): boolean {
  return kind === "urgent";
}

/** `reason` while a failed send waits for its next try. */
export const retryReason = (tries: number) => `${NOTIFICATION_REASONS.sendFailed}:${tries}`;

/** How many sends failed so far, from a queued row's reason. */
export function triesOf(reason: string | null): number {
  const m = /^send_failed:(\d+)$/.exec(reason ?? "");
  return m ? Number(m[1]) : 0;
}
