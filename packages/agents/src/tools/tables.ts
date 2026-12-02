// Read table and Write table (owner, 2026-11-20; docs/plan.md §1.164): two built-in deterministic
// skills beside Reshape data. Read table reads a client's .csv, .xlsx or .json document into rows
// typed by the expected columns its `columns` parameter names (the agent's, or the step's own);
// Write table writes rows to a new .csv or .xlsx document, by the columns its parameters name. No
// model reads or writes either file: the reading and writing are code (connectors'
// `readTableFile` and `writeTableFile`, core's rules), the same every time.
//
// DECISION: unlike Reshape, neither handler is `pure`. Read table's input is a document id and the
// file's bytes come through the documents port (as `docs.*` tools reach theirs, `port(ctx)`):
// putting up to 5 MB of a file into the tool's input would log it with every call. So Read table
// doesn't run on the test bench (a case would need a client's document); everything after the
// bytes are read is pure code, tested on its own. Write table makes a document: an internal write
// (`sideEffect: internal`, logged, no approval). Sending the file anywhere is a write step of its
// own, with approval on (invariant 8).

import { readTableFile, TableFileError, writeTableFile } from "@countersign/connectors";
import {
  aliasGroups,
  isoToday,
  lazy,
  lazyObject,
  matchTable,
  processes,
  type SkillDefinition,
  TableColumns,
  type TableMatchKeys,
  tableFiles,
} from "@countersign/core";
import { z } from "zod";
import { defineInternalTool, type InternalTool, type ToolInvocation } from "./types";

export const READ_TABLE_SKILL = processes.READ_TABLE_SKILL;
export const READ_TABLE_TOOL = processes.READ_TABLE_TOOL;
export const WRITE_TABLE_SKILL = processes.WRITE_TABLE_SKILL;
export const WRITE_TABLE_TOOL = processes.WRITE_TABLE_TOOL;

/** At most this many problems are kept in a step's output; the rest are counted. */
const PROBLEMS_SHOWN = 200;

function port(ctx: ToolInvocation) {
  if (!ctx.documents) throw new Error("the documents capability is not available here");
  return ctx.documents;
}

const Problem = z.object({
  row: z.number().int().nullable(),
  field: z.string().nullable(),
  message: z.string(),
});

const ReadTableOutput = z.object({
  columns: z.array(
    z.object({
      field: z.string(),
      header: z.string().nullable(),
      column: z.string().nullable(),
      type: z.enum(["text", "number", "money", "date", "boolean"]).nullable(),
      required: z.boolean(),
    }),
  ),
  rows: z.array(z.record(z.string(), z.unknown())),
  rowCount: z.number().int(),
  sheet: z.string().nullable(),
  problems: z.array(Problem),
  sources: z.array(z.string()),
});
export type ReadTableOutput = z.infer<typeof ReadTableOutput>;

/**
 * A table file read as a Read table step reads it, from its bytes and the step's parameter
 * values: what the tool runs and what tests and the sample check call. Throws with the reason the
 * step fails (too large, not a table, a required column missing, too many rows).
 */
export function readTable(
  file: { documentId: string; filename: string; mimeType: string; bytes: Uint8Array },
  parameters: Readonly<Record<string, unknown>>,
): ReadTableOutput {
  const options = tableFiles.readTableOptions(parameters);
  if (!options.ok) throw new Error(`Read table's parameters: ${options.error}`);
  let read: tableFiles.TableRead;
  try {
    read = readTableFile(file, options.options).read;
  } catch (error) {
    if (error instanceof TableFileError) throw new Error(error.message);
    throw error;
  }
  if (read.failure) throw new Error(`${file.filename}: ${read.failure}`);
  const problems = read.problems.slice(0, PROBLEMS_SHOWN);
  if (read.problems.length > PROBLEMS_SHOWN) {
    problems.push({
      row: null,
      field: null,
      message: `and ${read.problems.length - PROBLEMS_SHOWN} more problems`,
    });
  }
  return {
    columns: read.columns,
    rows: read.rows,
    rowCount: read.rows.length,
    sheet: read.sheet,
    problems,
    sources: [file.documentId],
  };
}

