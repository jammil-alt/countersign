// Test data for Google Calendar (docs/test-data-plan.md S6): events on the primary calendar, as
// Google's event resource has them (summary, start and end as `date` or `dateTime`, attendees with
// their answers), put in the simulator.
//
// Lane B is the connector's own fake Calendar (./fake.ts, `simulated`) as the simulated vendor: its
// state is the primary calendar's events, so the shared calendar tools (../calendar: list, free and
// busy, and the update's read of the event) read what was seeded as Google would answer, and an
// agent's created or changed events land in the same state.
//
// There is no Lane A: Google offers no sandbox account, and nothing on a connection says whether the
// Google account behind it is a test one. `vendor` is left out and `isSandbox` is never asked: a
// real calendar is never seeded.

import type { JsonObject } from "@countersign/core";
import { z } from "zod";
import { zonedToUtc } from "../calendar/time";
import { simulatedAddressFor } from "../gdrive/fake";
import {
  between,
  hasSeedReference,
  pick,
  type SeedDraft,
  type SeedDriver,
  type SeedMade,
  type SeedOutcome,
  type SeedRecord,
  type SeedScenario,
  type SimulatedAnswer,
  type SimulatedRequest,
  type Simulator,
} from "../seed";
import {
  type FakeCalendarState,
  type FakeGoogleAttendee,
  type FakeGoogleEvent,
  fakeGoogleCalendar,
} from "./fake";
import { GCAL_CONNECTOR_ID, GCAL_EVENTS_SCOPE, GcalCredentials } from "./index";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

const Day = z.iso.date();
const LocalOrInstant = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(Z|[+-]\d\d:\d\d)?$/);
const Zone = z.string().min(1).max(60);

/** Google's EventDateTime: a `date` (all day) or a `dateTime` (with an offset, or a `timeZone`). */
const EventTime = z.union([
  z.strictObject({ date: Day }),
  z.strictObject({ dateTime: LocalOrInstant, timeZone: Zone.optional() }),
]);

/**
 * An event, in Google's field names. The organizer is the connected person (`self: true`; their
 * address is the connection's own) unless it names someone else.
 */
export const GcalEventData = z.strictObject({
  summary: z.string().min(1).max(300),
  description: z.string().max(5000).optional(),
  location: z.string().max(300).optional(),
  start: EventTime,
  end: EventTime,
  organizer: z
    .strictObject({
      email: z.string().includes("@").max(254),
      displayName: z.string().max(200).optional(),
    })
    .optional(),
  attendees: z
    .array(
      z.strictObject({
        email: z.string().includes("@").max(254),
        displayName: z.string().max(200).optional(),
        optional: z.boolean().optional(),
        responseStatus: z.enum(["needsAction", "accepted", "declined", "tentative"]).optional(),
      }),
    )
    .max(50)
    .optional(),
  transparency: z.enum(["opaque", "transparent"]).optional(),
  status: z.enum(["confirmed", "tentative"]).optional(),
});
type EventData = z.infer<typeof GcalEventData>;

/**
 * The event id a seeded event has: Google's ids are base32hex (0-9, a-v), so it is the reference's
 * characters in hex, which makes it unique and findable.
 */
export const seedEventId = (reference: string) =>
  Array.from(reference, (c) => c.charCodeAt(0).toString(16)).join("");

