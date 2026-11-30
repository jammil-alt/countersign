// The reconciliation card (owner, 2026-11-28) through the API: a Purchasing reconciliation, kept by
// Reconcile and save, opened on the client's Desk through the platform's pack-review routes. A
// person matches what is left and signs off once nothing is unexplained; a match that doesn't add
// up, a card naming another area, and another client are all refused (invariant 1).

import { RECONCILIATION_CARD } from "@countersign/core";
import { inboxItem, keepReconciliation, reconciliation, withTenant } from "@countersign/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type ApiHarness, admin, createApiHarness } from "./api.test-helper";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
type J = any;
const j = (v: unknown) => v as J;

const h = await createApiHarness();
afterAll(() => h?.close());

describe.skipIf(!h)("the reconciliation card", () => {
  const H = h as ApiHarness;
  let recId = "";
  const items: Record<string, string> = {};
  const card = (area?: string) => async () => {
    const [item] = await H.t.db
      .insert(inboxItem)
      .values({
        tenantId: H.A.tenantId,
        kind: "request",
        title: "Bills against purchase orders: 2 items left",
        assigneeRole: "client_admin",
        payload: {
          review: RECONCILIATION_CARD,
          reconciliationId: recId,
          ...(area ? { area } : {}),
        },
      })
      .returning();
    return `/api/inbox/${item?.id}/pack-review`;
  };

  beforeAll(async () => {
    recId = await withTenant(H.t.db, H.A.tenantId, (tx) =>
      keepReconciliation(tx, {
        tenantId: H.A.tenantId,
        area: "purchasing",
        pairKey: "purchasing:bill_to_po:bills|purchase-orders",
        aLabel: "Bills",
        bLabel: "Purchase orders",
        periodStart: null,
        asOf: "2026-10-31",
        currency: "USD",
        aOpening: null,
        aClosing: "505.0000",
        bOpening: null,
        bClosing: "505.0000",
        difference: "0.0000",
        residual: "0.0000",
        outcome: "explained",
        settings: { config: "bill_to_po", tolerance: "0.01" },
        carriedFromId: null,
        sources: [],
        agentVersionId: null,
        runId: null,
        items: {
          a: [
            {
              ref: "bill-1",
              date: "2026-10-02",
              effect: "410.0000",
              description: null,
              reference: "PO-1",
              carried: false,
              label: null,
            },
            {
              ref: "bill-2",
              date: "2026-10-20",
              effect: "95.0000",
              description: null,
              reference: "PO-2",
              carried: false,
              label: "missing",
            },
          ],
          b: [
            {
              ref: "po-1",
              date: "2026-09-20",
              effect: "410.0000",
              description: null,
              reference: "PO-1",
              carried: false,
              label: null,
            },
            {
              ref: "po-2",
              date: "2026-09-25",
              effect: "95.0000",
              description: null,
              reference: "PO 2",
              carried: false,
              label: "missing",
            },
          ],
        },
        matches: [
          {
            method: "exact",
            status: "accepted",
            a: [0],
            b: [0],
            confidence: "1.000",
            reason: null,
          },
        ],
      }),
    );
  });

  it("shows the reconciliation, its area and what is left", async () => {
    const path = await card("purchasing")();
    const res = await H.call(admin("a"), "GET", path);
    expect(res.status).toBe(200);
    const r = j(res.json).data.reconciliation;
    expect(r).toMatchObject({ area: "purchasing", outcome: "explained", status: "open" });
    expect(r.summary).toContain("2 items left");
    for (const i of r.items) items[i.ref] = i.id;
  });

  it("refuses a match that doesn't add up, and a card naming another area", async () => {
    const path = await card()();
    const bad = await H.call(admin("a"), "POST", path, {
      action: "match",
      input: { aItemIds: [items["bill-2"]], bItemIds: [items["po-1"]] },
    });
    expect(bad.status).toBe(422);
    const elsewhere = await card("bookkeeping")();
    expect((await H.call(admin("a"), "GET", elsewhere)).status).toBe(404);
  });

  it("matches what is left by hand, then signs off", async () => {
    const path = await card("purchasing")();
    const matched = await H.call(admin("a"), "POST", path, {
      action: "match",
      input: {
        aItemIds: [items["bill-2"]],
        bItemIds: [items["po-2"]],
        reason: "Same PO, written two ways",
      },
    });
    expect(matched.status).toBe(200);
    const signed = await H.call(admin("a"), "POST", path, {
      action: "sign_off",
      input: { note: "October checked" },
    });
    expect(signed.status).toBe(200);
    const [row] = await H.t.db.select().from(reconciliation).where(eq(reconciliation.id, recId));
    expect(row).toMatchObject({
      outcome: "balanced",
      status: "signed_off",
      note: "October checked",
    });
    const again = await H.call(admin("a"), "POST", path, { action: "sign_off", input: {} });
    expect(again.status).toBe(422);
  });

  it("is never another client's", async () => {
    const path = await card("purchasing")();
    expect((await H.call(admin("b"), "GET", path)).status).toBe(404);
  });
});
