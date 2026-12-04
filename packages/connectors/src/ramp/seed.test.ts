// Ramp's seed driver (docs/test-data-plan.md S5): scenarios are the same for the same inputs and
// every record carries its reference; the simulated Ramp is the connector's own fake, so the
// connector's transaction and user tools (and the poll's read) return what was seeded and cleanup
// takes it out again.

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
import { fakeRamp } from "./fake";
import {
  createRampConnector,
  RAMP_CONNECTOR_ID,
  RAMP_TOOLS,
  type RampFetch,
  type RampTransaction,
  type RampUser,
  rampTransactionsSince,
} from "./index";
import { rampSeedDriver, seedRampId } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000005";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";
const NOW = new Date(`${TODAY}T15:00:00.000Z`);

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [{ name: "Cascade Lumber" }],
  customers: [{ name: "Alder Homes" }],
  items: [],
  people: [
    { first: "Robin", last: "Hale", email: "robin@ridgeline.example" },
    { first: "Sam", last: "Okafor", email: "sam@ridgeline.example" },
  ],
};

const scenario = (name: string) => {
  const s = rampSeedDriver.scenarios.find((x) => x.name === name);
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
    return { kind: d.kind, data: rampSeedDriver.mark(d, reference), n: i + 1, reference };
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
async function simulatedRamp() {
  const sim = rampSeedDriver.simulator;
  if (!sim) throw new Error("no simulator");
  const store = new MemoryStore();
  const target = { connector: RAMP_CONNECTOR_ID, tenantId: TENANT, connectionId: CONNECTION };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real Ramp was called");
    },
    secret: SECRET,
    store,
    simulators: { [RAMP_CONNECTOR_ID]: sim },
    now: () => NOW,
  });
  const connector = createRampConnector({
    clientId: "id",
    clientSecret: "secret",
    fetch: fetch as unknown as RampFetch,
  });
  const account = sim.account(CONNECTION);
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: CONNECTION,
      tenantId: TENANT,
      connector: RAMP_CONNECTOR_ID,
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

async function transactions(c: Awaited<ReturnType<typeof simulatedRamp>>, input: JsonObject = {}) {
  const out = await runReadTool(c.connector, RAMP_TOOLS.transactions, input, c.ctx);
  return (out as unknown as { output: { transactions: RampTransaction[]; next: string | null } })
    .output;
}

describe("ramp seed: scenarios", () => {
  it("give the same records for the same seed, and others for another", () => {
    expect(build("ramp.card_spend", { count: 12 })).toEqual(
      build("ramp.card_spend", { count: 12 }),
    );
    expect(build("ramp.card_spend", { count: 12 })).not.toEqual(
      build("ramp.card_spend", { count: 12 }, 2),
    );
  });

  it("make the cardholders first, then charges held by them, pending ones lately", () => {
    const drafts = build("ramp.card_spend", { count: 20 });
    expect(drafts.map((d) => d.kind).slice(0, 2)).toEqual(["user", "user"]);
    expect(drafts.filter((d) => d.kind === "transaction")).toHaveLength(20);
    const recs = records(drafts).map((r) => r.data as Record<string, unknown>);
    const txns = recs.filter((r) => "merchant_name" in r);
    // Every charge's cardholder is one of the set's two users (by the id made from the reference).
    const users = new Set(recs.filter((r) => "email" in r).map((r) => r.id));
    expect(users).toEqual(
      new Set([seedRampId("MZ-SEED-4f2a-0001"), seedRampId("MZ-SEED-4f2a-0002")]),
    );
    expect(txns.every((t) => users.has((t.card_holder as { user_id: string }).user_id))).toBe(true);
    expect(txns.every((t) => typeof t.amount === "number")).toBe(true);
    for (const t of txns) {
      if (t.state === "PENDING") expect(t.receipts).toEqual([]);
    }
  });

  it("honours the share without a receipt", () => {
    const pct = (withoutReceipt: number) => {
      const txns = records(build("ramp.card_spend", { count: 60, days: 60, withoutReceipt }))
        .map((r) => r.data as { state?: string; receipts?: string[]; merchant_name?: string })
        .filter((t) => t.merchant_name && t.state === "CLEARED");
      return txns.filter((t) => (t.receipts ?? []).length === 0).length / txns.length;
    };
    expect(pct(0)).toBe(0);
    expect(pct(100)).toBe(1);
  });

  it("put the reference in every record, make UUID ids, and refuse a record that doesn't fit", () => {
    const recs = records(build("ramp.card_spend", { count: 6 }));
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/;
    for (const r of recs) {
      expect(hasSeedReference(r.data, r.reference)).toBe(true);
      expect((r.data as { id: string }).id).toMatch(uuid);
    }
    expect(new Set(recs.map((r) => (r.data as { id: string }).id)).size).toBe(recs.length);
    const kind = rampSeedDriver.kinds.transaction;
    const ok = {
      amount: 12.5,
      merchant_name: "Shell",
      user_transaction_time: "2026-12-01T10:00:00Z",
    };
    expect(kind?.safeParse(ok).success).toBe(true);
    expect(kind?.safeParse({ ...ok, amount: "12.5" }).success).toBe(false);
    expect(kind?.safeParse({ ...ok, user_transaction_time: "yesterday" }).success).toBe(false);
  });

  it("needs a person to hold the cards", () => {
    expect(() =>
      scenario("ramp.card_spend").build(
        { count: 3, seed: 1, days: 30, withoutReceipt: 30 },
        { business: { ...business, people: [] }, random: seededRandom(1), today: TODAY },
      ),
    ).toThrow(/no people/);
  });
});