// DECISION: the reference goes at the end of the event's `description` (the notes box Google's
// calendar shows and searches), and the title stays as a person would write it, so the tools'
// titles and an agent's matching on them work as in real life.
function mark(draft: SeedDraft, reference: string): JsonObject {
  const data = GcalEventData.parse(draft.data);
  return {
    ...data,
    description: data.description ? `${data.description}\n\n${reference}` : reference,
  } as JsonObject;
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const ZONE = "America/Chicago";

const dayAfter = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00`;

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** A customer's or vendor's address: the sample's, else one made from its name. */
const addressOf = (c: { name: string; email?: string }) =>
  c.email ?? `office@${slug(c.name)}.example`;

const timed = (day: string, startMinutes: number, length: number) => ({
  start: { dateTime: `${day}T${hhmm(startMinutes)}`, timeZone: ZONE },
  end: { dateTime: `${day}T${hhmm(startMinutes + length)}`, timeZone: ZONE },
});

const clientMeetings: SeedScenario = {
  name: "gcal.client_meetings",
  title: "Client meetings",
  description:
    "Meetings with Ridgeline's customers over the next days. With 3 or more, one the customer declined; 4 or more, one tentative; 5 or more, an all-day event with no one invited.",
  params: z.object({
    count: z.number().int().min(1).max(100).default(6),
    seed: z.number().int().default(1),
    days: z.number().int().min(1).max(60).default(14),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const count = Number(params.count);
    const drafts: SeedDraft[] = [];
    const titles = ["Walkthrough", "Change order review", "Schedule check-in", "Estimate review"];
    for (let i = 0; i < count; i++) {
      const day = dayAfter(ctx.today, between(ctx.random, 1, Number(params.days)));
      if (i === 4) {
        const data: EventData = {
          summary: `${pick(ctx.random, ctx.business.customers).name}: permit pickup`,
          start: { date: day },
          end: { date: dayAfter(day, 1) },
          transparency: "transparent",
        };
        drafts.push({ kind: "event", data: data as JsonObject });
        continue;
      }
      const customer = pick(ctx.random, ctx.business.customers);
      const person = pick(ctx.random, ctx.business.people);
      const start = between(ctx.random, 8, 16) * 60 + pick(ctx.random, [0, 30]);
      const data: EventData = {
        summary: `${customer.name}: ${pick(ctx.random, titles)}`,
        location: pick(ctx.random, ["Ridgeline office", "On site", "Video call"]),
        ...timed(day, start, pick(ctx.random, [30, 45, 60, 90])),
        attendees: [
          {
            email: addressOf(customer),
            displayName: customer.name,
            responseStatus: i === 2 ? "declined" : i === 3 ? "tentative" : "accepted",
          },
          { email: person.email, displayName: `${person.first} ${person.last}`, optional: true },
        ],
      };
      drafts.push({ kind: "event", data: data as JsonObject });
    }
    return drafts;
  },
};

const siteVisits: SeedScenario = {
  name: "gcal.site_visits",
  title: "Job site visits",
  description:
    "Early-morning site visits with Ridgeline's vendors, some on the same day, so free and busy has overlaps to find.",
  params: z.object({
    count: z.number().int().min(1).max(100).default(5),
    seed: z.number().int().default(1),
    days: z.number().int().min(1).max(60).default(10),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    return Array.from({ length: Number(params.count) }, () => {
      const vendor = pick(ctx.random, ctx.business.vendors);
      const day = dayAfter(ctx.today, between(ctx.random, 1, Number(params.days)));
      const price = String(between(ctx.random, 1, 40) * 250);
      const data: EventData = {
        summary: `Site visit: ${vendor.name}`,
        description: `Delivery and inspection. Material order about $${price}.`,
        location: `${between(ctx.random, 100, 9900)} Ridge Road job site`,
        ...timed(day, between(ctx.random, 6, 9) * 60, pick(ctx.random, [60, 90, 120])),
        attendees: [{ email: addressOf(vendor), displayName: vendor.name }],
      };
      return { kind: "event", data: data as JsonObject };
    });
  },
};

// ── Lane B: the simulated calendar ───────────────────────────────────────────────────────────────

const connectionOfToken = (token: string) => token.split(".")[3] ?? "unknown";

/** What the fake keeps as the connected person's address; shown as the connection's own. */
const SELF = "me@simulated.mezonas.example";

function loaded(state: JsonObject) {
  const cal = fakeGoogleCalendar({ simulated: true });
  cal.restore(state as unknown as FakeCalendarState);
  return cal;
}

/** Google's time, read into the fake's: instants for a timed event, dates for an all-day one. */
function timesOf(data: EventData): Partial<FakeGoogleEvent> {
  const s = data.start;
  const e = data.end;
  if ("date" in s && "date" in e) {
    return { allDay: true, startDate: s.date, endDate: e.date, timeZone: null };
  }
  if ("dateTime" in s && "dateTime" in e) {
    const ms = (t: { dateTime: string; timeZone?: string | undefined }) =>
      /(?:Z|[+-]\d\d:\d\d)$/.test(t.dateTime)
        ? Date.parse(t.dateTime)
        : zonedToUtc(t.dateTime, t.timeZone ?? "UTC");
    return {
      allDay: false,
      startMs: ms(s),
      endMs: ms(e),
      timeZone: s.timeZone ?? "UTC",
    };
  }
  throw new Error("an event's start and end must both be dates or both be times");
}

const simulator: Simulator = {
  credentials: (token) =>
    GcalCredentials.parse({
      accessToken: token,
      refreshToken: token,
      expiresAt: "2099-01-01T00:00:00.000Z", // a simulated session never needs a refresh
      tokenType: "Bearer",
      scope: ["openid", "email", GCAL_EVENTS_SCOPE].join(" "),
      address: simulatedAddressFor(connectionOfToken(token)),
    }) as unknown as JsonObject,
  account: (connectionId) => {
    const address = simulatedAddressFor(connectionId);
    return {
      externalAccountId: address,
      // What a sign-in leaves on the connection (gcal/index.ts `handleCallback`).
      config: { address, calendarId: "primary", scopes: ["calendar.events.owned"] },
    };
  },
  initial: () => fakeGoogleCalendar({ simulated: true }).snapshot() as unknown as JsonObject,

  async handle(state: JsonObject, req: SimulatedRequest): Promise<SimulatedAnswer> {
    const cal = loaded(state);
    const before = JSON.stringify(cal.snapshot());
    const res = await cal.fetch(req.url, {
      method: req.method,
      headers: req.headers,
      ...(req.body !== undefined ? { body: req.body } : {}),
    });
    const text = await res.text();
    const after = cal.snapshot();
    return {
      status: res.status,
      body: text ? (JSON.parse(text) as unknown) : undefined,
      ...(JSON.stringify(after) !== before ? { state: after as unknown as JsonObject } : {}),
    };
  },

  seed(state, records: readonly SeedRecord[]) {
    const cal = loaded(state);
    const made: SeedMade[] = [];
    for (const r of records) {
      const data = r.data as unknown as EventData;
      const id = seedEventId(r.reference);
      const times = timesOf(data);
      const attendees: FakeGoogleAttendee[] = (data.attendees ?? []).map((a) => ({
        email: a.email,
        ...(a.displayName ? { displayName: a.displayName } : {}),
        optional: a.optional === true,
        responseStatus: a.responseStatus ?? "needsAction",
      }));
      // The fake's `seed` makes its own id; the reference's id replaces it (the etag keeps counting).
      const event = cal.seed({
        ...(times as { startMs: number; endMs: number }),
        summary: data.summary,
        description: data.description ?? "",
        location: data.location ?? "",
        attendees,
        transparency: data.transparency ?? "opaque",
        status: data.status ?? "confirmed",
        organizer: data.organizer
          ? {
              email: data.organizer.email,
              ...(data.organizer.displayName ? { displayName: data.organizer.displayName } : {}),
              self: false,
            }
          : { email: SELF, self: true },
      });
      cal.events.delete(event.id);
      cal.events.set(id, { ...event, id });
      made.push({ kind: "event", id });
    }
    return { state: cal.snapshot() as unknown as JsonObject, made };
  },

  remove(state, made) {
    const cal = loaded(state);
    const outcomes: SeedOutcome[] = made.map((m) => {
      // Read first: ours only if it is there and still has this set's reference.
      const event = cal.events.get(m.id);
      if (!event || !m.reference || !hasSeedReference(event, m.reference)) return "left";
      cal.events.delete(m.id);
      return "removed";
    });
    return { state: cal.snapshot() as unknown as JsonObject, outcomes };
  },
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

export const gcalSeedDriver: SeedDriver = {
  connector: GCAL_CONNECTOR_ID,
  scenarios: [clientMeetings, siteVisits],
  kinds: { event: GcalEventData as unknown as z.ZodType<JsonObject> },
  mark,
  simulator,
};
