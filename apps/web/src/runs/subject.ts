// A run's title from what it is about (the API's `subject`, core RunSubject), in the reader's
// language: "Northline Panel Supply · Invoice 20418", "QuickBooks bill 20418 · Northline Panel
// Supply". Shared by the run lists, search and the run pages of both surfaces.
import { isPlainObject, pickLocalized, type RunSubject, runStartedBy } from "@countersign/core";
import { EN, type I18n } from "../i18n/i18n";
import { shortTime } from "./format";
import { eventLabel } from "./labels";

/**
 * The run's title from its document or its first change, or null when only its trigger is known
 * (each surface then titles it its own way).
 */
export function subjectTitle(
  subject: RunSubject | null | undefined,
  { t, locale }: Pick<I18n, "t" | "locale"> = EN,
): string | null {
  if (!subject) return null;
  switch (subject.kind) {
    case "document": {
      const invoice = subject.number ? t("run.subject.invoice", { number: subject.number }) : null;
      const parts = [subject.vendor, invoice].filter((p): p is string => !!p);
      return parts.length > 0 ? parts.join(" · ") : subject.filename;
    }
    case "change": {
      const name = pickLocalized(subject.name, locale);
      const head = subject.number ? `${name} ${subject.number}` : name;
      return subject.with ? `${head} · ${subject.with}` : head;
    }
    // docs/plan.md §1.188: a record the run kept as its subject, "Acme Supply · PR-1032".
    case "record": {
      const parts = [subject.label, subject.number].filter((p): p is string => !!p);
      return parts.length > 0 ? parts.join(" · ") : null;
    }
    case "trigger":
      return null;
  }
}

const STARTED_BY_TITLE: Record<string, string> = {
  schedule: "Scheduled run",
  event: "Started by an event",
  webhook: "Started by a webhook",
  manual: "Started by hand",
  message: "Started by a message",
  handoff: "Started by another agent",
  person: "Started by a person at the client",
};

/**
 * The back office's title for a run: its subject, else the trigger in plain words ("When an
 * invoice has been read"), else the workflow's name.
 */
export function opsRunTitle(
  subject: RunSubject | null | undefined,
  fallback: string | null = null,
): string {
  const title = subjectTitle(subject);
  if (title) return title;
  if (subject?.kind === "trigger") {
    if (subject.event) return `When ${eventLabel(subject.event)}`;
    if (subject.startedBy) return STARTED_BY_TITLE[subject.startedBy] ?? "Run";
  }
  return fallback ?? "Run";
}

/**
 * The run's title without its counterparty, for a table that has little room: "Invoice 20418",
 * "QuickBooks bill 20418". The full title (opsRunTitle) goes in the cell's tooltip.
 */
export function opsRunShortTitle(
  subject: RunSubject | null | undefined,
  fallback: string | null = null,
  { t, locale }: Pick<I18n, "t" | "locale"> = EN,
): string {
  if (subject?.kind === "document" && subject.number)
    return t("run.subject.invoice", { number: subject.number });
  if (subject?.kind === "change") {
    const name = pickLocalized(subject.name, locale);
    return subject.number ? `${name} ${subject.number}` : name;
  }
  if (subject?.kind === "record" && subject.number) return subject.number;
  return opsRunTitle(subject, fallback);
}

const CHANNEL_WORDS: Record<string, string> = {
  email: "Email",
  sms: "Text",
  whatsapp: "WhatsApp",
  voice: "Call",
  command: "Command",
};

/** What started a run, in a few words: "Email", "Scheduled", "Handoff", "When an invoice …". */
function triggerWords(trigger: Record<string, unknown>): string {
  const by = runStartedBy(trigger);
  switch (by) {
    case "message": {
      const channel = typeof trigger.channel === "string" ? trigger.channel : "";
      return CHANNEL_WORDS[channel] ?? "Message";
    }
    case "schedule":
      return "Scheduled";
    case "handoff":
      return "Handoff";
    case "manual":
      return "By hand";
    case "person":
      return "By a person at the client";
    case "webhook":
      return "Webhook";
    case "event":
      return typeof trigger.eventType === "string"
        ? `When ${eventLabel(trigger.eventType)}`
        : "Event";
    default:
      return "Run";
  }
}

/**
 * The back office's runs table names a run by its trigger (owner, 2026-12-04: "Email: Matt
 * McCabe <time and date>" or "Scheduled <time and date>"): what started it, who it came from
 * where a person is known, and when it started.
 */
export function opsRunTrigger(
  r: {
    trigger: unknown;
    from?: string | null | undefined;
    startedAt: string | null;
    createdAt: string;
  },
  now: Date = new Date(),
): string {
  const trigger = isPlainObject(r.trigger) ? r.trigger : {};
  const words = triggerWords(trigger);
  const head = r.from ? `${words}: ${r.from}` : words;
  return `${head} · ${shortTime(r.startedAt ?? r.createdAt, now)}`;
}
