// Test data for Outlook Calendar (docs/test-data-plan.md S6): events on the connection's calendar,
// as Graph's event JSON has them, for the shared calendar tools (`calendar.events.list` and get).
//
// Lane B is the connector's own fake Outlook Calendar (./fake.ts) in its `simulated` mode: its
// events are the state, and a seeded event is added to the default calendar, so the calendar view
// answers it as Graph would. There is no Lane A (`vendor` is left out): Microsoft offers no sandbox
// tenant a connection can be proven to be on, and a client's own calendar is never ours to write
// into (an event would also email its attendees).

import type { JsonObject } from "@countersign/core";
import { z } from "zod";
import {
  answerFromFake,
  simulatedMicrosoftAddress,
  simulatedMicrosoftCredentials,
} from "../microsoft/seed";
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
import { fakeOutlookCalendar, SIMULATED_ME } from "./fake";
import { CALENDARS_READWRITE, OUTLOOK_CALENDAR_CONNECTOR_ID } from "./index";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

/** A time as Graph's `dateTime` has it in UTC, without the zone (`2026-12-07T15:00:00`). */
const Local = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);

/**
 * An event to seed. Times are UTC. With no `organizer` the connection's own person organizes it;
 * with one, that person does (an invitation the connection's person received).
 */
export const OutlookEventData = z.strictObject({
  subject: z.string().min(1).max(180),
  start: Local,
  end: Local,
  allDay: z.boolean().optional(),
  location: z.string().max(200).optional(),
  body: z.string().max(2000).optional(),
  attendees: z
    .array(
      z.strictObject({
        address: z.email(),
        name: z.string().min(1).max(100).optional(),
        optional: z.boolean().optional(),
        response: z.enum(["none", "accepted", "declined", "tentativelyAccepted"]).optional(),
      }),
    )
    .max(20)
    .optional(),
  organizer: z.strictObject({ address: z.email(), name: z.string().min(1).max(100) }).optional(),
  showAs: z.enum(["busy", "free", "tentative", "oof", "workingElsewhere"]).optional(),
  cancelled: z.boolean().optional(),
  online: z.boolean().optional(),
});
type EventData = z.infer<typeof OutlookEventData>;

// DECISION: the reference goes at the end of the subject, the line every calendar view shows and
// searches, in brackets so the title still reads first.
function mark(draft: SeedDraft, reference: string): JsonObject {
  const data = OutlookEventData.parse(draft.data);
  return { ...data, subject: `${data.subject} (${reference})` } as JsonObject;
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");

const dayAfter = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

const event = (data: EventData): SeedDraft => ({ kind: "event", data: data as JsonObject });

/** A timed event on `day` from `hour` for `minutes`. */
function timed(day: string, hour: number, minute: number, minutes: number) {
  const at = Date.parse(`${day}T${pad(hour)}:${pad(minute)}:00Z`);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 19);
  return { start: iso(at), end: iso(at + minutes * 60_000) };
}

