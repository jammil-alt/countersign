// The work orders a field-service vendor billed (owner, 2026-12-02; docs/plan.md §1.257): one
// `service_work_order` row per vendor, invoice and work order, saved after Invoice review checks the
// invoice and marked when Billing bills it to the client's customer. The check reads them to catch a
// work order billed on an earlier invoice, a warranty repeat across invoices and an invoice sent
// again; Billing reads them so no work order is billed to a customer twice.

import { dec } from "@countersign/core";
import { type Tx, withTenant } from "@countersign/db";
import { and, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { serviceWorkOrder } from "../schema";
import { defineTool, type PackTool, savedUnlessTest } from "../tools";
import type { CheckedTicket, EarlierWorkOrder } from "./audit";
import { partKeys } from "./audit";
import { ServiceCheckOut } from "./reading";

/** A number's key: letters and digits, upper case ("RTS-WO-771610" and "rts wo 771610" agree). */
export const numberKey = (v: string | null | undefined) =>
  (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** This vendor's work orders on its other invoices: what a later invoice is checked against. */
export async function earlierWorkOrders(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  invoiceNumber: string,
): Promise<EarlierWorkOrder[]> {
  const rows = await tx
    .select()
    .from(serviceWorkOrder)
    .where(
      and(
        eq(serviceWorkOrder.tenantId, tenantId),
        eq(serviceWorkOrder.vendorId, vendorId),
        ne(serviceWorkOrder.invoiceKey, numberKey(invoiceNumber)),
      ),
    );
  return rows.map((r) => ({
    workOrder: r.workOrder,
    invoiceNumber: r.invoiceNumber,
    serviceDate: r.serviceDate,
    kind: r.kind,
    serial: r.serialKey,
    site: r.site as EarlierWorkOrder["site"],
    model: r.model,
    parts: r.parts,
  }));
}

/** When this invoice was checked before, by another run: an invoice sent again. */
export async function reviewedBefore(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  invoiceNumber: string,
  runId: string | null,
): Promise<{ at: string; runId: string | null } | null> {
  const [row] = await tx
    .select({ at: serviceWorkOrder.checkedAt, runId: serviceWorkOrder.runId })
    .from(serviceWorkOrder)
    .where(
      and(
        eq(serviceWorkOrder.tenantId, tenantId),
        eq(serviceWorkOrder.vendorId, vendorId),
        eq(serviceWorkOrder.invoiceKey, numberKey(invoiceNumber)),
        // A retried run sees its own rows: they are not an invoice sent again.
        runId ? sql`${serviceWorkOrder.runId} is distinct from ${runId}` : sql`true`,
      ),
    )
    .orderBy(serviceWorkOrder.checkedAt)
    .limit(1);
  return row ? { at: row.at.toISOString(), runId: row.runId } : null;
}

/** Saves the checked work orders; checking the same invoice again updates its rows. */
export async function recordWorkOrders(
  tx: Tx,
  p: {
    tenantId: string;
    vendorId: string;
    invoiceNumber: string;
    invoiceDate: string | null;
    documentId: string | null;
    currency: string;
    tickets: readonly CheckedTicket[];
    runId: string | null;
    agentVersionId: string | null;
  },
): Promise<number> {
  const seen = new Set<string>();
  let saved = 0;
  for (const k of p.tickets) {
    // A work order billed twice on the invoice is one row (its second is disputed in the check).
    const woKey = numberKey(k.number);
    if (!woKey || seen.has(woKey)) continue;
    seen.add(woKey);
    const fields = {
      invoiceNumber: p.invoiceNumber,
      invoiceDate: p.invoiceDate,
      documentId: p.documentId,
      workOrder: k.number,
      kind: k.kind,
      serviceDate: k.serviceDate,
      serialKey: numberKey(k.serial) || null,
      site: { ...k.site },
      model: k.model || null,
      parts: partKeys(k),
      billed: k.billed,
      allowed: k.allowed,
      payable: k.payable,
      currency: p.currency,
      runId: p.runId,
      agentVersionId: p.agentVersionId,
      checkedAt: new Date(),
      updatedAt: new Date(),
    };
    await tx
      .insert(serviceWorkOrder)
      .values({
        tenantId: p.tenantId,
        vendorId: p.vendorId,
        invoiceKey: numberKey(p.invoiceNumber),
        workOrderKey: woKey,
        ...fields,
      })
      .onConflictDoUpdate({
        target: [
          serviceWorkOrder.tenantId,
          serviceWorkOrder.vendorId,
          serviceWorkOrder.invoiceKey,
          serviceWorkOrder.workOrderKey,
        ],
        set: fields,
      });
    saved += 1;
  }
  return saved;
}

/** Work orders already billed to a customer: by number, on any of the vendor's invoices. */
export async function billedBefore(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  workOrders: readonly string[],
): Promise<Map<string, { invoiceNumber: string; at: string; documentId: string | null }>> {
  const keys = [...new Set(workOrders.map(numberKey).filter(Boolean))];
  if (keys.length === 0) return new Map();
  const rows = await tx
    .select()
    .from(serviceWorkOrder)
    .where(
      and(
        eq(serviceWorkOrder.tenantId, tenantId),
        eq(serviceWorkOrder.vendorId, vendorId),
        inArray(serviceWorkOrder.workOrderKey, keys),
        isNotNull(serviceWorkOrder.billedAt),
      ),
    );
  return new Map(
    rows.map((r) => [
      r.workOrderKey,
      {
        invoiceNumber: r.invoiceNumber,
        at: (r.billedAt as Date).toISOString(),
        documentId: r.billedDocumentId,
      },
    ]),
  );
}

const MarkLine = z.object({
  workOrder: z.string(),
  clientId: z.string(),
  assetId: z.string().nullable(),
  amount: z.string(),
});

/** Marks the invoice's work orders billed: each one's customer, asset, total and file. */
export async function markBilled(
  tx: Tx,
  p: {
    tenantId: string;
    vendorId: string;
    invoiceNumber: string;
    documentId: string | null;
    runId: string | null;
    lines: readonly z.infer<typeof MarkLine>[];
  },
): Promise<number> {
  const byWo = new Map<
    string,
    { client: string; asset: string | null; amount: ReturnType<typeof dec> }
  >();
  for (const l of p.lines) {
    const k = numberKey(l.workOrder);
    const was = byWo.get(k);
    byWo.set(k, {
      client: l.clientId,
      asset: l.assetId,
      amount: (was?.amount ?? dec("0")).plus(dec(l.amount)),
    });
  }
  let marked = 0;
  for (const [woKey, b] of byWo) {
    const done = await tx
      .update(serviceWorkOrder)
      .set({
        billedClient: b.client,
        billedAsset: b.asset,
        billedAmount: b.amount.toFixed(2),
        billedDocumentId: p.documentId,
        billedRunId: p.runId,
        billedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(serviceWorkOrder.tenantId, p.tenantId),
          eq(serviceWorkOrder.vendorId, p.vendorId),
          eq(serviceWorkOrder.workOrderKey, woKey),
          eq(serviceWorkOrder.invoiceKey, numberKey(p.invoiceNumber)),
        ),
      )
      .returning({ id: serviceWorkOrder.id });
    marked += done.length;
  }
  return marked;
}

export const recordWorkOrdersTool = defineTool({
  id: "materials.service-work-orders.record",
  entity: "contract",
  description:
    "Saves a checked field-service invoice's work orders to the client's record of what each vendor billed: each work order's ATM, service date, parts replaced and what was billed, allowed and payable. Checking the same invoice again updates its rows. Later invoices are checked against this record (a work order billed again, a repeat of the same part inside the warranty, an invoice sent again), and Billing marks each one billed to the customer. A test run saves nothing.",
  sideEffect: "internal",
  about: [{ kind: "vendor", id: "vendorId", label: "check.invoice.vendorName" }],
  summary: "Saved {{saved}} work orders of invoice {{invoiceNumber}}",
  input: z.object({
    vendorId: z.uuid(),
    /** The invoice's document, when it came as one. */
    documentId: z.uuid().nullable().optional(),
    check: ServiceCheckOut,
  }),
  output: z.object({ saved: z.number().int(), invoiceNumber: z.string() }),
  run: async (input, ctx) => {
    const saved = await savedUnlessTest(ctx, (tx) =>
      recordWorkOrders(tx, {
        tenantId: ctx.tenantId,
        vendorId: input.vendorId,
        invoiceNumber: input.check.invoice.invoiceNumber,
        invoiceDate: input.check.invoice.invoiceDate ?? null,
        documentId: input.documentId ?? null,
        currency: input.check.invoice.currency ?? "USD",
        tickets: input.check.tickets as unknown as CheckedTicket[],
        runId: ctx.runId ?? null,
        agentVersionId: ctx.agentVersionId,
      }),
    );
    return { saved, invoiceNumber: input.check.invoice.invoiceNumber };
  },
});

export const markBilledTool = defineTool({
  id: "materials.service-work-orders.mark-billed",
  entity: "contract",
  description:
    "Marks a vendor invoice's work orders billed to the client's customers: each one's customer, asset, total billed and the file it was billed in, so the same work order is never billed again. Takes Bill work orders' lines. A test run saves nothing.",
  sideEffect: "internal",
  about: [{ kind: "vendor", id: "vendorId" }],
  summary: "Marked {{marked}} work orders billed",
  input: z.object({
    vendorId: z.uuid(),
    invoiceNumber: z.string().max(100),
    /** The file they were billed in (Write table's document). */
    documentId: z.uuid().nullable().optional(),
    lines: z.array(MarkLine.passthrough()).max(20_000),
  }),
  output: z.object({ marked: z.number().int() }),
  run: async (input, ctx) => ({
    marked: await savedUnlessTest(ctx, (tx) =>
      markBilled(tx, {
        tenantId: ctx.tenantId,
        vendorId: input.vendorId,
        invoiceNumber: input.invoiceNumber,
        documentId: input.documentId ?? null,
        runId: ctx.runId ?? null,
        lines: input.lines,
      }),
    ),
  }),
});

export const HISTORY_TOOLS: readonly PackTool[] = [recordWorkOrdersTool, markBilledTool];

/** For Billing: the work orders already billed, read in the client's scope. */
export const billedBeforeIn = (
  ctx: { db: Parameters<typeof withTenant>[0]; tenantId: string },
  vendorId: string,
  workOrders: readonly string[],
) => withTenant(ctx.db, ctx.tenantId, (tx) => billedBefore(tx, ctx.tenantId, vendorId, workOrders));

/** The vendor whose checked invoice holds most of these work orders; null when none is known. */
export async function vendorOf(
  tx: Tx,
  tenantId: string,
  workOrders: readonly string[],
): Promise<string | null> {
  const keys = [...new Set(workOrders.map(numberKey).filter(Boolean))];
  if (keys.length === 0) return null;
  const rows = await tx
    .select({ vendorId: serviceWorkOrder.vendorId, n: sql<number>`count(*)::int` })
    .from(serviceWorkOrder)
    .where(
      and(eq(serviceWorkOrder.tenantId, tenantId), inArray(serviceWorkOrder.workOrderKey, keys)),
    )
    .groupBy(serviceWorkOrder.vendorId)
    .orderBy(sql`count(*) desc`)
    .limit(1);
  return rows[0]?.vendorId ?? null;
}

/** For Billing: the work orders' vendor, read in the client's scope. */
export const vendorOfIn = (
  ctx: { db: Parameters<typeof withTenant>[0]; tenantId: string },
  workOrders: readonly string[],
) => withTenant(ctx.db, ctx.tenantId, (tx) => vendorOf(tx, ctx.tenantId, workOrders));
