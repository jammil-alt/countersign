# Report templates: a designed report, filled by a run (proposed, 2026-12-01)

> **Status (2026-12-01): Proposed.** Not agreed, nothing built. The decisions in §4 are the
> owner's. Outside ARCHITECTURE v0.15 §1, like the Marketing and Bookkeeping areas.

Owner, 2026-12-01: a run should be able to end by sending out a report. "We would design the
excel document, upload it … that would then create a step to update and maintain it." And: "an
HTML updater that we can PDF and email out as PDF, and a Google Sheets one."

## 1. What we have

| Piece | What it does | Where |
|---|---|---|
| Read table | Reads a `.csv`, `.xlsx` or `.json` into typed rows: sheet, header row, skipped rows, accepted header names per column. | `data.read-table`, `docs/plan.md` §1.164 |
| Reshape | Renames and remaps fields, builds new ones. Proposed by name and type, then by the Builder's model, previewed on a sample. No filtering or sorting (owner, 2026-11-11). | `data.reshape`, `packages/core/src/process/reshape-propose.ts` |
| Group list | Filters, groups and totals a list. | `data.group-list` |
| Write table | Rows to a new `.csv` or `.xlsx`: one sheet, bold header, no other formatting. | `data.write-table`, `packages/connectors/src/upload/tables.ts` |
| Spreadsheets | Read a range, add rows, update a range, in Google Sheets or Excel online. Approval on. | `packages/core/src/steps/catalog.ts` |
| Email | Gmail, Outlook and Resend attach PDFs, images, `.csv` and `.xlsx`. Bodies are plain text. | `EMAIL_SENDABLE_TYPES`, `packages/core/src/attachments.ts` |
| PDFs we make | The Weekly Table and the work statement, drawn with `pdf-lib`, not from HTML. | `apps/api/src/weekly/pdf.ts` |
| Browser Run | Playwright on Cloudflare in `apps/browser`, used today for website logins. | `apps/browser` |
| Drive | `drive.file` scope only: files we made or the person picked. Upload and list; no copy. | `packages/connectors/src/gdrive` |

So a run can already send a plain table as a spreadsheet. A designed report, an HTML page, a PDF
made from HTML, and a Google Sheet copied from a template are not built.

## 2. The shape

The operator designs the report once, in the tool it will be read in. The run fills it in code.
A model writes only the words.

1. **A report template** is a file on the agent's version: an `.xlsx` workbook, an `.html` page,
   or a Google Sheet picked from the client's Drive. It has **slots**: named cells, a data table,
   or `{{…}}` places in the HTML.
2. **Clean table** (new, deterministic) tidies rows with a recipe: a typed list of operations
   the Builder's model proposes from a sample and the operator approves.
3. **Fill report** (new, deterministic) puts named data from earlier steps into the template's
   slots and saves the result as a document, or writes it to the Google Sheet.
4. **Words** come from an earlier Do step done by a model (a summary, a note on what changed).
   Fill report escapes them like any other value. Numbers never come from a model
   (invariant 7).
5. **Delivery** is the existing steps: email with the file attached, Drive upload, the desktop
   app's folder. Approval on (invariant 8).

Why a recipe and a fixed step, not code a model writes per client: settings live in the version
row (invariant 4), a recipe can be previewed and checked, and each run gives the same result at
10,000 rows with no model calls.

## 3. The work

Eight items, in order. Each ends green with its tests.

### RT1. Template files on an agent version (no migration)

- A version's definition gains `reportTemplates: [{ id, name, kind: "xlsx" | "html" | "gsheet", asset, slots }]`.
  `asset` is the file's SHA-256 and name; the bytes are in R2 under the client's prefix (client
  agents) or `platform/` (templates), written once and never changed. A Google Sheet is its file
  id and the connection it belongs to.
- `slots` are read from the file when it is uploaded: for `.xlsx`, defined names and Excel Tables;
  for HTML, its `{{…}}` places; for a Google Sheet, named ranges and a data tab. Stored with the
  version so the builder can type them.
- A fork copies the reference. A promotion keeps the template's own report files and never
  carries a client's, as promotion already scrubs `clientSpecific` parameters
  (`packages/agents/src/registry/lineage.ts`).
- Back office: upload and replace a template on a draft. Replacing one makes a new draft version.
- Files: `packages/core/src/schemas/agent.ts`, `packages/agents` (fork and promote),
  `apps/api` (upload route). Tests: schema, fork and promote keep or drop the asset as above,
  tenant prefix checked.

### RT2. Clean table (`data.clean-table`)

- A deterministic skill: rows in, rows out, and a list of what it dropped and why.
- Operations: drop rows matching a rule, drop or keep columns, rename, split and join columns,
  trim, fix case, parse dates, money and phone numbers to their types, remove duplicates by key,
  sort. At most 30 operations, run in order.
- A file whose columns don't match the recipe fails the step, naming what's missing. Never
  half-cleaned.
- Files: `packages/core/src/process/clean.ts`, registered beside `TABLE_SKILLS`
  (`packages/agents/src/tools/tables.ts`). Tests: each
  operation; a golden in `fixtures/reports/` (a messy export in, the clean rows out).

### RT3. Fill report: Excel (`report.fill`, kind `xlsx`)

