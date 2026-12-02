// A notification as sent (ARCHITECTURE §11.3): the kind's fixed sentence in the person's language,
// its counts and one link. Email gets plain text and a small HTML part in the design system's
// colours (no images, no tracking); a text is one line and the link. Nothing else goes in: the
// inputs are the kind, whole numbers, a week's date and the link, and for items waiting the
// client's own names for the agents that ask (owner, 2026-12-02).

import type { Locale } from "../i18n/locale";
import { NOTIFY_WORDS, type NotifyNumbers } from "../i18n/notify";
import {
  CREDITS_BLOCK,
  type NotificationChannel,
  type NotificationCounts,
  type NotificationKind,
} from "./notify";

export interface RenderInput {
  kind: NotificationKind;
  channel: NotificationChannel;
  counts: NotificationCounts;
  /** APP_ORIGIN + the page. */
  link: string;
  locale: Locale;
  /** lead_message: true when it goes to the lead (a client wrote), false when to the client. */
  toLead?: boolean;
  /** weekly_table: the week's Monday, which its sentence names. */
  weekStart?: string;
}

export interface RenderedNotification {
  subject: string;
  text: string;
  /** Email only. */
  html?: string;
}

// The design system's light colours (packages/design-system/tokens.css), inlined: mail clients
// read no stylesheet.
const INK = "#1A1F26";
const MUTED = "#5B636D";
const SLATE = "#23415E";
const PAPER = "#FAFAF9";
const LINE = "#E6E8EA";

/** The brand's colours for Mezonas' own email (mail clients don't read the design system's CSS). */
export const EMAIL_COLORS = {
  ink: INK,
  muted: MUTED,
  slate: SLATE,
  paper: PAPER,
  line: LINE,
} as const;

function numbers(counts: NotificationCounts, locale: Locale, weekStart?: string): NotifyNumbers {
  const fmt = new Intl.NumberFormat(locale);
  const week = weekStart
    ? new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
        new Date(`${weekStart}T00:00:00Z`),
      )
    : "";
  return {
    n: fmt.format(counts.items ?? counts.messages ?? 0),
    runs: fmt.format(counts.runs ?? 0),
    changes: fmt.format(counts.changes ?? 0),
    // v0.12 W2-G: the count the billing pass gives, else the block × 2,500.
    credits: fmt.format(counts.credits ?? (counts.block ?? 0) * CREDITS_BLOCK),
    followUps: fmt.format(counts.followUps ?? 0),
    week,
  };
}

/** The headline, an optional second sentence and the action's words. */
function sentences(input: RenderInput): { headline: string; line: string | null; action: string } {
  const w = NOTIFY_WORDS[input.locale];
  const x = numbers(input.counts, input.locale, input.weekStart);
  switch (input.kind) {
    // DECISION (C4.10): an urgent notice says what any open card does, "1 item is waiting for
    // you", as its direct sends did: the kind's fixed sentence and a count, never the notice's
    // own words (§11.3), and no new sentence to translate.
    case "items_waiting":
    case "urgent": {
      // v0.25 (§10.26): a follow-up in a run's conversation with its owner says so, as a count.
      const items = input.counts.items ?? 0;
      const follow = input.kind === "items_waiting" ? (input.counts.followUps ?? 0) : 0;
      return {
        headline:
          items === 1 && follow === 1
            ? w.itemsWaiting.followUp.only
            : w.itemsWaiting.subject(items, x),
        line: follow > 0 && items > 1 ? w.itemsWaiting.followUp.line(follow, x) : null,
        action: w.itemsWaiting.action,
      };
    }
    case "weekly_table":
      return {
        headline: w.weeklyTable.subject(x),
        line: w.weeklyTable.line(x),
        action: w.weeklyTable.action,
      };
    case "reconnect":
      return { headline: w.reconnect.subject, line: w.reconnect.line, action: w.reconnect.action };
    case "credits":
      return {
        headline: w.credits.subject(input.counts.block ?? 0, x),
        line: w.credits.line,
        action: w.credits.action,
      };
    case "lead_message": {
      const c = input.counts.messages ?? 1;
      return {
        headline: input.toLead ? w.leadMessage.toLead(c, x) : w.leadMessage.toClient(c, x),
        line: null,
        action: w.leadMessage.action,
      };
    }
    case "signoff":
      return { headline: w.signoff.subject, line: w.signoff.line, action: w.signoff.action };
    case "issue_update":
      return { headline: w.issueUpdate.subject, line: null, action: w.issueUpdate.action };
  }
}

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * Items waiting, in the email's body (owner, 2026-12-02): what they ask of the person, by kind,
 * and how many each agent asks. Counts and the client's own agent names only.
 */
