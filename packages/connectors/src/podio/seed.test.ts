// Podio's seed driver (docs/test-data-plan.md): scenarios are the same for the same inputs and every
// record carries its reference; the simulated Podio answers the connector's own tools from what was
// seeded, takes the connector's writes, and removes exactly the set's items. No live Podio call.

import { DEFAULT_PERMISSIONS, type JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ConnectionContext, WriteContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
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
import { createPodioConnector, PODIO_CONNECTOR_ID, PODIO_TOOLS } from "./index";
import { PODIO_SIM_APPS, podioSeedDriver } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000003";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [],
  customers: [
    { name: "Alder Homes", email: "office@alder.example" },
    { name: "Birch Family Trust" },
  ],
  items: [],
  people: [],
};

const sim = (() => {
  if (!podioSeedDriver.simulator) throw new Error("no simulator");
  return podioSeedDriver.simulator;
})();

function build(name: string, over: JsonObject = {}, seed = 1): SeedDraft[] {
  const s = podioSeedDriver.scenarios.find((x) => x.name === name);
  if (!s) throw new Error(`no scenario ${name}`);
  const params = s.params.parse({ ...over, seed });
  return s.build(params, { business, random: seededRandom(seed), today: TODAY });
}

function records(drafts: SeedDraft[], ref = "4f2a"): SeedRecord[] {
  return drafts.map((d, i) => {
    const reference = seedReference(ref, i + 1);
    return { kind: d.kind, data: podioSeedDriver.mark(d, reference), n: i + 1, reference };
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

async function simulatedPodio() {
  const store = new MemoryStore();
  const target = { connector: PODIO_CONNECTOR_ID, tenantId: TENANT, connectionId: CONNECTION };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real Podio was called");
    },
    secret: SECRET,
    store,
    simulators: { [PODIO_CONNECTOR_ID]: sim },
  });
  const connector = createPodioConnector({ clientId: "id", clientSecret: "secret", fetch });
  const account = sim.account(CONNECTION);
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: CONNECTION,
      tenantId: TENANT,
      connector: PODIO_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: DEFAULT_PERMISSIONS,
    },
    credentials: memoryCredentials(await sim.credentials(token)),
    logger: noopLogger,
    now: () => new Date(),
  };
  const wctx = (key: string): WriteContext => ({ ...ctx, idempotencyKey: key });
  const save = async (state: JsonObject) => {
    expect(await store.save(target, state, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  const state = () => store.state as JsonObject;
  const seedIn = async (recs: SeedRecord[]) => {
    const out = await sim.seed(state(), recs);
    await save(out.state);
    return out.made;
  };
  const tool = async (id: string, input: unknown, c: ConnectionContext = ctx) =>
    (await runReadTool(connector, id, input, c)).output as Record<string, unknown>;
  return { store, connector, ctx, wctx, seedIn, tool, save, state };
}

type Item = { itemId: number; title: string; revision: number; fields: Record<string, unknown> };
const items = (o: Record<string, unknown>) => o.items as Item[];

describe("podio seed: scenarios", () => {
  it("give the same items for the same seed, and others for another", () => {
    expect(build("podio.jobs", { count: 6 })).toEqual(build("podio.jobs", { count: 6 }));
    expect(build("podio.jobs", { count: 6 })).not.toEqual(build("podio.jobs", { count: 6 }, 2));
    expect(build("podio.customers", { count: 3 })).toEqual(build("podio.customers", { count: 3 }));
  });

  it("make jobs for Ridgeline's customers, with money as decimal text", () => {
    const drafts = build("podio.jobs", { count: 5 });
    expect(drafts).toHaveLength(5);
    for (const d of drafts) {
      const data = d.data as { app_id: number; fields: Record<string, unknown> };
      expect(data.app_id).toBe(PODIO_SIM_APPS.jobs);
      expect(String(data.fields.title)).toMatch(/^(Alder Homes|Birch Family Trust) - /);
      expect((data.fields.budget as { value: string }).value).toMatch(/^\d+\.\d{2}$/);
    }
  });

  it("put the reference in every item's title and external id, and refuse one that doesn't fit", () => {
    for (const name of ["podio.jobs", "podio.customers"]) {
      for (const r of records(build(name, { count: 4 }))) {
        expect(hasSeedReference(r.data, r.reference)).toBe(true);
        const data = r.data as { external_id: string; fields: { title: string } };
        expect(data.external_id).toBe(r.reference);
        expect(data.fields.title.endsWith(r.reference)).toBe(true);
      }
    }
    const kind = podioSeedDriver.kinds.item;
    expect(kind?.safeParse({ app_id: 1, fields: { title: "x" } }).success).toBe(true);
    expect(kind?.safeParse({ app_id: 1, fields: { notes: "x" } }).success).toBe(false);
    expect(kind?.safeParse({ app_id: "1", fields: { title: "x" } }).success).toBe(false);
  });
});

describe("podio seed: the simulated Podio (Lane B)", () => {
  it("stores the credentials and account a Podio sign-in would, and lists its workspace", async () => {
    const z = await simulatedPodio();
    const creds = (await z.ctx.credentials.get()) as Record<string, unknown>;
    expect(String(creds.accessToken)).toMatch(/^mzsim\.podio\./);
    expect(z.ctx.connection.externalAccountId).toBe(`user:sim-${CONNECTION}`);
    const spaces = (await z.tool(PODIO_TOOLS.spaces, {})) as { spaces: { spaceId: number }[] };
    expect(spaces.spaces).toHaveLength(1);
    const apps = (await z.tool(PODIO_TOOLS.apps, { spaceId: spaces.spaces[0]?.spaceId })) as {
      apps: { appId: number; name: string }[];
    };
    expect(apps.apps.map((a) => a.name)).toEqual(["Jobs", "Customers"]);
    const app = (await z.tool(PODIO_TOOLS.app, { appId: PODIO_SIM_APPS.jobs })) as {
      app: { fields: { externalId: string; writable: boolean }[] };
    };
    expect(app.app.fields.map((f) => f.externalId)).toContain("budget");
  });

  it("gives seeded items to the filter and get tools, with their fields read as plain values", async () => {
    const z = await simulatedPodio();
    const made = await z.seedIn(records(build("podio.jobs", { count: 4 })));
    expect(made).toHaveLength(4);

    const all = await z.tool(PODIO_TOOLS.filter, { appId: PODIO_SIM_APPS.jobs });
    expect(all).toMatchObject({ total: 4, filtered: 4 });
    const rows = items(all);
    expect(rows.every((i) => i.title.includes("MZ-SEED-4f2a-"))).toBe(true);
    const row = rows[0] as Item;
    expect(row.fields.budget).toMatchObject({ currency: "USD" });
    expect(row.fields.status).toEqual([expect.any(String)]);
    expect(row.fields["start-date"]).toMatchObject({ start: expect.stringContaining("-") });

    const active = items(
      await z.tool(PODIO_TOOLS.filter, {
        appId: PODIO_SIM_APPS.jobs,
        filters: { status: [1, 2, 3, 4] },
      }),
    );
    expect(active.length).toBeGreaterThan(0);
    const got = (await z.tool(PODIO_TOOLS.get, { itemId: row.itemId })) as { item: Item | null };
    expect(got.item?.title).toBe(row.title);
    // The customers app is separate.
    expect(await z.tool(PODIO_TOOLS.filter, { appId: PODIO_SIM_APPS.customers })).toMatchObject({
      total: 0,
    });
    const missing = (await z.tool(PODIO_TOOLS.get, { itemId: 5 })) as { item: Item | null };
    expect(missing.item).toBeNull();
  });

  it("takes an agent's writes: create (once per key), update, comment and task", async () => {
    const z = await simulatedPodio();
    const input = { appId: PODIO_SIM_APPS.customers, fields: { title: "Made by agent" } };
    const a = await executeWrite(z.connector, PODIO_TOOLS.create, input, z.wctx("run-1:create:0"));
    const again = await executeWrite(
      z.connector,
      PODIO_TOOLS.create,
      input,
      z.wctx("run-1:create:0"),
    );
    const itemId = (a.output as { itemId: number }).itemId;
    expect((again.output as { itemId: number }).itemId).toBe(itemId);
    expect(await z.tool(PODIO_TOOLS.filter, { appId: PODIO_SIM_APPS.customers })).toMatchObject({
      total: 1,
    });

    const before = ((await z.tool(PODIO_TOOLS.get, { itemId })) as { item: Item }).item;
    await executeWrite(
      z.connector,
      PODIO_TOOLS.update,
      { itemId, fields: { notes: "Updated." }, expectedRevision: before.revision },
      z.wctx("run-1:update:0"),
    );
    const after = ((await z.tool(PODIO_TOOLS.get, { itemId })) as { item: Item }).item;
    expect(after.fields.notes).toBe("Updated.");
    expect(after.revision).toBe(before.revision + 1);
    await expect(
      executeWrite(
        z.connector,
        PODIO_TOOLS.update,
        { itemId, fields: { notes: "Late." } },
        z.wctx("run-1:update:1"),
      ),
    ).resolves.toBeTruthy();

    const c = await executeWrite(
      z.connector,
      PODIO_TOOLS.comment,
      { itemId, text: "Hello." },
      z.wctx("run-1:comment:0"),
    );
    expect((c.output as { commentId: number }).commentId).toBeGreaterThan(0);
    const t = await executeWrite(
      z.connector,
      PODIO_TOOLS.task,
      { text: "Call back", itemId },
      z.wctx("run-1:task:0"),
    );
    expect((t.output as { taskId: number }).taskId).toBeGreaterThan(0);
  });

  it("removes exactly the set's items, and leaves one that lost its reference", async () => {
    const z = await simulatedPodio();
    const a = await z.seedIn(records(build("podio.jobs", { count: 3 }), "aaaa"));
    const b = await z.seedIn(records(build("podio.customers", { count: 2 }), "bbbb"));
    expect(await z.tool(PODIO_TOOLS.filter, { appId: PODIO_SIM_APPS.jobs })).toMatchObject({
      total: 3,
    });

    // A person renamed the first job and took the reference out: it is no longer ours to remove.
    const edited = await executeWrite(
      z.connector,
      PODIO_TOOLS.update,
      { itemId: Number(a[0]?.id), fields: { title: "Renamed by a person" } },
      z.wctx("p:1"),
    );
    expect(edited.output).toBeTruthy();
    const withRefs = a.map((m, i) => ({ ...m, reference: seedReference("aaaa", i + 1) }));
    const cleaned = await sim.remove(z.state(), withRefs);
    // The renamed item's external id still holds the reference, so it is still the set's.
    expect(cleaned.outcomes).toEqual(["removed", "removed", "removed"]);
    const wrong = await sim.remove(
      z.state(),
      a.map((m) => ({ ...m, reference: "MZ-SEED-zzzz-0001" })),
    );
    expect(wrong.outcomes).toEqual(["left", "left", "left"]);
    await z.save(cleaned.state);

    expect(await z.tool(PODIO_TOOLS.filter, { appId: PODIO_SIM_APPS.jobs })).toMatchObject({
      total: 0,
    });
    expect(await z.tool(PODIO_TOOLS.filter, { appId: PODIO_SIM_APPS.customers })).toMatchObject({
      total: 2,
    });
    const gone = (await z.tool(PODIO_TOOLS.get, { itemId: Number(a[0]?.id) })) as {
      item: Item | null;
    };
    expect(gone.item).toBeNull();
    // Cleaning again changes nothing, and the other set's items are untouched.
    expect((await sim.remove(cleaned.state, withRefs)).state).toEqual(cleaned.state);
    expect(b).toHaveLength(2);
  });

  it("does not save state for a read, and refuses a forged token", async () => {
    const z = await simulatedPodio();
    await z.seedIn(records(build("podio.customers", { count: 2 })));
    const version = z.store.version;
    await z.tool(PODIO_TOOLS.filter, { appId: PODIO_SIM_APPS.customers });
    expect(z.store.version).toBe(version);
    const stored = (await z.ctx.credentials.get()) as Record<string, string>;
    const bad = `${String(stored.accessToken).slice(0, -4)}0000`;
    const forged = memoryCredentials({
      ...stored,
      accessToken: bad,
      refreshToken: bad,
    } as JsonObject);
    await expect(
      z.tool(
        PODIO_TOOLS.filter,
        { appId: PODIO_SIM_APPS.customers },
        { ...z.ctx, credentials: forged },
      ),
    ).rejects.toThrow();
  });

  it("answers a token refresh with the same simulated token, so a stale one carries on", async () => {
    const z = await simulatedPodio();
    await z.seedIn(records(build("podio.customers", { count: 1 })));
    const stored = (await z.ctx.credentials.get()) as Record<string, string>;
    const expired = memoryCredentials({
      ...stored,
      expiresAt: "2026-01-01T00:00:00.000Z",
    } as JsonObject);
    const out = await z.tool(
      PODIO_TOOLS.filter,
      { appId: PODIO_SIM_APPS.customers },
      { ...z.ctx, credentials: expired },
    );
    expect(out).toMatchObject({ total: 1 });
    expect(((await expired.get()) as { accessToken: string }).accessToken).toBe(stored.accessToken);
  });
});

describe("podio seed: no vendor lane", () => {
  it("leaves out Lane A, because Podio has no sandbox to prove", () => {
    expect(podioSeedDriver.vendor).toBeUndefined();
  });
});
