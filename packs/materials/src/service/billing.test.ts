// §1.256: billing by the asset register's maintenance plans (owner, 2026-12-02), on rows shaped
// like the owner's register: Full-Service Lease covers everything but damage, Plus and Essential
// cover preventive maintenance, None covers nothing; covered work is $0; removed ATMs and plans
// the step doesn't know go to a person; two ATMs of a model at a site are asked about, then billed
// on the ATM the answer names.

import { dec } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { billingSettings, billingSummary, billWorkOrders, dollars } from "./billing";

const st = billingSettings({
  client_column: "client_id",
  client_name_column: "client_name",
  asset_id_column: "asset_id",
  serial_column: "serial_number",
  ownership_column: "ownership",
});
const asset = (id: string, plan: string, more: Record<string, string> = {}) => ({
  client_id: "C1001",
  client_name: "Old Harbor Federal Credit Union",
  asset_id: id,
  ownership: plan === "Full-Service Lease" ? "Leased" : "Owned",
  status: "Active",
  removed_date: "",
  model: "MX8800",
  serial_number: `SN-${id}`,
  maintenance_plan: plan,
  ...more,
});
// A work order of $200 service and $100 parts, as the contract allows them.
const wo = (number: string, kind: string, damage: string | null = null) => ({
  number,
  kind,
  damage,
  serviceDate: "2026-10-05",
  site: { street: "6106 Cypress Boulevard", city: "Savannah", state: "GA", zip: "31415" },
  model: "MX8800",
  description: damage ? `${damage}: replaced fascia` : "Repair",
  lines: [
    { charge: "labor", description: "Labor", allowed: "200.00" },
    { charge: "part", description: "Fascia", allowed: "90.00" },
    { charge: "handling", description: "Parts handling", allowed: "10.00" },
  ],
});
const amounts = (r: ReturnType<typeof billWorkOrders>, n: string) =>
  r.lines.filter((l) => l.workOrder === n).map((l) => [l.category, l.amount, l.covered]);

describe("billing by maintenance plan", () => {
  it("covers what each plan covers, and bills the rest at cost + 35% + $100", () => {
    const r = billWorkOrders(
      [
        { item: wo("FSL-repair", "repair"), row: asset("A1", "Full-Service Lease") },
        { item: wo("FSL-damage", "repair", "VANDALISM"), row: asset("A2", "Full-Service Lease") },
        { item: wo("PLUS-pm", "pm"), row: asset("A3", "Plus") },
        { item: wo("PLUS-repair", "repair"), row: asset("A4", "Plus") },
        { item: wo("ESS-pm", "pm"), row: asset("A5", "Essential") },
        { item: wo("NONE-pm", "pm"), row: asset("A6", "None") },
      ],
      st,
    );
    // Covered: $0, no fee (the register's terms).
    expect(amounts(r, "FSL-repair")).toEqual([
      ["Parts", "0.00", true],
      ["Service", "0.00", true],
    ]);
    expect(amounts(r, "PLUS-pm")).toEqual(amounts(r, "FSL-repair"));
    expect(amounts(r, "ESS-pm")).toEqual(amounts(r, "FSL-repair"));
    // Billed: parts $100 × 1.35; service $200 × 1.35 + $100.
    const billed = [
      ["Parts", "135.00", false],
      ["Service", "370.00", false],
    ];
    expect(amounts(r, "FSL-damage")).toEqual(billed);
    expect(amounts(r, "PLUS-repair")).toEqual(billed);
    expect(amounts(r, "NONE-pm")).toEqual(billed);
    expect(r.lines.find((l) => l.workOrder === "PLUS-pm")?.plan).toBe("Plus");
    expect(r.exceptions).toEqual([]);
  });

  // Batch 2, CFT-40261: $436.39 allowed ($147.84 parts) bills $689.13 (436.39 × 1.35 + 100),
  // not the $689.12 two separately rounded lines add up to.
  it("rounds the work order once, so its lines add up to cost × 1.35 + $100", () => {
    const item = {
      ...wo("CFT-40261", "repair"),
      lines: [
        { charge: "labor", description: "Labor", allowed: "172.50" },
        { charge: "uplift", description: "Union surcharge", allowed: "31.05" },
        { charge: "trip", description: "Trip", allowed: "85.00" },
        { charge: "part", description: "Rollers", allowed: "132.00" },
        { charge: "handling", description: "Handling", allowed: "15.84" },
      ],
    };
    const r = billWorkOrders([{ item, row: asset("A9", "Plus") }], st);
    expect(amounts(r, "CFT-40261")).toEqual([
      ["Parts", "199.58", false],
      ["Service", "489.55", false],
    ]);
    expect(r.lines.find((l) => l.category === "Service")?.markup).toBe("101.00");
  });

  it("leaves a removed ATM's work and an unknown plan to a person", () => {
    const r = billWorkOrders(
      [
        {
          item: wo("REMOVED", "repair"),
          row: asset("A7", "Plus", { status: "Removed", removed_date: "2026-09-01" }),
        },
        { item: wo("GOLD", "repair"), row: asset("A8", "Gold") },
      ],
      st,
    );
    expect(r.lines).toEqual([]);
    expect(r.exceptions.map((e) => [e.workOrder, e.reason])).toEqual([
      ["REMOVED", "the asset list has A7 as removed on 2026-09-01"],
      ["GOLD", 'its maintenance plan "Gold" isn\'t one the step knows how to bill'],
    ]);
  });

  // Owner's answer key (2026-12-02): work after a lease's end is a person's call.
  it("leaves work after a lease ended to a person", () => {
    const r = billWorkOrders(
      [
        {
          item: wo("ENDED", "repair"),
          row: asset("A9", "Full-Service Lease", { lease_end: "2026-09-09" }),
        },
        {
          item: wo("RUNNING", "repair"),
          row: asset("A10", "Full-Service Lease", { lease_end: "2028-09-09" }),
        },
      ],
      st,
    );
    expect(r.exceptions.map((e) => [e.workOrder, e.reason])).toEqual([
      [
        "ENDED",
        "the lease on A9 ended on 2026-09-09, before the work on 2026-10-05: who covers it is for a person",
      ],
    ]);
    expect(r.lines.map((l) => l.workOrder)).toEqual(["RUNNING", "RUNNING"]);
  });

  // Owner, 2026-12-02: same store, same model: the vendor (or the owner) says which ATM.
  it("holds twins back with a question, then bills each on the ATM the answer names", () => {
    const twins = (n: string, rows: Record<string, string>[]) => ({
      item: wo(n, "repair"),
      reason: "2 rows at the site are model MX8800, and the item names no asset tag",
      candidates: rows.map((row, i) => ({ rowNo: i + 1, row })),
    });
    const both = [
      twins("TWIN-1", [asset("B1", "Plus"), asset("B2", "Plus")]),
      twins("TWIN-2", [asset("B3", "Plus"), asset("B4", "Full-Service Lease")]),
    ];
    const first = billWorkOrders([], st, both);
    expect(first.lines).toEqual([]);
    expect(first.exceptions).toEqual([]);
    expect(first.twins.map((t) => t.question)).toEqual([
      "TWIN-1, 2026-10-05, 6106 Cypress Boulevard, Savannah, GA 31415, MX8800: B1 (serial SN-B1), or B2 (serial SN-B2)",
      "TWIN-2, 2026-10-05, 6106 Cypress Boulevard, Savannah, GA 31415, MX8800: B3 (serial SN-B3), or B4 (serial SN-B4)",
    ]);
    // The vendor named TWIN-2's ATM by serial; TWIN-1's answer names neither.
    const answered = billWorkOrders([], st, first.twins, [
      ["TWIN-2 was serial sn b4", "TWIN-1: the one by the door"],
      undefined,
    ]);
    expect(answered.lines.map((l) => [l.workOrder, l.assetId, l.amount])).toEqual([
      ["TWIN-2", "B4", "0.00"],
      ["TWIN-2", "B4", "0.00"],
    ]);
    expect(answered.exceptions.map((e) => [e.workOrder, e.reason])).toEqual([
      [
        "TWIN-1",
        "2 rows at the site are model MX8800, and the item names no asset tag; the answer didn't name one of its ATMs, so a person picks it",
      ],
    ]);
    // One twin: an answer that names only its ATM is enough.
    const one = billWorkOrders([], st, [both[0] as (typeof both)[0]], ["It was serial SN-B2"]);
    expect(one.lines[0]?.assetId).toBe("B2");
  });
});