- Opens the template, writes values into named cells, and replaces the rows of the data table
  (an Excel Table or a named sheet), resizing the Table. Everything else stays byte for byte:
  styles, formulas, charts, other sheets.
- Sets the workbook to recalculate on open, so totals and charts update in Excel.
- Saves a new `document` with `sources` = the run's input documents and records (invariant 10).
- Extends our `fflate` xlsx writer (`packages/connectors/src/upload/xlsx.ts`). No new dependency.
- Same limits as Write table: 10,000 rows, 5 MB.
- Tests: fill a fixture workbook, read it back, check other sheets are unchanged byte for byte.

### RT4. Fill report: HTML (`report.fill`, kind `html`)

- A small slot syntax, filled in code: `{{field}}` (escaped), `{{#rows}}…{{/rows}}` (a list), and
  formats for money, numbers and dates from `packages/core` (decimal, never floats).
- No raw HTML from data, ever: every value is escaped (invariant 9).
- At upload the template is checked: no scripts, no `on…` attributes, no external URLs. Styles
  and fonts are inline.
- We ship one starter template in the design system's tokens (Geist inlined) that the operator
  edits.
- Saves an `.html` document. The portal shows it in a sandboxed frame from the run and the
  document.
- Tests: escaping, lists, formats, the upload check refusing a script or an external image.

### RT5. HTML to PDF

- A new call on the browser service, `pdf(html, { size: "A4" | "Letter" })`: Browser Run renders
  the page with every network request blocked and returns the PDF bytes. `apps/api` saves them as
  a document (`report.fill` with `pdf: true` saves both).
- PDFs are already sendable by email, text and WhatsApp.
- Cloudflare is already an infrastructure processor (`packages/core/src/compliance`). Whether
  Browser Run is covered for a HIPAA client is a check, not assumed.
- Files: `apps/browser/src/service.ts`, the connectors' `BrowserService` type, `apps/api`.
  Tests: the service blocks a request from the page; a golden page's PDF has its page count and
  text.

### RT6. Fill report: Google Sheets (kind `gsheet`)

- The designed sheet is in the client's Drive and picked with the Picker, so `drive.file` reaches
  it. No wider scope.
- **Living sheet:** one `values:batchUpdate` writes the named ranges and replaces the data tab's
  rows, clearing the old ones. One external action, approval on, its before state the cells it
  replaces (up to the 10,000-row limit), idempotency key per run.
- **New sheet each period:** a new tool `drive.file.copy` (verb create, approval on) copies the
  template with a name from the step ("Sales report, November 2026"), then fills the copy as above.
  The copy's link is the step's output, for an email.
- Formulas and charts are the sheet's own.
- Files: `packages/connectors/src/gsheets`, `packages/connectors/src/gdrive`, their fakes and
  `NOTES.md` (unchecked against the live API). Tests: against the fakes, both modes.

### RT7. The Builder proposes and previews

- From a template's slots and a sample run (or a sample file), propose which step output fills
  which slot: by name and type first (`proposeReshape`'s matcher), then the model for the rest.
- From a sample file plus an instruction ("drop the subtotal rows, dates as DD/MM"), or a
  before-and-after pair, propose a Clean table recipe. The model writes the recipe, never the rows.
- Preview: the filled report on the sample, as the client will see it: workbook download, HTML
  page, PDF, or a copy of the Google Sheet in a scratch file.
- Files: `packages/agents/src/builder/`, `apps/web` (the step's panel). Tests: recorded model
  fixtures (`LLM_MODE=replay`).

### RT8. In the builder, and one agent end to end

- Clean table and Fill report appear in the step catalog as Do steps done by rules, with "Report"
  as a group. Fill report's panel shows the template, its slots and what fills each.
- A Sandbox agent: Read table → Clean table → a model writes the summary → Fill report (HTML and
  PDF) → Email with the PDF attached, approval on. A second fills a living Google Sheet.
- Tested in the Sandbox with the agent-scenarios skill.

## 4. Decisions for the owner

1. **Filter and sort.** Reshape leaves them out (2026-11-11). Proposed: they live only in Clean
   table, and Reshape stays as it is.
2. **New file or living file by default** for Excel and Google Sheets. Proposed: a new file each
   run for Excel and PDF (simpler, a record of each period); the operator chooses for Google
   Sheets.
3. **Who writes the HTML.** Proposed: the operator edits the starter template, and the Builder
   can draft one from a description. Clients don't edit templates (they don't edit agents).
4. **PDF from HTML with Browser Run**, rather than drawing PDFs with `pdf-lib` as the Weekly Table
   does. Proposed: Browser Run, since the report is designed once as HTML and both come from it.
5. **Excel online living workbooks**, like the Google Sheets one. Proposed: later (§5); the
   Spreadsheets steps already add rows to one.

## 5. For later

One line each, not committed.

- Charts drawn by us in a workbook or HTML page: today the template's own charts do it.
- Refreshing pivot tables on open: Excel keeps a pivot's cache until refreshed.
- An HTML email body with the report's headline numbers and a link: bodies are plain text today.
- Reports kept as a history in the portal, per agent and period.
- Excel online: copy a template and fill it, as RT6 does for Google Sheets.
- Clients uploading their own template.
- A cell-level model step for judgement (making vendor names consistent, categorising
  descriptions), with checks against allowed values and a person for unsure cells.
