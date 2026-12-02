import { describe, expect, it } from "vitest";
import { LOCALES } from "../i18n/locale";
import {
  dedupeKeys,
  holdsInQuietHours,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_KINDS,
  type NotificationCounts,
  notificationLink,
  notificationPath,
  overridesSwitches,
  personNotifications,
  reconnectDayPrefix,
  retryReason,
  triesOf,
  trimTrailingSlashes,
  weekOfKey,
  withPersonNotifications,
} from "./notify";
import { renderNotification } from "./render";

const U = "0190f0a0-0000-7000-8000-000000000001";
const C = "0190f0a0-0000-7000-8000-000000000002";

describe("dedupe keys", () => {
  it("items: one per person and UTC hour", () => {
    const a = dedupeKeys.itemsWaiting(U, new Date("2026-11-06T10:05:00Z"));
    const b = dedupeKeys.itemsWaiting(U, new Date("2026-11-06T10:55:00Z"));
    const c = dedupeKeys.itemsWaiting(U, new Date("2026-11-06T11:00:00Z"));
    expect(a).toBe(`items:${U}:2026-11-06T10`);
    expect(a).toBe(b);
    expect(c).not.toBe(a);
  });

  it("reconnect: per connection, UTC day and person; the day prefix finds them", () => {
    const at = new Date("2026-11-06T23:59:00Z");
    const k = dedupeKeys.reconnect(C, at, U);
    expect(k).toBe(`reconnect:${C}:2026-11-06:${U}`);
    expect(k.startsWith(reconnectDayPrefix(C, at))).toBe(true);
    expect(dedupeKeys.reconnect(C, new Date("2026-11-07T00:00:00Z"), U)).not.toBe(k);
  });

  it("weekly, lead, credits and sign-off keys", () => {
    expect(dedupeKeys.weekly("2026-11-02", U)).toBe(`weekly:2026-11-02:${U}`);
    expect(weekOfKey(dedupeKeys.weekly("2026-11-02", U))).toBe("2026-11-02");
    expect(weekOfKey(dedupeKeys.signoff(C, U))).toBeUndefined();
    expect(dedupeKeys.lead(C, U)).toBe(`lead:${C}:${U}`);
    expect(dedupeKeys.credits("2026-11", 2, U)).toBe(`credits:2026-11:2:${U}`);
    expect(dedupeKeys.signoff(C, U)).toBe(`signoff:${C}:${U}`);
  });
});

describe("links", () => {
  it("trims trailing slashes, and 100k of them fast", () => {
    expect(trimTrailingSlashes("https://x.test///")).toBe("https://x.test");
    expect(trimTrailingSlashes("https://x.test")).toBe("https://x.test");
    expect(trimTrailingSlashes("///")).toBe("");
    expect(trimTrailingSlashes("")).toBe("");
    expect(notificationLink("https://x.test/", "/inbox")).toBe("https://x.test/inbox");
    const many = `https://x.test${"/".repeat(100_000)}a${"/".repeat(100_000)}`;
    const started = Date.now();
    expect(trimTrailingSlashes(many)).toBe(`https://x.test${"/".repeat(100_000)}a`);
    expect(trimTrailingSlashes("/".repeat(100_000))).toBe("");
    expect(Date.now() - started).toBeLessThan(200);
  });
});

describe("preferences", () => {
  it("email on and texts off by default; a person's choice is kept apart", () => {
    expect(personNotifications({}, U)).toEqual({ email: true, sms: false });
    const s = withPersonNotifications({ other: 1 }, U, { email: false, sms: true });
    expect(personNotifications(s, U)).toEqual({ email: false, sms: true });
    expect(personNotifications(s, C)).toEqual({ email: true, sms: false });
    expect(s.other).toBe(1);
  });

  it("quiet hours hold texts always and emails only for items waiting", () => {
    expect(holdsInQuietHours("weekly_table", "sms")).toBe(true);
    expect(holdsInQuietHours("items_waiting", "email")).toBe(true);
    expect(holdsInQuietHours("weekly_table", "email")).toBe(false);
    expect(holdsInQuietHours("reconnect", "email")).toBe(false);
    // C4.10: an urgent notice is never held, on any channel; it overrides the person's switches.
    for (const channel of NOTIFICATION_CHANNELS) {
      expect(holdsInQuietHours("urgent", channel)).toBe(false);
    }
    expect(overridesSwitches("urgent")).toBe(true);
    expect(overridesSwitches("items_waiting")).toBe(false);
    expect(notificationPath("urgent")).toBe("/inbox");
  });

  it("retries count in the reason", () => {
    expect(triesOf(null)).toBe(0);
    expect(triesOf(retryReason(2))).toBe(2);
    expect(triesOf("quiet_hours")).toBe(0);
  });
});

