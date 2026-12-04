// Test data for Google Sheets (docs/test-data-plan.md S6): rows in the sheet a simulated connection
// has picked, as the Sheets API has cells (text, numbers, true/false), put in the simulator.
//
// Lane B is the connector's own fake Sheets (./fake.ts, `simulated`) as the simulated vendor: its
// state is one spreadsheet with two tabs (`Invoices` and `Prices`), picked on the connection (a
// connection can open only the sheets its config lists), so `sheets.range.read` returns the seeded
// rows as Google would, and `sheets.rows.append` adds to them.
//
// There is no Lane A: Google offers no sandbox account, and nothing on a connection says whether the
// Google account behind it is a test one. `vendor` is left out and `isSandbox` is never asked: a
// real Google account's sheets are never seeded.

import { dec, type JsonObject } from "@countersign/core";
import { z } from "zod";
import { simulatedAddressFor } from "../gdrive/fake";
import { DRIVE_FILE_SCOPE } from "../gdrive/index";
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
} from "../seed";
import type { Cell } from "./a1";
import { type FakeSheetsState, fakeGoogleSheets } from "./fake";
import { GSHEETS_CONNECTOR_ID, GsheetsCredentials } from "./index";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

/** The one sheet a simulated connection has picked; state is per connection. */
export const SIMULATED_SHEET_ID = "1MezonasSimulatedSheet";
const SHEET_NAME = "Ridgeline back office";
/** The tabs it has. */
export const SIMULATED_TABS = ["Invoices", "Prices"] as const;

const CellValue = z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.null()]);

/**
 * A row of cells, as `values` has them in the Sheets API, added at the end of a tab. The row's
 * reference goes in front of `values` (column A).
 */
export const GsheetsRowData = z.strictObject({
  tab: z.enum(SIMULATED_TABS).default("Invoices"),
  values: z.array(CellValue).min(1).max(25),
});
type RowData = z.infer<typeof GsheetsRowData>;