export const readTableTool: InternalTool = defineInternalTool({
  id: READ_TABLE_TOOL,
  description:
    "Reads one of the client's .csv, .xlsx or .json documents into rows, each a set of typed fields named by the step's expected columns (text, numbers, amounts as decimals, dates as YYYY-MM-DD, yes or no). Headers are matched by the names each column accepts; a file missing a required column fails. Reads the file in code; no model.",
  sideEffect: "none",
  entity: "document",
  area: "shared",
  summary: "Read {{rowCount}} rows",
  input: z.object({ documentId: z.uuid().describe("The .csv, .xlsx or .json document to read") }),
  output: ReadTableOutput,
  async run(input, ctx) {
    const docs = port(ctx);
    if (!docs.table) throw new Error("reading a table file is not available here");
    const file = await docs.table(ctx.tenantId, input.documentId);
    return readTable(file, ctx.settings ?? {});
  },
});

const WriteTableOutput = z.object({
  documentId: z.string(),
  filename: z.string(),
  mimeType: z.string(),
  rowCount: z.number().int(),
  created: z.boolean(),
  sources: z.array(z.string()),
});
export type WriteTableOutput = z.infer<typeof WriteTableOutput>;

/** A file name without what a file system or a mail client refuses, and its extension. */
function fileName(base: string, extension: string): string {
  const clean = base
    .replace(/\.(csv|xlsx|json)$/i, "")
    .replace(/[^\p{L}\p{N} ._()-]+/gu, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return `${clean || "table"}.${extension}`;
}

/**
 * Rows in the order Write table's `sort` names: fields by name, comma between, each ascending
 * unless followed by "desc" ("clientId, serviceDate desc"). Numbers compare as numbers, everything
 * else as text; a missing value sorts last. Stable: rows equal on every field keep their order.
 */
// DECISION (owner, 2026-12-02: the billing CSV "sorted by client ID"): sorting lives in Write table,
// where a file's order matters; Reshape still neither sorts nor filters (owner, 2026-11-11).
export function sortRows(
  rows: readonly Record<string, unknown>[],
  sort: string,
): Record<string, unknown>[] {
  const keys = sort
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean)
    .map((k) => {
      // A trailing word "asc" or "desc" sets the direction (split on spaces, no backtracking).
      const words = k.slice(0, 200).split(/\s+/);
      const last = words[words.length - 1]?.toLowerCase();
      const dir = words.length > 1 && (last === "asc" || last === "desc") ? last : null;
      return { field: (dir ? words.slice(0, -1) : words).join(" "), desc: dir === "desc" };
    });
  if (keys.length === 0) return [...rows];
  const num = (v: unknown) =>
    typeof v === "number"
      ? v
      : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())
        ? Number(v)
        : null;
  const cmp = (a: unknown, b: unknown) => {
    const empty = (v: unknown) => v === null || v === undefined || v === "";
    if (empty(a) || empty(b)) return empty(a) === empty(b) ? 0 : empty(a) ? 1 : -1;
    const na = num(a);
    const nb = num(b);
    if (na !== null && nb !== null) return na - nb;
    return String(a).localeCompare(String(b), "en", { numeric: true });
  };
  return rows
    .map((row, i) => ({ row, i }))
    .sort((x, y) => {
      for (const k of keys) {
        const c = cmp(x.row[k.field], y.row[k.field]);
        if (c !== 0) return k.desc && !(x.row[k.field] == null || y.row[k.field] == null) ? -c : c;
      }
      return x.i - y.i;
    })
    .map((x) => x.row);
}

/**
 * Rows written as a .csv or .xlsx file by Write table's parameter values: the bytes and their
 * name, before anything is stored. Throws with the reason the step fails.
 */
