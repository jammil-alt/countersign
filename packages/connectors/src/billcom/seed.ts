// Test data for BILL (docs/test-data-plan.md S4): vendors, bills and payments as BILL's v3 JSON has
// them, put in either lane.
//
// Lane B is the connector's own fake BILL (./fake.ts, `simulated`) as the simulated vendor: its
// state is the vendors, bills, payments and documents, kept between calls, so the connector's
// tools (`billcom.vendor.search`, `billcom.bill.list`, `billcom.payment.list`, ...) read what was
// seeded and what an agent's writes changed. Lane A is BILL's sandbox organization, through the
// connector's own API client: vendors and bills only (BILL takes a payment only from an
// MFA-trusted session, NOTES.md).

import { dec, type JsonObject } from "@countersign/core";
import { z } from "zod";
import type { ConnectionContext } from "../connector";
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
  BILLCOM_API_BASE,
  BillcomClient,
  BillcomCredentials,
  type BillcomEnvironment,
  type BillcomFetch,
  runtimeBillcomFetch,
} from "./api";
import { type FakeBillcomState, fakeBillcom } from "./fake";
import { BILLCOM_CONNECTOR_ID } from "./index";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

const Day = z.iso.date();
/** BILL's amounts are JSON numbers in dollars (NOTES.md). */
const Dollars = z.number().finite().min(0);

/** A vendor to seed, in BILL's field names. */
export const BillcomVendorData = z.strictObject({
  name: z.string().min(1).max(200),
  accountType: z.enum(["BUSINESS", "PERSON"]).optional(),
  email: z.email().max(254).optional(),
  phone: z.string().min(1).max(40).optional(),
  accountNumber: z.string().min(1).max(60).optional(),
  address: z
    .strictObject({
      line1: z.string().min(1).max(200),
      line2: z.string().min(1).max(200).optional(),
      city: z.string().min(1).max(100),
      stateOrProvince: z.string().min(1).max(100),
      zipOrPostalCode: z.string().min(1).max(20),
      country: z.string().min(2).max(60),
    })
    .optional(),
});
type VendorData = z.infer<typeof BillcomVendorData>;

const OneOfVendor = (d: { vendorId?: string | undefined; vendorRef?: number | undefined }) =>
  (d.vendorId === undefined) !== (d.vendorRef === undefined);
const VENDOR_ONE = { message: "give either vendorId (BILL's) or vendorRef (a vendor in this set)" };

/**
 * A bill to seed. `vendorRef` (draft only) is the number of a vendor in the same set; `vendorId` is
 * a vendor BILL already has. `paymentStatus` other than UNPAID is made only in the simulator (BILL
 * makes a bill UNPAID and a payment changes that).
 */
export const BillcomBillData = z
  .strictObject({
    vendorId: z.string().min(1).max(40).optional(),
    vendorRef: z.number().int().min(1).optional(),
    invoice: z.strictObject({ invoiceNumber: z.string().min(1).max(100), invoiceDate: Day }),
    dueDate: Day,
    description: z.string().min(1).max(500).optional(),
    billLineItems: z
      .array(
        z.strictObject({
          amount: Dollars,
          description: z.string().min(1).max(500),
          chartOfAccountId: z.string().min(1).max(40).optional(),
        }),
      )
      .min(1)
      .max(50),
    paymentStatus: z.enum(["UNPAID", "PARTIAL", "SCHEDULED", "PAID"]).optional(),
    approvalStatus: z.string().min(1).max(40).optional(),
  })
  .refine(OneOfVendor, VENDOR_ONE);
type BillData = z.infer<typeof BillcomBillData>;

/** A payment to seed (simulator only: BILL needs an MFA-trusted session to make one). */
export const BillcomPaymentData = z
  .strictObject({
    vendorId: z.string().min(1).max(40).optional(),
    vendorRef: z.number().int().min(1).optional(),
    amount: Dollars,
    status: z.enum(["SCHEDULED", "PAID", "CANCELED"]),
    processDate: Day,
    billPayments: z
      .array(
        z.strictObject({
          billId: z.string().min(1).max(40).optional(),
          /** The number of a bill in the same set. */
          billRef: z.number().int().min(1).optional(),
          amount: Dollars,
        }),
      )
      .min(1)
      .max(50),
    description: z.string().min(1).max(500).optional(),
  })
  .refine(OneOfVendor, VENDOR_ONE);
