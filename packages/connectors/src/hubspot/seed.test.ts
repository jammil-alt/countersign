// HubSpot's seed driver (docs/test-data-plan.md S5): scenarios are the same for the same inputs and
// every record carries its reference; the simulated HubSpot is the connector's own fake, so the
// connector's search and get tools return what was seeded and cleanup takes it out again.

import type { JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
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
import { fakeHubspot } from "./fake";
import { createHubspotConnector, HUBSPOT_CONNECTOR_ID, HUBSPOT_TOOLS } from "./index";
import { hubspotSeedDriver } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000004";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";
const NOW = new Date(`${TODAY}T15:00:00.000Z`);

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [{ name: "Cascade Lumber" }],
  customers: [{ name: "Alder Homes" }, { name: "Birch Family Trust" }],
  items: [],
  people: [],
};

const scenario = (name: string) => {
  const s = hubspotSeedDriver.scenarios.find((x) => x.name === name);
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
    return { kind: d.kind, data: hubspotSeedDriver.mark(d, reference), n: i + 1, reference };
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
async function simulatedHubspot() {
  const sim = hubspotSeedDriver.simulator;
  if (!sim) throw new Error("no simulator");
  const store = new MemoryStore();
  const target = { connector: HUBSPOT_CONNECTOR_ID, tenantId: TENANT, connectionId: CONNECTION };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real HubSpot was called");
    },
    secret: SECRET,
    store,
    simulators: { [HUBSPOT_CONNECTOR_ID]: sim },
    now: () => NOW,
  });
  const connector = createHubspotConnector({ clientId: "id", clientSecret: "secret", fetch });
  const account = sim.account(CONNECTION);
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: CONNECTION,
      tenantId: TENANT,
      connector: HUBSPOT_CONNECTOR_ID,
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
  return { sim, store, connector, ctx, state, save };
}

async function search(
  c: Awaited<ReturnType<typeof simulatedHubspot>>,
  objectType: "contacts" | "companies" | "deals",
  query: string,
) {
  const out = await runReadTool(
    c.connector,
    HUBSPOT_TOOLS.search,
    { objectType, query, limit: 100 },
    c.ctx,
  );
  return (
    out as unknown as {
      output: {
        total: number;
        records: { id: string; properties: Record<string, string | null> }[];
      };
    }
  ).output;
}

describe("hubspot seed: scenarios", () => {
  it("give the same records for the same seed, and others for another", () => {
    const a = build("hubspot.customers_contacts", { count: 3 });
    expect(a).toEqual(build("hubspot.customers_contacts", { count: 3 }));
    expect(a).not.toEqual(build("hubspot.customers_contacts", { count: 3 }, 2));
    expect(build("hubspot.deals_pipeline", { count: 8 })).toEqual(
      build("hubspot.deals_pipeline", { count: 8 }),
    );
  });

  it("make companies with their contacts, Ridgeline's customers first, with unique emails", () => {
    const drafts = build("hubspot.customers_contacts", { count: 4, contactsPerCompany: 3 });
    expect(drafts.filter((d) => d.kind === "company")).toHaveLength(4);
    expect(drafts.filter((d) => d.kind === "contact")).toHaveLength(12);
    const names = drafts
      .filter((d) => d.kind === "company")
      .map((d) => (d.data as { properties: { name: string } }).properties.name);
    expect(names.slice(0, 2)).toEqual(["Alder Homes", "Birch Family Trust"]);
    const emails = drafts
      .filter((d) => d.kind === "contact")
      .map((d) => (d.data as { properties: { email: string } }).properties.email);
    expect(new Set(emails).size).toBe(12);
  });

  it("make deals across the stages with amounts as text and no floats", () => {
    const drafts = build("hubspot.deals_pipeline", { count: 7 });
    const props = drafts.map((d) => (d.data as { properties: Record<string, string> }).properties);
    expect(new Set(props.map((p) => p.dealstage)).size).toBe(7);
    expect(props.every((p) => /^\d+\.\d{2}$/.test(p.amount ?? ""))).toBe(true);
    const won = props.find((p) => p.dealstage === "closedwon");
    expect(Date.parse(won?.closedate ?? "")).toBeLessThan(Date.parse(`${TODAY}T00:00:00Z`));
  });

  it("put the reference in every record's name, and refuse a record that doesn't fit", () => {
    for (const name of ["hubspot.customers_contacts", "hubspot.deals_pipeline"]) {
      for (const r of records(build(name, { count: 4 }))) {
        expect(hasSeedReference(r.data, r.reference)).toBe(true);
      }
    }
    const [company, contact] = records(build("hubspot.customers_contacts", { count: 1 }));
    expect(((company as SeedRecord).data as { properties: { name: string } }).properties.name).toBe(
      "Alder Homes MZ-SEED-4f2a-0001",
    );
    expect(
      ((contact as SeedRecord).data as { properties: { lastname: string } }).properties.lastname,
    ).toMatch(/ MZ-SEED-4f2a-0002$/);
    const kind = hubspotSeedDriver.kinds.deal;
    const ok = { properties: { dealname: "D", amount: "100.00", dealstage: "contractsent" } };
    expect(kind?.safeParse(ok).success).toBe(true);
    expect(kind?.safeParse({ properties: { ...ok.properties, amount: "1e3" } }).success).toBe(
      false,
    );
    expect(kind?.safeParse({ properties: { ...ok.properties, extra: "x" } }).success).toBe(false);
  });
});

