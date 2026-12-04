// Test data for the bank feed (docs/test-data-plan.md S4): transactions as Plaid's JSON has them,
// put in either lane.
//
// Lane B is the connector's own fake Plaid (./fake.ts) as the simulated vendor: its state is one
// item with a checking account and a credit card, and a seeded transaction is appended to the
// item's change log, so the connector's `/transactions/sync` (and `/transactions/get`) return it
// as Plaid would. Lane A is Plaid's sandbox, through `/sandbox/transactions/create`.

import { dec, type JsonObject } from "@countersign/core";
import { z } from "zod";
import type { ConnectionContext } from "../connector";
import { type FetchLike, globalFetch } from "../http";
import {
  between,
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
  type VendorSeeder,
} from "../seed";
import {
  FAKE_INSTITUTION,
  type FakePlaidItem,
  type FakePlaidState,
  type FakePlaidTransaction,
  fakePlaid,
  fakePlaidAccounts,
  fakePlaidTransaction,
} from "./fake";
import {
  BANKFEED_CONNECTOR_ID,
  BankfeedCredentials,
  PLAID_API_VERSION,
  PLAID_HOSTS,
  type PlaidEnvironment,
} from "./index";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

const Day = z.iso.date();

/**
 * A transaction to seed, in Plaid's field names. `account` says which of the item's two accounts
 * (the card by default); `replaces` (draft only) is the number of the pending record in the same
 * set that this posted one replaces, as Plaid's `pending_transaction_id` does.
 */
export const BankfeedTransactionData = z.strictObject({
  /** Plaid's number: positive = money out, negative = money in. */
  amount: z.number().finite(),
  date: Day,
  authorized_date: Day.nullable().optional(),
  pending: z.boolean().optional(),
  name: z.string().min(1).max(200),
  merchant_name: z.string().min(1).max(200).nullable().optional(),
  payment_channel: z.enum(["online", "in store", "other"]).optional(),
  personal_finance_category: z
    .strictObject({ primary: z.string().min(1).max(80), detailed: z.string().min(1).max(120) })
    .nullable()
    .optional(),
  iso_currency_code: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  account: z.enum(["checking", "card"]).optional(),
  replaces: z.number().int().min(1).optional(),
  pending_transaction_id: z.string().min(1).max(200).optional(),
});
type TransactionData = z.infer<typeof BankfeedTransactionData>;

/** The id a seeded transaction has in the simulator: the reference makes it unique and findable. */
export const seedTransactionId = (reference: string) => `mzseed-${reference}`;

/** `MZ-SEED-4f2a-0003` with its number swapped (to name the record a posted one replaces). */
const referenceOf = (reference: string, n: number) =>
  reference.replace(/-\d+$/, `-${String(n).padStart(4, "0")}`);