export function writeTable(
  rows: readonly Record<string, unknown>[],
  parameters: Readonly<Record<string, unknown>>,
  options: { filename?: string | undefined; today: string },
) {
  const columns = TableColumns.safeParse(parameters.columns ?? []);
  if (!columns.success) throw new Error("Write table's columns aren't a list of columns");
  const format =
    typeof parameters.format === "string" ? parameters.format.trim().toLowerCase() : "csv";
  if (format !== "csv" && format !== "xlsx" && format !== "json") {
    throw new Error(`Write table's file type is csv, xlsx or json, not ${format}`);
  }
  // §1.256: a .json file keeps the rows as they are, nested fields and all (a checked invoice's
  // work orders, handed to another agent); columns don't apply.
  if (format === "json") {
    const named =
      options.filename?.trim() ||
      (typeof parameters.filename === "string" ? parameters.filename.trim() : "") ||
      `table-${options.today}`;
    const sorted = sortRows(rows, typeof parameters.sort === "string" ? parameters.sort : "");
    return {
      bytes: new TextEncoder().encode(JSON.stringify(sorted, null, 1)),
      mimeType: "application/json",
      extension: "json" as const,
      rowCount: sorted.length,
      filename: fileName(named, "json"),
    };
  }
  const sheet = typeof parameters.sheet === "string" ? parameters.sheet : null;
  const sorted = sortRows(rows, typeof parameters.sort === "string" ? parameters.sort : "");
  let written: ReturnType<typeof writeTableFile>;
  try {
    written = writeTableFile(sorted, columns.data, format, { sheet });
  } catch (error) {
    if (error instanceof TableFileError) throw new Error(error.message);
    throw error;
  }
  const named =
    options.filename?.trim() ||
    (typeof parameters.filename === "string" ? parameters.filename.trim() : "") ||
    `table-${options.today}`;
  return { ...written, filename: fileName(named, written.extension) };
}

export const writeTableTool: InternalTool = defineInternalTool({
  id: WRITE_TABLE_TOOL,
  description:
    "Writes rows to a new .csv or .xlsx document in the client's documents, by the step's columns (their order, headers and types). The new document names the documents it was made from. Makes the file only; sending it anywhere is a step of its own. No model.",
  sideEffect: "internal",
  verb: "create",
  entity: "document",
  area: "shared",
  summary: "Wrote {{rowCount}} rows to {{filename}}",
  input: z.object({
    rows: z
      .array(z.record(z.string(), z.unknown()))
      .max(processes.TABLE_MAX_ROWS)
      .describe("The rows: each an object of fields"),
    sources: z
      .array(z.uuid())
      .max(50)
      .default([])
      .describe("The documents the rows came from (Read table's sources)"),
    filename: z.string().max(120).optional().describe("The file's name, without its extension"),
    // §1.256: a write step (an action, so no skill parameters) names its file type and order here.
    format: z
      .enum(["csv", "xlsx", "json"])
      .optional()
      .describe("csv, xlsx or json; else the agent's setting, else csv"),
    sort: z
      .string()
      .max(500)
      .optional()
      .describe('Fields to sort by, comma between, each "desc" for largest first'),
    columns: TableColumns.optional().describe(
      "The file's columns in order (field, headers, type); else the agent's setting, else every field",
    ),
  }),
  output: WriteTableOutput,
  async run(input, ctx) {
    const docs = port(ctx);
    if (!docs.storeTable) throw new Error("storing a file is not available here");
    const parameters = {
      ...(ctx.settings ?? {}),
      ...(input.format ? { format: input.format } : {}),
      ...(input.sort !== undefined ? { sort: input.sort } : {}),
      ...(input.columns ? { columns: input.columns } : {}),
    };
    const file = writeTable(input.rows, parameters, {
      filename: input.filename,
      today: isoToday(ctx.now?.() ?? new Date()),
    });
    const stored = await docs.storeTable(ctx.tenantId, {
      bytes: file.bytes,
      filename: file.filename,
      mimeType: file.mimeType,
      sources: input.sources,
      agentVersionId: ctx.agentVersionId,
      runId: ctx.runId,
      testRun: ctx.mode === "test",
    });
    return {
      documentId: stored.documentId,
      filename: file.filename,
      mimeType: file.mimeType,
      rowCount: file.rowCount,
      created: stored.created,
      sources: [stored.documentId, ...input.sources],
    };
  },
});

