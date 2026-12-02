// §1.256: the pieces the two agents are built from, chained as they will run, on the owner's test
// invoice. The Invoice review agent: Check a service invoice (its answer handed on as JSON). The
// Billing agent: Match to a table against an asset list as a Google Sheet reads it (addresses and
// models written another way), Bill work orders by asset class, Write table's CSV by client.

import { writeTableFile } from "@countersign/connectors";
import { addressKey, aliasGroups, matchTable } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { checkServiceInvoice } from "./audit";
import { billingSettings, billWorkOrders } from "./billing";
import { RTS_240871, redlineContract } from "./fixtures.test-helper";
import { ServiceCheckOut } from "./reading";

// The asset list another way round: words for abbreviations, a model with its dash dropped.
const longhand = (street: string) =>
  street
    .replace(/\bPkwy\b/, "Parkway")
    .replace(/\bBlvd\b/, "Boulevard")
    .replace(/\bAve\b/, "Avenue")
    .replace(/^(\d+) W /, "$1 West ");

describe("the review and billing pieces together", () => {
  // The hand-off carries the check's answer as JSON; the billing side reads it back.
  const check = ServiceCheckOut.parse(
    JSON.parse(JSON.stringify(checkServiceInvoice(RTS_240871(), redlineContract()))),
  );
  const sites = new Map<string, (typeof check.tickets)[number]>();
  // One row per ATM: the same site and model however the invoice writes them.
  const aliases = aliasGroups("DN250V = DN Series 250V; SS84 = SelfServ 84");
  const modelKey = (m: string) => {
    const c = m.toLowerCase().replace(/[^a-z0-9]/g, "");
    const g = aliases.find((x) => x.some((a) => a.toLowerCase().replace(/[^a-z0-9]/g, "") === c));
    return g ? (g[0] as string) : c;
  };
  for (const t of check.tickets) {
    const a = addressKey(t.site);
    const key = `${a.number}|${a.street}|${a.zip}|${modelKey(t.model)}`;
    if (!sites.has(key)) sites.set(key, t);
  }
  // One row per ATM: customers by state, every other one leased; one ATM left off the list.
  const missing = "RTS-WO-771529";
  const sheet = [
    ["Asset ID", "Client ID", "Client", "Serial", "Address", "Manufacturer", "Model", "Ownership"],
    ...[...sites.values()]
      .filter((t) => t.number !== missing)
      .map((t, i) => [
        `A-${i + 1}`,
        t.site.state === "CA" ? "C-300" : t.site.state === "TX" ? "C-100" : "C-200",
        t.site.state === "CA"
          ? "Pacific Bank"
          : t.site.state === "TX"
            ? "Lone Star CU"
            : "Midwest Retail",
        "",
        `${longhand(t.site.street)}, ${t.site.city}, ${t.site.state} ${t.site.zip}`,
        "",
        t.model.replace("-", ""),
        i % 2 === 0 ? "Leased" : "Owned",
      ]),
  ];

  it("matches the work orders to the asset list, and names the one it can't", () => {
    const m = matchTable(check.tickets, sheet, {
      address: { item: "site", table: ["Address"] },
      model: { item: "model", table: "Model" },
      aliases,
    });
    expect(m.unmatched.map((u) => [u.item.number, u.reason])).toEqual([
      [missing, "no row is at 1222 Elm Ave"],
    ]);
    expect(m.matched).toHaveLength(75);
  });

  it("prices them by asset class and writes the CSV by customer", () => {
    const m = matchTable(check.tickets, sheet, {
      address: { item: "site", table: ["Address"] },
      model: { item: "model", table: "Model" },
      aliases,
    });
    const bill = billWorkOrders(m.matched, billingSettings({}));
    expect(bill.clients.map((c) => c.clientId)).toEqual(["C-100", "C-200", "C-300"]);
    // Every work order bills a Service line with the $100 fee; those with parts a Parts line too.
    const service = bill.lines.filter((l) => l.category === "Service");
    expect(service).toHaveLength(75);
    expect(service.every((l) => l.serviceFee === "100.00")).toBe(true);
    // A leased PM is covered: $0 plus the fee. An owned repair: its corrected cost + 35% + $100.
    const leasedPm = service.find((l) => l.workKind === "pm" && l.ownership === "leased");
    expect(leasedPm).toMatchObject({ markup: "0.00", amount: "100.00" });
    const capped = bill.lines.filter((l) => l.workOrder === "RTS-WO-771610");
    const ticket = check.tickets.find((t) => t.number === "RTS-WO-771610");
    const cost = (cat: "Parts" | "Service") =>
      ticket?.lines
        .filter((l) => (["part", "handling"].includes(l.charge) ? "Parts" : "Service") === cat)
        .reduce((s, l) => s + Number(l.allowed), 0)
        .toFixed(2);
    // Its corrected labor ($315, not $318.95) is what it costs.
    expect(capped.find((l) => l.category === "Service")?.cost).toBe(cost("Service"));
    expect(capped.find((l) => l.category === "Parts")?.cost).toBe(cost("Parts"));
    for (const l of capped) {
      const fee = l.category === "Service" ? 100 : 0;
      const covered = l.ownership === "leased" && l.workKind === "pm";
      expect(Number(l.amount)).toBeCloseTo(covered ? fee : Number(l.cost) * 1.35 + fee, 2);
    }

    const csv = new TextDecoder().decode(
      writeTableFile(
        bill.lines as unknown as Record<string, unknown>[],
        [
          { field: "clientId", headers: ["Client ID"], type: "text" },
          { field: "clientName", headers: ["Client"], type: "text" },
          { field: "serviceDate", headers: ["Service date"], type: "date" },
          { field: "workOrder", headers: ["Work order"], type: "text" },
          { field: "address", headers: ["Address"], type: "text" },
          { field: "model", headers: ["Model"], type: "text" },
          { field: "category", headers: ["Parts or service"], type: "text" },
          { field: "description", headers: ["Description"], type: "text" },
          { field: "amount", headers: ["Amount"], type: "money" },
        ],
        "csv",
      ).bytes,
    );
    const rows = csv.trim().split(/\r?\n/);
    expect(rows[0]).toBe(
      "Client ID,Client,Service date,Work order,Address,Model,Parts or service,Description,Amount",
    );
    const ids = rows.slice(1).map((r) => r.split(",")[0]);
    expect(ids).toEqual([...ids].sort());
    expect(rows).toHaveLength(bill.lines.length + 1);
  });

  it("bills work orders read back from a .json file, their nested fields as JSON text", () => {
    // Read table gives a .json file's nested fields (site, lines) as JSON text.
    const asRead = check.tickets.map((t) =>
      Object.fromEntries(
        Object.entries(t).map(([k, v]) => [
          k,
          v !== null && typeof v === "object" ? JSON.stringify(v) : v,
        ]),
      ),
    );
    const keys = {
      address: { item: "site", table: ["Address"] },
      model: { item: "model", table: "Model" },
      aliases,
    };
    const fromFile = matchTable(asRead, sheet, keys);
    const direct = matchTable(check.tickets, sheet, keys);
    expect(fromFile.matched).toHaveLength(direct.matched.length);
    const a = billWorkOrders(fromFile.matched, billingSettings({}));
    const b = billWorkOrders(direct.matched, billingSettings({}));
    expect(a.clients).toEqual(b.clients);
  });
});