// DECISION: the reference goes at the front of the transaction's `name` (Plaid's description, the
// line a bank statement shows and the connector's `description`), and `merchant_name` stays the
// clean merchant, so matching on the merchant still works. A bank would not print it; this is test
// data, and the name is the field every Plaid consumer shows.
function mark(draft: SeedDraft, reference: string): JsonObject {
  const { replaces, ...data } = BankfeedTransactionData.parse(draft.data);
  return {
    ...data,
    name: `${reference} ${data.name}`,
    ...(replaces !== undefined
      ? { pending_transaction_id: seedTransactionId(referenceOf(reference, replaces)) }
      : {}),
  } as JsonObject;
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const GENERAL = "GENERAL_MERCHANDISE_OTHER_GENERAL_MERCHANDISE";
const MERCHANTS: readonly { name: string; primary: string; detailed: string }[] = [
  { name: "The Home Depot", primary: "GENERAL_MERCHANDISE", detailed: GENERAL },
  { name: "Lowe's", primary: "GENERAL_MERCHANDISE", detailed: GENERAL },
  { name: "Shell", primary: "TRANSPORTATION", detailed: "TRANSPORTATION_GAS" },
  {
    name: "Staples",
    primary: "GENERAL_MERCHANDISE",
    detailed: "GENERAL_MERCHANDISE_OFFICE_SUPPLIES",
  },
  {
    name: "Amazon",
    primary: "GENERAL_MERCHANDISE",
    detailed: "GENERAL_MERCHANDISE_ONLINE_MARKETPLACES",
  },
  { name: "Grainger", primary: "GENERAL_MERCHANDISE", detailed: GENERAL },
  {
    name: "FedEx",
    primary: "GENERAL_SERVICES",
    detailed: "GENERAL_SERVICES_POSTAGE_AND_SHIPPING",
  },
  { name: "Chick-fil-A", primary: "FOOD_AND_DRINK", detailed: "FOOD_AND_DRINK_FAST_FOOD" },
];

/** Plaid's number for whole dollars and cents, from decimal text (no float arithmetic on money). */
function amountOf(dollars: number, cents: number, negative = false): number {
  const text = `${negative ? "-" : ""}${dollars}.${String(cents).padStart(2, "0")}`;
  return Number(dec(text).toFixed(2));
}

const dayBefore = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

const dataOf = (d: SeedDraft) => d.data as unknown as TransactionData;

const cardMonth: SeedScenario = {
  name: "bankfeed.card_month",
  title: "A month of card charges",
  description:
    "Card charges at Ridgeline's vendors and common merchants over the last days. With 3 or more, one still pending; 4 or more, a refund; 8 or more, one charge pending and then posted under a new id.",
  params: z.object({
    count: z.number().int().min(1).max(200).default(30),
    seed: z.number().int().default(1),
    days: z.number().int().min(3).max(90).default(30),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const count = Number(params.count);
    const days = Number(params.days);
    const merchants = [
      ...MERCHANTS,
      ...ctx.business.vendors.map((v) => ({
        name: v.name,
        primary: "GENERAL_MERCHANDISE",
        detailed: GENERAL,
      })),
    ];
    const charge = (offset: number, pending = false): SeedDraft => {
      const m = pick(ctx.random, merchants);
      const data: TransactionData = {
        amount: amountOf(between(ctx.random, 8, 900), between(ctx.random, 0, 99)),
        date: dayBefore(ctx.today, offset),
        authorized_date: dayBefore(ctx.today, offset + 1),
        pending,
        name: `${m.name.toUpperCase()} #${between(ctx.random, 1000, 9999)}`,
        merchant_name: m.name,
        payment_channel: ctx.random() < 0.3 ? "online" : "in store",
        personal_finance_category: { primary: m.primary, detailed: m.detailed },
        account: "card",
      };
      return { kind: "transaction", data: data as JsonObject };
    };
    const older = () => between(ctx.random, Math.min(3, days), days);
    const drafts: SeedDraft[] = [];
    if (count >= 8) {
      // A charge that was pending and then posted: the posted record says which one it replaces.
      const offset = older();
      const pending = charge(offset, true);
      drafts.push(pending, {
        kind: "transaction",
        data: {
          ...dataOf(pending),
          pending: false,
          date: dayBefore(ctx.today, offset - 1),
          replaces: 1,
        } as JsonObject,
      });
    }
    if (count >= 3) drafts.push(charge(between(ctx.random, 0, 1), true));
    const refunds = count >= 4 ? 1 : 0;
    while (drafts.length < count - refunds) drafts.push(charge(older()));
    const from = drafts
      .map(dataOf)
      .find((d) => d.amount > 0 && !d.pending && d.replaces === undefined);
    if (refunds && from) {
      drafts.push({
        kind: "transaction",
        data: {
          ...from,
          amount: -from.amount,
          date: dayBefore(ctx.today, between(ctx.random, 0, 2)),
          authorized_date: null,
          name: `RETURN ${from.name}`,
        } as JsonObject,
      });
    }
    return drafts;
  },
};

const deposits: SeedScenario = {
  name: "bankfeed.deposits",
  title: "Customer payments into checking",
  description: "Deposits from Ridgeline's customers into the checking account over the last days.",
  params: z.object({
    count: z.number().int().min(1).max(100).default(8),
    seed: z.number().int().default(1),
    days: z.number().int().min(3).max(90).default(30),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    return Array.from({ length: Number(params.count) }, () => {
      const customer = pick(ctx.random, ctx.business.customers);
      const data: TransactionData = {
        amount: amountOf(between(ctx.random, 400, 12_000), between(ctx.random, 0, 99), true),
        date: dayBefore(ctx.today, between(ctx.random, 0, Number(params.days) - 1)),
        pending: false,
        name: `DEPOSIT ${customer.name.toUpperCase()}`,
        merchant_name: null,
        payment_channel: "other",
        personal_finance_category: { primary: "INCOME", detailed: "INCOME_OTHER_INCOME" },
        account: "checking",
      };
      return { kind: "transaction", data: data as JsonObject };
    });
  },
};

// ── Lane B: the simulated bank ───────────────────────────────────────────────────────────────────

const itemIdOf = (connectionId: string) => `item-sim-${connectionId}`;

/** The connection id a simulated token names (`mzsim.<connector>.<tenant>.<connection>.<mac>`). */
const connectionOfToken = (token: string) => token.split(".")[3] ?? null;

const TOKEN_IN = /mzsim\.[a-z][a-z0-9_]*\.[0-9a-f-]{36}\.[0-9a-f-]{36}\.[0-9a-f]{32}/;

function loaded(state: JsonObject) {
  const plaid = fakePlaid("sandbox", { simulated: true });
  plaid.restore(state as unknown as FakePlaidState);
  const item = [...plaid.items.values()][0];
  if (!item) throw new Error("the simulated bank has no item");
  return { plaid, item };
}

/** Whether the item has the transaction now (its last change isn't a removal). */
function isPresent(item: FakePlaidItem, id: string): boolean {
  let present = false;
  for (const c of item.log) {
    if (c.kind === "removed" ? c.transaction_id === id : c.txn.transaction_id === id) {
      present = c.kind !== "removed";
    }
  }
  return present;
}

const simulator: Simulator = {
  credentials: (token) =>
    BankfeedCredentials.parse({
      accessToken: token,
      itemId: itemIdOf(connectionOfToken(token) ?? "unknown"),
    }) as unknown as JsonObject,
  account: (connectionId) => ({
    externalAccountId: itemIdOf(connectionId),
    // What a Link sign-in leaves on the connection (bankfeed/index.ts `grantFor`).
    config: {
      institutionId: FAKE_INSTITUTION.id,
      accountName: FAKE_INSTITUTION.name,
      accounts: fakePlaidAccounts().map((a) => ({
        id: a.account_id,
        name: a.name,
        mask: a.mask,
        type: a.type,
        subtype: a.subtype,
      })),
    },
    // A simulated bank has no history to backfill: its first sync announces what it finds, so a
    // set seeded straight after connecting starts the agents bound to the feed (apps/api
    // bankfeed/sync.ts `BankfeedCursor`).
    syncCursor: { plaid: true, itemId: itemIdOf(connectionId), cursor: null, announcing: true },
  }),
  initial: () => {
    const state: FakePlaidState = {
      seq: 0,
      items: [
        {
          itemId: "item-sim",
          accessToken: "mzsim",
          institutionId: FAKE_INSTITUTION.id,
          products: ["transactions"],
          accounts: fakePlaidAccounts(),
          error: null,
          removed: false,
          log: [],
          updateStatus: "HISTORICAL_UPDATE_COMPLETE",
          webhook: null,
        },
      ],
    };
    return state as unknown as JsonObject;
  },

  async handle(state: JsonObject, req: SimulatedRequest): Promise<SimulatedAnswer> {
    const { plaid, item } = loaded(state);
    // The item is named for its connection, so its cursors are this connection's.
    const token = TOKEN_IN.exec(`${req.body ?? ""}\n${Object.values(req.headers).join("\n")}`)?.[0];
    const connectionId = token ? connectionOfToken(token) : null;
    if (connectionId) item.itemId = itemIdOf(connectionId);
    const before = JSON.stringify(plaid.snapshot());
    const res = await plaid.fetch(req.url, {
      method: req.method,
      headers: req.headers,
      ...(req.body !== undefined ? { body: req.body } : {}),
    });
    const text = await res.text();
    const after = plaid.snapshot();
    return {
      status: res.status,
      body: text ? (JSON.parse(text) as unknown) : undefined,
      ...(JSON.stringify(after) !== before ? { state: after as unknown as JsonObject } : {}),
    };
  },

  seed(state, records: readonly SeedRecord[]) {
    const { plaid, item } = loaded(state);
    const made: SeedMade[] = [];
    for (const r of records) {
      const data = r.data as unknown as TransactionData;
      const wanted = data.account === "checking" ? "checking" : "credit card";
      const account = item.accounts.find((a) => a.subtype === wanted) ?? item.accounts[0];
      const id = seedTransactionId(r.reference);
      const txn: FakePlaidTransaction = fakePlaidTransaction(id, {
        account_id: account?.account_id ?? "",
        amount: data.amount,
        date: data.date,
        authorized_date: data.authorized_date ?? null,
        pending: data.pending === true,
        pending_transaction_id: data.pending_transaction_id ?? null,
        merchant_name: data.merchant_name ?? null,
        name: data.name,
        payment_channel: data.payment_channel ?? "other",
        personal_finance_category: data.personal_finance_category ?? null,
        iso_currency_code: data.iso_currency_code ?? "USD",
      });
      plaid.add(item.itemId, txn);
      // As Plaid does when a charge posts: the pending one it replaces goes away, only ever one
      // this set made.
      const replaced = data.pending_transaction_id;
      if (replaced && records.some((x) => seedTransactionId(x.reference) === replaced)) {
        plaid.remove(item.itemId, replaced);
      }
      made.push({ kind: "transaction", id });
    }
    return { state: plaid.snapshot() as unknown as JsonObject, made };
  },

  remove(state, made) {
    const { plaid, item } = loaded(state);
    // One already gone (a pending charge its posted one replaced) is as removed as it gets.
    const outcomes: SeedOutcome[] = made.map((m) => {
      if (isPresent(item, m.id)) plaid.remove(item.itemId, m.id);
      return "removed";
    });
    return { state: plaid.snapshot() as unknown as JsonObject, outcomes };
  },
};

// ── Lane A: Plaid's sandbox ──────────────────────────────────────────────────────────────────────

export interface BankfeedSeedOptions {
  /** Mezonas' Plaid client id and secret, as the connector has them. */
  clientId?: string | undefined;
  secret?: string | undefined;
  /** The connector's environment: only `sandbox` (the default) can seed. */
  environment?: PlaidEnvironment;
  fetch?: FetchLike;
}

async function accessTokenOf(ctx: ConnectionContext): Promise<string | null> {
  const creds = BankfeedCredentials.safeParse(await ctx.credentials.get());
  return creds.success ? creds.data.accessToken : null;
}

function vendorSeeder(options: BankfeedSeedOptions): VendorSeeder {
  return {
    // The third guard: the connector is in Plaid's sandbox environment, we hold its keys, and this
    // connection's access token is a sandbox token (Plaid names the environment in every token).
    async isSandbox(ctx) {
      if ((options.environment ?? "sandbox") !== "sandbox") return false;
      if (!options.clientId || !options.secret) return false;
      return ((await accessTokenOf(ctx)) ?? "").startsWith("access-sandbox-");
    },

    // DECISION: one transaction a call, always posted. Plaid's sandbox takes up to ten, but one
    // keeps a failure's place exact; it can't make a pending charge or choose the account. It
    // doesn't answer the new transaction's id either, so the ledger keeps the reference (which is
    // in the description) as the id. UNCHECKED live (NOTES.md): the item must have been made with
    // the `user_transactions_dynamic` sandbox user.
    async put(ctx, record) {
      const token = await accessTokenOf(ctx);
      if (!token || !options.clientId || !options.secret) {
        throw new Error("the bank feed connection has no credentials to seed with");
      }
      const data = record.data as unknown as TransactionData;
      const res = await (options.fetch ?? globalFetch())(
        `${PLAID_HOSTS.sandbox}/sandbox/transactions/create`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json",
            "plaid-client-id": options.clientId,
            "plaid-secret": options.secret,
            "plaid-version": PLAID_API_VERSION,
          },
          body: JSON.stringify({
            access_token: token,
            transactions: [
              {
                date_transacted: data.authorized_date ?? data.date,
                date_posted: data.date,
                amount: data.amount,
                description: data.name,
                iso_currency_code: data.iso_currency_code ?? "USD",
              },
            ],
          }),
          redirect: "manual",
        },
      );
      if (!res.ok) {
        const code = /"error_code":"([A-Z_]+)"/.exec(await res.text().catch(() => ""))?.[1];
        throw new Error(
          `Plaid's sandbox refused the transaction (${code ?? `HTTP ${res.status}`})`,
        );
      }
      return { kind: "transaction", id: record.reference };
    },

    // Plaid's sandbox has no endpoint to delete a transaction, so cleanup leaves them; the set's
    // notes say so, and the reference in each name shows what is ours.
    async remove(): Promise<SeedOutcome> {
      return "left";
    },
  };
}

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

/**
 * The bank feed's seed driver. Lane A needs Mezonas' Plaid keys, so a deployment that has them
 * builds the driver with them; without, it seeds a simulated connection and refuses the vendor lane.
 */
export function createBankfeedSeedDriver(options: BankfeedSeedOptions = {}): SeedDriver {
  return {
    connector: BANKFEED_CONNECTOR_ID,
    scenarios: [cardMonth, deposits],
    kinds: { transaction: BankfeedTransactionData as unknown as z.ZodType<JsonObject> },
    mark,
    simulator,
    vendor: vendorSeeder(options),
  };
}

export const bankfeedSeedDriver: SeedDriver = createBankfeedSeedDriver();
