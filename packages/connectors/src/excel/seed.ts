// Test data for Excel (docs/test-data-plan.md S6): rows in a workbook the client has picked, as
// Graph's workbook API reads them, for the connector's `excel.range.read`.
//
// Lane B is the connector's own fake Excel (./fake.ts) in its `simulated` mode: a new simulated
// connection has one picked workbook, "Ridgeline job costs.xlsx", with a header row, and a seeded
// row is added after the last row with data. There is no Lane A (`vendor` is left out): Microsoft
// offers no sandbox tenant a connection can be proven to be on, and a client's workbook is never
// ours to write into. A workbook is the client's pick, so a scenario adds rows, not workbooks.

import { dec, type JsonObject } from "@countersign/core";
import { z } from "zod";
import {
  answerFromFake,
  simulatedMicrosoftAddress,
  simulatedMicrosoftCredentials,
} from "../microsoft/seed";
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
import { type FakeCell, fakeExcel } from "./fake";
import { EXCEL_CONNECTOR_ID, EXCEL_FILES_SCOPE, EXCEL_GRAPH_SCOPE } from "./index";

/** The one workbook a simulated connection has picked, and its worksheet. */
export const SIMULATED_WORKBOOK_ID = "SIM0000000000000!101";
const WORKBOOK_NAME = "Ridgeline job costs.xlsx";
const SHEET = "Costs";
const HEADER = ["Date", "Vendor", "Description", "Amount", "Ref"];

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

const Cell = z.union([z.string().max(200), z.number().finite(), z.null()]);

/**
 * A row to add to the Costs worksheet: Date, Vendor, Description and Amount (columns A to D). The
 * Ref column (E) is the reference, put there by `mark`.
 */
export const ExcelRowData = z.strictObject({
  sheet: z.literal(SHEET).optional(),
  values: z.array(Cell).min(1).max(4),
});
type RowData = z.infer<typeof ExcelRowData>;

