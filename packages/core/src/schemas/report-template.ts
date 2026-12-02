// Report templates (docs/report-templates-plan.md RT1, owner 2026-12-01): a report the operator
// designs once, kept on the agent's version, that a run fills. This file holds the version's part
// (the file's address and the places it has to fill) and the reader of an HTML template's places.
// Reading an .xlsx template's places is the connectors' (`readXlsxSlots`), beside our xlsx reader.
// Data only: nothing a model writes.

import { z } from "zod";
import { Slug } from "./common";

/** What a template is: an Excel workbook or an HTML page. Google Sheets come with RT6. */
export const REPORT_TEMPLATE_KINDS = ["xlsx", "html"] as const;
export const ReportTemplateKind = z.enum(REPORT_TEMPLATE_KINDS);
export type ReportTemplateKind = z.infer<typeof ReportTemplateKind>;

/** The largest template file we keep: the same 5 MB as a table file (`docs/plan.md` §1.164). */
export const REPORT_TEMPLATE_MAX_BYTES = 5 * 1024 * 1024;

export const REPORT_TEMPLATE_TYPES: Record<ReportTemplateKind, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  html: "text/html",
};

/** A template's kind by its file name, or null for any other file. */
export function reportTemplateKindOf(filename: string): ReportTemplateKind | null {
  const ext = filename.slice(filename.lastIndexOf(".") + 1).toLowerCase();
  if (ext === "xlsx") return "xlsx";
  if (ext === "html" || ext === "htm") return "html";
  return null;
}

const SlotName = z.string().min(1).max(255);

/**
 * A place in the template a run fills: one value (a named cell, `{{total}}`) or a table of rows
 * (an Excel Table, a `{{#lines}}…{{/lines}}` list) with its columns in order.
 */
export const ReportSlot = z.object({
  name: SlotName,
  kind: z.enum(["value", "table"]),
  /** A table's columns, in order. */
  columns: z.array(SlotName).max(200).optional(),
  /** Where it is, for a person: "Summary!B2", "Data, A1:F2". */
  where: z.string().max(300).optional(),
});
export type ReportSlot = z.infer<typeof ReportSlot>;

/**
 * The template's file. Written once and never changed, at its sha256: under `platform/` for a
 * template agent's upload (every client agent forked from it reads the same file), under the
 * client's own prefix for a client agent's.
 */
// DECISION: the scope is stored rather than read from the agent, because a client agent forked
// from a template refers to the template's file. A client file is always read from the agent's
// own client, so a version can never point at another client's bytes (invariant 1).
export const ReportAsset = z.object({
  scope: z.enum(["platform", "client"]),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  filename: z.string().min(1).max(255),
  size: z.number().int().nonnegative().max(REPORT_TEMPLATE_MAX_BYTES),
});
export type ReportAsset = z.infer<typeof ReportAsset>;

export const ReportTemplate = z.object({
  id: Slug.max(60),
  name: z.string().trim().min(1).max(120),
  kind: ReportTemplateKind,
  asset: ReportAsset,
  slots: z.array(ReportSlot).min(1).max(500),
});
export type ReportTemplate = z.infer<typeof ReportTemplate>;

export const ReportTemplates = z
  .array(ReportTemplate)
  .max(20)
  .superRefine((list, ctx) => {
    const seen = new Set<string>();
    for (const [i, t] of list.entries()) {
      if (seen.has(t.id)) {
        ctx.addIssue({
          code: "custom",
          path: [i, "id"],
          message: `two report templates are ${t.id}`,
        });
      }
      seen.add(t.id);
    }
  });

// ── HTML templates' places ──────────────────────────────────────────────────────────────────────

/** A place's name: a letter or `_`, then letters, digits and `_`. */
const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/;
// One plain match, trimmed in code: spaces in the pattern itself backtrack badly (CodeQL).
const TAG = /\{\{([^{}]*)\}\}/g;

export interface HtmlSlotsRead {
  slots: ReportSlot[];
  /** What can't be filled as written, in plain words; the template is refused when any. */
  problems: string[];
}

/**
 * The places in an HTML template: `{{name}}` is a value; `{{#name}}…{{/name}}` is a list, repeated
 * once per row, and the `{{field}}`s inside it are its columns. Lists don't nest.
 */
// DECISION: the smallest syntax that fills a report (values and one level of lists). Formats for
// money and dates come with the filling (RT4); anything else in `{{…}}` is refused now, so a
// template saved today never means something different later.
export function readHtmlSlots(html: string): HtmlSlotsRead {
  const values = new Map<string, ReportSlot>();
  const tables = new Map<string, ReportSlot & { columns: string[] }>();
  const problems: string[] = [];
  let open: (ReportSlot & { columns: string[] }) | null = null;
  for (const m of html.matchAll(TAG)) {
    const whole = m[0];
    const inner = (m[1] ?? "").trim();
    const sign = inner.startsWith("#") || inner.startsWith("/") ? inner[0] : "";
    const name = (sign ? inner.slice(1) : inner).trim();
    if (!NAME.test(name)) {
      problems.push(`${whole} isn't a place we can fill: use a name like {{total}}`);
      continue;
    }
    if (sign === "#") {
      if (open) {
        problems.push(`{{#${name}}} is inside {{#${open.name}}}: lists can't be inside lists`);
        continue;
      }
      if (tables.has(name)) {
        problems.push(`{{#${name}}} is used twice`);
        continue;
      }
      open = { name, kind: "table", columns: [] };
      tables.set(name, open);
    } else if (sign === "/") {
      if (open?.name !== name) {
        problems.push(`{{/${name}}} closes a list that isn't open`);
        continue;
      }
      open = null;
    } else if (open) {
      if (!open.columns.includes(name)) open.columns.push(name);
    } else if (!values.has(name)) {
      values.set(name, { name, kind: "value" });
    }
  }
  if (open) problems.push(`{{#${open.name}}} has no {{/${open.name}}}`);
  for (const name of values.keys()) {
    if (tables.has(name)) problems.push(`${name} is both a value and a list`);
  }
  for (const t of tables.values()) {
    if (t.columns.length === 0) problems.push(`the list {{#${t.name}}} has no {{…}} inside it`);
  }
  return { slots: [...values.values(), ...tables.values()], problems };
}
