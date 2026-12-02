// §1.104: the contract rules as pure functions: which contract holds on a day, the agreed price
// per standard unit (never across units without a conversion: invariant 7), reading payment
// terms, each rule at its edge, and one dedupe key per alert as the decision says.

import { describe, expect, it } from "vitest";
import type { RateRule } from "../schema";
import {
  agreedPriceStd,
  type ContractTerms,
  checkContract,
  contractDedupeKey,
  contractOn,
  contractVariance,
  type InvoiceTerms,
  readTerms,
  termsMismatch,
} from "./contract";
import { dedupeKey, type Observation } from "./rules";

const C: ContractTerms = {
  id: "c-2027",
  vendorId: "v1",
  name: "2027 supply agreement",
  effectiveFrom: "2027-01-01",
  effectiveTo: "2027-12-31",
  paymentTerms: "2% 10, net 30",
  netDays: 30,
  earlyPayDiscountPct: "2.00",
  earlyPayDays: 10,
  freight: "included",
  minOrderAmount: null,
  currency: "USD",
  documentId: "doc-contract",
  sources: ["doc-contract"],
};

const INVOICE: InvoiceTerms = {
  documentId: "doc-1",
  extractionId: "x-1",
  invoiceNumber: "20501",
  invoiceDate: "2027-02-01",
  dueDate: "2027-03-03",
  paymentTerms: "2% 10, Net 30",
  freight: "0.0000",
  currency: "USD",
};

const obs = (o: Partial<Observation> = {}): Observation => ({
  id: "o1",
  catalogItemId: "item-bb",
  vendorId: "v1",
  observedOn: "2027-02-01",
  unitPriceStd: "62.5000",
  qtyStd: "20.0000",
  standardUom: "sheet",
  docLineId: "l1",
  ...o,
});

const names = { item: "Baltic birch 3/4in", vendor: () => "Northline" };
const BUNDLE = {
  vendorItemId: "vi1",
  catalogItemId: "item-bb",
  price: "300.0000",
  vendorUom: "bundle",
  stdPerVendorUom: "5.0000",
};

describe("which contract holds", () => {
  const next: ContractTerms = {
    ...C,
    id: "c-2028",
    effectiveFrom: "2028-01-01",
    effectiveTo: null,
  };
  it("takes the latest to start on or before the day, not yet ended", () => {
    expect(contractOn([C, next], "2027-01-01")?.id).toBe("c-2027");
    expect(contractOn([C, next], "2027-12-31")?.id).toBe("c-2027");
    expect(contractOn([C, next], "2030-06-01")?.id).toBe("c-2028");
    expect(contractOn([C], "2026-12-31")).toBeNull();
    expect(contractOn([C], "2028-01-01")).toBeNull();
  });
});

describe("the agreed price per standard unit", () => {
  it("uses the price in the item's unit, else the vendor's pack, else nothing", () => {
    expect(agreedPriceStd(BUNDLE, "sheet")?.toString()).toBe("60");
    expect(agreedPriceStd({ ...BUNDLE, vendorUom: "sheet" }, "sheet")?.toString()).toBe("300");
    expect(agreedPriceStd({ ...BUNDLE, vendorUom: null }, "sheet")?.toString()).toBe("300");
    expect(agreedPriceStd({ ...BUNDLE, stdPerVendorUom: null }, "sheet")).toBeNull();
  });
});

describe("reading payment terms", () => {
  it("reads the usual spellings and nothing else", () => {
    expect(readTerms("Net 30")).toEqual({ netDays: 30, discountPct: null, discountDays: null });
    expect(readTerms("N30").netDays).toBe(30);
    expect(readTerms("2% 10, net 30")).toEqual({
      netDays: 30,
      discountPct: "2.00",
      discountDays: 10,
    });
    expect(readTerms("2/10 Net 30")).toEqual({
      netDays: 30,
      discountPct: "2.00",
      discountDays: 10,
    });
    expect(readTerms("Due on receipt").netDays).toBe(0);
    expect(readTerms("Payable at our convenience")).toEqual({
      netDays: null,
      discountPct: null,
      discountDays: null,
    });
    expect(readTerms(null).netDays).toBeNull();
  });

  it("reads net days with a dash or slash, and stays quick on long text", () => {
    expect(readTerms("Net-30").netDays).toBe(30);
    expect(readTerms("net / 45").netDays).toBe(45);
    const started = Date.now();
    expect(readTerms(`n${" ".repeat(50_000)}x`).netDays).toBeNull();
    expect(Date.now() - started).toBeLessThan(100);
  });
});

