// Outlook Calendar's seed driver (docs/test-data-plan.md S6): scenarios are the same for the same
// inputs and every event carries its reference; the simulated calendar is the connector's own fake,
// so `calendar.events.list` returns what was seeded (an invitation is not "mine", the connection's
// own events are), and cleanup takes the set's events out again.

import type { JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { CALENDAR_TOOLS } from "../calendar/index";
import type { ConnectionContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import { runReadTool } from "../invoke";
import { noopLogger } from "../logger";
import {
  hasSeedReference,
  type SampleBusiness,
  type SeedDraft,
  type SeedRecord,
  type SimulatedStore,
  type SimulatedTarget,
  seededRandom,
  seedReference,
  simulatedFetch,
  simulatedToken,
} from "../seed";
import { createOutlookCalendarConnector, OUTLOOK_CALENDAR_CONNECTOR_ID } from "./index";
import { outlookCalendarSeedDriver } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000004";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";
const NOW = new Date(`${TODAY}T15:00:00.000Z`);

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [
    { name: "Cascade Lumber" },
    { name: "Summit Concrete", email: "orders@summit.example" },
  ],
  customers: [
    { name: "Alder Homes" },
    { name: "Birch Family Trust", email: "birch@trust.example" },
  ],
  items: [],
  people: [{ first: "Dana", last: "Reyes", email: "dana@ridgeline.example" }],
};

const scenario = (name: string) => {
  const s = outlookCalendarSeedDriver.scenarios.find((x) => x.name === name);
  if (!s) throw new Error(`no scenario ${name}`);
  return s;
};

function build(name: string, over: JsonObject = {}, seed = 1): SeedDraft[] {
  const s = scenario(name);
  const params = s.params.parse({ ...over, seed });
  return s.build(params, { business, random: seededRandom(seed), today: TODAY });
}

function records(drafts: SeedDraft[], ref = "4f2a"): SeedRecord[] {
  return drafts.map((d, i) => {
    const reference = seedReference(ref, i + 1);
    return {
      kind: d.kind,
      data: outlookCalendarSeedDriver.mark(d, reference),
      n: i + 1,
      reference,
    };
  });
}

class MemoryStore implements SimulatedStore {
  state: JsonObject | null = null;
  version = 0;
  async load(_t: SimulatedTarget) {
    return this.state ? { state: this.state, version: String(this.version) } : null;
  }
  async save(_t: SimulatedTarget, state: JsonObject, version: string | null) {
    if ((version ? Number(version) : 0) !== this.version) return false;
    this.state = state;
    this.version += 1;
    return true;
  }
}

async function simulatedCalendar(connectionId = CONNECTION) {
  const sim = outlookCalendarSeedDriver.simulator;
  if (!sim) throw new Error("no simulator");
  const store = new MemoryStore();
  const target = { connector: OUTLOOK_CALENDAR_CONNECTOR_ID, tenantId: TENANT, connectionId };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real Microsoft was called");
    },
    secret: SECRET,
    store,
    simulators: { [OUTLOOK_CALENDAR_CONNECTOR_ID]: sim },
    now: () => NOW,
  });
  const connector = createOutlookCalendarConnector({
    clientId: "id",
    clientSecret: "secret",
    fetch,
  });
  const account = sim.account(connectionId);
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: connectionId,
      tenantId: TENANT,
      connector: OUTLOOK_CALENDAR_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: {},
    },
    credentials: memoryCredentials(await sim.credentials(token)),
    logger: noopLogger,
    now: () => NOW,
  };
  const state = async () => (await store.load(target))?.state ?? sim.initial();
  const save = async (next: JsonObject) => {
    expect(await store.save(target, next, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  return { sim, store, connector, ctx, state, save, token };
}

interface Listed {
  id: string;
  title: string;
  allDay: boolean;
  mine: boolean;
  cancelled: boolean;
  organizer: { address: string | null };
  attendees: { address: string }[];
}

async function events(c: Awaited<ReturnType<typeof simulatedCalendar>>): Promise<Listed[]> {
  const out = await runReadTool(
    c.connector,
    CALENDAR_TOOLS.list,
    { from: "2026-12-01T00:00:00Z", to: "2027-01-15T00:00:00Z", limit: 100 },
    c.ctx,
  );
  return (out as unknown as { output: { events: Listed[] } }).output.events;
}

describe("outlook_calendar seed: scenarios", () => {
  it("give the same events for the same seed, and others for another", () => {
    const a = build("outlook_calendar.week_schedule", { count: 8 });
    expect(a).toEqual(build("outlook_calendar.week_schedule", { count: 8 }));
    expect(a).not.toEqual(build("outlook_calendar.week_schedule", { count: 8 }, 2));
    expect(build("outlook_calendar.double_booked", { pairs: 3 })).toEqual(
      build("outlook_calendar.double_booked", { pairs: 3 }),
    );
  });

  it("make a week with an invitation, an all-day event and a cancelled one, all with Ridgeline's names", () => {
    const drafts = build("outlook_calendar.week_schedule", { count: 8 });
    const data = drafts.map((d) => d.data as Record<string, unknown>);
    expect(data).toHaveLength(8);
    // Every event is one its own kind accepts (a rep's first-part email becomes an address).
    for (const d of drafts) {
      expect(outlookCalendarSeedDriver.kinds.event?.safeParse(d.data).success).toBe(true);
    }
    expect(data.filter((d) => d.organizer)).toHaveLength(1);
    expect(data.filter((d) => d.allDay)).toHaveLength(1);
    expect(data.filter((d) => d.cancelled)).toHaveLength(1);
    const subjects = data.map((d) => String(d.subject));
    expect(
      subjects.every((s) =>
        /Alder Homes|Birch Family Trust|Cascade Lumber|Summit Concrete|inspection/i.test(s),
      ),
    ).toBe(true);
    for (const d of data) {
      expect(String(d.start) <= String(d.end)).toBe(true);
      expect(String(d.start).slice(0, 10) >= TODAY).toBe(true);
    }
  });

  it("make overlapping pairs for the conflict scenario", () => {
    const drafts = build("outlook_calendar.double_booked", { pairs: 2 });
    expect(drafts).toHaveLength(4);
    for (let i = 0; i < 4; i += 2) {
      const a = drafts[i]?.data as { start: string; end: string };
      const b = drafts[i + 1]?.data as { start: string; end: string };
      expect(b.start < a.end && a.start < b.end).toBe(true);
    }
  });

  it("put the reference in every subject, and refuse an event that doesn't fit", () => {
    for (const name of ["outlook_calendar.week_schedule", "outlook_calendar.double_booked"]) {
      for (const r of records(build(name))) {
        expect(hasSeedReference(r.data, r.reference)).toBe(true);
        expect((r.data as { subject: string }).subject.endsWith(`(${r.reference})`)).toBe(true);
      }
    }
    const kind = outlookCalendarSeedDriver.kinds.event;
    const ok = { subject: "S", start: "2026-12-07T15:00:00", end: "2026-12-07T16:00:00" };
    expect(kind?.safeParse(ok).success).toBe(true);
    expect(kind?.safeParse({ ...ok, start: "tomorrow" }).success).toBe(false);
    expect(kind?.safeParse({ ...ok, attendees: [{ address: "not-an-address" }] }).success).toBe(
      false,
    );
    expect(kind?.safeParse({ ...ok, extra: 1 }).success).toBe(false);
  });
});

describe("outlook_calendar seed: the simulated calendar (Lane B)", () => {
  it("stores the credentials and account a sign-in would, one account a connection", async () => {
    const c = await simulatedCalendar();
    const creds = (await c.ctx.credentials.get()) as { accessToken: string; address: string };
    expect(creds.accessToken).toMatch(/^mzsim\.outlook_calendar\./);
    expect(creds.address).toBe(c.ctx.connection.externalAccountId);
    const other = outlookCalendarSeedDriver.simulator?.account(
      "0192f7a0-0000-7000-8000-000000000005",
    );
    expect(other?.externalAccountId).not.toBe(c.ctx.connection.externalAccountId);
  });

  it("starts empty, then lists seeded events as Graph would, mine and invitations", async () => {
    const c = await simulatedCalendar();
    expect(await events(c)).toEqual([]);
    const recs = records(build("outlook_calendar.week_schedule", { count: 8 }));
    const seeded = await c.sim.seed(await c.state(), recs);
    expect(seeded.made).toHaveLength(8);
    await c.save(seeded.state);

    const listed = await events(c);
    expect(listed).toHaveLength(8);
    expect(listed.every((e) => e.title.includes("MZ-SEED-4f2a-"))).toBe(true);
    expect(listed.filter((e) => !e.mine)).toHaveLength(1);
    expect(listed.filter((e) => e.allDay)).toHaveLength(1);
    expect(listed.filter((e) => e.cancelled)).toHaveLength(1);
    // The connection's own address is the organizer of its own events.
    const own = listed.find((e) => e.mine);
    expect(own?.organizer.address).toBe(c.ctx.connection.externalAccountId);
    // Two connections' events are their own: another account's calendar is empty.
    const other = await simulatedCalendar("0192f7a0-0000-7000-8000-000000000005");
    expect(await events(other)).toEqual([]);
  });

  it("removes exactly the set's events and leaves the others; twice is a no-op", async () => {
    const c = await simulatedCalendar();
    const recsA = records(build("outlook_calendar.double_booked", { pairs: 2 }), "aaaa");
    const a = await c.sim.seed(await c.state(), recsA);
    const b = await c.sim.seed(
      a.state,
      records(build("outlook_calendar.week_schedule", { count: 3 }), "bbbb"),
    );
    await c.save(b.state);
    expect(await events(c)).toHaveLength(7);

    // A ledger entry whose event doesn't carry its reference is left alone.
    const wrong = a.made.map((m) => ({ ...m, reference: "MZ-SEED-zzzz-0001" }));
    const kept = await c.sim.remove(b.state, wrong);
    expect(new Set(kept.outcomes)).toEqual(new Set(["left"]));
    expect(kept.state).toEqual(b.state);
    expect(new Set((await c.sim.remove(b.state, a.made)).outcomes)).toEqual(new Set(["left"]));

    const madeA = a.made.map((m, i) => ({ ...m, reference: recsA[i]?.reference ?? "" }));
    const cleaned = await c.sim.remove(b.state, madeA);
    expect(new Set(cleaned.outcomes)).toEqual(new Set(["removed"]));
    await c.save(cleaned.state);
    const left = await events(c);
    expect(left).toHaveLength(3);
    expect(left.every((e) => e.title.includes("MZ-SEED-bbbb-"))).toBe(true);
    const again = await c.sim.remove(cleaned.state, madeA);
    expect(new Set(again.outcomes)).toEqual(new Set(["left"]));
    expect(again.state).toEqual(cleaned.state);
  });

  it("saves no state for a read, and refuses a forged token", async () => {
    const c = await simulatedCalendar();
    const before = c.store.version;
    await events(c);
    expect(c.store.version).toBe(before);
    const forged = memoryCredentials({
      accessToken: `${c.token.slice(0, -4)}0000`,
      expiresAt: "2099-01-01T00:00:00.000Z",
    });
    await expect(
      runReadTool(
        c.connector,
        CALENDAR_TOOLS.list,
        { from: "2026-12-01T00:00:00Z", to: "2026-12-08T00:00:00Z" },
        { ...c.ctx, credentials: forged },
      ),
    ).rejects.toThrow();
  });

  it("has no vendor lane: Microsoft has no sandbox a connection can be proven to be on", () => {
    expect(outlookCalendarSeedDriver.vendor).toBeUndefined();
  });
});
