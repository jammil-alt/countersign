// Shared words, tones and times for runs and steps (back office run view, portal timeline), in the
// reader's language: the portal passes its I18n, the back office reads English (EN).
import { formatAmount, type RunStateFields, runState } from "@countersign/core";
import type { PlainKey } from "../i18n/catalog";
import { EN, type I18n } from "../i18n/i18n";
import type { Tone } from "../ui/primitives";

/** A run that may still change: its screens poll (plan §1.2 "Live updates"). */
export function isRunGoing(status: string): boolean {
  return status === "queued" || status === "running" || status === "waiting";
}

/** How often a screen asks again about a run that waits on a person (docs/audit-plan.md 2.2). */
export const WAITING_POLL_MS = 30_000;

/**
 * How often a run's screen asks again: every `fast` ms while it is queued or running, every 30 s
 * while it waits on a person (an approval or an answer moves it, and a person takes minutes), and
 * never once it has finished (null). Only the polling reads this; what a run is shown as still
 * comes from `isRunGoing`, `runState` and the chips.
 */
// DECISION: a waiting run is polled every 30 s, not at the working rate (docs/audit-plan.md 2.2):
// a run page left open on a run waiting for approval asked 30 times a minute for no change. A
// decision made on the same page reloads it at once, so only a decision made elsewhere waits for
// the next tick.
export function runPollMs(run: RunStateFields, fast: number): number | null {
  switch (runState(run)) {
    case "queued":
    case "running":
      return fast;
    case "waiting":
      return WAITING_POLL_MS;
    default:
      return null;
  }
}

/** A list's poll: the fastest any of its runs needs (`runPollMs`), or null when none is open. */
export function runsPollMs(runs: readonly RunStateFields[], fast: number): number | null {
  let ms: number | null = null;
  for (const r of runs) {
    const each = runPollMs(r, fast);
    if (each !== null && (ms === null || each < ms)) ms = each;
  }
  return ms;
}

const RUN_WORDS: Record<string, PlainKey> = {
  queued: "run.status.queued",
  running: "run.status.running",
  waiting: "run.status.waiting",
  succeeded: "run.status.succeeded",
  failed: "run.status.failed",
  cancelled: "run.status.cancelled",
};

export function runStatusLabel(status: string, { t }: Pick<I18n, "t"> = EN): string {
  const key = RUN_WORDS[status];
  return key ? t(key) : status;
}

export function runStatusTone(status: string): Tone {
  switch (status) {
    case "succeeded":
      return "positive";
    case "failed":
      return "risk";
    case "waiting":
      // Waiting on a person: an approval or an answer.
      return "warning";
    case "running":
    case "queued":
      return "accent";
    default:
      return "neutral";
  }
}

const STEP_WORDS: Record<string, PlainKey> = {
  pending: "step.status.pending",
  running: "step.status.running",
  waiting: "step.status.waiting",
  succeeded: "step.status.succeeded",
  failed: "step.status.failed",
  skipped: "step.status.skipped",
  cancelled: "step.status.cancelled",
};

export function stepStatusLabel(status: string, { t }: Pick<I18n, "t"> = EN): string {
  const key = STEP_WORDS[status];
  return key ? t(key) : status.replace(/_/g, " ");
}

/** "07:02" today, "3 Nov, 07:02" otherwise; in the viewer's time zone, in the house format. */
export function shortTime(
  iso: string | null,
  now: Date = new Date(),
  { fmt }: Pick<I18n, "fmt"> = EN,
): string {
  return fmt.time(iso, now);
}

/** "4 s", "3 min", "2 h 5 min", "7 d", "2 d 4 h". */
export function duration(
  from: string | null,
  to: string | null,
  now: Date = new Date(),
  i18n: Pick<I18n, "t"> = EN,
): string {
  if (!from) return "";
  return msWords((to ? new Date(to) : now).getTime() - new Date(from).getTime(), i18n);
}

/**
 * A length of time in words, from milliseconds: "4 s", "3 min", "2 h 5 min", and from a day on
 * in days and hours ("7 d", "2 d 4 h"), so a week reads as a week and not as "168 h".
 */
// DECISION: from 24 h a length is days and whole hours (minutes dropped): "168 h" read as a typo.
export function msWords(ms: number, { t }: Pick<I18n, "t"> = EN): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return t("duration.seconds", { n: s });
  const m = Math.round(s / 60);
  if (m < 60) return t("duration.minutes", { n: m });
  const hrs = Math.floor(m / 60);
  if (hrs < 24) {
    return m % 60 === 0
      ? t("duration.hours", { n: hrs })
      : t("duration.hoursMinutes", { h: hrs, m: m % 60 });
  }
  const days = Math.floor(hrs / 24);
  return hrs % 24 === 0
    ? t("duration.days", { n: days })
    : t("duration.daysHours", { d: days, h: hrs % 24 });
}

/**
 * How long a run worked: start to finish (or to now while it goes) less the time it waited on
 * people (`waitedMs`, the joined spans of its inbox items). Null before it starts.
 */
export function runWorkedMs(
  r: { startedAt: string | null; finishedAt: string | null; waitedMs?: number | undefined },
  now: Date = new Date(),
): number | null {
  if (!r.startedAt) return null;
  const end = r.finishedAt ? new Date(r.finishedAt) : now;
  const all = end.getTime() - new Date(r.startedAt).getTime();
  return Math.max(0, all - (r.waitedMs ?? 0));
}

/**
 * An amount with its currency, in the reader's locale: "9742.3500" USD → "$9,742.35". The one
 * money formatter for runs and changes on both sides; from the decimal string, never a float.
 */
export function money(
  amount: string | null | undefined,
  currency = "USD",
  { fmt }: Pick<I18n, "fmt"> = EN,
): string {
  return fmt.money(amount, currency);
}

/** `{ amount: "9742.3500", currency: "USD" }`, the shape money takes in payloads and records. */
export function moneyShape(v: unknown): { amount: string; currency: string } | null {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length !== 2 || typeof o.amount !== "string" || typeof o.currency !== "string") {
    return null;
  }
  return /^-?\d+(\.\d+)?$/.test(o.amount) && /^[A-Z]{3}$/.test(o.currency)
    ? { amount: o.amount, currency: o.currency }
    : null;
}

/** Model cost (operator only): "$0.09", from the decimal string, never a float. */
export function usd(amount: string | null | undefined): string {
  if (!amount) return "$0.00";
  try {
    return `$${formatAmount(amount, 2)}`;
  } catch {
    return `$${amount}`;
  }
}

/**
 * When something last ran, short enough to line up in a column (owner, 2026-12-01): today its time,
 * then "1d ago" to "7d ago", then whole weeks rounded down ("2w ago" for 17 days).
 */
export function lastRunWords(
  iso: string,
  now: Date = new Date(),
  /** The reader's words (the portal's languages); English when left out. */
  words?: { time(iso: string): string; days(n: number): string; weeks(n: number): string },
): string {
  const at = new Date(iso);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days <= 0) {
    return words
      ? words.time(iso)
      : at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  if (days <= 7) return words ? words.days(days) : `${days}d ago`;
  const weeks = Math.floor(days / 7);
  return words ? words.weeks(weeks) : `${weeks}w ago`;
}

/** The exact date and time, for a tooltip: "Mon, Dec 1, 2026, 10:42 AM". */
export function fullTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