describe("ramp seed: the simulated Ramp (Lane B)", () => {
  it("stores the credentials and account a sign-in would", async () => {
    const c = await simulatedRamp();
    const creds = (await c.ctx.credentials.get()) as { accessToken: string };
    expect(creds.accessToken).toMatch(/^mzsim\.ramp\./);
    expect(c.ctx.connection.config).toMatchObject({ businessName: expect.any(String) });
  });

  it("gives seeded transactions and users to the connector's tools and the poll's read", async () => {
    const c = await simulatedRamp();
    expect((await transactions(c)).transactions).toEqual([]);
    const recs = records(build("ramp.card_spend", { count: 8, days: 10 }));
    const seeded = await c.sim.seed(await c.state(), recs);
    expect(seeded.made).toHaveLength(10);
    await c.save(seeded.state);

    const out = await transactions(c);
    expect(out.transactions).toHaveLength(8);
    expect(out.transactions.every((t) => t.memo?.startsWith("MZ-SEED-4f2a-"))).toBe(true);
    // Newest first, amounts as decimal text, the cardholder with their name.
    const times = out.transactions.map((t) => t.transactionTime ?? "");
    expect(times).toEqual([...times].sort().reverse());
    expect(out.transactions[0]?.amount.amount).toMatch(/^\d+\.\d{2,4}$/);
    expect(out.transactions[0]?.cardholder?.name).toMatch(/^(Robin Hale|Sam Okafor)$/);
    // Filtered by cardholder, and by state.
    const robin = seedRampId("MZ-SEED-4f2a-0001");
    const mine = await transactions(c, { userId: robin });
    expect(mine.transactions.every((t) => t.cardholder?.userId === robin)).toBe(true);
    const missing = await transactions(c, { missingReceipt: true });
    expect(missing.transactions.every((t) => t.receiptIds.length === 0)).toBe(true);

    const polled = await rampTransactionsSince(c.connector, c.ctx, new Date("2026-11-01"));
    expect(polled.transactions).toHaveLength(8);
    expect(polled.more).toBe(false);

    const users = (
      (await runReadTool(c.connector, RAMP_TOOLS.users, {}, c.ctx)) as unknown as {
        output: { users: RampUser[] };
      }
    ).output.users;
    expect(users.map((u) => u.email).sort()).toEqual([
      "robin@ridgeline.example",
      "sam@ridgeline.example",
    ]);
    expect(users.every((u) => u.lastName?.includes("MZ-SEED-4f2a-"))).toBe(true);
    expect(users.map((u) => u.role)).toContain("BUSINESS_ADMIN");
  });

  it("removes exactly the set's records and leaves the others; twice is a no-op", async () => {
    const c = await simulatedRamp();
    const recsA = records(build("ramp.card_spend", { count: 4 }), "aaaa");
    const a = await c.sim.seed(await c.state(), recsA);
    const b = await c.sim.seed(a.state, records(build("ramp.card_spend", { count: 3 }, 2), "bbbb"));
    await c.save(b.state);
    expect((await transactions(c)).transactions).toHaveLength(7);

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
    const left = (await transactions(c)).transactions;
    expect(left).toHaveLength(3);
    expect(left.every((t) => t.memo?.startsWith("MZ-SEED-bbbb-"))).toBe(true);
    expect((await c.sim.remove(cleaned.state, madeA)).state).toEqual(cleaned.state);
  });

  it("does not save state for a read, and refuses a forged token", async () => {
    const c = await simulatedRamp();
    const version = c.store.version;
    await transactions(c);
    expect(c.store.version).toBe(version);
    const forged = memoryCredentials({
      accessToken: `${(((await c.ctx.credentials.get()) as { accessToken: string }).accessToken).slice(0, -4)}0000`,
      expiresAt: "2099-01-01T00:00:00.000Z",
    });
    await expect(
      runReadTool(c.connector, RAMP_TOOLS.transactions, {}, { ...c.ctx, credentials: forged }),
    ).rejects.toThrow();
  });

  it("is simulated only: the driver has no vendor lane, and the fake keeps its fixtures otherwise", () => {
    expect(rampSeedDriver.vendor).toBeUndefined();
    expect(fakeRamp().transactions).toHaveLength(3);
    expect(fakeRamp({ simulated: true }).transactions).toHaveLength(0);
  });
});
