// Test data for Ramp (docs/test-data-plan.md S5): card transactions and the people who hold the
// cards, as Ramp's developer API JSON has them, put in Lane B only.
//
// Lane B is the connector's own fake Ramp (./fake.ts) as the simulated vendor: a seeded record goes
// into its state, so the connector's transaction and user tools (and the 15-minute poll, which
// reads through the transaction tool) return it as Ramp would. There is no Lane A: see the note
// on the driver.

import { dec, type JsonObject } from "@countersign/core";
import { z } from "zod";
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
  FAKE_RAMP,
  type FakeRampState,
  type FakeRampTransaction,
  type FakeRampUser,
  fakeRamp,
} from "./fake";
import { RAMP_CONNECTOR_ID, type RampCredentials } from "./index";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

const Text = z.string().min(1).max(200);

/**
 * A card transaction to seed, in Ramp's field names. `holder` (draft only) is the number of the
 * user in the same set who holds the card; `receipts` (draft only) is how many receipts it has.
 */
export const RampTransactionData = z.strictObject({
  /** Ramp's number: a JSON number in the major unit (NOTES.md, unchecked). */
  amount: z.number().finite(),
  currency_code: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  merchant_name: Text,
  user_transaction_time: z.iso.datetime({ offset: true }),
  settlement_date: z.iso.datetime({ offset: true }).nullable().optional(),
  state: z.enum(["PENDING", "CLEARED", "DECLINED", "ERROR", "COMPLETION"]).optional(),
  memo: z.string().max(500).nullable().optional(),
  sk_category_name: Text.nullable().optional(),
  holder: z.number().int().min(1).optional(),
  card_holder: z
    .strictObject({
      first_name: Text.optional(),
      last_name: Text.optional(),
      department_name: Text.optional(),
    })
    .optional(),
  receipts: z.number().int().min(0).max(3).optional(),
});
type TransactionData = z.infer<typeof RampTransactionData>;

export const RampUserData = z.strictObject({
  first_name: Text,
  last_name: Text,
  email: z.email().max(200),
  role: z.enum(["BUSINESS_USER", "BUSINESS_ADMIN", "BUSINESS_BOOKKEEPER"]).optional(),
  status: z.enum(["USER_ACTIVE", "USER_INACTIVE", "USER_SUSPENDED"]).optional(),
  department_id: z.guid().nullable().optional(),
});
type UserData = z.infer<typeof RampUserData>;

/** `MZ-SEED-4f2a-0003` with its number swapped (to name the user a transaction's holder is). */
const referenceOf = (reference: string, n: number) =>
  reference.replace(/-\d+$/, `-${String(n).padStart(4, "0")}`);