const weekSchedule: SeedScenario = {
  name: "outlook_calendar.week_schedule",
  title: "A working week",
  description:
    "Site walks with Ridgeline's customers and calls with its vendors over the coming days. With 3 or more, one invitation from a customer; 4 or more, an all-day inspection; 6 or more, one cancelled.",
  params: z.object({
    count: z.number().int().min(1).max(60).default(8),
    seed: z.number().int().default(1),
    days: z.number().int().min(1).max(30).default(7),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const count = Number(params.count);
    const days = Number(params.days);
    const drafts: SeedDraft[] = [];
    const day = () => dayAfter(ctx.today, between(ctx.random, 0, days - 1));
    const team = () => pick(ctx.random, ctx.business.people);
    const invitee = (p: { first: string; last: string; email: string }) => ({
      address: p.email,
      name: `${p.first} ${p.last}`,
    });
    // A contact's email may be a whole address or only its first part (the sample business gives
    // a vendor rep's that way).
    const customerAddress = (c: { name: string; email?: string }) =>
      c.email?.includes("@") ? c.email : `${c.email ?? "contact"}@${slug(c.name)}.example`;

    for (let i = 0; i < count; i++) {
      const hour = between(ctx.random, 14, 21);
      const times = timed(day(), hour, pick(ctx.random, [0, 30]), pick(ctx.random, [30, 60, 90]));
      if (i === 2) {
        // An invitation: the customer organizes it and the connection's person is a guest.
        const c = pick(ctx.random, ctx.business.customers);
        drafts.push(
          event({
            subject: `Walkthrough with ${c.name}`,
            ...times,
            location: "Job site",
            organizer: { address: customerAddress(c), name: c.name },
          }),
        );
      } else if (i === 3) {
        const d = day();
        drafts.push(
          event({
            subject: "City inspection day",
            start: `${d}T00:00:00`,
            end: `${dayAfter(d, 1)}T00:00:00`,
            allDay: true,
            showAs: "free",
          }),
        );
      } else if (i % 2 === 0) {
        const c = pick(ctx.random, ctx.business.customers);
        const lead = team();
        drafts.push(
          event({
            subject: `Site walk: ${c.name}`,
            ...times,
            location: "Job site",
            attendees: [
              { address: customerAddress(c), name: c.name, response: "accepted" },
              invitee(lead),
            ],
          }),
        );
      } else {
        const v = pick(ctx.random, ctx.business.vendors);
        drafts.push(
          event({
            subject: `Order call: ${v.name}`,
            ...times,
            online: true,
            attendees: [
              {
                address: customerAddress(v),
                name: v.name,
                response: pick(ctx.random, ["none", "accepted", "tentativelyAccepted"] as const),
              },
            ],
          }),
        );
      }
    }
    if (count >= 6) {
      const last = drafts[count - 1];
      if (last) {
        drafts[count - 1] = {
          kind: "event",
          data: { ...(last.data as EventData), cancelled: true } as JsonObject,
        };
      }
    }
    return drafts;
  },
};

const doubleBooked: SeedScenario = {
  name: "outlook_calendar.double_booked",
  title: "Overlapping meetings",
  description: "Pairs of meetings that overlap on the same afternoon, for a conflict check.",
  params: z.object({
    pairs: z.number().int().min(1).max(20).default(2),
    seed: z.number().int().default(1),
    days: z.number().int().min(1).max(30).default(7),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const drafts: SeedDraft[] = [];
    for (let i = 0; i < Number(params.pairs); i++) {
      const d = dayAfter(ctx.today, between(ctx.random, 0, Number(params.days) - 1));
      const hour = between(ctx.random, 14, 19);
      const c = pick(ctx.random, ctx.business.customers);
      const v = pick(ctx.random, ctx.business.vendors);
      drafts.push(
        event({ subject: `Estimate review: ${c.name}`, ...timed(d, hour, 0, 60) }),
        event({ subject: `Delivery call: ${v.name}`, ...timed(d, hour, 30, 60) }),
      );
    }
    return drafts;
  },
};

// ── Lane B: the simulated Outlook Calendar ───────────────────────────────────────────────────────

const CALENDAR_ID = fakeOutlookCalendar(undefined, { simulated: true }).calendarId;

function loaded(state: JsonObject) {
  const calendar = fakeOutlookCalendar(undefined, { simulated: true });
  calendar.restore(state as unknown as Parameters<typeof calendar.restore>[0]);
  return calendar;
}

const simulator: Simulator = {
  credentials: (token) => simulatedMicrosoftCredentials(token, CALENDARS_READWRITE),
  account: (connectionId) => ({
    externalAccountId: simulatedMicrosoftAddress(connectionId),
    // What a sign-in leaves on the connection (outlook_calendar/index.ts `handleCallback`).
    config: {
      address: simulatedMicrosoftAddress(connectionId),
      calendarId: CALENDAR_ID,
      calendarName: "Calendar",
      scopes: [CALENDARS_READWRITE],
    },
  }),
  // A new calendar has no events.
  initial: () =>
    fakeOutlookCalendar(undefined, { simulated: true }).snapshot() as unknown as JsonObject,

  async handle(state: JsonObject, req: SimulatedRequest): Promise<SimulatedAnswer> {
    const calendar = loaded(state);
    return answerFromFake(calendar, () => calendar.snapshot(), req);
  },

  seed(state, records: readonly SeedRecord[]) {
    const calendar = loaded(state);
    const made: SeedMade[] = records.map((r) => {
      const d = r.data as unknown as EventData;
      const own = d.organizer === undefined;
      const e = calendar.seed({
        subject: d.subject,
        startMs: Date.parse(`${d.start}Z`),
        endMs: Date.parse(`${d.end}Z`),
        isAllDay: d.allDay === true,
        location: d.location ?? "",
        body: d.body ?? "",
        organizer: d.organizer ?? { name: "", address: SIMULATED_ME },
        isOrganizer: own,
        attendees: (d.attendees ?? []).map((a) => ({
          address: a.address.toLowerCase(),
          name: a.name ?? a.address,
          type: a.optional ? "optional" : "required",
          response: a.response ?? "none",
        })),
        showAs: d.showAs ?? "busy",
        isCancelled: d.cancelled === true,
        isOnlineMeeting: d.online === true,
      });
      return { kind: "event", id: e.id };
    });
    return { state: calendar.snapshot() as unknown as JsonObject, made };
  },

  remove(state, made) {
    const calendar = loaded(state);
    // Only an event that is there and still carries its set's reference is taken out.
    const outcomes: SeedOutcome[] = made.map((m) => {
      const e = calendar.events.get(m.id);
      if (
        !e ||
        !m.reference ||
        !hasSeedReference({ subject: e.subject, body: e.body }, m.reference)
      ) {
        return "left";
      }
      calendar.events.delete(m.id);
      return "removed";
    });
    return { state: calendar.snapshot() as unknown as JsonObject, outcomes };
  },
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

export const outlookCalendarSeedDriver: SeedDriver = {
  connector: OUTLOOK_CALENDAR_CONNECTOR_ID,
  scenarios: [weekSchedule, doubleBooked],
  kinds: { event: OutlookEventData as unknown as z.ZodType<JsonObject> },
  mark,
  simulator,
};
