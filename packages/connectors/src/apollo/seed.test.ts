// Apollo's seed driver: the executives scenario is the same for the same seed, a third of its
// companies have admin staff and a third are hiring them; the simulated Apollo answers the
// connector's own search, enrichment and job postings from what was seeded; cleanup takes out only
// the records that carry the set's reference.

import type { JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ConnectionContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import type { FetchLike } from "../http";
import { runReadTool } from "../invoke";
import { noopLogger } from "../logger";
import {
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
import {
  APOLLO_CONNECTOR_ID,
  APOLLO_JOB_POSTINGS_TOOL,
  APOLLO_PEOPLE_SEARCH_TOOL,
  APOLLO_PERSON_ENRICH_TOOL,
  createApolloConnector,
} from "./index";
import { apolloSeedDriver } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000004";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-05";

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example.com",
  vendors: [],
  customers: [],
  items: [],
  people: [],
};

const scenario = () => {
  const s = apolloSeedDriver.scenarios[0];
  if (!s) throw new Error("no scenario");
  return s;
};

function build(over: JsonObject = {}, seed = 1): SeedDraft[] {
  const params = scenario().params.parse({ ...over, seed });
  return scenario().build(params, { business, random: seededRandom(seed), today: TODAY });
}

function records(drafts: SeedDraft[], ref = "4f2a"): SeedRecord[] {
  return drafts.map((d, i) => {
    const reference = seedReference(ref, i + 1);
    return { kind: d.kind, data: apolloSeedDriver.mark(d, reference), n: i + 1, reference };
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

async function simulatedApollo() {
  const sim = apolloSeedDriver.simulator;
  if (!sim) throw new Error("no simulator");
  const store = new MemoryStore();
  const target = { connector: APOLLO_CONNECTOR_ID, tenantId: TENANT, connectionId: CONNECTION };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real Apollo was called");
    },
    secret: SECRET,
    store,
    simulators: { [APOLLO_CONNECTOR_ID]: sim },
  });
  const connector = createApolloConnector({ fetch: fetch as FetchLike });
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: CONNECTION,
      tenantId: TENANT,
      connector: APOLLO_CONNECTOR_ID,
      status: "connected",
      externalAccountId: sim.account(CONNECTION).externalAccountId,
      config: {},
      permissions: {},
    },
    credentials: memoryCredentials(await sim.credentials(token)),
    logger: noopLogger,
    now: () => new Date(`${TODAY}T15:00:00.000Z`),
  };
  const save = async (state: JsonObject) => {
    expect(await store.save(target, state, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  return { sim, store, connector, ctx, save };
}

describe("apollo seed", () => {
  it("is the same for the same seed, with admin staff at a third and hiring at a third", () => {
    expect(build({}, 7)).toEqual(build({}, 7));
    expect(build({}, 7)).not.toEqual(build({}, 8));
    const drafts = build({ count: 6 });
    expect(drafts.filter((d) => d.kind === "company")).toHaveLength(6);
    expect(drafts.filter((d) => d.kind === "job")).toHaveLength(2);
    expect(drafts.filter((d) => d.kind === "person")).toHaveLength(8);
  });

  it("marks the name Apollo shows and refuses an unknown kind", () => {
    const [company] = records(build({ count: 1 }));
    expect(String(company?.data.name)).toMatch(/MZ-SEED-4f2a-0001$/);
    expect(() => apolloSeedDriver.mark({ kind: "deal", data: {} }, "x")).toThrow();
  });

  it("answers the connector's search, enrichment and job postings from what was seeded, then cleans up", async () => {
    const c = await simulatedApollo();
    const set = records(build({ count: 6 }));
    const seeded = await c.sim.seed(c.store.state as JsonObject, set);
    await c.save(seeded.state);

    const hiring = await runReadTool(
      c.connector,
      APOLLO_PEOPLE_SEARCH_TOOL,
      {
        seniorities: ["c_suite", "founder", "owner", "partner"],
        hiringFor: ["assistant", "office manager"],
      },
      c.ctx,
    );
    const found = hiring.output as { total: number; people: { id: string; company: string }[] };
    expect(found.total).toBe(2);
    expect(found.people.every((p) => p.company.includes("MZ-SEED-4f2a"))).toBe(true);

    const first = found.people[0];
    if (!first) throw new Error("no person");
    const enriched = await runReadTool(
      c.connector,
      APOLLO_PERSON_ENRICH_TOOL,
      { id: first.id },
      c.ctx,
    );
    const person = (enriched.output as { person: { company: { id: string } } }).person;
    const jobs = await runReadTool(
      c.connector,
      APOLLO_JOB_POSTINGS_TOOL,
      { companyId: person.company.id },
      c.ctx,
    );
    expect((jobs.output as { postings: unknown[] }).postings).toHaveLength(1);

    // Paid reads save nothing, so ten at once (a For each) all answer.
    const before = c.store.version;
    const many = await Promise.all(
      found.people.flatMap((p) =>
        Array.from({ length: 5 }, () =>
          runReadTool(c.connector, APOLLO_PERSON_ENRICH_TOOL, { id: p.id }, c.ctx),
        ),
      ),
    );
    expect(many.every((r) => (r.output as { matched: boolean }).matched)).toBe(true);
    expect(c.store.version).toBe(before);

    const made = seeded.made.map((m, i) => ({ ...m, reference: set[i]?.reference ?? "" }));
    const removed = await c.sim.remove(c.store.state as JsonObject, made);
    expect(removed.outcomes.every((o) => o === "removed")).toBe(true);
    await c.save(removed.state);
    const after = await runReadTool(c.connector, APOLLO_PEOPLE_SEARCH_TOOL, {}, c.ctx);
    expect((after.output as { total: number }).total).toBe(0);
  });
});
