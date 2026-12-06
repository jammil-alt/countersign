// The bank feed's seed driver (docs/test-data-plan.md S4): scenarios are the same for the same
// inputs and every record carries its reference; the simulated bank is the connector's own fake, so
// the connector's sync and read tool return what was seeded and what cleanup took out; Plaid's
// sandbox (Lane A) is checked against the fake answering `/sandbox/transactions/create`.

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
  type SeedMade,
  type SeedRecord,
  type SimulatedStore,
  type SimulatedTarget,
  seededRandom,
  seedReference,
  simulatedFetch,
  simulatedToken,
} from "../seed";
import { FAKE_PLAID, fakePlaid } from "./fake";
import {
  BANKFEED_CONNECTOR_ID,
  BANKFEED_TOOLS,
  type BankfeedSyncResult,
  createBankfeedConnector,
} from "./index";
import { bankfeedSeedDriver, createBankfeedSeedDriver, seedTransactionId } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000003";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";
const NOW = new Date(`${TODAY}T15:00:00.000Z`);

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [{ name: "Cascade Lumber" }, { name: "Summit Electric Supply" }],
  customers: [{ name: "Alder Homes" }, { name: "Birch Family Trust" }],
  items: [],
  people: [],
};

const scenario = (name: string) => {
  const s = bankfeedSeedDriver.scenarios.find((x) => x.name === name);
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
    return { kind: d.kind, data: bankfeedSeedDriver.mark(d, reference), n: i + 1, reference };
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
async function simulatedBank() {
  const sim = bankfeedSeedDriver.simulator;
  if (!sim) throw new Error("no simulator");
  const store = new MemoryStore();
  const target = { connector: BANKFEED_CONNECTOR_ID, tenantId: TENANT, connectionId: CONNECTION };
  const token = await simulatedToken(SECRET, target);
  const real = async () => {
    throw new Error("the real Plaid was called");
  };
  const fetch = simulatedFetch({
    real,
    secret: SECRET,
    store,
    simulators: { [BANKFEED_CONNECTOR_ID]: sim },
  });
  // Mezonas' own keys (any: the simulator doesn't check them) and the production host, as staging.
  const connector = createBankfeedConnector({
    clientId: "id",
    secret: "secret",
    fetch,
    now: () => NOW,
  });
  const account = sim.account(CONNECTION);
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: CONNECTION,
      tenantId: TENANT,
      connector: BANKFEED_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: {},
    },
    credentials: memoryCredentials(await sim.credentials(token)),
    logger: noopLogger,
    now: () => NOW,
  };
  const save = async (state: JsonObject) => {
    expect(await store.save(target, state, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  return { sim, store, connector, ctx, save };
}

async function sync(
  c: Awaited<ReturnType<typeof simulatedBank>>,
  cursor: string | null,
): Promise<BankfeedSyncResult> {
  const r = await c.connector.transactionsSync(c.ctx, cursor);
  if ("skipped" in r) throw new Error("skipped");
  return r;
}

describe("bankfeed seed: scenarios", () => {
  it("give the same transactions for the same seed, and others for another", () => {
    expect(build("bankfeed.card_month", { count: 12 })).toEqual(
      build("bankfeed.card_month", { count: 12 }),
    );
    expect(build("bankfeed.card_month", { count: 12 })).not.toEqual(
      build("bankfeed.card_month", { count: 12 }, 2),
    );
    expect(build("bankfeed.deposits", { count: 4 })).toEqual(
      build("bankfeed.deposits", { count: 4 }),
    );
  });

  it("make a month of card charges: some pending, one posted from a pending, a refund", () => {
    const drafts = build("bankfeed.card_month", { count: 12 });
    expect(drafts).toHaveLength(12);
    const data = records(drafts).map((r) => r.data as Record<string, unknown>);
    expect(data.filter((d) => d.pending === true)).toHaveLength(2);
    expect(data.filter((d) => Number(d.amount) < 0)).toHaveLength(1);
    const posted = data.find((d) => typeof d.pending_transaction_id === "string");
    expect(posted?.pending_transaction_id).toBe(seedTransactionId("MZ-SEED-4f2a-0001"));
    // Amounts are Plaid's numbers; the card is where charges go.
    expect(data.every((d) => typeof d.amount === "number" && d.account === "card")).toBe(true);
    // Merchants are clean, names carry the reference first.
    expect(data.every((d) => String(d.name).startsWith("MZ-SEED-4f2a-"))).toBe(true);
    expect(data.some((d) => String(d.merchant_name).startsWith("MZ-SEED"))).toBe(false);
    expect(drafts.every((d) => d.kind === "transaction")).toBe(true);
  });

  it("make deposits from the customers into checking, money in", () => {
    const data = records(build("bankfeed.deposits", { count: 5 })).map(
      (r) => r.data as Record<string, unknown>,
    );
    expect(data).toHaveLength(5);
    expect(data.every((d) => d.account === "checking" && Number(d.amount) < 0)).toBe(true);
    expect(
      data.every((d) => /^MZ-SEED-4f2a-000\d DEPOSIT (ALDER|BIRCH)/.test(String(d.name))),
    ).toBe(true);
  });

  it("put the reference in every record, and refuse a record that doesn't fit", () => {
    for (const r of records(build("bankfeed.card_month", { count: 6 }))) {
      expect(hasSeedReference(r.data, r.reference)).toBe(true);
    }
    const kind = bankfeedSeedDriver.kinds.transaction;
    expect(kind?.safeParse({ amount: 5, date: "2026-12-01", name: "X" }).success).toBe(true);
    expect(kind?.safeParse({ amount: "5", date: "2026-12-01", name: "X" }).success).toBe(false);
    expect(kind?.safeParse({ amount: 5, date: "yesterday", name: "X" }).success).toBe(false);
  });

  it("small counts still give exactly that many", () => {
    for (const count of [1, 2, 3, 4, 7, 8]) {
      expect(build("bankfeed.card_month", { count })).toHaveLength(count);
    }
  });
});

describe("bankfeed seed: the simulated bank (Lane B)", () => {
  it("stores the credentials and account a Link sign-in would", async () => {
    const c = await simulatedBank();
    const creds = (await c.ctx.credentials.get()) as { accessToken: string; itemId: string };
    expect(creds.accessToken).toMatch(/^mzsim\.bankfeed\./);
    expect(creds.itemId).toBe(c.ctx.connection.externalAccountId);
    const config = c.ctx.connection.config as { accounts: { type: string }[] };
    expect(config.accounts.map((a) => a.type)).toEqual(["depository", "credit"]);
  });

  it("gives seeded transactions to the connector's sync as added, and its tool reads them", async () => {
    const c = await simulatedBank();
    const recs = records(build("bankfeed.card_month", { count: 5 }));
    const seeded = await c.sim.seed((await c.store.load({} as never))?.state ?? {}, recs);
    expect(seeded.made.map((m) => m.id)).toEqual(recs.map((r) => seedTransactionId(r.reference)));
    await c.save(seeded.state);

    const first = await sync(c, null);
    expect(first.added).toHaveLength(5);
    expect(first.added.every((t) => t.description?.startsWith("MZ-SEED-4f2a-"))).toBe(true);
    expect(first.added.every((t) => t.account.type === "credit")).toBe(true);
    expect(first.removed).toEqual([]);

    const read = (await runReadTool(
      c.connector,
      BANKFEED_TOOLS.transactions,
      { fromDate: "2026-10-01" },
      c.ctx,
    )) as unknown as { output: { transactions: { description: string }[]; total: number } };
    const out = read.output ?? (read as unknown as typeof read.output);
    expect(out.total).toBe(5);
    expect(out.transactions.every((t) => t.description.includes("MZ-SEED-4f2a-"))).toBe(true);
  });

  it("keeps a pending charge's replacement as Plaid does: added posted, removed pending", async () => {
    const c = await simulatedBank();
    const recs = records(build("bankfeed.card_month", { count: 10 }));
    await c.save((await c.sim.seed((await c.store.load({} as never))?.state ?? {}, recs)).state);
    const r = await sync(c, null);
    const posted = r.added.find((t) => t.pendingTransactionId);
    expect(posted?.pendingTransactionId).toBe(seedTransactionId("MZ-SEED-4f2a-0001"));
    expect(r.removed.map((x) => x.id)).toEqual([seedTransactionId("MZ-SEED-4f2a-0001")]);
  });

  it("reports them removed on the next sync after cleanup, and puts deposits in checking", async () => {
    const c = await simulatedBank();
    const cards = records(build("bankfeed.card_month", { count: 5 }), "aaaa");
    const deposits = records(build("bankfeed.deposits", { count: 2 }), "bbbb");
    const state0 = (await c.store.load({} as never))?.state ?? {};
    const a = await c.sim.seed(state0, cards);
    const b = await c.sim.seed(a.state, deposits);
    await c.save(b.state);
    const first = await sync(c, null);
    expect(first.added).toHaveLength(7);
    expect(first.added.filter((t) => t.account.type === "depository")).toHaveLength(2);
    expect(first.added.filter((t) => t.direction === "in")).toHaveLength(3);

    const cleaned = await c.sim.remove(b.state, a.made);
    expect(cleaned.outcomes).toEqual(a.made.map(() => "removed"));
    await c.save(cleaned.state);
    const second = await sync(c, first.nextCursor);
    expect(second.added).toEqual([]);
    expect(second.removed.map((x) => x.id).sort()).toEqual(a.made.map((m) => m.id).sort());
    // Cleaning again changes nothing.
    expect((await c.sim.remove(cleaned.state, a.made)).state).toEqual(cleaned.state);
    const left = (await runReadTool(
      c.connector,
      BANKFEED_TOOLS.transactions,
      { fromDate: "2026-10-01" },
      c.ctx,
    )) as unknown as { output?: { total: number }; total?: number };
    expect(left.output?.total ?? left.total).toBe(2);
  });

  it("does not save state for a read, and refuses a forged token", async () => {
    const c = await simulatedBank();
    const version = c.store.version;
    await sync(c, null);
    expect(c.store.version).toBe(version);
    const forged = memoryCredentials({
      accessToken: `${(((await c.ctx.credentials.get()) as { accessToken: string }).accessToken).slice(0, -4)}0000`,
      itemId: "x",
    });
    await expect(
      c.connector.transactionsSync({ ...c.ctx, credentials: forged }, null),
    ).rejects.toThrow();
  });
});

describe("bankfeed seed: Plaid's sandbox (Lane A)", () => {
  async function sandbox(environment: "sandbox" | "production" = "sandbox") {
    const plaid = fakePlaid(environment);
    const connector = createBankfeedConnector({ ...FAKE_PLAID, fetch: plaid.fetch, environment });
    const publicToken = plaid.issuePublicToken();
    const grant = await connector.handleCallback?.(
      { public_token: publicToken, state: "s" },
      { tenantId: TENANT, userId: "u1", redirectUri: "https://x.test/cb" },
    );
    if (!grant) throw new Error("no grant");
    const item = plaid.itemOf(publicToken);
    if (!item) throw new Error("no item");
    const ctx: ConnectionContext = {
      tenantId: TENANT,
      connection: {
        id: CONNECTION,
        tenantId: TENANT,
        connector: BANKFEED_CONNECTOR_ID,
        status: "connected",
        externalAccountId: item.itemId,
        config: {},
        permissions: {},
      },
      credentials: memoryCredentials(grant.credentials),
      logger: noopLogger,
      now: () => NOW,
    };
    return { plaid, connector, item, ctx };
  }

  it("proves the sandbox: the environment, the keys and a sandbox token", async () => {
    const { plaid, ctx } = await sandbox();
    const vendor = createBankfeedSeedDriver({ ...FAKE_PLAID, fetch: plaid.fetch }).vendor;
    expect(await vendor?.isSandbox(ctx)).toBe(true);
    // No keys, or a production connector, or a production token: never.
    expect(await bankfeedSeedDriver.vendor?.isSandbox(ctx)).toBe(false);
    expect(
      await createBankfeedSeedDriver({
        ...FAKE_PLAID,
        environment: "production",
      }).vendor?.isSandbox(ctx),
    ).toBe(false);
    const prod = await sandbox("production");
    expect(
      await createBankfeedSeedDriver({ ...FAKE_PLAID, fetch: prod.plaid.fetch }).vendor?.isSandbox(
        prod.ctx,
      ),
    ).toBe(false);
  });

  it("creates the transactions through the sandbox endpoint, then syncs them; cleanup leaves them", async () => {
    const { plaid, connector, ctx } = await sandbox();
    const vendor = createBankfeedSeedDriver({ ...FAKE_PLAID, fetch: plaid.fetch }).vendor;
    const recs = records(build("bankfeed.card_month", { count: 4 }), "cccc");
    const made: SeedMade[] = [];
    for (const r of recs) if (vendor) made.push(await vendor.put(ctx, r, made));
    expect(made.map((m) => m.id)).toEqual(recs.map((r) => r.reference));
    const calls = plaid.requests.filter((r) => r.path === "/sandbox/transactions/create");
    expect(calls).toHaveLength(4);
    expect(calls[0]?.body.transactions).toEqual([
      expect.objectContaining({ description: expect.stringContaining("MZ-SEED-cccc-0001") }),
    ]);

    const synced = await connector.transactionsSync(ctx, null);
    if ("skipped" in synced) throw new Error("skipped");
    expect(synced.added).toHaveLength(4);
    expect(synced.added.every((t) => t.description?.includes("MZ-SEED-cccc-"))).toBe(true);

    for (const m of made) expect(await vendor?.remove(ctx, m)).toBe("left");
  });

  it("says what Plaid refused", async () => {
    const { plaid, ctx } = await sandbox();
    const vendor = createBankfeedSeedDriver({
      clientId: FAKE_PLAID.clientId,
      secret: "wrong",
      fetch: plaid.fetch,
    }).vendor;
    const [rec] = records(build("bankfeed.deposits", { count: 1 }));
    if (!rec) throw new Error("no record");
    await expect(vendor?.put(ctx, rec, [])).rejects.toThrow(/INVALID_API_KEYS/);
  });
});