/** FNV-1a, 32 bits, from a start value: four of them make a UUID's worth of bits. */
function fnv(text: string, start: number): string {
  let h = start >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * Ramp's ids are UUID-shaped (NOTES.md), so a seeded record's id is a UUID made from its reference:
 * the same reference always gives the same id, and no two references share one.
 */
export function seedRampId(key: string): string {
  const hex = [0x811c9dc5, 0x1234567, 0x9e3779b9, 0x7f4a7c15].map((s) => fnv(key, s)).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// DECISION: the reference goes in a transaction's `memo` (the note Ramp shows beside a charge and
// searches) and in a person's `last_name` (a Ramp user has no note field). A transaction's
// cardholder block keeps the clean name, so a person's transactions still read with their name;
// the user record is the one that carries the reference.
function mark(draft: SeedDraft, reference: string): JsonObject {
  if (draft.kind === "user") {
    const u: UserData = RampUserData.parse(draft.data);
    return {
      id: seedRampId(reference),
      first_name: u.first_name,
      last_name: `${u.last_name} ${reference}`,
      email: u.email,
      role: u.role ?? "BUSINESS_USER",
      status: u.status ?? "USER_ACTIVE",
      department_id: u.department_id ?? null,
    };
  }
  if (draft.kind !== "transaction") throw new Error(`Ramp test data has no kind ${draft.kind}`);
  const t: TransactionData = RampTransactionData.parse(draft.data);
  const holderRef =
    t.holder === undefined ? `${reference}/holder` : referenceOf(reference, t.holder);
  const userId = seedRampId(holderRef);
  const state = t.state ?? "CLEARED";
  return {
    id: seedRampId(reference),
    amount: t.amount,
    currency_code: t.currency_code ?? "USD",
    merchant_name: t.merchant_name,
    user_transaction_time: t.user_transaction_time,
    settlement_date: t.settlement_date ?? null,
    state,
    card_id: seedRampId(`${holderRef}/card`),
    card_holder: {
      user_id: userId,
      first_name: t.card_holder?.first_name ?? null,
      last_name: t.card_holder?.last_name ?? null,
      department_name: t.card_holder?.department_name ?? null,
    },
    memo: t.memo ? `${reference} ${t.memo}` : reference,
    sk_category_name: t.sk_category_name ?? null,
    receipts: Array.from({ length: t.receipts ?? 0 }, (_, i) =>
      seedRampId(`${reference}/receipt/${i + 1}`),
    ),
  };
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const MERCHANTS: readonly { name: string; category: string }[] = [
  { name: "The Home Depot", category: "Supplies" },
  { name: "Lowe's", category: "Supplies" },
  { name: "Grainger", category: "Supplies" },
  { name: "Shell", category: "Fuel" },
  { name: "Staples", category: "Office supplies" },
  { name: "FedEx", category: "Shipping" },
  { name: "Chick-fil-A", category: "Meals" },
  { name: "United Rentals", category: "Equipment rental" },
];
const MEMOS = ["Jobsite supplies", "Fuel for the truck", "Permit fees", "Crew lunch", null, null];
const DEPARTMENTS = ["Field", "Office", "Shop"];

/** Ramp's number for whole dollars and cents, from decimal text (no float arithmetic on money). */
const amountOf = (dollars: number, cents: number): number =>
  Number(dec(`${dollars}.${String(cents).padStart(2, "0")}`).toFixed(2));

const timeBefore = (today: string, days: number, hour: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000 + hour * 3_600_000).toISOString();

const cardSpend: SeedScenario = {
  name: "ramp.card_spend",
  title: "Card spend with and without receipts",
  description:
    "Up to three of Ridgeline's people as cardholders, and card charges at Ridgeline's vendors and common merchants over the last days. Today's and yesterday's are still pending; `withoutReceipt` percent of the cleared ones have no receipt yet.",
  params: z.object({
    count: z.number().int().min(1).max(200).default(30),
    seed: z.number().int().default(1),
    days: z.number().int().min(3).max(90).default(30),
    withoutReceipt: z.number().int().min(0).max(100).default(30),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const holders = ctx.business.people.slice(0, 3);
    if (holders.length === 0) throw new Error("the sample business has no people to hold cards");
    const departments = holders.map(() => pick(ctx.random, DEPARTMENTS));
    const merchants = [
      ...MERCHANTS,
      ...ctx.business.vendors.map((v) => ({ name: v.name, category: "Supplies" })),
    ];
    const drafts: SeedDraft[] = holders.map(
      (p, i): SeedDraft => ({
        kind: "user",
        data: {
          first_name: p.first,
          last_name: p.last,
          email: p.email,
          role: i === 0 ? "BUSINESS_ADMIN" : "BUSINESS_USER",
        },
      }),
    );
    for (let i = 0; i < Number(params.count); i++) {
      const who = between(ctx.random, 0, holders.length - 1);
      const person = holders[who];
      const m = pick(ctx.random, merchants);
      const age = between(ctx.random, 0, Number(params.days));
      const pending = age <= 1;
      const noReceipt = pending || ctx.random() * 100 < Number(params.withoutReceipt);
      drafts.push({
        kind: "transaction",
        data: {
          amount: amountOf(between(ctx.random, 6, 1400), between(ctx.random, 0, 99)),
          merchant_name: m.name,
          user_transaction_time: timeBefore(ctx.today, age, between(ctx.random, 8, 18)),
          settlement_date: pending ? null : timeBefore(ctx.today, age - 1, 3),
          state: pending ? "PENDING" : "CLEARED",
          memo: pick(ctx.random, MEMOS),
          sk_category_name: m.category,
          holder: who + 1,
          card_holder: {
            first_name: person?.first ?? "Unknown",
            last_name: person?.last ?? "Unknown",
            department_name: departments[who] ?? "Field",
          },
          receipts: noReceipt ? 0 : 1,
        } as JsonObject,
      });
    }
    return drafts;
  },
};

// ── Lane B: the simulated Ramp ───────────────────────────────────────────────────────────────────

const FOREVER = "2099-01-01T00:00:00.000Z";

function loaded(state: JsonObject) {
  const ramp = fakeRamp({ simulated: true });
  ramp.restore(state as unknown as FakeRampState);
  return ramp;
}

// DECISION: not answered: a receipt upload (its multipart body is bytes, which the simulated fetch
// leaves out). The connector's upload tool therefore fails against a simulated Ramp; reads work.
const simulator: Simulator = {
  credentials: (token) => {
    const creds: RampCredentials = {
      accessToken: token,
      refreshToken: token,
      expiresAt: FOREVER,
      tokenType: "Bearer",
    };
    return creds as unknown as JsonObject;
  },
  account: () => ({
    externalAccountId: FAKE_RAMP.businessId,
    // What a sign-in leaves on the connection (ramp/index.ts `handleCallback`).
    config: { businessName: "Ridgeline Builders (simulated)" },
  }),
  // A new Ramp business starts empty: only what a scenario puts in is there.
  initial: () => ({ n: 0, transactions: [], users: [], receipts: [] }),

  async handle(state: JsonObject, req: SimulatedRequest): Promise<SimulatedAnswer> {
    const ramp = loaded(state);
    const before = JSON.stringify(ramp.snapshot());
    const res = await ramp.fetch(req.url, {
      method: req.method,
      headers: req.headers,
      ...(req.body !== undefined ? { body: req.body } : {}),
    });
    const text = await res.text();
    const after = ramp.snapshot();
    return {
      status: res.status,
      body: text ? (JSON.parse(text) as unknown) : undefined,
      ...(JSON.stringify(after) !== before ? { state: after as unknown as JsonObject } : {}),
    };
  },

  seed(state, records: readonly SeedRecord[]) {
    const ramp = loaded(state);
    const snap = ramp.snapshot();
    const made: SeedMade[] = [];
    for (const r of records) {
      const id = String((r.data as { id: unknown }).id);
      if (r.kind === "user") snap.users.push(r.data as unknown as FakeRampUser);
      else if (r.kind === "transaction") {
        snap.transactions.push(r.data as unknown as FakeRampTransaction);
      } else throw new Error(`Ramp test data has no kind ${r.kind}`);
      made.push({ kind: r.kind, id });
    }
    return { state: snap as unknown as JsonObject, made };
  },

  remove(state, made) {
    const ramp = loaded(state);
    const snap = ramp.snapshot();
    // Only a record in the set's ledger that still carries its reference is ours to take out; one
    // already gone counts as removed, one without the reference is left.
    const outcomes = made.map((m): SeedOutcome => {
      const list: { id: string }[] = m.kind === "user" ? snap.users : snap.transactions;
      const at = list.findIndex((r) => r.id === m.id);
      const row = list[at];
      if (!row) return "removed";
      if (!m.reference || !hasSeedReference(row, m.reference)) return "left";
      list.splice(at, 1);
      return "removed";
    });
    return { state: snap as unknown as JsonObject, outcomes };
  },
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

// DECISION: no `vendor` (Lane A). Ramp has a demo environment (`demo.ramp.com`), but the connector
// is wired to the production hosts only (`RAMP_API`, NOTES.md: "not wired"), so no connection can
// be proven to be on it, and seeding a production Ramp must never happen. Until the connector
// takes a demo environment (as `QBO_ENV` does) and its tokens can be told apart, Ramp is simulated
// only.
export const rampSeedDriver: SeedDriver = {
  connector: RAMP_CONNECTOR_ID,
  scenarios: [cardSpend],
  kinds: {
    transaction: RampTransactionData as unknown as z.ZodType<JsonObject>,
    user: RampUserData as unknown as z.ZodType<JsonObject>,
  },
  mark,
  simulator,
};