// DECISION: the reference is the row's first cell (column A): a sheet has no name or note per row,
// and a column shows in every view and is found by Sheets' own search. Scenarios' own columns start
// at B; a person reading the tab sees which rows are seeded and which set.
function mark(draft: SeedDraft, reference: string): JsonObject {
  const data = GsheetsRowData.parse(draft.data);
  return { ...data, values: [reference, ...data.values] } as JsonObject;
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const dayBefore = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** A number for a cell from decimal text, with no float arithmetic on money. */
const amountOf = (dollars: number, cents: number): number =>
  Number(dec(`${dollars}.${String(cents).padStart(2, "0")}`).toFixed(2));

const invoiceLog: SeedScenario = {
  name: "gsheets.invoice_log",
  title: "An invoice log",
  description:
    "Rows in the Invoices tab: vendor, invoice number, date, amount and status (open, paid or disputed), for Ridgeline's vendors.",
  params: z.object({
    count: z.number().int().min(1).max(200).default(12),
    seed: z.number().int().default(1),
    days: z.number().int().min(1).max(180).default(45),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    return Array.from({ length: Number(params.count) }, () => {
      const vendor = pick(ctx.random, ctx.business.vendors);
      const data: RowData = {
        tab: "Invoices",
        values: [
          vendor.name,
          `INV-${between(ctx.random, 1000, 9999)}`,
          dayBefore(ctx.today, between(ctx.random, 0, Number(params.days) - 1)),
          amountOf(between(ctx.random, 40, 9000), between(ctx.random, 0, 99)),
          pick(ctx.random, ["open", "open", "paid", "disputed"]),
        ],
      };
      return { kind: "row", data: data as JsonObject };
    });
  },
};

const priceList: SeedScenario = {
  name: "gsheets.price_list",
  title: "A price list",
  description:
    "Rows in the Prices tab: item, SKU, vendor and the unit price, a few percent off Ridgeline's catalog price.",
  params: z.object({
    count: z.number().int().min(1).max(200).default(10),
    seed: z.number().int().default(1),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    return Array.from({ length: Number(params.count) }, () => {
      const item = pick(ctx.random, ctx.business.items);
      const vendor = pick(ctx.random, ctx.business.vendors);
      const price = dec(item.price)
        .times(dec(String(100 + between(ctx.random, -5, 5))).div(100))
        .toFixed(2);
      const data: RowData = {
        tab: "Prices",
        values: [item.name, item.sku ?? null, vendor.name, Number(price)],
      };
      return { kind: "row", data: data as JsonObject };
    });
  },
};

// ── Lane B: the simulated sheet ──────────────────────────────────────────────────────────────────

const connectionOfToken = (token: string) => token.split(".")[3] ?? "unknown";

function loaded(state: JsonObject) {
  const sheets = fakeGoogleSheets({ simulated: true });
  sheets.restore(state as unknown as FakeSheetsState);
  const sheet = sheets.spreadsheets.get(SIMULATED_SHEET_ID);
  if (!sheet) throw new Error("the simulated Sheets has no spreadsheet");
  return { sheets, sheet };
}

const tabOf = (sheet: ReturnType<typeof loaded>["sheet"], title: string) => {
  const tab = sheet.tabs.find((t) => t.title === title);
  if (!tab) throw new Error(`the simulated sheet has no tab ${title}`);
  return tab;
};

/** The row after the last one with any data (0-based). */
function firstEmptyRow(rows: Cell[][]): number {
  let last = -1;
  rows.forEach((r, i) => {
    if (r?.some((c) => c !== null && c !== undefined && c !== "")) last = i;
  });
  return last + 1;
}

const simulator: Simulator = {
  credentials: (token) =>
    GsheetsCredentials.parse({
      accessToken: token,
      refreshToken: token,
      expiresAt: "2099-01-01T00:00:00.000Z", // a simulated session never needs a refresh
      tokenType: "Bearer",
      scope: DRIVE_FILE_SCOPE,
      address: simulatedAddressFor(connectionOfToken(token)),
    }) as unknown as JsonObject,
  account: (connectionId) => {
    const address = simulatedAddressFor(connectionId);
    return {
      externalAccountId: address,
      // What a sign-in and a Picker pick leave on the connection (gsheets/index.ts).
      config: {
        address,
        scopes: ["drive.file"],
        sheets: [
          {
            id: SIMULATED_SHEET_ID,
            name: SHEET_NAME,
            url: `https://docs.google.com/spreadsheets/d/${SIMULATED_SHEET_ID}/edit`,
            account: address,
            addedAt: "2026-12-04T00:00:00.000Z",
          },
        ],
      },
    };
  },
  initial: () => {
    const sheets = fakeGoogleSheets({ simulated: true });
    sheets.seed(SHEET_NAME, { Invoices: [], Prices: [] }, { id: SIMULATED_SHEET_ID });
    return sheets.snapshot() as unknown as JsonObject;
  },

  async handle(state: JsonObject, req: SimulatedRequest): Promise<SimulatedAnswer> {
    const { sheets } = loaded(state);
    const before = JSON.stringify(sheets.snapshot());
    const res = await sheets.fetch(req.url, {
      method: req.method,
      headers: req.headers,
      ...(req.body !== undefined ? { body: req.body } : {}),
    });
    const text = await res.text();
    const after = sheets.snapshot();
    return {
      status: res.status,
      body: text ? (JSON.parse(text) as unknown) : undefined,
      ...(JSON.stringify(after) !== before ? { state: after as unknown as JsonObject } : {}),
    };
  },

  seed(state, records: readonly SeedRecord[]) {
    const { sheets, sheet } = loaded(state);
    const made: SeedMade[] = [];
    for (const r of records) {
      const data = r.data as unknown as RowData;
      const tab = tabOf(sheet, data.tab);
      const at = firstEmptyRow(tab.rows);
      while (tab.rows.length < at) tab.rows.push([]);
      tab.rows[at] = [...data.values] as Cell[];
      tab.rowCount = Math.max(tab.rowCount, at + 1);
      made.push({ kind: "row", id: `${data.tab}:${r.reference}` });
    }
    return { state: sheets.snapshot() as unknown as JsonObject, made };
  },

  remove(state, made) {
    const { sheets, sheet } = loaded(state);
    const outcomes: SeedOutcome[] = made.map((m) => {
      const title = m.id.split(":")[0] ?? "";
      const tab = sheet.tabs.find((t) => t.title === title);
      // Read first: the row is found by its reference, wherever later rows moved it, and is ours
      // only if that is what it says.
      const at =
        tab && m.reference
          ? tab.rows.findIndex((r) => r[0] === m.reference) // the reference column (A) only
          : -1;
      if (!tab || at < 0) return "left";
      tab.rows.splice(at, 1);
      return "removed";
    });
    return { state: sheets.snapshot() as unknown as JsonObject, outcomes };
  },
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

export const gsheetsSeedDriver: SeedDriver = {
  connector: GSHEETS_CONNECTOR_ID,
  scenarios: [invoiceLog, priceList],
  kinds: { row: GsheetsRowData as unknown as z.ZodType<JsonObject> },
  mark,
  simulator,
};