// §1.256: Match to a table. Each item found in a table the client keeps (an asset list from a
// Google Sheet or a file), by serial, else the site's address and the model, then an asset tag.
export const MATCH_TABLE_SKILL = "data.match-table";
export const MATCH_TABLE_TOOL = "data.table.match";

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const columnsOf = (v: unknown) =>
  text(v)
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);

/** The match keys from the step's parameters. */
export function matchKeys(p: Readonly<Record<string, unknown>>): TableMatchKeys {
  const pair = (item: unknown, table: unknown) =>
    text(item) && text(table) ? { item: text(item), table: text(table) } : null;
  const address = columnsOf(p.table_address);
  return {
    serial: pair(p.serial_field, p.table_serial),
    address:
      text(p.address_field) && address.length
        ? { item: text(p.address_field), table: address }
        : null,
    model: pair(p.model_field, p.table_model),
    tag: pair(p.tag_field, p.table_tag),
    aliases: aliasGroups(text(p.model_aliases)),
  };
}

const MatchRowOut = z.record(z.string(), z.unknown());
export const matchTableTool: InternalTool = defineInternalTool({
  id: MATCH_TABLE_TOOL,
  description:
    "Finds each item (a work order, an expense) in a table the client keeps, such as an asset list read from a Google Sheet: by serial number when both have one, else by the site's address (standardized: Avenue is Ave, North is N, the unit dropped, the ZIP's five digits) and the model (spacing and dashes aside, and the model aliases set), then by asset tag when a site has two of the model. An item that finds no row, or two it can't tell apart, is listed with why and the closest rows, for a person. In code; no model.",
  sideEffect: "none",
  entity: "row",
  area: "shared",
  summary: "Matched {{counts.matched}} of {{counts.items}}",
  input: z.object({
    items: z
      .array(MatchRowOut)
      .max(processes.TABLE_MAX_ROWS)
      .describe("What to find: each an object"),
    table: z
      .array(z.unknown())
      .max(processes.TABLE_MAX_ROWS + 1)
      .describe("The table: rows of fields, or a sheet's cells with its header row first"),
    // §1.256: a sheet read in parts (Google Sheets reads 1,000 rows a call): the rows after the
    // first part's, without a header row of their own.
    more: z
      .array(z.unknown())
      .max(processes.TABLE_MAX_ROWS)
      .default([])
      .describe("More rows of the same table, read after it, without a header row"),
  }),
  output: z.object({
    matched: z.array(
      z.object({ item: MatchRowOut, row: MatchRowOut, rowNo: z.number().int(), by: z.string() }),
    ),
    unmatched: z.array(
      z.object({
        item: MatchRowOut,
        reason: z.string(),
        candidates: z.array(z.object({ rowNo: z.number().int(), row: MatchRowOut })),
      }),
    ),
    counts: z.object({
      items: z.number().int(),
      matched: z.number().int(),
      unmatched: z.number().int(),
    }),
  }),
  pure: true,
  async run(input, ctx) {
    const keys = matchKeys(ctx.settings ?? {});
    if (!keys.serial && !keys.address) {
      throw new Error("Match to a table needs a serial or an address to match by: set its fields");
    }
    const more = input.more ?? [];
    if (input.table.length + more.length > processes.TABLE_MAX_ROWS + 1) {
      throw new Error(`Match to a table reads at most ${processes.TABLE_MAX_ROWS} rows`);
    }
    const r = matchTable(input.items, [...input.table, ...more], keys);
    return {
      ...r,
      counts: {
        items: input.items.length,
        matched: r.matched.length,
        unmatched: r.unmatched.length,
      },
    };
  },
});

export const TABLE_TOOLS: readonly InternalTool[] = [readTableTool, writeTableTool, matchTableTool];

// Worker startup (2026-11-11): the JSON Schemas are made on first read, as the docs skills' are.
const json = (tool: InternalTool, key: "input" | "output") =>
  lazy(() => tool.spec[key] as Record<string, unknown>);