type PaymentData = z.infer<typeof BillcomPaymentData>;

// DECISION: a vendor's reference is a suffix on its `name` (what BILL's vendor list shows and the
// connector's vendor search finds, by `sw` on the start of the name, so a search by the real name
// still works); a bill's is a prefix on its `description` and a payment's is its `description`,
// leaving invoice numbers as a client's would be (the duplicate check compares them).
function mark(draft: SeedDraft, reference: string): JsonObject {
  if (draft.kind === "vendor") {
    const v = BillcomVendorData.parse(draft.data);
    return { ...v, name: `${v.name} ${reference}` } as JsonObject;
  }
  if (draft.kind === "bill") {
    const b = BillcomBillData.parse(draft.data);
    return {
      ...b,
      description: b.description ? `${reference} ${b.description}` : reference,
    } as JsonObject;
  }
  if (draft.kind === "payment") {
    const p = BillcomPaymentData.parse(draft.data);
    return {
      ...p,
      description: p.description ? `${reference} ${p.description}` : reference,
    } as JsonObject;
  }
  throw new Error(`BILL has no seed record kind "${draft.kind}"`);
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const dayOffset = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Dollars as BILL's number, from decimal text (no float arithmetic on money). */
const dollars = (whole: number, cents: number): number =>
  Number(dec(`${whole}.${String(cents).padStart(2, "0")}`).toFixed(2));

const STATES = ["OR", "WA", "ID", "MT"];
const LINE_TEXT = ["Lumber", "Fasteners", "Hardware", "Delivery", "Electrical supplies", "Paint"];

/** Vendors for the set from Ridgeline's, each once; their numbers are 1..n. */
function vendorDrafts(ctx: Parameters<SeedScenario["build"]>[1], count: number): SeedDraft[] {
  const names = ctx.business.vendors.slice(0, Math.max(1, count));
  return names.map((v, i) => {
    const data: VendorData = {
      name: v.name,
      accountType: "BUSINESS",
      ...(v.email ? { email: v.email } : {}),
      phone: `555-01${String(i).padStart(2, "0")}`,
      accountNumber: `RB-${between(ctx.random, 1000, 9999)}`,
      address: {
        line1: `${between(ctx.random, 10, 990)} Mill Rd`,
        city: "Portland",
        stateOrProvince: pick(ctx.random, STATES),
        zipOrPostalCode: String(between(ctx.random, 97000, 97999)),
        country: "US",
      },
    };
    return { kind: "vendor", data: data as JsonObject };
  });
}

const apBills: SeedScenario = {
  name: "billcom.ap_bills",
  title: "Bills to pay",
  description:
    "Ridgeline's vendors, each with a few unpaid bills in BILL. Some overdue, and with `duplicates` the same vendor invoice number entered twice.",
  params: z.object({
    count: z.number().int().min(1).max(100).default(10),
    seed: z.number().int().default(1),
    vendors: z.number().int().min(1).max(10).default(3),
    overdue: z.number().int().min(0).max(100).default(2),
    duplicates: z.number().int().min(0).max(10).default(1),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const count = Number(params.count);
    const drafts = vendorDrafts(ctx, Number(params.vendors));
    const vendors = drafts.length;
    const bill = (vendorRef: number, invoiceNumber: string, late: boolean): SeedDraft => {
      const lines = Array.from({ length: between(ctx.random, 1, 3) }, () => ({
        amount: dollars(between(ctx.random, 40, 4000), between(ctx.random, 0, 99)),
        description: pick(ctx.random, LINE_TEXT),
      }));
      const issued = dayOffset(ctx.today, -between(ctx.random, late ? 45 : 0, late ? 75 : 25));
      const data: BillData = {
        vendorRef,
        invoice: { invoiceNumber, invoiceDate: issued },
        dueDate: dayOffset(issued, 30),
        billLineItems: lines,
        paymentStatus: "UNPAID",
      };
      return { kind: "bill", data: data as JsonObject };
    };
    const made: SeedDraft[] = [];
    const duplicates = Math.min(Number(params.duplicates), Math.floor(count / 2));
    const overdue = Number(params.overdue);
    for (let i = 0; made.length < count - duplicates; i++) {
      const vendorRef = (i % vendors) + 1;
      made.push(bill(vendorRef, `INV-${between(ctx.random, 10_000, 99_999)}`, i < overdue));
    }
    // The same vendor and invoice number again, as a vendor sends a bill twice.
    for (let d = 0; d < duplicates; d++) {
      const original = made[d]?.data as unknown as BillData | undefined;
      if (!original) break;
      const again = bill(original.vendorRef ?? 1, original.invoice.invoiceNumber, false);
      made.push({
        kind: "bill",
        data: {
          ...(again.data as unknown as BillData),
          billLineItems: original.billLineItems,
        } as JsonObject,
      });
    }
    return [...drafts, ...made];
  },
};

const paidHistory: SeedScenario = {
  name: "billcom.paid_history",
  title: "Bills already paid",
  description:
    "Bills BILL shows as paid, each with the payment that paid it. Needs the simulated connection: BILL's sandbox can't make a payment without a second factor.",
  params: z.object({
    count: z.number().int().min(1).max(50).default(5),
    seed: z.number().int().default(1),
    vendors: z.number().int().min(1).max(10).default(2),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const count = Number(params.count);
    const drafts = vendorDrafts(ctx, Number(params.vendors));
    const bills: SeedDraft[] = [];
    const payments: SeedDraft[] = [];
    for (let i = 0; i < count; i++) {
      const vendorRef = (i % drafts.length) + 1;
      const amount = dollars(between(ctx.random, 80, 3000), between(ctx.random, 0, 99));
      const issued = dayOffset(ctx.today, -between(ctx.random, 40, 90));
      const bill: BillData = {
        vendorRef,
        invoice: {
          invoiceNumber: `INV-${between(ctx.random, 10_000, 99_999)}`,
          invoiceDate: issued,
        },
        dueDate: dayOffset(issued, 30),
        billLineItems: [{ amount, description: pick(ctx.random, LINE_TEXT) }],
        paymentStatus: "PAID",
        approvalStatus: "APPROVED",
      };
      bills.push({ kind: "bill", data: bill as JsonObject });
      const payment: PaymentData = {
        vendorRef,
        amount,
        status: "PAID",
        processDate: dayOffset(issued, between(ctx.random, 14, 30)),
        // The bill's number in the set: vendors first, then bills in order.
        billPayments: [{ billRef: drafts.length + 1 + i, amount }],
      };
      payments.push({ kind: "payment", data: payment as JsonObject });
    }
    return [...drafts, ...bills, ...payments];
  },
};

// ── Lane B: the simulated BILL ───────────────────────────────────────────────────────────────────

/** Letters and digits of a reference (`MZ-SEED-4f2a-0003` → `MZSEED4f2a0003`): a valid BILL id part. */
const alnum = (s: string) => s.replace(/[^A-Za-z0-9]/g, "");
const ID_PREFIX = { vendor: "00901", bill: "00n01", payment: "stp01" } as const;

type Raw = Record<string, unknown>;

const simulator: Simulator = {
  // The token goes where the sign-in puts the password: the login body carries it, and the
  // simulated sign-in answers it back as the session id, so every later call carries it too.
  credentials: (token) =>
    BillcomCredentials.parse({
      username: "simulated@mezonas.example",
      password: token,
      organizationId: "008MZSIMULATED000001",
    }) as unknown as JsonObject,
  account: () => ({ externalAccountId: "008MZSIMULATED000001", config: {} }),
  initial: () => fakeBillcom({ simulated: true }).snapshot() as unknown as JsonObject,

  async handle(state: JsonObject, req: SimulatedRequest): Promise<SimulatedAnswer> {
    const bill = fakeBillcom({ simulated: true, now: () => req.now });
    bill.restore(state as unknown as FakeBillcomState);
    const before = JSON.stringify(bill.snapshot());
    const res = await bill.fetch(req.url, {
      method: req.method,
      headers: req.headers,
      ...(req.body !== undefined ? { body: req.body } : {}),
    });
    const text = await res.text();
    const after = bill.snapshot();
    return {
      status: res.status,
      body: text ? (JSON.parse(text) as unknown) : undefined,
      ...(JSON.stringify(after) !== before ? { state: after as unknown as JsonObject } : {}),
    };
  },

  seed(state, records: readonly SeedRecord[]) {
    const bill = fakeBillcom({ simulated: true });
    bill.restore(state as unknown as FakeBillcomState);
    const at = new Date().toISOString();
    const made: SeedMade[] = [];
    /** The id each record of the set got, by its number. */
    const idOf = new Map<number, string>();
    const resolve = (id: string | undefined, ref: number | undefined) =>
      id ?? (ref === undefined ? undefined : idOf.get(ref));
    for (const r of records) {
      const key = alnum(r.reference);
      if (r.kind === "vendor") {
        const id = `${ID_PREFIX.vendor}${key}`;
        bill.vendors.push({
          ...(r.data as unknown as VendorData),
          id,
          archived: false,
          createdTime: at,
          updatedTime: at,
        });
        idOf.set(r.n, id);
        made.push({ kind: "vendor", id });
      } else if (r.kind === "bill") {
        const { vendorRef, vendorId, ...data } = r.data as unknown as BillData;
        const vendor = bill.vendors.find((v) => v.id === resolve(vendorId, vendorRef));
        if (!vendor) throw new Error(`bill ${r.n} names a vendor that isn't in BILL or this set`);
        const id = `${ID_PREFIX.bill}${key}`;
        const total = data.billLineItems.reduce(
          (sum, l) => sum.plus(dec(String(l.amount))),
          dec("0"),
        );
        const paid = data.paymentStatus === "PAID";
        bill.bills.push({
          ...data,
          id,
          archived: false,
          vendorId: vendor.id,
          vendorName: vendor.name,
          amount: Number(total.toFixed(2)),
          dueAmount: paid ? 0 : Number(total.toFixed(2)),
          paymentStatus: data.paymentStatus ?? "UNPAID",
          approvalStatus: data.approvalStatus ?? "UNASSIGNED",
          billLineItems: data.billLineItems.map((l, i) => ({ id: `00l${key}${i}`, ...l })),
          createdTime: at,
          updatedTime: at,
        });
        idOf.set(r.n, id);
        made.push({ kind: "bill", id });
      } else if (r.kind === "payment") {
        const { vendorRef, vendorId, billPayments, ...data } = r.data as unknown as PaymentData;
        const vendor = bill.vendors.find((v) => v.id === resolve(vendorId, vendorRef));
        if (!vendor)
          throw new Error(`payment ${r.n} names a vendor that isn't in BILL or this set`);
        const id = `${ID_PREFIX.payment}${key}`;
        bill.payments.push({
          ...data,
          id,
          vendorId: vendor.id,
          vendorName: vendor.name,
          billPayments: billPayments.map((p) => ({
            billId: resolve(p.billId, p.billRef),
            amount: p.amount,
          })),
          createdTime: at,
          updatedTime: at,
        });
        idOf.set(r.n, id);
        made.push({ kind: "payment", id });
      } else {
        throw new Error(`BILL has no seed record kind "${r.kind}"`);
      }
    }
    return { state: bill.snapshot() as unknown as JsonObject, made };
  },

  // BILL archives; it doesn't delete a vendor or a bill, and a payment is canceled: so each is
  // voided, and one already gone is left.
  remove(state, made) {
    const bill = fakeBillcom({ simulated: true });
    bill.restore(state as unknown as FakeBillcomState);
    const at = new Date().toISOString();
    const outcomes: SeedOutcome[] = made.map((m) => {
      const list: Raw[] =
        m.kind === "vendor" ? bill.vendors : m.kind === "bill" ? bill.bills : bill.payments;
      const row = list.find((x) => x.id === m.id);
      if (!row) return "left";
      if (m.kind === "payment") row.status = "CANCELED";
      else row.archived = true;
      row.updatedTime = at;
      return "voided";
    });
    return { state: bill.snapshot() as unknown as JsonObject, outcomes };
  },
};

// ── Lane A: BILL's sandbox ───────────────────────────────────────────────────────────────────────

export interface BillcomSeedOptions {
  /** Our BILL developer key (BILL_DEV_KEY), as the connector has it. */
  devKey?: string | undefined;
  /** The connector's environment: only `sandbox` can seed. Unset is not the sandbox. */
  environment?: BillcomEnvironment;
  fetch?: BillcomFetch;
}

function vendorSeeder(options: BillcomSeedOptions): VendorSeeder {
  /** The connector's own API client, signed in with the connection's login, for one call. */
  async function withClient<T>(
    ctx: ConnectionContext,
    fn: (c: BillcomClient) => Promise<T>,
  ): Promise<T> {
    if (!options.devKey || options.environment !== "sandbox") {
      throw new Error("BILL's sandbox isn't available here: no sandbox developer key");
    }
    const client = new BillcomClient(
      {
        base: BILLCOM_API_BASE.sandbox,
        devKey: options.devKey,
        fetch: options.fetch ?? runtimeBillcomFetch(),
      },
      ctx,
      { session: null },
    );
    try {
      return await fn(client);
    } finally {
      await client.logout();
    }
  }

  const idOf = (answer: unknown): string => {
    const id = (answer as { id?: unknown } | null)?.id;
    if (typeof id !== "string" || !id) throw new Error("BILL's answer had no id");
    return id;
  };

  return {
    // DECISION: the guard is what we can prove: this deployment runs BILL_ENV=sandbox, so every call
    // goes to BILL's sandbox host (gateway.stage.bill.com), which knows only sandbox organizations,
    // and we hold a developer key and the connection holds a complete login. UNCHECKED live
    // (NOTES.md): that the stage host refuses a production login. An environment that isn't named
    // `sandbox` is never a yes.
    async isSandbox(ctx) {
      if (options.environment !== "sandbox" || !options.devKey) return false;
      return BillcomCredentials.safeParse(await ctx.credentials.get()).success;
    },

    async put(ctx, record, made) {
      const resolve = (id: string | undefined, ref: number | undefined): string => {
        const found = id ?? (ref === undefined ? undefined : made[ref - 1]?.id);
        if (!found)
          throw new Error(`record ${record.n} names a record that isn't in BILL or this set`);
        return found;
      };
      if (record.kind === "vendor") {
        const data = record.data as unknown as VendorData;
        const answer = await withClient(ctx, (c) =>
          c.request("POST", "/vendors", {
            json: { accountType: "BUSINESS", ...data },
            write: { title: `The vendor ${data.name} may have been created in BILL` },
          }),
        );
        return { kind: "vendor", id: idOf(answer) };
      }
      if (record.kind === "bill") {
        const {
          vendorRef,
          vendorId,
          paymentStatus: _s,
          approvalStatus: _a,
          ...data
        } = record.data as unknown as BillData;
        const answer = await withClient(ctx, (c) =>
          c.request("POST", "/bills", {
            json: { ...data, vendorId: resolve(vendorId, vendorRef) },
            write: {
              title: `The bill ${data.invoice.invoiceNumber} may have been created in BILL`,
            },
          }),
        );
        return { kind: "bill", id: idOf(answer) };
      }
      // BILL takes a payment only from an MFA-trusted session (NOTES.md).
      throw new Error("BILL's sandbox can't take a seeded payment: use a simulated connection");
    },

    // BILL's archive is its void: a bill is archived (the connector's own path, UNCHECKED in
    // NOTES.md). The connector can't archive a vendor, so a vendor is left; its name carries the
    // reference.
    async remove(ctx, made): Promise<SeedOutcome> {
      if (made.kind !== "bill") return "left";
      await withClient(ctx, (c) =>
        c.request("POST", `/bills/${encodeURIComponent(made.id)}/archive`, {
          write: { title: `The bill ${made.id} may have been archived in BILL` },
        }),
      );
      return "voided";
    },
  };
}

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

/**
 * BILL's seed driver. Lane A needs our developer key and the deployment's BILL environment, so a
 * deployment that has them builds the driver with them; without, it seeds a simulated connection
 * and refuses the vendor lane.
 */
export function createBillcomSeedDriver(options: BillcomSeedOptions = {}): SeedDriver {
  return {
    connector: BILLCOM_CONNECTOR_ID,
    scenarios: [apBills, paidHistory],
    kinds: {
      vendor: BillcomVendorData as unknown as z.ZodType<JsonObject>,
      bill: BillcomBillData as unknown as z.ZodType<JsonObject>,
      payment: BillcomPaymentData as unknown as z.ZodType<JsonObject>,
    },
    mark,
    simulator,
    vendor: vendorSeeder(options),
  };
}

export const billcomSeedDriver: SeedDriver = createBillcomSeedDriver();
