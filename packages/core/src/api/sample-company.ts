// The Sandbox's sample company (owner, 2026-11-27): one click in the back office fills the Sandbox
// client (`tenant.settings.sandbox`) with a small, plainly invented business, Ridgeline Builders,
// so a workflow's lookups and Match steps have records to find: vendors with their people and
// email domains, the company's own people, its customers, a chart of accounts, master items and
// the vendors' SKUs for them, and a few bills and purchases. Every name, domain (example.com) and
// number (555-01xx) is made up. The operator may add themselves as one of its employees, so an
// email or a text they send reaches a message trigger as an employee's.
//
// Running it again adds only what is missing: each record has a fixed id, and nothing seeded is
// changed or duplicated, even after it was edited.

import { z } from "zod";
import { isUuid } from "../ids";
import { defineRoute } from "./contract";

const Id = z.string().refine((v) => isUuid(v), "not an id");
const OPS = ["operator"] as const;

/** The operator as one of the sample company's employees (their real address and number). */
export const SampleCompanyYou = z.strictObject({
  name: z.string().trim().min(1).max(200),
  email: z.email().max(254).optional(),
  /** International form, or a 10-digit US or Canadian number. */
  phone: z.string().trim().min(1).max(40).optional(),
});
export type SampleCompanyYou = z.infer<typeof SampleCompanyYou>;

export const SampleCompanyBody = z.strictObject({ you: SampleCompanyYou.optional() });
export type SampleCompanyBody = z.infer<typeof SampleCompanyBody>;

/** Rows of each kind: the sample company's that are there now, or the ones this call added. */
export const SampleCompanyCounts = z.object({
  vendors: z.number().int(),
  organizations: z.number().int(),
  contacts: z.number().int(),
  ledgerAccounts: z.number().int(),
  ledgerNotes: z.number().int(),
  masterItems: z.number().int(),
  vendorItems: z.number().int(),
  transactions: z.number().int(),
});
export type SampleCompanyCounts = z.infer<typeof SampleCompanyCounts>;

export const SampleCompanyPerson = z.object({
  contactId: Id,
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  title: z.string().nullable(),
  /** The operator who asked to be added. */
  you: z.boolean(),
});
export type SampleCompanyPerson = z.infer<typeof SampleCompanyPerson>;

/** Something to try a step with: what it is and the value to type. */
export const SampleCompanyExample = z.object({ what: z.string(), value: z.string() });
export type SampleCompanyExample = z.infer<typeof SampleCompanyExample>;

export const SampleCompanyResult = z.object({
  company: z.object({ name: z.string(), domain: z.string() }),
  /** The sample company's records in the Sandbox now. */
  counts: SampleCompanyCounts,
  /** What this call added (all zero on a second run). */
  added: SampleCompanyCounts,
  employees: z.array(SampleCompanyPerson),
  /** Areas this call switched on for the Sandbox (the Purchasing area's pack, the first time). */
  switchedOn: z.array(z.string()),
  examples: z.array(SampleCompanyExample),
});
export type SampleCompanyResult = z.infer<typeof SampleCompanyResult>;

// Owner, 2026-11-27: where the Sandbox's messages to made-up people go (core `sandboxRedirect`).
/** The Sandbox's delivery setting as the back office shows it. */
export const SandboxDeliveryView = z.object({
  email: z.string().nullable(),
  /** E.164. */
  phone: z.string().nullable(),
});
export type SandboxDeliveryView = z.infer<typeof SandboxDeliveryView>;

/** Both fields at once; null clears one. A phone may be a 10-digit US number. */
export const SandboxDeliveryBody = z.strictObject({
  email: z.email().max(254).nullable(),
  phone: z.string().trim().min(1).max(40).nullable(),
});
export type SandboxDeliveryBody = z.infer<typeof SandboxDeliveryBody>;

// Owner, 2026-11-29: the sample company in the Sandbox's QuickBooks (an Intuit sandbox company).
/** What a record of the sample company is in QuickBooks, in the order they are made. */
export const SAMPLE_QBO_KINDS = [
  "account",
  "vendor",
  "customer",
  "job",
  "item",
  "bill",
  "purchase",
  "invoice",
  "payment",
] as const;
export const SampleQboKind = z.enum(SAMPLE_QBO_KINDS);
export type SampleQboKind = z.infer<typeof SampleQboKind>;