describe("the billing summary for whoever sent the invoice", () => {
  it("lists the bills by customer, the total, and the cost of the work a plan covers", () => {
    const r = billWorkOrders(
      [
        { item: wo("FSL-repair", "repair"), row: asset("A1", "Full-Service Lease") },
        { item: wo("PLUS-pm", "pm"), row: asset("A3", "Plus") },
        { item: wo("PLUS-repair", "repair"), row: asset("A4", "Plus") },
        {
          item: wo("NONE-pm", "pm"),
          row: asset("A6", "None", { client_id: "C2002", client_name: "Peak Fresh Grocers" }),
        },
      ],
      st,
      [
        {
          item: { ...wo("TWIN-1", "repair"), allowed: "300.00" },
          reason: "2 rows at the site are model MX8800",
          candidates: [
            { rowNo: 7, row: asset("B1", "None") },
            { rowNo: 8, row: asset("B2", "None") },
          ],
        },
        {
          item: { ...wo("NOWHERE", "repair"), allowed: "250.00" },
          reason: "no row is at 1 Nowhere St",
          candidates: [],
        },
      ],
    );
    const s = billingSummary(r);
    expect(s.billed).toBe("1010.00");
    expect(s.notBillableCost).toBe("600.00");
    expect(s.notBillableWorkOrders).toBe(2);
    expect(s.text).toContain("Bills to create now: 2 customers, $1,010.00 in all");
    expect(s.text).toContain("- Old Harbor Federal Credit Union (C1001): $505.00, 1 work order");
    expect(s.text).toContain("- Peak Fresh Grocers (C2002): $505.00, 1 work order");
    // How the invoice adds up: every work order's cost, billed, covered, or not billed yet.
    expect(s.text).toContain(
      "Our cost from the vendor: $1,750.00 for 6 work orders in this email.",
    );
    expect(s.text).toContain(
      "- Billed now: 2 work orders. Cost $600.00 + markup $210.00 + service fees $200.00 = $1,010.00",
    );
    expect(s.text).toContain(
      "- Covered by the customer's plan: 2 work orders, costing $600.00. Not billable",
    );
    expect(s.text).toContain("- Waiting on which ATM: 1 work order, costing $300.00.");
    expect(s.text).toContain("- Held for a person: 1 work order, costing $250.00.");
    expect(s.text).toContain("We've asked the vendor which ATM it serviced");
    expect(s.text).toContain("- TWIN-1, 2026-10-05");
    expect(s.text).toContain("- NOWHERE: no row is at 1 Nowhere St");
  });

  it("formats dollars with separators, without floats", () => {
    expect(dollars(dec("1234567.005"))).toBe("$1,234,567.01");
    expect(dollars(dec("-12.5"))).toBe("-$12.50");
  });
});
