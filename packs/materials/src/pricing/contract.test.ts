// §1.104: the contract rules as pure functions: which contract holds on a day, the agreed price
// per standard unit (never across units without a conversion: invariant 7), reading payment
// terms, each rule at its edge, and one dedupe key per alert as the decision says.

import { describe, expect, it } from "vitest";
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

  it("checks an overtime line against the agreed rate times the multiplier", () => {
    const rate = { ...BUNDLE, vendorUom: "hour", price: "80.0000", stdPerVendorUom: null };
    const hours = (price: string, description: string) =>
      checkContract({
        vendorId: "v1",
        vendorName: "Northline",
        contracts: [{ ...C, overtimeMultiplier: "1.50" }],
        agreedFor: () => rate,
        hasPrices: () => true,
        invoice: INVOICE,
        lines: [obs({ standardUom: "hour", unitPriceStd: price, qtyStd: "4.0000" })],
        names: () => names,
        describe: () => description,
      }).alerts;
    // Time and a half at the agreed rate is no variance.
    expect(hours("120.0000", "Lead installer, overtime")).toEqual([]);
    // Billed above it: $10.00 an hour over on 4 hours.
    const [over] = hours("130.0000", "Lead installer OT");
    expect(over).toMatchObject({
      kind: "above_contract",
      dollarImpact: "40.0000",
      title: "Baltic birch 3/4in above the agreed overtime rate at Northline",
      facts: { overtime: true, overtimeMultiplier: "1.5000" },
    });
    // The same price on a regular line is $40.00 an hour over.
    expect(hours("120.0000", "Lead installer")[0]).toMatchObject({
      kind: "above_contract",
      dollarImpact: "160.0000",
    });
    // No multiplier on the contract: an overtime line is checked against the rate itself.
    expect(
      checkContract({
        vendorId: "v1",
        vendorName: "Northline",
        contracts: [C],
        agreedFor: () => rate,
        hasPrices: () => true,
        invoice: INVOICE,
        lines: [obs({ standardUom: "hour", unitPriceStd: "120.0000", qtyStd: "4.0000" })],
        names: () => names,
        describe: () => "overtime",
      }).alerts[0],
    ).toMatchObject({ kind: "above_contract", dollarImpact: "160.0000" });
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
