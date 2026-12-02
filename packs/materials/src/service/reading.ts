// A field-service invoice read as its work orders (docs/plan.md §1.255): the invoice's header, and
// each work order (ticket) with its site, equipment, times, response level, PO and its own lines,
// each line's charge kind as printed. What "Read a service invoice" answers and what the work-order
// check and the hand-off to billing take. Times are as printed, local to the site.

import { z } from "zod";

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date, yyyy-mm-dd");
const LocalTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "a local date and time, yyyy-mm-ddThh:mm");
const Amount = z.string().regex(/^-?\d{1,10}(\.\d{1,4})?$/, 'a decimal string, e.g. "157.50"');

/** What a line charges for, as the invoice words it. */
export const SERVICE_CHARGES = [
  "labor",
  "flat",
  "trip",
  "fee",
  "premium",
  "uplift",
  "part",
  "handling",
  "other",
] as const;
export type ServiceCharge = (typeof SERVICE_CHARGES)[number];

/** A work order's kind: preventive maintenance, a repair, a cancelled dispatch, or other work. */
export const TICKET_KINDS = ["pm", "repair", "cancelled", "other"] as const;

export const ServiceLine = z.object({
  description: z.string().min(1).max(500),
  charge: z.enum(SERVICE_CHARGES),
  /** A part's number, when printed. */
  partNumber: z.string().max(100).nullable().optional(),
  qty: Amount,
  rate: Amount,
  amount: Amount,
});
export type ServiceLine = z.infer<typeof ServiceLine>;

export const ServiceTicket = z.object({
  number: z.string().min(1).max(100),
  kind: z.enum(TICKET_KINDS),
  /** The kind and response level as printed ("Corrective Repair", "Same-Day (4-hr)"). */
  kindText: z.string().max(100).nullable().optional(),
  responseLevel: z.string().max(100).nullable().optional(),
  poNumber: z.string().max(100).nullable().optional(),
  site: z.object({
    street: z.string().max(300),
    city: z.string().max(100),
    /** Two-letter code. */
    state: z.string().regex(/^[A-Z]{2}$/),
    zip: z.string().max(20).nullable().optional(),
  }),
  model: z.string().max(100),
  manufacturer: z.string().max(100).nullable().optional(),
  serial: z.string().max(100).nullable().optional(),
  assetTag: z.string().max(100).nullable().optional(),
  callReceived: LocalTime.nullable().optional(),
  arrived: LocalTime.nullable().optional(),
  departed: LocalTime.nullable().optional(),
  technician: z.string().max(200).nullable().optional(),
  description: z.string().max(2000),
  /** Damage named at the start of the description in capitals ("VANDALISM"), as written. */
  damage: z.string().max(100).nullable().optional(),
  lines: z.array(ServiceLine).max(50),
  total: Amount,
});
export type ServiceTicket = z.infer<typeof ServiceTicket>;

export const ServiceInvoiceReading = z.object({
  vendorName: z.string().min(1).max(500),
  invoiceNumber: z.string().min(1).max(100),
  invoiceDate: Day,
  dueDate: Day.nullable().optional(),
  paymentTerms: z.string().max(200).nullable().optional(),
  /** The contract the invoice names, as printed. */
  contractRef: z.string().max(200).nullable().optional(),
  periodFrom: Day.nullable().optional(),
  periodTo: Day.nullable().optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default("USD"),
  total: Amount,
  tickets: z.array(ServiceTicket).max(1000),
  sources: z.array(z.string()).default([]),
});
export type ServiceInvoiceReading = z.infer<typeof ServiceInvoiceReading>;

const Money2 = z.string();
const Finding = z.object({
  code: z.string(),
  severity: z.enum(["info", "warning"]),
  ticket: z.string(),
  line: z.number().int().nullable(),
  title: z.string(),
  detail: z.string(),
  dollars: Money2,
});

/**
 * The work-order check's answer (§1.255), typed for the steps after it (Reshape, a hand-off): the
 * invoice with its billed, allowed (the corrected amount), payable and held totals, and each work
 * order with its facts, its lines with what the contract allows, and its findings.
 */
export const ServiceCheckOut = z.object({
  invoice: ServiceInvoiceReading.omit({ tickets: true, sources: true }).extend({
    billed: Money2,
    allowed: Money2,
    payable: Money2,
    overbilled: Money2,
    held: Money2,
  }),
  contract: z.object({ id: z.string(), name: z.string() }),
  tickets: z.array(
    ServiceTicket.omit({ lines: true }).extend({
      serviceDate: z.string().nullable(),
      facts: z.object({
        zone: z.string().nullable(),
        equipmentClass: z.string().nullable(),
        level: z.string().nullable(),
        windowMet: z.boolean().nullable(),
        afterHours: z.boolean().nullable(),
        weekend: z.boolean().nullable(),
        holiday: z.boolean().nullable(),
        billableHours: z.string().nullable(),
        laborFactor: z.string().nullable(),
      }),
      lines: z.array(ServiceLine.extend({ allowed: Money2, expected: Money2.nullable() })),
      billed: Money2,
      allowed: Money2,
      payable: Money2,
      findings: z.array(Finding),
    }),
  ),
  findings: z.array(Finding),
  counts: z.object({
    tickets: z.number().int(),
    withFindings: z.number().int(),
    findings: z.number().int(),
  }),
});
