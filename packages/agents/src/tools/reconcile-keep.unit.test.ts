// Reconcile and save (owner, 2026-11-28): each pair saved under the area that owns it, with its
// items and matches, leftovers carried in from the pair's last sign-off; nothing saved on a test
// run or for a pair that couldn't be compared.
import { describe, expect, it } from "vitest";
import {
  type CarriedPair,
  type KeepRecord,
  keepReconciliations,
  RECONCILE_KEEP_TOOL,
  reconcileKeepTool,
  reconcilePairKey,
} from "./reconcile";

function fakePort(carried: CarriedPair | null = null) {
  const kept: KeepRecord[] = [];
  const asked: { area: string; pairKey: string; asOf: string }[] = [];
  return {
    kept,
    asked,
    port: {
      async carried(_t: string, area: string, pairKey: string, asOf: string) {
        asked.push({ area, pairKey, asOf });
        return carried;
      },
      async keep(_t: string, record: KeepRecord) {
        kept.push(record);
        return `rec-${kept.length}`;
      },
    },
  };
}

const ctx = (mode: "live" | "test" = "live") => ({
  tenantId: "t1",
  agentVersionId: "v1",
  runId: "r1",
  mode,
  settings: {},
});

const bills = {
  name: "Bills",
  rows: [
    { id: "bill-1", date: "2026-11-02", amount: "410.00", reference: "PO-7781" },
    { id: "bill-2", date: "2026-11-03", amount: "95.00", reference: "PO-7790" },
  ],
};
const orders = {
  name: "Purchase orders",
  rows: [{ id: "po-7781", date: "2026-10-20", amount: "410.00", reference: "PO-7781" }],
};

describe("reconcile.keep", () => {
  it("saves each pair under the area that owns it, with its items and matches", async () => {
    const f = fakePort();
    const out = await keepReconciliations({ config: "bill_to_po", sides: [bills, orders] }, ctx(), {
      reconciliations: f.port,
    });
    expect(out.area).toBe("purchasing");
    expect(out.recorded).toBe(true);
    expect(out.kept).toEqual([
      {
        pair: "Bills / Purchase orders",
        pairKey: "purchasing:bill_to_po:bills|purchase-orders",
        reconciliationId: "rec-1",
        status: "explained",
        problem: null,
      },
    ]);
    const r = f.kept[0] as KeepRecord;
    expect(r).toMatchObject({
      area: "purchasing",
      asOf: "2026-11-03",
      aClosing: "505.0000",
      bClosing: "410.0000",
      difference: "95.0000",
      residual: "0.0000",
      outcome: "explained",
      agentVersionId: "v1",
      runId: "r1",
    });
    expect(r.items.a.map((i) => [i.ref, i.label])).toEqual([
      ["bill-1", null],
      ["bill-2", "timing"],
    ]);
    expect(r.matches).toEqual([
      expect.objectContaining({ method: "exact", status: "accepted", a: [0], b: [0] }),
    ]);
    expect(r.sources).toEqual(["bill-1", "bill-2", "po-7781"]);
  });

  it("needs the step to say who owns invoices in two systems", async () => {
    const f = fakePort();
    await expect(
      keepReconciliations({ config: "invoice_two_systems", sides: [bills, orders] }, ctx(), {
        reconciliations: f.port,
      }),
    ).rejects.toThrow("say which area owns these reconciliations");
    const out = await keepReconciliations(
      { config: "invoice_two_systems", area: "receivables", sides: [bills, orders] },
      ctx(),
      { reconciliations: f.port },
    );
    expect(f.kept[0]?.area).toBe("receivables");
    expect(out.kept[0]?.pairKey).toBe(
      reconcilePairKey("receivables", "invoice_two_systems", "Bills", "Purchase orders"),
    );
  });

  it("carries in last time's leftovers, which can match this time's items", async () => {
    const f = fakePort({
      fromId: "rec-prev",
      items: [
        {
          side: "a",
          ref: "dep-in-transit",
          date: "2026-10-31",
          effect: "250.00",
          reference: null,
          description: "Deposit",
        },
      ],
    });
    const out = await keepReconciliations(
      {
        sides: [
          { name: "Bank", rows: [] },
          { name: "Books", rows: [{ id: "g9", date: "2026-11-02", amount: "250.00" }] },
        ],
      },
      ctx(),
      { reconciliations: f.port },
    );
    expect(f.asked).toEqual([
      { area: "bookkeeping", pairKey: "bookkeeping:bank_to_ledger:bank|books", asOf: "2026-11-02" },
    ]);
    const r = f.kept[0] as KeepRecord;
    expect(r.carriedFromId).toBe("rec-prev");
    expect(r.items.a).toEqual([
      expect.objectContaining({ ref: "dep-in-transit", carried: true, label: null }),
    ]);
    expect(r.matches).toHaveLength(1);
    expect(out.sources).toContain("rec-prev");
  });

  it("saves nothing on a test run, or for a pair that couldn't be compared", async () => {
    const f = fakePort();
    const test = await keepReconciliations(
      { config: "bill_to_po", sides: [bills, orders] },
      ctx("test"),
      {
        reconciliations: f.port,
      },
    );
    expect(test.recorded).toBe(false);
    expect(test.kept[0]?.reconciliationId).toBeNull();
    const broken = await keepReconciliations(
      {
        config: "bill_to_po",
        sides: [{ ...bills, opening: "0", closing: "1" }, orders],
      },
      ctx(),
      { reconciliations: f.port },
    );
    expect(broken.kept[0]).toMatchObject({ status: "incomplete", reconciliationId: null });
    expect(f.kept).toHaveLength(0);
  });

  it("is a Save to our own records, never a write to the client's tools", () => {
    expect(reconcileKeepTool.spec.id).toBe(RECONCILE_KEEP_TOOL);
    expect(reconcileKeepTool.spec.sideEffect).toBe("internal");
  });
});