function waitingDetail(
  input: RenderInput,
): { kinds: string | null; agents: string[]; heading: string } | null {
  if (input.kind !== "items_waiting") return null;
  const c = input.counts;
  const w = NOTIFY_WORDS[input.locale].itemsWaiting;
  const fmt = new Intl.NumberFormat(input.locale);
  const any = (c.approve ?? 0) + (c.answer ?? 0) + (c.check ?? 0) > 0;
  const kinds = any
    ? w.kinds({
        approve: fmt.format(c.approve ?? 0),
        answer: fmt.format(c.answer ?? 0),
        check: fmt.format(c.check ?? 0),
      })
    : null;
  const agents = (c.agents ?? []).map((a) => `${a.name}: ${fmt.format(a.items)}`);
  return kinds || agents.length > 0 ? { kinds, agents, heading: w.byAgent } : null;
}

export function renderNotification(input: RenderInput): RenderedNotification {
  const { headline, line, action } = sentences(input);
  // A phone notification's lock-screen words are `renderPush`'s; this one line is its record.
  if (input.channel === "sms" || input.channel === "push") {
    return { subject: headline, text: `Mezonas: ${headline}. ${input.link}` };
  }
  const footer = NOTIFY_WORDS[input.locale].footer;
  const detail = waitingDetail(input);
  const text = [
    `${headline}.`,
    ...(line ? [line] : []),
    ...(detail?.kinds ? ["", detail.kinds] : []),
    ...(detail && detail.agents.length > 0
      ? ["", `${detail.heading}:`, ...detail.agents.map((a) => `- ${a}`)]
      : []),
    "",
    `${action}: ${input.link}`,
    "",
    footer,
  ].join("\n");
  const p = (s: string, color = INK) =>
    `<p style="margin:0 0 12px;color:${color};font:15px/1.5 Helvetica,Arial,sans-serif">${escapeHtml(s)}</p>`;
  const html = [
    `<div style="background:${PAPER};padding:24px">`,
    `<div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid ${LINE};border-radius:8px;padding:24px">`,
    p(`${headline}.`),
    ...(line ? [p(line)] : []),
    ...(detail?.kinds ? [p(detail.kinds, MUTED)] : []),
    ...(detail && detail.agents.length > 0
      ? [
          `<p style="margin:16px 0 4px;color:${MUTED};font:600 12px/1.4 Helvetica,Arial,sans-serif;letter-spacing:.04em;text-transform:uppercase">${escapeHtml(detail.heading)}</p>`,
          `<ul style="margin:0 0 12px;padding:0 0 0 18px;color:${INK};font:15px/1.6 Helvetica,Arial,sans-serif">${detail.agents.map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ul>`,
        ]
      : []),
    `<p style="margin:16px 0"><a href="${escapeHtml(input.link)}" style="display:inline-block;background:${SLATE};color:${PAPER};text-decoration:none;padding:10px 16px;border-radius:6px;font:600 14px Helvetica,Arial,sans-serif">${escapeHtml(action)}</a></p>`,
    p(footer, MUTED),
    "</div></div>",
  ].join("");
  return { subject: headline, text, html };
}

/** A phone notification (§1.116): a title and one sentence, the count and nothing else. */
export interface RenderedPush {
  title: string;
  body: string;
}

/**
 * The lock screen's words: "Mezonas" and the kind's sentence, or the business's name in its place
 * when the person chose that. No amounts, vendors, customers or links: the app opens the page.
 */
export function renderPush(
  input: Omit<RenderInput, "channel" | "link"> & { clientName?: string | null },
): RenderedPush {
  const { headline } = sentences({ ...input, channel: "push", link: "" });
  const name = input.clientName?.trim();
  return { title: name ? name : "Mezonas", body: `${headline}.` };
}
