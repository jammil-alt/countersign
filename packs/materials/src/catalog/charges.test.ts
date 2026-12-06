import { describe, expect, it } from "vitest";
import {
  CHARGE_KINDS,
  type ChargeKind,
  chargeKind,
  chargeStats,
  emptyCharge,
  signedAmount,
  subtotalPct,
  summarizeCharges,
} from "./charges";

describe("chargeKind", () => {
  it.each([
    ["DEL CHG", "local_delivery"],
    ["Delivery", "local_delivery"],
    ["Fuel surch.", "fuel_surcharge"],
    ["FUEL SURCHARGE 4%", "fuel_surcharge"],
    ["Freight", "carrier_shipment"],
    ["LTL freight - out of town", "carrier_shipment"],
    ["UPS Ground", "parcel"],
    ["Pallet", "pallet_fee"],
    ["Crating", "pallet_fee"],
    ["Cut charge", "cutting_handling_fee"],
    ["Handling", "cutting_handling_fee"],
    ["Small order fee", "small_order_fee"],
    ["Under minimum charge", "small_order_fee"],
    ["Restocking fee 15%", "restocking_fee"],
    ["Sales tax", "sales_tax"],
    ["HST", "sales_tax"],
    ["2% early pay discount", "early_pay_discount"],
    ["Promotional discount", "promotional_discount"],
    ["Volume rebate", "promotional_discount"],
    ["Credit memo", "credit_return"],
    ["Return - wrong hinge", "credit_return"],
    ["Credit card fee", "other_charge"],
    ["Environmental fee", "other_charge"],
  ])("%s → %s", (label, kind) => {
    expect(chargeKind(label)).toBe(kind);
  });

  it("reads goods as no charge", () => {
    for (const goods of [
      '3/4" BB/BB BALTIC BIRCH 5X5',
      "Blum 71B3550 hinge",
      "Titebond III 1 gal",
      "#8 x 1-1/4 pan head screw",
      "Trip charge - Zone 1",
      "Sanding discs 5in 120 grit",
    ]) {
      expect(chargeKind(goods)).toBeNull();
    }
  });

  it("classifies the same label the same way every time", () => {
    const first = chargeKind("Fuel surch.", "Freight-In");
    for (let i = 0; i < 5; i++) expect(chargeKind("Fuel surch.", "Freight-In")).toBe(first);
  });

  it("has one entry per kind", () => {
    expect(new Set(CHARGE_KINDS.map((c) => c.kind)).size).toBe(CHARGE_KINDS.length);
  });
});

describe("amounts", () => {
  it("a $60 delivery on a $400 subtotal is 15.0000%", () => {
    expect(subtotalPct("60.00", "400.00")).toBe("15.0000");
  });

  it("has no percentage without a subtotal above zero", () => {
    expect(subtotalPct("60", null)).toBeNull();
    expect(subtotalPct("60", "0")).toBeNull();
  });

  it("keeps credits negative and charges as printed", () => {
    expect(signedAmount("promotional_discount", "25")).toBe("-25.0000");
    expect(signedAmount("credit_return", "-25")).toBe("-25.0000");
    expect(signedAmount("local_delivery", "60")).toBe("60.0000");
  });

  it("drops an empty charge", () => {
    expect(emptyCharge("Delivery - FREE")).toBe(true);
    expect(emptyCharge("Freight included")).toBe(true);
    expect(emptyCharge("Delivery")).toBe(false);
  });
});

describe("summary", () => {
  it("gives count, total, averages and median", () => {
    const s = chargeStats([
      { amount: "60", subtotalPct: "15" },
      { amount: "40", subtotalPct: "5" },
      { amount: "20", subtotalPct: "10" },
      { amount: "30", subtotalPct: null },
    ]);
    expect(s).toEqual({
      count: 4,
      total: "150.0000",
      averageAmount: "37.5000",
      averagePct: "10.0000",
      medianPct: "10.0000",
      withPct: 3,
    });
    expect(
      chargeStats([
        { amount: "1", subtotalPct: "2" },
        { amount: "1", subtotalPct: "5" },
      ]).medianPct,
    ).toBe("3.5000");
  });

  it("groups by vendor and kind, and across vendors", () => {
    const row = (
      vendor: string,
      kind: ChargeKind,
      amount: string,
      pct: string,
      currency = "USD",
    ) => ({
      vendorId: vendor.toLowerCase(),
      vendor,
      kind,
      amount,
      currency,
      subtotalPct: pct,
    });
    const s = summarizeCharges([
      row("Beta", "local_delivery", "50", "10"),
      row("Alpha", "local_delivery", "60", "15"),
      row("Alpha", "promotional_discount", "-10", "-2.5"),
      row("Alpha", "local_delivery", "70", "7", "CAD"),
    ]);
    expect(s.byVendor.map((r) => `${r.vendor}:${r.kind}:${r.currency}:${r.total}`)).toEqual([
      "Alpha:local_delivery:CAD:70.0000",
      "Alpha:local_delivery:USD:60.0000",
      "Alpha:promotional_discount:USD:-10.0000",
      "Beta:local_delivery:USD:50.0000",
    ]);
    // Each currency apart: never added together.
    expect(
      s.allVendors.map((r) => `${r.kind}:${r.currency}:${r.count}:${r.total}:${r.medianPct}`),
    ).toEqual([
      "local_delivery:CAD:1:70.0000:7.0000",
      "local_delivery:USD:2:110.0000:12.5000",
      "promotional_discount:USD:1:-10.0000:-2.5000",
    ]);
  });
});
