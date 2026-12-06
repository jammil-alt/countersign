// The work-order check as a tool (docs/plan.md §1.255): a field-service invoice, read as its work
// orders ("Read a service invoice"), checked against its vendor's contract in effect on the
// invoice's date. Answers the whole invoice with each work order's facts, lines, findings and
// corrected amount: the JSON a later step hands to billing, and notes for accounts payable.
// Reads only; writes nothing.

import { findVendor } from "@countersign/connectors";
import { dec } from "@countersign/core";
import { withTenant } from "@countersign/db";
import { z } from "zod";
import { agreedPrices, vendorContracts } from "../contracts/store";
import { contractOn } from "../pricing/contract";
import { defineTool, type PackTool } from "../tools";
import { checkServiceInvoice, type ServiceCheck } from "./audit";
import { dollars } from "./billing";
import { earlierWorkOrders, reviewedBefore } from "./history";
import { ServiceCheckOut, ServiceInvoiceReading } from "./reading";

const usd = (v: string, cur: string) =>
  `${cur === "USD" ? "$" : `${cur} `}${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Notes for accounts payable: what was checked, the corrected total, each finding. */
export function serviceNotes(r: ServiceCheck): { subject: string; body: string } {
  const cur = r.invoice.currency;
  const issues = r.tickets.flatMap((k) => k.findings.filter((f) => f.severity === "warning"));
  const notes = [...r.findings, ...r.tickets.flatMap((k) => k.findings)].filter(
    (f) => f.severity === "info",
  );
  const subject = `Invoice ${r.invoice.invoiceNumber} from ${r.invoice.vendorName}: ${
    issues.length === 0
      ? "no findings"
      : `${issues.length} finding${issues.length === 1 ? "" : "s"}, ${usd(r.invoice.overbilled, cur)} over the contract`
  }`;
  const body = [
    `Invoice ${r.invoice.invoiceNumber}, ${r.invoice.invoiceDate}, ${r.counts.tickets} work orders, billed ${usd(r.invoice.billed, cur)}.`,
    `Checked against "${r.contract.name}": the contract allows ${usd(r.invoice.allowed, cur)}${
      Number(r.invoice.held) > 0
        ? `, of which ${usd(r.invoice.held, cur)} waits for PO numbers`
        : ""
    }.`,
    "",
    issues.length === 0
      ? "Findings: none."
      : [
          `Findings (${issues.length}):`,
          ...issues.map((f) => `- ${f.title} (${usd(f.dollars, cur)}). ${f.detail}`),
        ].join("\n"),
    ...r.findings.filter((f) => f.severity === "warning").map((f) => `- ${f.title}. ${f.detail}`),
    ...(notes.length > 0
      ? [
          "",
          `For a person to look at (${notes.length}):`,
          ...notes.map((f) => `- ${f.title}. ${f.detail}`),
        ]
      : []),
    "",
    "Nothing has been paid or entered in your books.",
  ].join("\n");
  return { subject: subject.slice(0, 200), body: body.slice(0, 20_000) };
}

/**
 * Notes for the vendor: the accepted and rejected portions and each issue to correct, by work
 * order, with the contract's reason. Only what is disputed or held; notes for a person stay ours.
 */
export function vendorNotes(r: ServiceCheck): { subject: string; body: string } {
  const cur = r.invoice.currency;
  const issues = r.tickets.flatMap((k) =>
    k.findings.filter((f) => f.severity === "warning" && Number(f.dollars) > 0),
  );
  const subject = `Invoice ${r.invoice.invoiceNumber}: ${
    issues.length === 0 ? "accepted in full" : `${usd(r.invoice.overbilled, cur)} to correct`
  }`;
  const body = [
    `Invoice ${r.invoice.invoiceNumber} of ${r.invoice.invoiceDate}, ${usd(r.invoice.billed, cur)}, checked against ${r.contract.name}.`,
    `Accepted: ${usd(r.invoice.allowed, cur)}. Not accepted: ${usd(r.invoice.overbilled, cur)}.${
      Number(r.invoice.held) > 0
        ? ` ${usd(r.invoice.held, cur)} of the accepted amount is held until a PO number is given.`
        : ""
    }`,
    "",
    ...(issues.length === 0
      ? ["Nothing to correct."]
      : [
          `To correct (${issues.length}):`,
          ...issues.map((f) => `- ${f.title}: ${usd(f.dollars, cur)}. ${f.detail}`),
          "",
          "Please send a corrected invoice or a credit for the amounts not accepted.",
        ]),
  ].join("\n");
  return { subject: subject.slice(0, 200), body: body.slice(0, 20_000) };
}

/**
 * Owner, 2026-12-03: the summary for whoever emailed the invoice in: the invoice total, each issue
 * with its amount, and the amount approved, ending that the invoice went on to billing. Plain text
 * (agents never send HTML), laid out to read in any mail app.
 */
export function submitterNotes(r: ServiceCheck): { subject: string; body: string } {
  const cur = r.invoice.currency;
  const money = (v: string) => (cur === "USD" ? dollars(dec(v)) : `${cur} ${dec(v).toFixed(2)}`);
  const issues = [...r.findings, ...r.tickets.flatMap((k) => k.findings)].filter(
    (f) => f.severity === "warning",
  );
  const subject = `Invoice ${r.invoice.invoiceNumber} reviewed: ${money(r.invoice.allowed)} approved of ${money(r.invoice.billed)}`;
  const body = [
    `Invoice ${r.invoice.invoiceNumber} from ${r.invoice.vendorName}`,
    `Invoice date: ${r.invoice.invoiceDate}. Work orders: ${r.counts.tickets}.`,
    "",
    `Invoice total:    ${money(r.invoice.billed)}`,
    `Not approved:     ${money(r.invoice.overbilled)}`,
    `Approved amount:  ${money(r.invoice.allowed)}`,
    ...(dec(r.invoice.held).greaterThan(0)
      ? [`  of which ${money(r.invoice.held)} is held until a PO number is given`]
      : []),
    "",
    ...(issues.length === 0
      ? ["Issues found: none."]
      : [
          `Issues found (${issues.length}):`,
          ...issues.map(
            (f, i) =>
              `${i + 1}. ${f.title}${dec(f.dollars).greaterThan(0) ? ` (${money(f.dollars)})` : ""}`,
          ),
        ]),
    "",
    "The invoice has been sent to the Billing agent with the correct amounts.",
  ].join("\n");
  return { subject: subject.slice(0, 200), body: body.slice(0, 9_000) };
}

/** Checks a service invoice's work orders against the vendor's contract. */
export const serviceInvoiceCheck = defineTool({
  id: "materials.service-invoice.check",
  entity: "contract",
  description:
    "Checks a field-service invoice, read as its work orders, against the vendor's contract in effect on the invoice's date: labor at the agreed rate with the time multipliers each arrival earns (capped) for the hours its times allow, flat rates by equipment class, trips by zone and response, per-order fees, response premiums only when the window was met, prevailing wage only in its states, parts handling, and the per-order limit without a PO; against the vendor's earlier invoices, a work order billed before and a repair replacing the same part on the same ATM inside the warranty are disputed at $0, and an invoice checked before is named (reviewedBefore). Answers the whole invoice: each work order's facts, lines with what the contract allows, findings and corrected amount, with notes for accounts payable. Writes nothing.",
  sideEffect: "none",
  summary: "{{counts.findings}} findings on {{counts.tickets}} work orders",
  input: z.object({
    reading: ServiceInvoiceReading,
    /** The vendor by id; else the reading's vendor name. */
    vendorId: z.uuid().optional(),
  }),
  output: z.object({
    vendorId: z.string(),
    check: ServiceCheckOut,
    subject: z.string(),
    body: z.string(),
    /** The invoice's accepted portion (what the contract allows), rejected portion and hold. */
    accepted: z.string(),
    rejected: z.string(),
    held: z.string(),
    /** What to send back to the vendor: the portions and each issue to correct. */
    vendorSubject: z.string(),
    vendorBody: z.string(),
    /** The summary for whoever emailed the invoice: total, issues, approved amount. */
    submitterSubject: z.string(),
    submitterBody: z.string(),
    /** When this vendor's invoice of the same number was checked before (sent again); else null. */
    reviewedBefore: z.object({ at: z.string(), runId: z.string().nullable() }).nullable(),
    sources: z.array(z.string()),
  }),
  run: (input, ctx) =>
    withTenant(ctx.db, ctx.tenantId, async (tx) => {
      const vendorId =
        input.vendorId ?? (await findVendor(tx, ctx.tenantId, input.reading.vendorName))?.id;
      if (!vendorId) throw new Error(`no vendor named "${input.reading.vendorName}"`);
      const contract = contractOn(
        await vendorContracts(tx, ctx.tenantId, vendorId),
        input.reading.invoiceDate,
      );
      if (!contract)
        throw new Error(`no contract with this vendor holds on ${input.reading.invoiceDate}`);
      if (!contract.serviceTerms) {
        throw new Error(`"${contract.name}" has no service schedule to check work orders against`);
      }
      const prices = await agreedPrices(tx, ctx.tenantId, [contract.id]);
      const number = input.reading.invoiceNumber;
      const earlier = await earlierWorkOrders(
        tx,
        ctx.tenantId,
        vendorId,
        number,
        input.reading.invoiceDate ?? null,
      );
      const before = await reviewedBefore(tx, ctx.tenantId, vendorId, number, ctx.runId ?? null);
      const check = checkServiceInvoice(
        input.reading,
        {
          id: contract.id,
          name: contract.name,
          currency: contract.currency,
          netDays: contract.netDays,
          terms: contract.serviceTerms,
          rateRules: contract.rateRules,
          multiplierCap: contract.multiplierCap,
          prices: prices.map((p) => ({
            vendorItemId: p.vendorItemId,
            name: p.name,
            sku: p.sku,
            price: p.price,
          })),
        },
        earlier,
        typeof ctx.settings?.model_aliases === "string" ? ctx.settings.model_aliases : "",
      );
      return {
        vendorId,
        check,
        reviewedBefore: before,
        ...serviceNotes(check),
        accepted: check.invoice.allowed,
        rejected: check.invoice.overbilled,
        held: check.invoice.held,
        ...(({ subject, body }) => ({ vendorSubject: subject, vendorBody: body }))(
          vendorNotes(check),
        ),
        ...(({ subject, body }) => ({ submitterSubject: subject, submitterBody: body }))(
          submitterNotes(check),
        ),
        sources: [
          ...new Set([
            ...input.reading.sources,
            contract.id,
            ...(contract.documentId ? [contract.documentId] : []),
          ]),
        ],
      };
    }),
});

export const SERVICE_TOOLS: readonly PackTool[] = [serviceInvoiceCheck];