describe("the contract rules", () => {
  it("raises above_contract from a cent over on the invoice, with the dollars", () => {
    const a = contractVariance(obs(), BUNDLE, C, names);
    expect(a).toMatchObject({
      kind: "above_contract",
      severity: "warning",
      dollarImpact: "50.0000",
    });
    expect(a?.evidence).toEqual(expect.arrayContaining(["o1", "l1", "vi1", "c-2027"]));
    expect(contractVariance(obs({ unitPriceStd: "60.0000" }), BUNDLE, C, names)).toBeNull();
    expect(
      contractVariance(obs({ unitPriceStd: "60.0004", qtyStd: "1" }), BUNDLE, C, names),
    ).toBeNull();
    // No conversion from the vendor's pack: never compared (invariant 7).
    expect(contractVariance(obs(), { ...BUNDLE, stdPerVendorUom: null }, C, names)).toBeNull();
  });

  it("notes a price below the agreed one as a saving (owner: every variance)", () => {
    const b = contractVariance(obs({ unitPriceStd: "59.0000" }), BUNDLE, C, names);
    expect(b).toMatchObject({
      kind: "below_contract",
      severity: "info",
      dollarImpact: "-20.0000",
      facts: { direction: "below", withinTolerance: false },
    });
    expect(b?.title).toBe("Baltic birch 3/4in below the agreed price at Northline");
  });

  it("notes a variance within the item's tolerance as within tolerance, either way", () => {
    // $1.50 a bundle is $0.30 a sheet; 1% of $60 is $0.60: the larger allowance holds.
    const tol = { ...BUNDLE, toleranceAmount: "1.5000", tolerancePct: "1.00" };
    const up = contractVariance(obs({ unitPriceStd: "60.5000" }), tol, C, names);
    expect(up).toMatchObject({
      kind: "within_tolerance",
      severity: "info",
      dollarImpact: "10.0000",
      facts: { direction: "above", withinTolerance: true, tolerance: "0.6000" },
    });
    expect(up?.title).toContain("within tolerance");
    const down = contractVariance(obs({ unitPriceStd: "59.4000" }), tol, C, names);
    expect(down).toMatchObject({ kind: "within_tolerance", facts: { direction: "below" } });
    // Past the allowance: the variance itself.
    expect(contractVariance(obs({ unitPriceStd: "60.6100" }), tol, C, names)?.kind).toBe(
      "above_contract",
    );
    // An amount alone, through the pack: $5 a bundle is $1 a sheet.
    const amount = { ...BUNDLE, toleranceAmount: "5" };
    expect(contractVariance(obs({ unitPriceStd: "61.0000" }), amount, C, names)?.kind).toBe(
      "within_tolerance",
    );
    // No tolerance: the one-cent rule as before.
    expect(contractVariance(obs({ unitPriceStd: "60.0100" }), BUNDLE, C, names)?.kind).toBe(
      "above_contract",
    );
  });

  it("finds terms that differ, and none where the invoice says nothing", () => {
    expect(
      termsMismatch({ vendorId: "v1", vendorName: "Northline", contract: C, invoice: INVOICE }),
    ).toEqual([]);
    const sooner = termsMismatch({
      vendorId: "v1",
      vendorName: "Northline",
      contract: C,
      invoice: { ...INVOICE, paymentTerms: null, dueDate: "2027-02-16" },
    });
    expect(sooner.map((a) => [a.facts.term, a.severity])).toEqual([["payment", "warning"]]);
    const discount = termsMismatch({
      vendorId: "v1",
      vendorName: "Northline",
      contract: C,
      invoice: { ...INVOICE, paymentTerms: "1% 10, net 30" },
    });
    expect(discount.map((a) => a.facts.term)).toEqual(["discount"]);
    const freight = termsMismatch({
      vendorId: "v1",
      vendorName: "Northline",
      contract: C,
      invoice: { ...INVOICE, freight: "75.0000" },
    });
    expect(freight).toMatchObject([{ facts: { term: "freight" }, dollarImpact: "75.0000" }]);
    expect(
      termsMismatch({
        vendorId: "v1",
        vendorName: "Northline",
        contract: { ...C, freight: "charged" },
        invoice: { ...INVOICE, freight: "75.0000" },
      }),
    ).toEqual([]);
  });

  it("checks nothing against a contract that doesn't hold, and says so once", () => {
    const r = checkContract({
      vendorId: "v1",
      vendorName: "Northline",
      contracts: [C],
      agreedFor: () => BUNDLE,
      hasPrices: () => true,
      invoice: { ...INVOICE, invoiceDate: "2028-02-01", freight: "75.0000" },
      lines: [obs({ observedOn: "2028-02-01" })],
      names: () => names,
    });
    expect(r.contract).toBeNull();
    expect(r.alerts.map((a) => a.kind)).toEqual(["contract_not_in_effect"]);
    expect(r.alerts[0]?.facts.expired).toBe(true);
  });

  it("names a line off the contract only when it covers every item; a terms-only contract checks none", () => {
    const run = (hasPrices: boolean, coversAllItems: boolean) =>
      checkContract({
        vendorId: "v1",
        vendorName: "Northline",
        contracts: [{ ...C, coversAllItems }],
        agreedFor: () => null,
        hasPrices: () => hasPrices,
        invoice: INVOICE,
        lines: [obs()],
        names: () => names,
      });
    // Owner, 2026-12-01: most items aren't on the contract; they keep their price history.
    expect(run(true, false).alerts.map((a) => a.kind)).toEqual([]);
    expect([...run(true, false).priced]).toEqual([]);
    expect(run(true, true).alerts.map((a) => a.kind)).toEqual(["not_on_contract"]);
    expect(run(false, true).alerts.map((a) => a.kind)).toEqual([]);
  });

  it("marks the lines compared with an agreed price, so the history rules leave them out", () => {
    const sheet = { ...BUNDLE, vendorUom: "sheet", price: "62.5000" };
    const r = checkContract({
      vendorId: "v1",
      vendorName: "Northline",
      contracts: [C],
      agreedFor: (o) => (o.catalogItemId === "item-bb" ? sheet : null),
      hasPrices: () => true,
      invoice: INVOICE,
      lines: [obs(), obs({ id: "o2", docLineId: "l2", catalogItemId: "item-screws" })],
      names: () => names,
    });
    expect([...r.priced]).toEqual(["o1"]);
    expect(r.alerts).toEqual([]);
  });

  // §1.254: the rate rules of a field-service contract (multipliers capped together, premiums,
  // prevailing wage by state, an emergency trip), on the owner's test contract's numbers.
  describe("rate rules", () => {
    const LABOR = {
      vendorItemId: "vi-labor",
      catalogItemId: "item-labor",
      price: "105.0000",
      vendorUom: "hour",
      stdPerVendorUom: null,
    };
    const PM_FIN = {
      vendorItemId: "vi-pm-fin",
      catalogItemId: "item-pm",
      price: "165.0000",
      vendorUom: "each",
      stdPerVendorUom: null,
    };
    const PM_RET = {
      vendorItemId: "vi-pm-ret",
      catalogItemId: "item-pm",
      price: "110.0000",
      vendorUom: "each",
      stdPerVendorUom: null,
    };
    const TRIP1 = {
      vendorItemId: "vi-trip1",
      catalogItemId: "item-trip",
      price: "95.0000",
      vendorUom: "each",
      stdPerVendorUom: null,
    };
    const TRIP2 = {
      vendorItemId: "vi-trip2",
      catalogItemId: "item-trip",
      price: "140.0000",
      vendorUom: "each",
      stdPerVendorUom: null,
    };
    const FUEL = {
      vendorItemId: "vi-fuel",
      catalogItemId: "item-fuel",
      price: "8.5000",
      vendorUom: "each",
      stdPerVendorUom: null,
    };
    const PRICES = [LABOR, PM_FIN, PM_RET, TRIP1, TRIP2, FUEL];
    const rule = (r: Partial<RateRule> & Pick<RateRule, "kind" | "name" | "value">): RateRule => ({
      words: [],
      states: [],
      vendorItemIds: [],
      ...r,
    });
    const uplifted = ["vi-labor", "vi-pm-fin", "vi-pm-ret", "vi-trip1", "vi-trip2"];
    const REDLINE: ContractTerms = {
      ...C,
      name: "RTS-KAS-0425",
      paymentTerms: "Net 45",
      netDays: 45,
      earlyPayDiscountPct: null,
      earlyPayDays: null,
      freight: "unknown",
      multiplierCap: "2.00",
      rateRules: [
        rule({
          kind: "multiplier",
          name: "After-hours",
          value: "1.35",
          words: ["after hours", "afterhours"],
        }),
        rule({
          kind: "multiplier",
          name: "Weekend",
          value: "1.5",
          words: ["weekend", "saturday", "sunday"],
        }),
        rule({ kind: "multiplier", name: "Holiday", value: "2", words: ["holiday"] }),
        rule({ kind: "premium", name: "Same-day response", value: "25", words: ["same day"] }),
        rule({ kind: "premium", name: "Emergency response", value: "50", words: ["emergency"] }),
        rule({
          kind: "multiplier",
          name: "Emergency trip",
          value: "1.5",
          words: ["emergency"],
          vendorItemIds: ["vi-trip1", "vi-trip2"],
        }),
        rule({
          kind: "uplift",
          name: "Prevailing wage",
          value: "20",
          states: ["CA"],
          vendorItemIds: uplifted,
        }),
        rule({
          kind: "uplift",
          name: "Prevailing wage",
          value: "15",
          states: ["IL"],
          vendorItemIds: uplifted,
        }),
        rule({
          kind: "uplift",
          name: "Prevailing wage",
          value: "10",
          states: ["WA"],
          vendorItemIds: uplifted,
        }),
      ],
    };
    const check = (
      text: string,
      price: string,
      item: "labor" | "pm" | "trip" | "fuel",
      qty = "1.0000",
    ) => {
      const byItem = { labor: "item-labor", pm: "item-pm", trip: "item-trip", fuel: "item-fuel" };
      const r = checkContract({
        vendorId: "v1",
        vendorName: "Redline",
        contracts: [REDLINE],
        agreedFor: (o) => PRICES.filter((p) => p.catalogItemId === o.catalogItemId),
        hasPrices: () => true,
        invoice: { ...INVOICE, paymentTerms: "Net 45", dueDate: null },
        lines: [
          obs({
            catalogItemId: byItem[item],
            standardUom: item === "labor" ? "hour" : "each",
            unitPriceStd: price,
            qtyStd: qty,
          }),
        ],
        names: () => ({ item: item, vendor: () => "Redline" }),
        describe: () => text,
      });
      return r.alerts;
    };

    it("takes the rate the line names: multipliers capped together, premiums, the state's uplift", () => {
      expect(check("Labor, standard", "105.0000", "labor", "2.0000")).toEqual([]);
      expect(check("Labor - weekend", "157.5000", "labor")).toEqual([]);
      // 1.5 × 1.35 = 2.025, held to 2.0: $210, not $212.63.
      expect(check("Labor - Weekend After-Hours", "210.0000", "labor")).toEqual([]);
      // Holiday and weekend: 3.0, held to 2.0.
      expect(check("Labor, holiday (Sunday)", "210.0000", "labor")).toEqual([]);
      // Weekend 1.5, then California's 20%: $189.
      expect(check("WO 4471 Fresno, CA 93721 - Labor weekend", "189.0000", "labor")).toEqual([]);
      // Emergency +50% on after-hours labor: 105 × 1.35 × 1.5 = $212.625.
      expect(check("Labor after hours, EMERGENCY", "212.6250", "labor")).toEqual([]);
      // An emergency trip in Zone 2 is 1.5 × $140, in Illinois plus 15%: $241.50.
      expect(check("Trip charge Zone 2 emergency - Peoria, Illinois", "241.5000", "trip")).toEqual(
        [],
      );
      // PM by class: the financial class's $165 in Washington, plus 10%.
      expect(check("PM Financial class NCR SS84 Seattle WA", "181.5000", "pm")).toEqual([]);
      expect(check("PM retail class Genmega G2500", "110.0000", "pm")).toEqual([]);
      // Fuel takes no uplift.
      expect(check("Fuel surcharge Fresno CA", "8.5000", "fuel")).toEqual([]);
    });

    it("flags a rate above what the line names, with how the rate was worked out", () => {
      // The uncapped 2.025: $2.63 an hour over on 2 hours.
      // $220 fits no reading of the rules: $10.00 an hour over the capped $210 on 2 hours.
      const [capped] = check("Labor - Weekend After-Hours", "220.0000", "labor", "2.0000");
      expect(capped).toMatchObject({ kind: "above_contract", dollarImpact: "20.0000" });
      expect(capped?.body).toContain(
        "$105.00 × 1.35 After-hours × 1.5 Weekend, multipliers held to 2",
      );
      expect(capped?.facts.rate).toMatchObject({ capped: true, factor: "2" });
      // Fuel with California's uplift on it.
      expect(check("Fuel surcharge Fresno CA", "10.2000", "fuel")[0]).toMatchObject({
        kind: "above_contract",
        dollarImpact: "1.7000",
      });
      // A Texas site with California's 20%: Texas has no uplift, so it is an overcharge.
      expect(check("Labor - Dallas, TX 75244", "126.0000", "labor")[0]).toMatchObject({
        kind: "above_contract",
        dollarImpact: "21.0000",
      });
    });

    it("asks to confirm a price that fits only rules the line doesn't name", () => {
      // $126 is California's 20% on a line naming no state.
      const [state] = check("Labor - corrective repair", "126.0000", "labor", "3.0000");
      expect(state).toMatchObject({
        kind: "rate_unverified",
        severity: "warning",
        dollarImpact: "63.0000",
        title: "labor at Redline billed with Prevailing wage (CA), which the line doesn't show",
        facts: { unnamed: [{ name: "Prevailing wage", state: "CA" }] },
      });
      // The weekend rate on a line that doesn't say weekend; the same price is also the plain
      // rate with the 50% emergency premium, and both readings are named.
      const [either] = check("Labor - corrective repair", "157.5000", "labor");
      expect(either?.kind).toBe("rate_unverified");
      expect(either?.title).toBe(
        "labor at Redline billed with Weekend or Emergency response, which the line doesn't show",
      );
      // The uncapped weekend after-hours rate is also after-hours with the emergency premium.
      expect(check("Labor - Weekend After-Hours", "212.6250", "labor")[0]).toMatchObject({
        kind: "rate_unverified",
        facts: { unnamed: [{ name: "Emergency response" }] },
      });
      // A weekend line billed at the plain rate is below the rate it names, not a question.
      expect(check("Labor weekend", "105.0000", "labor")[0]).toMatchObject({
        kind: "below_contract",
      });
    });

    it("checks a trip against the zone whose price fits, never the wrong zone's", () => {
      expect(check("Trip charge", "140.0000", "trip")).toEqual([]);
      expect(check("Trip charge", "95.0000", "trip")).toEqual([]);
      // $150 fits neither zone: over the first zone that converts ($95).
      expect(check("Trip charge", "150.0000", "trip")[0]).toMatchObject({ kind: "above_contract" });
    });
  });

  it("notes spend near a not-to-exceed amount once, and past it with the amount over", () => {
    const cap = (spentBefore: string, total: string) =>
      checkContract({
        vendorId: "v1",
        vendorName: "Northline",
        contracts: [{ ...C, notToExceedAmount: "10000.0000" }],
        agreedFor: () => null,
        hasPrices: () => false,
        invoice: { ...INVOICE, total },
        lines: [],
        names: () => names,
        spentBefore,
      }).alerts.filter((a) => a.kind === "contract_cap");
    expect(cap("5000", "2999.99")).toEqual([]);
    const [near] = cap("5000", "3000");
    expect(near).toMatchObject({
      severity: "warning",
      dollarImpact: null,
      title: 'Northline is at 80% of the not-to-exceed amount in "2027 supply agreement"',
      facts: { level: "near", spent: "8000.0000", cap: "10000.0000" },
    });
    const [over] = cap("9500", "1000");
    expect(over).toMatchObject({
      severity: "critical",
      dollarImpact: "500.0000",
      facts: { level: "over" },
    });
    // Already past it: this invoice's whole total is over.
    expect(cap("12000", "1000")[0]?.dollarImpact).toBe("1000.0000");
    expect(contractDedupeKey(near as never)).toBe("materials:contract_cap:v1:c-2027:near");
    expect(contractDedupeKey(over as never)).toBe("materials:contract_cap:v1:c-2027:over");
  });

  it("adds up one item's variances on an invoice before the one alert stands (audit 7.11)", () => {
    // $2.00 a sheet over on 10 sheets, then on 200: $420.00 at stake, not the first line's $20.00.
    const sheet = { ...BUNDLE, vendorUom: "sheet", price: "60.0000" };
    const r = checkContract({
      vendorId: "v1",
      vendorName: "Northline",
      contracts: [C],
      agreedFor: () => sheet,
      hasPrices: () => true,
      invoice: INVOICE,
      lines: [
        obs({ id: "o1", docLineId: "l1", unitPriceStd: "62.0000", qtyStd: "10.0000" }),
        obs({ id: "o2", docLineId: "l2", unitPriceStd: "62.0000", qtyStd: "200.0000" }),
      ],
      names: () => names,
    });
    const above = r.alerts.filter((a) => a.kind === "above_contract");
    expect(above).toHaveLength(1);
    expect(above[0]).toMatchObject({
      dollarImpact: "420.0000",
      facts: { lines: 2, qtyStd: "210.0000" },
    });
    expect(above[0]?.evidence).toEqual(expect.arrayContaining(["o1", "l1", "o2", "l2"]));
    expect(above[0]?.body).toBe(
      '2 lines at $62.00 against $60.00 agreed in "2027 supply agreement": $420.00 more on this invoice.',
    );
  });

  it("lists a line whose agreed price can't be converted, or is in another currency, as unchecked", () => {
    const noRule = checkContract({
      vendorId: "v1",
      vendorName: "Northline",
      contracts: [C],
      agreedFor: () => ({ ...BUNDLE, stdPerVendorUom: null }),
      hasPrices: () => true,
      invoice: INVOICE,
      lines: [obs()],
      names: () => names,
    });
    expect(noRule.alerts.filter((a) => a.catalogItemId)).toEqual([]);
    expect(noRule.unchecked).toEqual([
      {
        observationId: "o1",
        docLineId: "l1",
        catalogItemId: "item-bb",
        reason: "its agreed price is per bundle, with no conversion to sheet",
      },
    ]);
    const cad = checkContract({
      vendorId: "v1",
      vendorName: "Northline",
      contracts: [{ ...C, currency: "CAD" }],
      agreedFor: () => BUNDLE,
      hasPrices: () => true,
      invoice: INVOICE,
      lines: [obs()],
      names: () => names,
    });
    expect(cad.alerts.filter((a) => a.catalogItemId)).toEqual([]);
    expect(cad.alerts.find((a) => a.facts.term === "currency")).toMatchObject({
      kind: "terms_mismatch",
      title: "Northline's invoice is in USD, not CAD",
    });
    expect(cad.unchecked.map((u) => u.reason)).toEqual([
      "the contract's prices are in CAD and the invoice is in USD",
    ]);
  });

  it("keys one open alert per item, per standing term, and per invoice's freight", () => {
    const [freight] = termsMismatch({
      vendorId: "v1",
      vendorName: "Northline",
      contract: C,
      invoice: { ...INVOICE, freight: "75.0000" },
    });
    if (!freight) throw new Error("no freight alert");
    expect(dedupeKey(freight)).toBe("materials:terms_mismatch:v1:freight:doc-1");
    const above = contractVariance(obs(), BUNDLE, C, names);
    if (!above) throw new Error("no alert");
    expect(dedupeKey(above)).toBe("materials:above_contract:item-bb:v1");
    expect(contractDedupeKey({ ...freight, facts: { term: "payment" } })).toBe(
      "materials:terms_mismatch:v1:payment",
    );
  });
});
