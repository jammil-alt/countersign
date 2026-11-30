// Reconcile and save (owner, 2026-11-28), on the database as cs_worker: a reconciliation is kept
// under the area that owns it with its items and matches; once signed off, its leftovers are
// carried into the pair's next one; and nothing of one client is seen by another (invariant 1).

import {
  reconciliation,
  reconciliationItem,
  reconciliationMatch,
  withTenant,
} from "@countersign/db";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { keepReconciliations } from "../tools/reconcile";
import { type Client, createHarness, type Harness } from "./harness.test-helper";
import { dbReconciliationsPort } from "./reconciliations-port";

const h = await createHarness();
afterAll(() => h?.close());

describe.skipIf(!h)("reconcile.keep on the database", () => {
  const H = h as Harness;
  // A run's ids are kept where there is a run; this test calls the tool's function directly.
  const ctx = (c: Client) =>
    ({
      tenantId: c.tenantId,
      agentVersionId: null,
      runId: null,
      mode: "live",
      settings: {},
    }) as never;
  const ports = () => ({ reconciliations: dbReconciliationsPort(H.db) });

  const october = {
    config: "bill_to_po",
    asOf: "2026-10-31",
    sides: [
      {
        name: "Bills",
        rows: [
          { id: "bill-1", date: "2026-10-02", amount: "410.00", reference: "PO-7781" },
          { id: "bill-2", date: "2026-10-28", amount: "95.00", reference: "PO-7790" },
        ],
      },
      {
        name: "Purchase orders",
        rows: [{ id: "po-7781", date: "2026-09-20", amount: "410.00", reference: "PO-7781" }],
      },
    ],
  };

  it("keeps a pair under its area, with its items and matches", async () => {
    const out = await keepReconciliations(october, ctx(H.A), ports());
    const id = out.kept[0]?.reconciliationId as string;
    const [row] = await H.t.db.select().from(reconciliation).where(eq(reconciliation.id, id));
    expect(row).toMatchObject({
      tenantId: H.A.tenantId,
      area: "purchasing",
      pairKey: "purchasing:bill_to_po:bills|purchase-orders",
      outcome: "explained",
      residual: "0.0000",
      status: "open",
    });
    const items = await H.t.db
      .select()
      .from(reconciliationItem)
      .where(eq(reconciliationItem.reconciliationId, id));
    expect(items.map((i) => [i.side, i.ref, i.state, i.label]).sort()).toEqual([
      ["a", "bill-1", "matched", null],
      ["a", "bill-2", "unmatched", "timing"],
      ["b", "po-7781", "matched", null],
    ]);
    const matches = await H.t.db
      .select()
      .from(reconciliationMatch)
      .where(eq(reconciliationMatch.reconciliationId, id));
    expect(matches.map((m) => [m.method, m.status])).toEqual([["exact", "accepted"]]);
  });

  it("supersedes the open one for the same pair and day", async () => {
    await keepReconciliations(october, ctx(H.A), ports());
    const rows = await H.t.db
      .select({ status: reconciliation.status })
      .from(reconciliation)
      .where(and(eq(reconciliation.tenantId, H.A.tenantId), eq(reconciliation.asOf, "2026-10-31")));
    expect(rows.map((r) => r.status).sort()).toEqual(["open", "superseded"]);
  });

  it("carries a signed-off one's leftovers into the next, where they can match", async () => {
    const [open] = await H.t.db
      .select()
      .from(reconciliation)
      .where(and(eq(reconciliation.tenantId, H.A.tenantId), eq(reconciliation.status, "open")));
    await H.t.db
      .update(reconciliation)
      .set({ status: "signed_off", signedOffBy: H.A.adminId, signedOffAt: new Date() })
      .where(eq(reconciliation.id, open?.id as string));
    const out = await keepReconciliations(
      {
        config: "bill_to_po",
        asOf: "2026-11-30",
        sides: [
          { name: "Bills", rows: [] },
          {
            name: "Purchase orders",
            rows: [{ id: "po-7790", date: "2026-10-25", amount: "95.00", reference: "PO-7790" }],
          },
        ],
      },
      ctx(H.A),
      ports(),
    );
    expect(out.pairs[0]?.status).toBe("balanced");
    expect(out.sources).toContain(open?.id);
    const [row] = await H.t.db
      .select()
      .from(reconciliation)
      .where(eq(reconciliation.id, out.kept[0]?.reconciliationId as string));
    expect(row?.carriedFromId).toBe(open?.id);
  });

  it("never carries or shows one client's reconciliation to another", async () => {
    const out = await keepReconciliations(
      {
        ...october,
        asOf: "2026-11-30",
        sides: [{ name: "Bills", rows: [] }, october.sides[1] as (typeof october.sides)[number]],
      },
      ctx(H.B),
      ports(),
    );
    expect(out.kept[0]?.reconciliationId).toBeTruthy();
    const seen = await withTenant(H.db, H.B.tenantId, (tx) =>
      tx.select({ tenantId: reconciliation.tenantId }).from(reconciliation),
    );
    expect(new Set(seen.map((r) => r.tenantId))).toEqual(new Set([H.B.tenantId]));
  });
});