export const READ_TABLE_SKILL_DEF: SkillDefinition = lazyObject({
  schemaVersion: 1,
  id: READ_TABLE_SKILL,
  name: "Read table",
  description:
    "Reads a spreadsheet, CSV or JSON file the client sent into rows of the fields you expect: each column found by the headers it may have (Vendor, Payee, Supplier), typed as text, a number, an amount, a date or yes or no. A file without a required column stops the step and names it. Skips blank and total rows. The same every time; no model.",
  category: "data",
  mode: "tool",
  handler: READ_TABLE_TOOL,
  tools: [READ_TABLE_TOOL],
  input: json(readTableTool, "input"),
  // The step's columns type its rows (`processes.readTableOutputSchema`); the skill's is open.
  output: json(readTableTool, "output"),
  parameters: [...processes.READ_TABLE_PARAMETERS],
  settings: [],
  summary: "Read {{rowCount}} rows",
  requiresConnectors: [],
  requiresPacks: [],
  producesAlerts: false,
});

export const WRITE_TABLE_SKILL_DEF: SkillDefinition = lazyObject({
  schemaVersion: 1,
  id: WRITE_TABLE_SKILL,
  name: "Write table",
  description:
    "Writes rows to a new .csv or .xlsx file in the client's documents, with the columns, headers and types you set, naming the files it was made from. It makes the file; sending it is a step of its own. The same every time; no model.",
  category: "data",
  mode: "tool",
  handler: WRITE_TABLE_TOOL,
  tools: [WRITE_TABLE_TOOL],
  input: json(writeTableTool, "input"),
  output: json(writeTableTool, "output"),
  parameters: [...processes.WRITE_TABLE_PARAMETERS],
  settings: [],
  summary: "Wrote {{rowCount}} rows to {{filename}}",
  requiresConnectors: [],
  requiresPacks: [],
  producesAlerts: false,
});

const field = (name: string, label: string, description: string, def = "") => ({
  name,
  label,
  type: "text" as const,
  description,
  default: def,
});

export const MATCH_TABLE_SKILL_DEF: SkillDefinition = lazyObject({
  schemaVersion: 1,
  id: MATCH_TABLE_SKILL,
  name: "Match to a table",
  description:
    "Finds each item (a work order, an expense) in a table you keep, such as an asset list in a Google Sheet: by serial number, else by the site's address and the model, then by asset tag; the address standardized the way the Postal Service writes it. What it can't place, or finds twice, is listed with why and the closest rows for a person. The same every time; no model.",
  category: "data",
  mode: "tool",
  handler: MATCH_TABLE_TOOL,
  tools: [MATCH_TABLE_TOOL],
  input: json(matchTableTool, "input"),
  output: json(matchTableTool, "output"),
  parameters: [
    field("serial_field", "Item's serial", "Where an item keeps its serial number, e.g. serial."),
    field(
      "table_serial",
      "Table's serial column",
      "The table's serial number column, e.g. Serial Number.",
    ),
    field(
      "address_field",
      "Item's address",
      "Where an item keeps its address (street, city, state and zip, or one line), e.g. site.",
    ),
    field(
      "table_address",
      "Table's address columns",
      "One column with the whole address, or four: street, city, state, ZIP, with commas between.",
    ),
    field("model_field", "Item's model", "Where an item keeps its model, e.g. model."),
    field("table_model", "Table's model column", "The table's model column, e.g. Model."),
    field("tag_field", "Item's asset tag", "Where an item keeps its asset tag, when it has one."),
    field(
      "table_tag",
      "Table's asset tag column",
      "The table's asset tag column, for two of a model at one site.",
    ),
    field(
      "model_aliases",
      "Model aliases",
      "Names of the same model, = between, ; between groups: SS84 = SelfServ 84; DN250V = DN Series 250V.",
    ),
  ],
  settings: [],
  summary: "Matched {{counts.matched}} of {{counts.items}}",
  requiresConnectors: [],
  requiresPacks: [],
  producesAlerts: false,
});

export const TABLE_SKILLS: readonly SkillDefinition[] = [
  READ_TABLE_SKILL_DEF,
  WRITE_TABLE_SKILL_DEF,
  MATCH_TABLE_SKILL_DEF,
];