describe("rendering", () => {
  const counts: Record<(typeof NOTIFICATION_KINDS)[number], NotificationCounts> = {
    items_waiting: { items: 3 },
    weekly_table: { runs: 12, changes: 4 },
    reconnect: {},
    credits: { block: 2 },
    lead_message: { messages: 2 },
    signoff: {},
    issue_update: {},
    urgent: { items: 1 },
  };

  it("every kind, channel and language: a sentence with the counts and exactly one link", () => {
    for (const kind of NOTIFICATION_KINDS) {
      for (const channel of NOTIFICATION_CHANNELS) {
        for (const locale of LOCALES) {
          const link = notificationLink(
            "https://app.mezonas.test/",
            notificationPath(kind, { weekStart: "2026-11-02" }),
          );
          const r = renderNotification({
            kind,
            channel,
            counts: counts[kind],
            link,
            locale,
            weekStart: "2026-11-02",
          });
          expect(r.subject.length).toBeGreaterThan(5);
          expect(r.text).toContain(link);
          const urls = r.text.match(/https?:\/\/\S+/g) ?? [];
          expect(urls).toEqual([link]);
          if (channel === "email") {
            expect(r.html).toContain(link);
            expect(r.html).not.toMatch(/<img|<script/i);
            expect((r.html?.match(/href=/g) ?? []).length).toBe(1);
          } else {
            expect(r.html).toBeUndefined();
            expect(r.text.length).toBeLessThanOrEqual(320);
          }
        }
      }
    }
  });

  it("counts show; no double slash in links", () => {
    const r = renderNotification({
      kind: "items_waiting",
      channel: "email",
      counts: { items: 3 },
      link: notificationLink("https://app.mezonas.test/", "/inbox"),
      locale: "en",
    });
    expect(r.subject).toBe("3 items wait for you in Mezonas");
    expect(r.text).toContain("https://app.mezonas.test/inbox");
    const one = renderNotification({
      kind: "items_waiting",
      channel: "sms",
      counts: { items: 1 },
      link: "https://x.test/inbox",
      locale: "en",
    });
    expect(one.text).toBe("Mezonas: 1 item waits for you in Mezonas. https://x.test/inbox");
  });

  // v0.25 (§10.26): a follow-up in a run's conversation with its owner names it as one.
  it("names a follow-up as part of a conversation the person is already in", () => {
    const one = renderNotification({
      kind: "items_waiting",
      channel: "sms",
      counts: { items: 1, followUps: 1 },
      link: "https://x.test/inbox",
      locale: "en",
    });
    expect(one.text).toBe(
      "Mezonas: A follow-up question waits for you in Mezonas. https://x.test/inbox",
    );
    const some = renderNotification({
      kind: "items_waiting",
      channel: "email",
      counts: { items: 3, followUps: 2 },
      link: "https://x.test/inbox",
      locale: "en",
    });
    expect(some.subject).toBe("3 items wait for you in Mezonas");
    expect(some.text).toContain("2 of them follow up on conversations you are already in.");
    // None: as before, with no second sentence.
    const none = renderNotification({
      kind: "items_waiting",
      channel: "email",
      counts: { items: 3, followUps: 0 },
      link: "https://x.test/inbox",
      locale: "en",
    });
    expect(none.text.split("\n")[1]).toBe("");
    for (const locale of LOCALES) {
      const r = renderNotification({
        kind: "items_waiting",
        channel: "email",
        counts: { items: 2, followUps: 1 },
        link: "https://x.test/inbox",
        locale,
      });
      expect(r.text.split("\n")[1]?.length).toBeGreaterThan(10);
      expect(r.text).not.toContain("!");
    }
  });

  it("the weekly sentence carries runs and changes; credits the block's credits", () => {
    const w = renderNotification({
      kind: "weekly_table",
      channel: "email",
      counts: counts.weekly_table,
      weekStart: "2026-11-02",
      link: "https://x.test/weekly",
      locale: "en",
    });
    expect(w.subject).toBe("Your weekly summary for the week of November 2, 2026");
    expect(w.text).toContain("12 runs done, 4 changes to your tools");
    const c = renderNotification({
      kind: "credits",
      channel: "email",
      counts: { block: 2 },
      link: "https://x.test/settings",
      locale: "de",
    });
    expect(c.subject).toContain("5.000");
  });

  it("lead messages read differently for the client and for the lead", () => {
    const base = {
      kind: "lead_message" as const,
      channel: "email" as const,
      counts: { messages: 1 },
      link: "https://x.test/",
      locale: "en" as const,
    };
    expect(renderNotification(base).subject).toBe("You have a new message from your Mezonas lead");
    expect(renderNotification({ ...base, toLead: true }).subject).toBe(
      "A client sent you a new message",
    );
  });

  it("links are escaped in the HTML part", () => {
    const r = renderNotification({
      kind: "reconnect",
      channel: "email",
      counts: {},
      link: 'https://x.test/connections?a="b"&c=<d>',
      locale: "en",
    });
    expect(r.html).not.toContain('"b"');
    expect(r.html).toContain("&quot;b&quot;&amp;c=&lt;d&gt;");
  });
});

// Owner, 2026-12-02: the items-waiting email says what waits, by kind and by agent, in counts.
describe("the items-waiting email's body", () => {
  it("lists what each kind and each agent asks, and nothing else", () => {
    const out = renderNotification({
      kind: "items_waiting",
      channel: "email",
      counts: {
        items: 38,
        approve: 3,
        answer: 2,
        check: 33,
        agents: [
          { name: "Material quotes from vendors", items: 20 },
          { name: "AP intake", items: 18 },
        ],
      },
      link: "https://app.mezonas.com/inbox",
      locale: "en",
    });
    expect(out.subject).toBe("38 items wait for you in Mezonas");
    expect(out.text).toContain("3 to approve · 2 questions · 33 to check");
    expect(out.text).toContain(
      "From your agents:\n- Material quotes from vendors: 20\n- AP intake: 18",
    );
    expect(out.html).toContain("<li>AP intake: 18</li>");
    // A text stays one line.
    const sms = renderNotification({
      kind: "items_waiting",
      channel: "sms",
      counts: { items: 38, approve: 3, agents: [{ name: "AP intake", items: 18 }] },
      link: "https://app.mezonas.com/inbox",
      locale: "en",
    });
    expect(sms.text).toBe(
      "Mezonas: 38 items wait for you in Mezonas. https://app.mezonas.com/inbox",
    );
  });
});
