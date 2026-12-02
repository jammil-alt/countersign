// §1.255: the work-order check on the owner's test pair: the Redline field-service contract and
// its October invoice RTS-240871 (76 work orders, $52,060.78), read into fixtures/service. The
// invoice's planted errors are found, and nothing else is disputed.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveRateRules } from "../contracts/store";
import type { ServiceTerms } from "../schema";
import { checkServiceInvoice, type ServiceContract } from "./audit";
import { ServiceInvoiceReading } from "./reading";

const fixture = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../fixtures/service/${name}`, import.meta.url), "utf8"),
  );

export function redlineContract(): ServiceContract {
  const c = fixture("RTS-KAS-0425.contract.json");
  const rows = (c.items as { name: string; listPrice: string }[]).map((it, i) => ({
    sku: null,
    name: it.name,
    vendorItemId: `vi-${i}`,
  }));
  const prices = (c.items as { name: string; listPrice: string }[]).map((it, i) => ({
    vendorItemId: `vi-${i}`,
    name: it.name,
    sku: null,
    price: it.listPrice,
  }));
  return {
    id: "c-redline",
    name: c.contract.name,
    currency: "USD",
    netDays: 45,
    terms: c.contract.serviceTerms as ServiceTerms,
    rateRules: resolveRateRules(c.contract.rateRules, rows).rules,
    multiplierCap: c.contract.multiplierCap,
    prices,
  };
}

export const RTS_240871 = () => ServiceInvoiceReading.parse(fixture("RTS-240871.reading.json"));

describe("the work-order check", () => {
  const r = checkServiceInvoice(RTS_240871(), redlineContract());
  const warnings = r.tickets.flatMap((k) =>
    k.findings.filter((f) => f.severity === "warning").map((f) => [k.number, f.code, f.dollars]),
  );

  it("finds the invoice's billing errors, and disputes nothing else", () => {
    expect(warnings).toEqual([
      // Weekend after-hours is 1.5 × 1.35 = 2.025, held to the 2.0 cap: $210, not $212.63.
      ["RTS-WO-771610", "labor_rate", "3.95"],
      // $115 an hour, and California's 20% worked on it.
      ["RTS-WO-771457", "labor_rate", "10.00"],
      ["RTS-WO-771457", "uplift_rate", "2.00"],
      // Arrived 5 hours after a Same-Day call: no premium, and none in Illinois's 15%.
      ["RTS-WO-771801", "premium_not_earned", "65.63"],
      ["RTS-WO-771801", "uplift_rate", "9.84"],
      // $1,962.72 with no PO: the part over $1,500 waits for one.
      ["RTS-WO-771675", "needs_po", "462.72"],
      // Houston is Zone 1.
      ["RTS-WO-770673", "trip_rate", "45.00"],
      // Its lines come to $10 less than its total.
      ["RTS-WO-771160", "ticket_total", "10.00"],
      // Handling at 20%, not 18%.
      ["RTS-WO-770843", "handling_rate", "11.20"],
      // Texas has no prevailing wage.
      ["RTS-WO-771343", "uplift_not_allowed", "60.87"],
    ]);
    expect(r.counts).toMatchObject({ tickets: 76, withFindings: 8 });
    expect(r.findings).toEqual([]);
  });

  it("keeps the corrected amount of each work order and the invoice", () => {
    expect(r.invoice).toMatchObject({
      billed: "52060.78",
      allowed: "51842.29",
      overbilled: "218.49",
      held: "462.72",
      payable: "51379.57",
    });
    const k = r.tickets.find((x) => x.number === "RTS-WO-771610");
    expect(k).toMatchObject({
      billed: "930.01",
      allowed: "926.06",
      serviceDate: "2026-10-03",
      facts: {
        zone: "Zone 2",
        weekend: true,
        afterHours: true,
        billableHours: "1.5",
        laborFactor: "2",
      },
    });
    expect(k?.lines[0]).toMatchObject({ amount: "318.95", expected: "210.00", allowed: "315.00" });
  });

  it("reads each work order's facts from its times, site and model", () => {
    const at = (n: string) => r.tickets.find((x) => x.number === n);
    // Emergency in Peoria within its 2 hours: Zone 2's trip at 1.5 times, $210.
    expect(at("RTS-WO-770998")).toMatchObject({
      facts: { level: "Emergency", windowMet: true, zone: "Zone 2" },
      lines: expect.arrayContaining([
        expect.objectContaining({ charge: "trip", expected: "210.00" }),
      ]),
    });
    // A Retail-class PM in Los Angeles: $110, then California's 20% on it and the trip.
    expect(at("RTS-WO-770728")).toMatchObject({
      facts: { equipmentClass: "Retail", zone: "Zone 1" },
      findings: [],
    });
    // A cancelled emergency dispatch bills its plain trip and fuel only.
    expect(at("RTS-WO-770410")).toMatchObject({
      billed: "103.50",
      allowed: "103.50",
      findings: [],
    });
    // A second repair at the same Reno ATM within 60 days is noted for a person.
    expect(at("RTS-WO-771160")?.findings.map((f) => f.code)).toEqual([
      "ticket_total",
      "possible_repeat",
    ]);
  });

  it("holds a holiday and the cap, and says when times are missing", () => {
    const one = RTS_240871();
    const base = one.tickets.find((x) => x.number === "RTS-WO-771397");
    if (!base) throw new Error("fixture");
    // Thanksgiving 2026, a Thursday, at 20:15: holiday 2.0 × after-hours 1.35, held to 2.0.
    const holiday = {
      ...base,
      callReceived: "2026-11-26T19:00",
      arrived: "2026-11-26T20:15",
      departed: "2026-11-26T21:29",
      lines: [
        {
          description: "Labor - Holiday",
          charge: "labor" as const,
          qty: "1.50",
          rate: "210.00",
          amount: "315.00",
        },
      ],
      total: "315.00",
    };
    const noTimes = {
      ...base,
      number: "WO-X",
      site: { ...base.site, street: "1 Other St" },
      arrived: null,
      departed: null,
    };
    const r2 = checkServiceInvoice(
      { ...one, total: "932.94", tickets: [holiday, noTimes] },
      redlineContract(),
    );
    expect(r2.tickets[0]).toMatchObject({
      facts: { holiday: true, afterHours: true, laborFactor: "2" },
      findings: [],
    });
    expect(r2.tickets[1]?.findings.map((f) => f.code)).toEqual(["times_missing"]);
  });
});
