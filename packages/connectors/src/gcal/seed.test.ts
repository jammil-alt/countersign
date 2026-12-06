// Google Calendar's seed driver (docs/test-data-plan.md S6): scenarios are the same for the same
// inputs and every event carries its reference; the simulated calendar is the connector's own fake,
// so the shared calendar tools (list, free and busy, create) read what was seeded, and cleanup
// takes out only the events that carry the set's reference. There is no vendor lane: Google has no
// sandbox the connection can prove.

import type { JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { CALENDAR_TOOLS } from "../calendar/index";
import type { ConnectionContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import type { FetchLike } from "../http";
import { executeWrite, runReadTool } from "../invoke";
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
import { createGcalConnector, GCAL_CONNECTOR_ID } from "./index";
import { gcalSeedDriver, seedEventId } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000003";
const OTHER_CONNECTION = "0192f7a0-0000-7000-8000-000000000004";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";
const NOW = new Date(`${TODAY}T15:00:00.000Z`);
const WINDOW = {
  from: "2026-12-04T00:00:00Z",
  to: "2027-01-20T00:00:00Z",
  timeZone: "America/Chicago",
};

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [
    { name: "Cascade Lumber", email: "orders@cascadelumber.example" },
    { name: "Summit Electric Supply" },
  ],
  customers: [{ name: "Alder Homes" }, { name: "Birch Family Trust", email: "sam@birch.example" }],
  items: [],
  people: [{ first: "Dana", last: "Reyes", email: "dana@ridgeline.example" }],
};

const scenario = (name: string) => {
  const s = gcalSeedDriver.scenarios.find((x) => x.name === name);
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
    return { kind: d.kind, data: gcalSeedDriver.mark(d, reference), n: i + 1, reference };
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

/** A simulated connection as the platform wires it: the connector's fetch is the simulated one. */
async function simulatedCalendar(connectionId = CONNECTION) {
  const sim = gcalSeedDriver.simulator;
  if (!sim) throw new Error("no simulator");
  const store = new MemoryStore();
  const target = { connector: GCAL_CONNECTOR_ID, tenantId: TENANT, connectionId };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real Google was called");
    },
    secret: SECRET,
    store,
    simulators: { [GCAL_CONNECTOR_ID]: sim },
  });
  const connector = createGcalConnector({
    clientId: "id",
    clientSecret: "secret",
    fetch: fetch as FetchLike,
  });
  const account = sim.account(connectionId);
  const credentials = memoryCredentials(await sim.credentials(token));
  const ctx: ConnectionContext & { idempotencyKey: string } = {
    tenantId: TENANT,
    connection: {
      id: connectionId,
      tenantId: TENANT,
      connector: GCAL_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: {},
    },
    credentials,
    logger: noopLogger,
    now: () => NOW,
    idempotencyKey: "0192f7a0-run:book-visit:0",
  };
  const save = async (state: JsonObject) => {
    expect(await store.save(target, state, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  return { sim, store, connector, ctx, credentials, save };
}

type Listed = {
  id: string;
  title: string;
  allDay: boolean;
  description: string | null;
  mine: boolean;
  busy: boolean;
  attendees: { address: string; response: string }[];
}[];

async function list(c: Awaited<ReturnType<typeof simulatedCalendar>>): Promise<Listed> {
  const r = await runReadTool(c.connector, CALENDAR_TOOLS.list, WINDOW, c.ctx);
  return (r.output as { events: Listed }).events;
}

describe("gcal seed: scenarios", () => {
  it("give the same events for the same seed, and others for another", () => {
    expect(build("gcal.client_meetings", { count: 6 })).toEqual(
      build("gcal.client_meetings", { count: 6 }),
    );
    expect(build("gcal.client_meetings", { count: 6 })).not.toEqual(
      build("gcal.client_meetings", { count: 6 }, 2),
    );
    expect(build("gcal.site_visits", { count: 4 })).toEqual(
      build("gcal.site_visits", { count: 4 }),
    );
    for (const count of [1, 2, 5, 9]) {
      expect(build("gcal.client_meetings", { count })).toHaveLength(count);
    }
  });

  it("make meetings with customers: one declined, one tentative, one all-day event nobody is invited to", () => {
    const events = build("gcal.client_meetings", { count: 6 }).map(
      (d) =>
        d.data as {
          summary: string;
          start: object;
          attendees?: { responseStatus?: string; email: string }[];
        },
    );
    expect(events.filter((e) => "date" in e.start)).toHaveLength(1);
    const answers = events.flatMap((e) => e.attendees ?? []).map((a) => a.responseStatus);
    expect(answers).toContain("declined");
    expect(answers).toContain("tentative");
    // A customer without an address in the sample gets one made from its name.
    const emails = events.flatMap((e) => e.attendees ?? []).map((a) => a.email);
    expect(emails.every((e) => e.includes("@"))).toBe(true);
    expect(events.every((e) => e.summary.length > 0)).toBe(true);
  });

  it("put the reference in every event's description, and refuse an event that doesn't fit", () => {
    for (const name of ["gcal.client_meetings", "gcal.site_visits"]) {
      for (const r of records(build(name, { count: 6 }))) {
        expect((r.data as { description: string }).description.endsWith(r.reference)).toBe(true);
        expect(hasSeedReference(r.data, r.reference)).toBe(true);
      }
    }
    const event = gcalSeedDriver.kinds.event;
    const ok = {
      summary: "Walkthrough",
      start: { dateTime: "2026-12-10T09:00:00", timeZone: "America/Chicago" },
      end: { dateTime: "2026-12-10T10:00:00", timeZone: "America/Chicago" },
    };
    expect(event?.safeParse(ok).success).toBe(true);
    expect(event?.safeParse({ ...ok, summary: "" }).success).toBe(false);
    expect(event?.safeParse({ ...ok, start: { dateTime: "tomorrow" } }).success).toBe(false);
    expect(event?.safeParse({ ...ok, calendarId: "other" }).success).toBe(false);
  });

  it("give event ids Google accepts (base32hex), different for two sets", () => {
    const a = seedEventId("MZ-SEED-aaaa-0001");
    expect(a).toMatch(/^[0-9a-v]{5,1024}$/);
    expect(a).not.toBe(seedEventId("MZ-SEED-bbbb-0001"));
  });
});

describe("gcal seed: the simulated calendar (Lane B)", () => {
  it("stores the credentials and account a sign-in would, one address per connection", async () => {
    const a = await simulatedCalendar();
    const b = await simulatedCalendar(OTHER_CONNECTION);
    const creds = (await a.ctx.credentials.get()) as { accessToken: string; address: string };
    expect(creds.accessToken).toMatch(/^mzsim\.gcal\./);
    expect(a.ctx.connection.externalAccountId).toBe(creds.address);
    expect(a.ctx.connection.externalAccountId).not.toBe(b.ctx.connection.externalAccountId);
    expect(a.ctx.connection.config).toMatchObject({
      calendarId: "primary",
      address: creds.address,
    });
  });

  it("lists seeded events through the connector's own calendar tool, as the person's own", async () => {
    const c = await simulatedCalendar();
    expect(await list(c)).toEqual([]);
    const recs = records(build("gcal.client_meetings", { count: 6 }));
    const seeded = await c.sim.seed(c.store.state as JsonObject, recs);
    expect(seeded.made.map((m) => m.id)).toEqual(recs.map((r) => seedEventId(r.reference)));
    await c.save(seeded.state);

    const events = await list(c);
    expect(events).toHaveLength(6);
    expect(events.every((e) => e.mine)).toBe(true);
    expect(events.every((e) => e.description?.includes("MZ-SEED-4f2a-"))).toBe(true);
    expect(events.filter((e) => e.allDay)).toHaveLength(1);
    // The customer's answer comes back as Google gives it; the person is not listed as an attendee.
    const responses = events.flatMap((e) => e.attendees.map((a) => a.response));
    expect(responses).toContain("declined");
    expect(events.flatMap((e) => e.attendees.map((a) => a.address))).not.toContain(
      (c.ctx.connection.externalAccountId ?? "").toLowerCase(),
    );
  });

  it("shows busy times for free and busy, and takes an agent's new event beside the seeded ones", async () => {
    const c = await simulatedCalendar();
    const seeded = await c.sim.seed(
      c.store.state as JsonObject,
      records(build("gcal.site_visits", { count: 3 })),
    );
    await c.save(seeded.state);
    const busy = await runReadTool(c.connector, CALENDAR_TOOLS.freebusy, WINDOW, c.ctx);
    expect((busy.output as { busy: unknown[] }).busy.length).toBeGreaterThan(0);

    // An expired token is refreshed by the simulator, then the agent's write lands in the state.
    await c.credentials.set({
      ...(c.credentials.current() ?? {}),
      expiresAt: "2026-12-04T14:00:00.000Z",
    });
    await executeWrite(
      c.connector,
      CALENDAR_TOOLS.create,
      {
        title: "Agent booked",
        start: "2026-12-30T10:00",
        end: "2026-12-30T11:00",
        timeZone: "America/Chicago",
      },
      c.ctx,
    );
    expect(c.credentials.current()).toMatchObject({
      accessToken: expect.stringMatching(/^mzsim\./),
    });
    const events = await list(c);
    expect(events).toHaveLength(4);
    expect(events.map((e) => e.title)).toContain("Agent booked");
  });

  it("removes exactly the set's events, leaves another set's and an agent's, and a second cleanup is a no-op", async () => {
    const c = await simulatedCalendar();
    const a = await c.sim.seed(
      c.store.state as JsonObject,
      records(build("gcal.client_meetings", { count: 4 }), "aaaa"),
    );
    const b = await c.sim.seed(a.state, records(build("gcal.site_visits", { count: 3 }), "bbbb"));
    await c.save(b.state);
    expect(await list(c)).toHaveLength(7);

    const made = a.made.map((m, i) => ({ ...m, reference: seedReference("aaaa", i + 1) }));
    const cleaned = await c.sim.remove(b.state, made);
    expect(cleaned.outcomes).toEqual(made.map(() => "removed"));
    await c.save(cleaned.state);
    const left = await list(c);
    expect(left).toHaveLength(3);
    expect(left.every((e) => e.description?.includes("MZ-SEED-bbbb-"))).toBe(true);

    const again = await c.sim.remove(cleaned.state, made);
    expect(again.outcomes).toEqual(made.map(() => "left"));
    expect(again.state).toEqual(cleaned.state);
  });

  it("leaves an event when the reference differs or none is given", async () => {
    const c = await simulatedCalendar();
    const seeded = await c.sim.seed(
      c.store.state as JsonObject,
      records(build("gcal.site_visits", { count: 2 })),
    );
    const [m1, m2] = seeded.made;
    if (!m1 || !m2) throw new Error("nothing made");
    const out = await c.sim.remove(seeded.state, [{ ...m1, reference: "MZ-SEED-zzzz-0001" }, m2]);
    expect(out.outcomes).toEqual(["left", "left"]);
    expect(out.state).toEqual(seeded.state);
  });

  it("does not save state for a read", async () => {
    const c = await simulatedCalendar();
    const version = c.store.version;
    await list(c);
    expect(c.store.version).toBe(version);
  });
});

describe("gcal seed: the driver", () => {
  it("has no vendor lane: Google has no sandbox a connection can prove", () => {
    expect(gcalSeedDriver.vendor).toBeUndefined();
    expect(gcalSeedDriver.scenarios.map((s) => s.name)).toEqual([
      "gcal.client_meetings",
      "gcal.site_visits",
    ]);
  });
});
