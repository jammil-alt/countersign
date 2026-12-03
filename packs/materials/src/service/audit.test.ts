// §1.255: the work-order check on the owner's test pair: the Redline field-service contract and
// its October invoice RTS-240871 (76 work orders, $52,060.78), read into fixtures/service. The
// invoice's planted errors are found, and nothing else is disputed.

import { describe, expect, it } from "vitest";
import { checkServiceInvoice } from "./audit";
import { submitterNotes } from "./tools";
import { cobaltContract, RTS_240871, redlineContract } from "./fixtures.test-helper";
import type { ServiceInvoiceReading, ServiceTicket } from "./reading";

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
    // A second repair at the same Reno ATM within 60 days that replaces another part (paper after a
    // printer head) isn't a warranty repeat (owner's answer key).
    expect(at("RTS-WO-771160")?.findings.map((f) => f.code)).toEqual(["ticket_total"]);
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

// The owner's second contract (Cobalt Field Technologies): premiums that don't stack, flat
// response fees, the trip inside the PM rate, an extended-area fee by city, a union surcharge
// that leaves response fees out, cancellations billed their trip only, serials required.
describe("the work-order check on a contract that works differently", () => {
  const ticket = (
    t: Partial<ServiceTicket> & Pick<ServiceTicket, "number" | "lines">,
  ): ServiceTicket => ({
    kind: "repair",
    responseLevel: "Standard",
    poNumber: null,
    site: {
      street: `100 ${t.number} St`,
      city: "Albany",
      state: "NY",
      zip: "12207",
    },
    model: "SS84",
    serial: `SN-${t.number}`,
    callReceived: "2026-06-03T08:00",
    arrived: "2026-06-03T09:00",
    departed: "2026-06-03T10:00",
    technician: "T",
    description: "Repair",
    damage: null,
    total: t.lines.reduce((s, l) => s + Number(l.amount), 0).toFixed(2),
    ...t,
  });
  const line = (
    charge: ServiceTicket["lines"][number]["charge"],
    description: string,
    qty: string,
    rate: string,
  ) => ({
    description,
    charge,
    qty,
    rate,
    amount: (Number(qty) * Number(rate)).toFixed(2),
  });
  const check = (tickets: ServiceTicket[]) =>
    checkServiceInvoice(
      {
        vendorName: "Cobalt Field Technologies, Inc.",
        invoiceNumber: "CFT-1",
        invoiceDate: "2026-06-16",
        paymentTerms: "Net 30",
        currency: "USD",
        total: tickets.reduce((s, k) => s + Number(k.total), 0).toFixed(2),
        tickets,
        sources: [],
      } as ServiceInvoiceReading,
      cobaltContract(),
    );
  const codes = (r: ReturnType<typeof check>) =>
    r.tickets.map((k) => [k.number, k.findings.map((f) => [f.code, f.dollars])]);

  it("takes the single highest multiplier, never the product", () => {
    // Saturday 2026-06-06 at 20:00, Albany NY: weekend and after hours are both 1.5, so 1.5,
    // $172.50 an hour; then the union surcharge's 18% on it.
    const r = check([
      ticket({
        number: "W1",
        callReceived: "2026-06-06T19:00",
        arrived: "2026-06-06T20:00",
        departed: "2026-06-06T21:00",
        lines: [
          line("labor", "Labor - weekend after-hours", "1", "172.50"),
          line("trip", "Trip charge", "1", "85.00"),
          line("uplift", "Union surcharge 18% (NY)", "1", "31.05"),
        ],
      }),
      ticket({
        number: "W2",
        callReceived: "2026-06-06T19:00",
        arrived: "2026-06-06T20:00",
        departed: "2026-06-06T21:00",
        lines: [
          line("labor", "Labor - weekend after-hours (2.25x)", "1", "258.75"),
          line("trip", "Trip charge", "1", "85.00"),
        ],
      }),
    ]);
    expect(codes(r)).toEqual([
      ["W1", []],
      ["W2", [["labor_rate", "86.25"]]],
    ]);
  });

  it("holds flat response fees to their window, outside the union surcharge", () => {
    const r = check([
      // Emergency in its 2 hours: $175; the 18% covers the labor only ($20.70).
      ticket({
        number: "E1",
        responseLevel: "Emergency (2-hr)",
        callReceived: "2026-06-03T08:00",
        arrived: "2026-06-03T09:30",
        departed: "2026-06-03T10:30",
        lines: [
          line("labor", "Labor", "1", "115.00"),
          line("premium", "Emergency response fee", "1", "175.00"),
          line("trip", "Trip charge", "1", "85.00"),
          line("uplift", "Union surcharge 18% (NY)", "1", "20.70"),
        ],
      }),
      // Priority, arriving 5 hours after the call: no fee; a surcharge on the fee is over too.
      ticket({
        number: "P1",
        responseLevel: "Priority (4-hr)",
        callReceived: "2026-06-03T08:00",
        arrived: "2026-06-03T13:00",
        departed: "2026-06-03T14:00",
        lines: [
          line("labor", "Labor", "1", "115.00"),
          line("premium", "Priority response fee", "1", "95.00"),
          line("trip", "Trip charge", "1", "85.00"),
          line("uplift", "Union surcharge 18% (NY)", "1", "37.80"),
        ],
      }),
    ]);
    expect(codes(r)).toEqual([
      ["E1", []],
      [
        "P1",
        [
          ["premium_not_earned", "95.00"],
          ["uplift_rate", "17.10"],
        ],
      ],
    ]);
  });

  it("keeps the trip inside the PM rate, the area fee to its cities, a cancellation to its trip", () => {
    const r = check([
      // PM in Buffalo: $185 includes the trip; the area fee applies (Buffalo is listed).
      ticket({
        number: "PM1",
        kind: "pm",
        site: { street: "1 Elm St", city: "Buffalo", state: "NY", zip: "14201" },
        lines: [
          line("flat", "PM flat rate - Financial class", "1", "185.00"),
          line("trip", "Trip charge", "1", "85.00"),
          line("fee", "Extended Service Area fee", "1", "65.00"),
          line("uplift", "Union surcharge 18% (NY)", "1", "33.30"),
        ],
      }),
      // An area fee in Albany, which isn't listed.
      ticket({
        number: "A1",
        lines: [
          line("labor", "Labor", "1", "115.00"),
          line("trip", "Trip charge", "1", "85.00"),
          line("fee", "Extended Service Area fee", "1", "65.00"),
          line("uplift", "Union surcharge 18% (NY)", "1", "20.70"),
        ],
      }),
      // Cancelled en route: its trip only, no area fee.
      ticket({
        number: "C1",
        kind: "cancelled",
        site: { street: "2 Oak St", city: "Savannah", state: "GA", zip: "31401" },
        lines: [
          line("trip", "Trip charge (cancelled en route)", "1", "85.00"),
          line("fee", "Extended Service Area fee", "1", "65.00"),
        ],
      }),
    ]);
    expect(codes(r)).toEqual([
      ["PM1", [["trip_in_flat", "85.00"]]],
      ["A1", [["area_fee", "65.00"]]],
      ["C1", [["cancelled_charge", "65.00"]]],
    ]);
  });

  // Owner's test invoices (2026-12-02): Cobalt prints a work order's serial and city only, no
  // street or model; the flat-rate line names the class, and the area fee was read as a trip.
  it("checks a work order printed with its serial and city only", () => {
    const bare = (t: Partial<ServiceTicket> & Pick<ServiceTicket, "number" | "lines">) =>
      ticket({ model: "", site: { street: "", city: "Albany", state: "NY", zip: null }, ...t });
    const r = check([
      // PM in Albany: the class comes from its line, and the union surcharge is 18% of $185.
      bare({
        number: "PM2",
        kind: "pm",
        serial: "SN-PM",
        lines: [
          line(
            "flat",
            "Preventive maintenance flat rate - Financial class (incl. trip + 1.5 hr)",
            "1",
            "185.00",
          ),
          line("uplift", "Union labor surcharge 18% (NY)", "1", "33.30"),
        ],
      }),
      // Savannah's area fee, read as a trip: a fee in its area, not a second trip.
      bare({
        number: "R1",
        serial: "SN-A",
        site: { street: "", city: "Savannah", state: "GA", zip: null },
        lines: [
          line("labor", "Labor - Standard hours", "1", "115.00"),
          line("trip", "Trip charge", "1", "85.00"),
          line("trip", "Extended service area fee", "1", "65.00"),
        ],
      }),
      // Two repairs on other ATMs the same week: not repeats of each other.
      bare({
        number: "R2",
        serial: "SN-B",
        site: { street: "", city: "Savannah", state: "GA", zip: null },
        lines: [
          line("labor", "Labor - Standard hours", "1", "115.00"),
          line("trip", "Trip charge", "1", "85.00"),
        ],
      }),
      // The same serial again within the warranty's days, with no part replaced: not a repeat.
      bare({
        number: "R3",
        serial: "SN-B",
        site: { street: "", city: "Savannah", state: "GA", zip: null },
        callReceived: "2026-06-05T08:00",
        arrived: "2026-06-05T09:00",
        departed: "2026-06-05T10:00",
        lines: [
          line("labor", "Labor - Standard hours", "1", "115.00"),
          line("trip", "Trip charge", "1", "85.00"),
        ],
      }),
    ]);
    expect(codes(r)).toEqual([
      ["PM2", []],
      ["R1", []],
      ["R2", []],
      ["R3", []],
    ]);
    expect(r.tickets[0]?.facts.equipmentClass).toBe("Financial");
    expect(r.tickets[1]?.lines[2]).toMatchObject({ charge: "fee", allowed: "65.00" });
  });

  // Owner, 2026-12-02 (answer key): against the vendor's earlier invoices, a work order billed
  // again and a repair replacing the same part on the same ATM inside the warranty are $0.
  it("disputes a work order billed before, and the same part replaced again in the warranty", () => {
    const pad = (n: string, serial: string, day: string) =>
      ticket({
        number: n,
        serial,
        callReceived: `${day}T08:00`,
        arrived: `${day}T09:00`,
        departed: `${day}T10:00`,
        lines: [
          line("labor", "Labor", "1", "115.00"),
          line("trip", "Trip charge", "1", "85.00"),
          line("uplift", "Union surcharge 18% (NY)", "1", "20.70"),
          { ...line("part", "Encrypting PIN pad", "1", "400.00"), partNumber: "EPP-V6" },
          line("handling", "Parts handling 12%", "1", "48.00"),
        ],
      });
    const earlier = [
      // Billed on CFT-0: the same work order again on this invoice is billed before.
      {
        workOrder: "W-1",
        invoiceNumber: "CFT-0",
        serviceDate: "2026-06-01",
        kind: "repair",
        serial: "SN-X",
        site: {},
        model: null,
        parts: [],
      },
      // The PIN pad on SN-P 20 days before: replaced again is a warranty repeat.
      {
        workOrder: "W-0",
        invoiceNumber: "CFT-0",
        serviceDate: "2026-05-14",
        kind: "repair",
        serial: "SNP",
        site: {},
        model: null,
        parts: ["eppv6"],
      },
    ];
    const r = checkServiceInvoice(
      {
        vendorName: "Cobalt Field Technologies, Inc.",
        invoiceNumber: "CFT-1",
        invoiceDate: "2026-06-16",
        paymentTerms: "Net 30",
        currency: "USD",
        total: "2006.10",
        tickets: [
          pad("W-1", "SN-X", "2026-06-03"),
          pad("W-2", "SN-P", "2026-06-03"),
          pad("W-3", "SN-Q", "2026-06-03"),
        ],
        sources: [],
      } as ServiceInvoiceReading,
      cobaltContract(),
      earlier,
    );
    expect(codes(r)).toEqual([
      ["W-1", [["billed_before", "668.70"]]],
      ["W-2", [["warranty_repeat", "668.70"]]],
      ["W-3", []],
    ]);
    expect(r.tickets[1]?.findings[0]?.title).toBe(
      "W-2 replaces EPP-V6 on the same ATM as W-0 (invoice CFT-0), 20 days earlier",
    );
    expect(r.invoice).toMatchObject({ billed: "2006.10", allowed: "668.70" });
  });

  // Owner's answer key (2026-12-02): the same ATM written two ways on two invoices ("6077 S Mill Rd"
  // and "6077 South Mill Road"; "DN200" and "DN Series 200") is still the same ATM.
  it("finds a repeat on an ATM the invoices write two ways", () => {
    const at = (street: string, model: string) =>
      ticket({
        number: "R-9",
        serial: null,
        model,
        site: { street, city: "Albany", state: "NY", zip: "12207" },
        lines: [
          line("labor", "Labor", "1", "115.00"),
          line("trip", "Trip charge", "1", "85.00"),
          line("uplift", "Union surcharge 18% (NY)", "1", "20.70"),
          { ...line("part", "Pick module assembly", "1", "300.00"), partNumber: "PM-PICK-01" },
          line("handling", "Parts handling 12%", "1", "36.00"),
        ],
      });
    const earlier = [
      {
        workOrder: "R-1",
        invoiceNumber: "CFT-0",
        serviceDate: "2026-05-20",
        kind: "repair",
        serial: null,
        site: { street: "6077 South Mill Road", city: "Albany", state: "NY", zip: "12207" },
        model: "DN Series 200",
        parts: ["pmpick01"],
      },
    ];
    const reading = (t: ServiceTicket) =>
      ({
        vendorName: "Cobalt Field Technologies, Inc.",
        invoiceNumber: "CFT-1",
        invoiceDate: "2026-06-16",
        paymentTerms: "Net 30",
        currency: "USD",
        total: t.total,
        tickets: [t],
        sources: [],
      }) as ServiceInvoiceReading;
    const same = checkServiceInvoice(
      reading(at("6077 S Mill Rd", "DN200")),
      cobaltContract(),
      earlier,
      "DN200 = DN Series 200",
    );
    // (Cobalt's contract asks for serials: these have none.)
    const repeat = (r: ReturnType<typeof check>) =>
      r.tickets.flatMap((k) =>
        k.findings.filter((f) => f.code === "warranty_repeat").map((f) => f.dollars),
      );
    expect(repeat(same)).toEqual(["556.70"]);
    // Without the alias, or at another number on the street, it isn't the same ATM.
    expect(
      repeat(
        checkServiceInvoice(reading(at("6077 S Mill Rd", "DN200")), cobaltContract(), earlier),
      ),
    ).toEqual([]);
    expect(
      repeat(
        checkServiceInvoice(
          reading(at("6079 S Mill Rd", "DN200")),
          cobaltContract(),
          earlier,
          "DN200 = DN Series 200",
        ),
      ),
    ).toEqual([]);
  });

  it("asks for the serial, and refuses a work order billed twice", () => {
    const one = ticket({
      number: "D1",
      serial: null,
      lines: [
        line("labor", "Labor", "1", "115.00"),
        line("trip", "Trip charge", "1", "85.00"),
        line("uplift", "Union surcharge 18% (NY)", "1", "20.70"),
      ],
    });
    const r = check([one, { ...one, serial: "SN-D1" }]);
    expect(codes(r)).toEqual([
      ["D1", [["serial_missing", "0.00"]]],
      ["D1", [["duplicate_ticket", "220.70"]]],
    ]);
    expect(r.invoice).toMatchObject({ billed: "441.40", allowed: "220.70" });
  });
});

describe("the summary for whoever emailed the invoice", () => {
  it("gives the invoice total, each issue, the approved amount, and that billing has it", () => {
    const r = checkServiceInvoice(RTS_240871(), redlineContract());
    const { subject, body } = submitterNotes(r);
    expect(subject).toContain("Invoice RTS-240871 reviewed");
    expect(body).toContain("Invoice total:    $52,060.78");
    expect(body).toMatch(/Approved amount: {2}\$[\d,]+\.\d\d/);
    expect(body).toContain("Issues found (10):");
    expect(body.trim().endsWith("sent to the Billing agent with the correct amounts.")).toBe(true);
  });
});