/** One record: what the preview found, and after Apply what happened. */
export const SampleQboRow = z.object({
  kind: SampleQboKind,
  /** The sample's own key for it ("vendor:northfork"). */
  key: z.string(),
  name: z.string(),
  /** To make; already in QuickBooks (found by name or number); or left out, with why. */
  status: z.enum(["create", "there", "skip"]),
  /** Its id in QuickBooks, when it is there (or once made). */
  qboId: z.string().nullable(),
  note: z.string().nullable(),
  /** After Apply: made, already there, left out, or failed (with why). Null in a preview. */
  outcome: z.enum(["created", "there", "skipped", "failed"]).nullable(),
  error: z.string().nullable(),
});
export type SampleQboRow = z.infer<typeof SampleQboRow>;

export const SampleQboBody = z
  .strictObject({
    /** False (the default) previews; true makes what the preview named. */
    apply: z.boolean().default(false),
    /** The preview's `token`: Apply is the operator's sign-off on exactly that preview. */
    confirm: z.string().trim().min(1).max(128).optional(),
    /** One per preview shown, so a double click makes nothing twice. */
    requestId: z.uuid().optional(),
  })
  .refine((b) => !b.apply || (b.confirm !== undefined && b.requestId !== undefined), {
    message: "Apply needs the preview's token and a request id",
  });
export type SampleQboBody = z.infer<typeof SampleQboBody>;

export const SampleQboResult = z.object({
  /** The QuickBooks connection, and the company it is to. */
  connection: z.object({ id: Id, accountName: z.string().nullable() }),
  applied: z.boolean(),
  /** What Apply sends back as `confirm`; it changes when the preview would. */
  token: z.string(),
  rows: z.array(SampleQboRow),
  counts: z.object({
    create: z.number().int(),
    there: z.number().int(),
    skip: z.number().int(),
    created: z.number().int(),
    failed: z.number().int(),
  }),
  /** Mezonas' sample records tied to their QuickBooks ids by this call. */
  linked: z.object({
    vendors: z.number().int(),
    organizations: z.number().int(),
    transactions: z.number().int(),
  }),
  /** What the operator should know: what is left out and why. */
  notes: z.array(z.string()),
});
export type SampleQboResult = z.infer<typeof SampleQboResult>;

export const sampleCompanyRoutes = {
  opsSandboxSampleCompany: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/sample-company",
    auth: "session",
    roles: OPS,
    summary:
      "Set up the sample company in the Sandbox client: invented vendors, people, customers, chart of accounts, items and bills, added once (a second call adds only what is missing); optionally the operator as an employee (403 not_sandbox in any other client)",
    params: z.object({ id: Id }),
    body: SampleCompanyBody,
    response: SampleCompanyResult,
  }),
  opsSandboxSampleQuickBooks: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/sample-company/quickbooks",
    auth: "session",
    roles: OPS,
    summary:
      "Put the sample company in the Sandbox's QuickBooks (an Intuit sandbox company only): a preview of what it would make and what is already there, or, with the preview's token, Apply, each record one external action the operator signs; a second run makes nothing (403 not_sandbox in any other client, 409 not_intuit_sandbox for a real company, 409 no_quickbooks without a connection, 409 preview_changed when QuickBooks moved since the preview)",
    params: z.object({ id: Id }),
    body: SampleQboBody,
    response: SampleQboResult,
  }),
  opsSandboxDelivery: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id/sandbox-delivery",
    auth: "session",
    roles: OPS,
    summary:
      "Where the Sandbox's messages to made-up people (example.com addresses, 555-01xx numbers) go instead (422 not_sandbox in any other client)",
    params: z.object({ id: Id }),
    response: SandboxDeliveryView,
  }),
  opsSetSandboxDelivery: defineRoute({
    method: "PUT",
    path: "/api/ops/clients/:id/sandbox-delivery",
    auth: "session",
    roles: OPS,
    summary:
      "Set where the Sandbox's messages to made-up people go: an email address and a phone of the Sandbox's own contacts (422 not_sandbox in any other client)",
    params: z.object({ id: Id }),
    body: SandboxDeliveryBody,
    response: SandboxDeliveryView,
  }),
};