describe("hubspot seed: the simulated HubSpot (Lane B)", () => {
  it("stores the credentials and account a sign-in would", async () => {
    const c = await simulatedHubspot();
    const creds = (await c.ctx.credentials.get()) as { accessToken: string; hubId: number };
    expect(creds.accessToken).toMatch(/^mzsim\.hubspot\./);
    expect(c.ctx.connection.externalAccountId).toBe(String(creds.hubId));
  });

  it("starts empty, then gives seeded records to the connector's search and get tools", async () => {
    const c = await simulatedHubspot();
    expect((await search(c, "companies", "Alder")).total).toBe(0);
    const recs = records(build("hubspot.customers_contacts", { count: 2 }));
    const seeded = await c.sim.seed(await c.state(), recs);
    expect(seeded.made.map((m) => m.kind)).toEqual(recs.map((r) => r.kind));
    await c.save(seeded.state);

    const found = await search(c, "companies", "Alder");
    expect(found.total).toBe(1);
    expect(found.records[0]?.properties.name).toBe("Alder Homes MZ-SEED-4f2a-0001");
    const contacts = await search(c, "contacts", "MZ-SEED-4f2a");
    expect(contacts.total).toBe(4);
    expect(contacts.records.every((r) => r.properties.lastname?.includes("MZ-SEED-4f2a-"))).toBe(
      true,
    );

    const id = found.records[0]?.id ?? "";
    const got = (await runReadTool(
      c.connector,
      HUBSPOT_TOOLS.get,
      { objectType: "companies", id },
      c.ctx,
    )) as unknown as { output: { record: { properties: Record<string, string> } } };
    expect(got.output.record.properties.domain).toBe("alderhomes.example");
  });

  it("reads deals back with their amount as the text HubSpot gives", async () => {
    const c = await simulatedHubspot();
    const recs = records(build("hubspot.deals_pipeline", { count: 3 }));
    await c.save((await c.sim.seed(await c.state(), recs)).state);
    const deals = await search(c, "deals", "MZ-SEED-4f2a");
    expect(deals.total).toBe(3);
    expect(deals.records.every((d) => /^\d+\.\d{2}$/.test(d.properties.amount ?? ""))).toBe(true);
  });

  it("removes exactly the set's records and leaves the others; twice is a no-op", async () => {
    const c = await simulatedHubspot();
    const recsA = records(build("hubspot.customers_contacts", { count: 2 }), "aaaa");
    const a = await c.sim.seed(await c.state(), recsA);
    const b = await c.sim.seed(
      a.state,
      records(build("hubspot.deals_pipeline", { count: 2 }), "bbbb"),
    );
    await c.save(b.state);
    expect((await search(c, "deals", "MZ-SEED")).total).toBe(2);

    // A ledger entry whose record doesn't carry its reference (another account, a changed record)
    // is left alone.
    const wrong = a.made.map((m) => ({ ...m, reference: "MZ-SEED-zzzz-0001" }));
    const kept = await c.sim.remove(b.state, wrong);
    expect(kept.outcomes).toEqual(a.made.map(() => "left"));
    expect(kept.state).toEqual(b.state);

    const madeA = a.made.map((m, i) => ({ ...m, reference: recsA[i]?.reference ?? "" }));
    const cleaned = await c.sim.remove(b.state, madeA);
    expect(cleaned.outcomes).toEqual(a.made.map(() => "removed"));
    await c.save(cleaned.state);
    expect((await search(c, "companies", "MZ-SEED")).total).toBe(0);
    expect((await search(c, "contacts", "MZ-SEED")).total).toBe(0);
    expect((await search(c, "deals", "MZ-SEED-bbbb")).total).toBe(2);
    expect((await c.sim.remove(cleaned.state, madeA)).state).toEqual(cleaned.state);
  });

  it("does not save state for a read, and refuses a forged token", async () => {
    const c = await simulatedHubspot();
    const version = c.store.version;
    await search(c, "contacts", "Alder");
    expect(c.store.version).toBe(version);
    const forged = memoryCredentials({
      accessToken: `${(((await c.ctx.credentials.get()) as { accessToken: string }).accessToken).slice(0, -4)}0000`,
      expiresAt: "2099-01-01T00:00:00.000Z",
    });
    await expect(
      runReadTool(
        c.connector,
        HUBSPOT_TOOLS.search,
        { objectType: "contacts", query: "Alder" },
        { ...c.ctx, credentials: forged },
      ),
    ).rejects.toThrow();
  });

  it("is simulated only: the driver has no vendor lane, and the fake keeps its fixtures otherwise", () => {
    expect(hubspotSeedDriver.vendor).toBeUndefined();
    expect(fakeHubspot().objects).toHaveLength(3);
    expect(fakeHubspot({ simulated: true }).objects).toHaveLength(0);
  });
});

describe("hubspot seed: emails across sets", () => {
  it("tags each contact's email with its reference, so a second set of the same scenario seeds too", () => {
    const draft = {
      kind: "contact",
      data: { properties: { firstname: "Alex", lastname: "Lee", email: "alex.lee@acme.example" } },
    };
    const a = hubspotSeedDriver.mark(draft, "MZ-SEED-aaaa-0001") as {
      properties: { email: string };
    };
    const b = hubspotSeedDriver.mark(draft, "MZ-SEED-bbbb-0001") as {
      properties: { email: string };
    };
    expect(a.properties.email).toBe("alex.lee+mz-seed-aaaa-0001@acme.example");
    expect(a.properties.email).not.toBe(b.properties.email);
  });
});