// DECISION: the reference goes in the Ref column (E), the cell after the row's four values, so a
// person filtering or searching the sheet finds seeded rows and the data columns stay as they are.
function mark(draft: SeedDraft, reference: string): JsonObject {
  const data = ExcelRowData.parse(draft.data);
  const values: (string | number | null)[] = [...data.values];
  while (values.length < 4) values.push(null);
  return { sheet: data.sheet ?? SHEET, values: [...values, reference] };
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const dayBefore = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** Whole dollars and cents as a spreadsheet number, with no float arithmetic on the money. */
const amount = (dollars: number, cents: number): number =>
  Number(dec(`${dollars}.${String(cents).padStart(2, "0")}`).toFixed(2));

const WORK = [
  "Framing lumber",
  "Concrete pour",
  "Roofing materials",
  "Electrical rough-in",
  "Plumbing fixtures",
  "Drywall and finishing",
  "Equipment rental",
  "Site cleanup",
];

const row = (values: (string | number | null)[]): SeedDraft => ({
  kind: "row",
  data: { sheet: SHEET, values } as JsonObject,
});

const jobCosts: SeedScenario = {
  name: "excel.job_costs",
  title: "Job cost rows",
  description:
    "Costs from Ridgeline's vendors added to the Costs worksheet, dated over the last days.",
  params: z.object({
    count: z.number().int().min(1).max(200).default(12),
    seed: z.number().int().default(1),
    days: z.number().int().min(1).max(90).default(30),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    return Array.from({ length: Number(params.count) }, () =>
      row([
        dayBefore(ctx.today, between(ctx.random, 0, Number(params.days) - 1)),
        pick(ctx.random, ctx.business.vendors).name,
        pick(ctx.random, WORK),
        amount(between(ctx.random, 40, 9000), between(ctx.random, 0, 99)),
      ]),
    );
  },
};

const repeatedLines: SeedScenario = {
  name: "excel.repeated_lines",
  title: "Costs entered twice",
  description:
    "Job costs where some lines are entered a second time on a later day, as a person pasting twice would.",
  params: z.object({
    count: z.number().int().min(2).max(100).default(8),
    seed: z.number().int().default(1),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const count = Number(params.count);
    const drafts: SeedDraft[] = [];
    const firsts = Math.ceil(count / 2);
    for (let i = 0; i < firsts; i++) {
      drafts.push(
        row([
          dayBefore(ctx.today, between(ctx.random, 4, 20)),
          pick(ctx.random, ctx.business.vendors).name,
          pick(ctx.random, WORK),
          amount(between(ctx.random, 40, 9000), between(ctx.random, 0, 99)),
        ]),
      );
    }
    for (let i = 0; drafts.length < count; i++) {
      const first = drafts[i]?.data as unknown as RowData;
      const [, vendor, work, cost] = first.values;
      drafts.push(
        row([dayBefore(ctx.today, between(ctx.random, 0, 3)), vendor ?? "", work ?? "", cost ?? 0]),
      );
    }
    return drafts;
  },
};

// ── Lane B: the simulated Excel ──────────────────────────────────────────────────────────────────

function loaded(state: JsonObject) {
  const excel = fakeExcel(undefined, { simulated: true });
  excel.restore(state as unknown as Parameters<typeof excel.restore>[0]);
  return excel;
}

const simulator: Simulator = {
  credentials: (token) => simulatedMicrosoftCredentials(token, EXCEL_FILES_SCOPE),
  account: (connectionId) => {
    const address = simulatedMicrosoftAddress(connectionId);
    return {
      externalAccountId: address,
      // What a sign-in and a picking leave on the connection (excel/index.ts `handleCallback`).
      config: {
        address,
        tid: null,
        scopes: [EXCEL_GRAPH_SCOPE],
        workbooks: [
          {
            id: SIMULATED_WORKBOOK_ID,
            name: WORKBOOK_NAME,
            url: `https://onedrive.live.com/edit.aspx?resid=${encodeURIComponent(SIMULATED_WORKBOOK_ID)}`,
            account: address,
            tid: null,
            addedAt: "2026-12-01T00:00:00.000Z",
          },
        ],
      },
    };
  },
  // A new simulated Excel: the picked workbook with its header row and nothing under it.
  initial() {
    const excel = fakeExcel(undefined, { simulated: true });
    excel.seed(WORKBOOK_NAME, { [SHEET]: [HEADER] }, { id: SIMULATED_WORKBOOK_ID });
    return excel.snapshot() as unknown as JsonObject;
  },

  async handle(state: JsonObject, req: SimulatedRequest): Promise<SimulatedAnswer> {
    const excel = loaded(state);
    return answerFromFake(excel, () => excel.snapshot(), req);
  },

  seed(state, records: readonly SeedRecord[]) {
    const excel = loaded(state);
    const ws = excel.items.get(SIMULATED_WORKBOOK_ID)?.worksheets.find((w) => w.name === SHEET);
    if (!ws) throw new Error("the simulated workbook has no Costs worksheet");
    const made: SeedMade[] = records.map((r) => {
      const data = r.data as unknown as { values: FakeCell[] };
      // After the last row with data, as the connector's append finds it.
      let end = ws.rows.length;
      while (end > 0 && !ws.rows[end - 1]?.some((c) => c !== null && c !== undefined && c !== "")) {
        end--;
      }
      ws.rows.length = end;
      ws.rows.push([...data.values]);
      return { kind: "row", id: `${SHEET}:${r.reference}` };
    });
    return { state: excel.snapshot() as unknown as JsonObject, made };
  },

  remove(state, made) {
    const excel = loaded(state);
    const ws = excel.items.get(SIMULATED_WORKBOOK_ID)?.worksheets.find((w) => w.name === SHEET);
    // Only a row that is there and still carries its set's reference is taken out; the rows under
    // it move up, as they do when a person deletes a row.
    const outcomes: SeedOutcome[] = made.map((m) => {
      if (!ws || !m.reference) return "left";
      // Only the Ref column (E) says whose row it is; a note quoting a reference elsewhere doesn't.
      const at = ws.rows.findIndex((r) => r[4] === m.reference);
      if (at < 1) return "left";
      ws.rows.splice(at, 1);
      return "removed";
    });
    return { state: excel.snapshot() as unknown as JsonObject, outcomes };
  },
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

export const excelSeedDriver: SeedDriver = {
  connector: EXCEL_CONNECTOR_ID,
  scenarios: [jobCosts, repeatedLines],
  kinds: { row: ExcelRowData as unknown as z.ZodType<JsonObject> },
  mark,
  simulator,
};
