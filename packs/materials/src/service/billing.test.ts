// §1.256: billing by the asset register's maintenance plans (owner, 2026-12-02), on rows shaped
// like the owner's register: Full-Service Lease covers everything but damage, Plus and Essential
// cover preventive maintenance, None covers nothing; covered work is $0; removed ATMs and plans
// the step doesn't know go to a person; two ATMs of a model at a site that bill alike are billed.

import { describe, expect, it } from "vitest";
import { billingSettings, billWorkOrders } from "./billing";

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

  it("bills twins that bill alike, naming both, and asks about twins that don't", () => {
    const twins = (rows: Record<string, string>[]) => ({
      item: wo("TWIN", "repair"),
      reason: "2 rows at the site are model MX8800, and the item names no asset tag",
      candidates: rows.map((row, i) => ({ rowNo: i + 1, row })),
    });
    const alike = billWorkOrders([], st, [twins([asset("B1", "Plus"), asset("B2", "Plus")])]);
    expect(alike.exceptions).toEqual([]);
    expect(alike.lines[0]).toMatchObject({ assetId: "B1 or B2", serial: null, amount: "135.00" });
    const differ = billWorkOrders([], st, [
      twins([asset("B3", "Plus"), asset("B4", "Full-Service Lease")]),
    ]);
    expect(differ.lines).toEqual([]);
    expect(differ.exceptions[0]?.reason).toBe(
      "2 rows at the site are model MX8800, and the item names no asset tag; they bill differently, so a person picks the ATM",
    );
  });
});
