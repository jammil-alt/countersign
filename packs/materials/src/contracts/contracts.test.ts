// §1.104: vendor contracts against a throwaway database, as the Worker's role (RLS applies).
// Saving a contract keeps its terms and puts its agreed prices on the vendor's items (saving again
// updates, a test run saves nothing); the price check then checks an invoice against it: a price
// above the agreed one (per standard unit, through the vendor's pack), an item not on it, payment
// terms and freight that differ, an invoice outside its dates; the review notes for AP lay it out;
// a test run prices an invoice with no purchase yet; and each client's contracts stay its own.

import { alert, closeDb, createDb, type Db } from "@countersign/db";
import { createTestDatabase, databaseAvailable, type TestDatabase } from "@countersign/db/testing";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decideLine, matchLine } from "../catalog/match";
import { latestMatch } from "../catalog/store";
import { checkPrices } from "../pricing/check";
import { recordPrices } from "../pricing/record";
import { priceSettingsFrom } from "../pricing/rules";
import { catalogItem, vendorContract, vendorItem } from "../schema";
import {
  type InvoiceLine,
  type InvoiceOptions,
  insertShop,
  type ShopFixture,
} from "../testing.test-helper";
import { packToolContext } from "../tools";
import { contractGet, contractSave, invoiceReview, vendorItemSetTolerance } from "./tools";

const online = await databaseAvailable();

const BB = "3/4 BB/BB BALTIC BIRCH 5X5";
const OAK = "4/4 RED OAK FAS";
const VENDOR = "Northline Plywood";

describe.skipIf(!online)("vendor contracts (database)", () => {
  let t: TestDatabase;
  let db: Db;
  let A: ShopFixture;
  let B: ShopFixture;
  let bbItem: string;
  let vendorA: string;

  beforeAll(async () => {
    const created = await createTestDatabase();
    if (!created) throw new Error("database vanished");
    t = created;
    const url = new URL(t.url);
    url.searchParams.set("options", "-c role=cs_worker");
    db = createDb(url.toString(), { max: 2 });
    A = await insertShop(t.db, "Millwork A");
    B = await insertShop(t.db, "Millwork B");
    // The catalog learns the two items from an earlier invoice.
    const first = await matchedInvoice(
      A,
      [
        { description: BB, qty: "10", uom: "SHT", unitPrice: "60.00" },
        { description: OAK, qty: "1", uom: "MBF", unitPrice: "4850.00" },
      ],
      { date: "2026-12-10" },
    );
    vendorA = first.vendorId;
    const m = await t.db.transaction((tx) => latestMatch(tx, A.tenantId, first.lineIds[0] ?? ""));
    if (!m?.catalogItemId) throw new Error("no match");
    bbItem = m.catalogItemId;
  });
  afterAll(async () => {
    if (db) await closeDb(db);
    await t?.drop();
  });

  const tools = (shop: ShopFixture, mode: "live" | "test" = "live", settings = {}) =>
    packToolContext({
      tenantId: shop.tenantId,
      agentVersionId: shop.agentVersionId,
      mode,
      db,
      settings,
    });
  const pricing = (shop: ShopFixture, testRun = false) => ({
    tenantId: shop.tenantId,
    agentVersionId: shop.agentVersionId,
    runId: null,
    testRun,
  });

  async function matchedInvoice(shop: ShopFixture, lines: InvoiceLine[], options: InvoiceOptions) {
    const vendorId = await shop.vendor(VENDOR);
    const doc = await shop.invoiceDoc(vendorId, lines, options);
    for (const docLineId of doc.lineIds) {
      await matchLine(
        { db },
        // The vendor given: an invoice with no purchase yet names none.
        { tenantId: shop.tenantId, agentVersionId: shop.agentVersionId, docLineId, vendorId },
      );
    }
    return { ...doc, vendorId };
  }

  const CONTRACT = {
    name: "2027 supply agreement",
    effectiveFrom: "2027-01-01",
    effectiveTo: "2027-12-31",
    paymentTerms: "2% 10, net 30",
    netDays: 30,
    earlyPayDiscountPct: "2",
    earlyPayDays: 10,
    freight: "included" as const,
  };

  const save = (shop: ShopFixture, mode: "live" | "test" = "live") =>
    contractSave.run(
      {
        vendorId: vendorA,
        contract: CONTRACT,
        // $300 a bundle of 5 sheets: $60 a sheet. Red oak is not on it.
        items: [
          {
            sku: "BB34-55",
            name: "3/4 BB/BB Baltic birch 5x5",
            vendorUom: "bundle",
            stdPerVendorUom: "5",
            listPrice: "300.00",
            catalogItemId: bbItem,
          },
        ],
      },
      tools(shop, mode),
    ) as Promise<{
      contract: { id: string };
      created: boolean;
      prices: { created: number; updated: number; unplaced: number };
      testRun: boolean;
      sources: string[];
    }>;

  it("saves a contract and its agreed prices; again updates it; a test run saves nothing", async () => {
    const dry = await save(A, "test");
    expect(dry.testRun).toBe(true);
    expect(
      await t.db.select().from(vendorContract).where(eq(vendorContract.tenantId, A.tenantId)),
    ).toEqual([]);

    const r = await save(A);
    expect(r.created).toBe(true);
    expect(r.prices.created + r.prices.updated).toBe(1);
    expect(r.sources).toContain(r.contract.id);
    const [c] = await t.db
      .select()
      .from(vendorContract)
      .where(eq(vendorContract.tenantId, A.tenantId));
    expect(c).toMatchObject({
      netDays: 30,
      earlyPayDiscountPct: "2.00",
      earlyPayDays: 10,
      freight: "included",
      createdByAgentVersionId: A.agentVersionId,
    });
    const [vi] = await t.db
      .select()
      .from(vendorItem)
      .where(and(eq(vendorItem.tenantId, A.tenantId), eq(vendorItem.contractId, r.contract.id)));
    expect(vi).toMatchObject({
      listPrice: "300.0000",
      listPriceOn: "2027-01-01",
      stdPerVendorUom: "5.0000",
      catalogItemId: bbItem,
    });

    const again = await save(A);
    expect(again).toMatchObject({ created: false, contract: { id: r.contract.id } });
    expect(
      await t.db.select().from(vendorContract).where(eq(vendorContract.tenantId, A.tenantId)),
    ).toHaveLength(1);

    const read = (await contractGet.run({ vendorId: vendorA, on: "2027-03-01" }, tools(A))) as {
      inEffect: { id: string } | null;
      prices: { price: string; vendorUom: string | null }[];
    };
    expect(read.inEffect?.id).toBe(r.contract.id);
    expect(read.prices).toEqual([expect.objectContaining({ price: "300.0000" })]);
  });

  it("checks an invoice against the contract: price, items, payment terms and freight", async () => {
    const doc = await matchedInvoice(
      A,
      [
        { description: BB, qty: "20", uom: "SHT", unitPrice: "62.50" },
        { description: OAK, qty: "1", uom: "MBF", unitPrice: "4850.00" },
      ],
      {
        date: "2027-02-01",
        freight: "75.00",
        header: { invoiceNumber: "20501", dueDate: "2027-02-16", paymentTerms: "Net 15" },
      },
    );
    await recordPrices(db, pricing(A), { documentId: doc.documentId });
    const r = await checkPrices(db, pricing(A), {
      documentId: doc.documentId,
      settings: priceSettingsFrom({}),
    });
    const byKind = (kind: string) => r.alerts.filter((a) => a.kind === kind);
    // $62.50 a sheet against $60 agreed (a bundle of 5 at $300), 20 sheets: $50 over.
    const [above] = byKind("above_contract");
    expect(above).toMatchObject({ dollarImpact: "50.0000", catalogItemId: bbItem, deduped: false });
    expect(above?.evidence).toEqual(expect.arrayContaining([doc.lineIds[0]]));
    // Red oak isn't on the contract: it is checked against its own history, never flagged for that.
    expect(byKind("not_on_contract")).toEqual([]);
    const terms = byKind("terms_mismatch");
    expect(terms.map((a) => a.title).sort()).toEqual([
      "Northline Plywood charged $75.00 freight the contract includes",
      "Northline Plywood's invoice asks for payment in 15 days, not 30",
    ]);
    expect(terms.find((a) => a.dollarImpact)?.dollarImpact).toBe("75.0000");
    const [row] = await t.db
      .select()
      .from(alert)
      .where(and(eq(alert.tenantId, A.tenantId), eq(alert.kind, "above_contract")));
    expect(row).toMatchObject({
      pack: "materials",
      status: "open",
      agentVersionId: A.agentVersionId,
    });
    expect(row?.evidence.length).toBeGreaterThanOrEqual(3);

    // The review notes for AP, with the mailbox the client's agent set.
    const notes = (await invoiceReview.run(
      { documentId: doc.documentId, findings: r.alerts },
      tools(A, "live", { ap_email: "ap@millwork-a.example" }),
    )) as Record<string, unknown>;
    expect(notes).toMatchObject({
      hasApEmail: true,
      apEmail: "ap@millwork-a.example",
      findings: 3,
      dollarImpact: "125.00",
      subject: "Invoice 20501 from Northline Plywood: 3 findings, $125.00 at stake",
      attachments: [{ documentId: doc.documentId }],
    });
    expect(String(notes.body)).toContain('against "2027 supply agreement"');
    const none = (await invoiceReview.run(
      { documentId: doc.documentId, findings: [] },
      tools(A),
    )) as Record<string, unknown>;
    expect(none).toMatchObject({ hasApEmail: false, apEmail: null });
  });

  it("adds up one item's lines on an invoice, and lists what it couldn't check (audit 7.11)", async () => {
    // $2.50 over on 10 sheets and on 200: $525.00 at stake, not the first line's $25.00.
    const two = await matchedInvoice(
      A,
      [
        { description: BB, qty: "10", uom: "SHT", unitPrice: "62.50" },
        { description: BB, qty: "200", uom: "SHT", unitPrice: "62.50" },
      ],
      { date: "2027-03-01", header: { invoiceNumber: "20601" } },
    );
    await recordPrices(db, pricing(A), { documentId: two.documentId });
    const r = await checkPrices(db, pricing(A), {
      documentId: two.documentId,
      settings: priceSettingsFrom({}),
    });
    const above = r.alerts.filter((a) => a.kind === "above_contract");
    expect(above).toHaveLength(1);
    expect(above[0]?.dollarImpact).toBe("525.0000");
    const notes = (await invoiceReview.run(
      { documentId: two.documentId, findings: r.alerts },
      tools(A),
    )) as Record<string, unknown>;
    expect(String(notes.subject)).toContain("$525.00 at stake");

    // An invoice in another currency than the contract: its prices aren't compared, and say so.
    const cad = await matchedInvoice(
      A,
      [{ description: BB, qty: "10", uom: "SHT", unitPrice: "80.00" }],
      { date: "2027-03-05", header: { invoiceNumber: "20602" }, currency: "CAD" },
    );
    await recordPrices(db, pricing(A), { documentId: cad.documentId });
    const c = await checkPrices(db, pricing(A), {
      documentId: cad.documentId,
      settings: priceSettingsFrom({}),
    });
    expect(c.alerts.filter((a) => a.catalogItemId !== null)).toEqual([]);
    const review = (await invoiceReview.run(
      { documentId: cad.documentId, findings: c.alerts },
      tools(A),
    )) as Record<string, unknown>;
    expect(review.unchecked).toBe(1);
    // One money format with the alerts': the currency first.
    expect(String(review.body)).toContain("for CAD 100.00");
    expect(
      c.alerts.some((a) => a.kind === "terms_mismatch" && a.title.includes("in CAD, not USD")),
    ).toBe(true);
    expect(String(review.body)).toContain(
      `- Line 1, "${BB}": not checked against the contract: the contract's prices are in USD and the invoice is in CAD`,
    );
  });

  it("says when no contract holds on the invoice's date, and checks nothing against it", async () => {
    const doc = await matchedInvoice(
      A,
      [{ description: BB, qty: "5", uom: "SHT", unitPrice: "70.00" }],
      { date: "2028-03-01", freight: "40.00" },
    );
    const r = await checkPrices(db, pricing(A, true), {
      documentId: doc.documentId,
      settings: priceSettingsFrom({}),
    });
    const kinds = r.alerts.map((a) => a.kind);
    expect(kinds).toContain("contract_not_in_effect");
    expect(kinds).not.toContain("above_contract");
    expect(kinds).not.toContain("terms_mismatch");
  });

  it("prices a test run's invoice with no purchase yet; a live run checks nothing until it has one", async () => {
    const doc = await matchedInvoice(
      A,
      [{ description: BB, qty: "10", uom: "SHT", unitPrice: "61.00" }],
      { date: "2027-03-01", unlinked: true, header: { vendorName: VENDOR } },
    );
    const dry = await checkPrices(db, pricing(A, true), {
      documentId: doc.documentId,
      settings: priceSettingsFrom({}),
    });
    expect(dry.alerts.find((a) => a.kind === "above_contract")?.dollarImpact).toBe("10.0000");
    expect(
      await checkPrices(db, pricing(A), {
        documentId: doc.documentId,
        settings: priceSettingsFrom({}),
      }),
    ).toEqual({
      documentId: doc.documentId,
      checked: 0,
      raised: 0,
      deduped: 0,
      alerts: [],
      sources: [],
    });
  });

  // Owner, 2026-11-15: a tolerance per item, set by the client; every variance noted.
  it("sets a tolerance per item and notes a variance within it, or below the agreed price", async () => {
    const [vi] = await t.db
      .select()
      .from(vendorItem)
      .where(and(eq(vendorItem.tenantId, A.tenantId), eq(vendorItem.catalogItemId, bbItem)));
    if (!vi) throw new Error("no vendor item");
    // A test run sets nothing.
    await vendorItemSetTolerance.run(
      { vendorItemId: vi.id, amount: null, pct: "5" },
      tools(A, "test"),
    );
    const [still] = await t.db.select().from(vendorItem).where(eq(vendorItem.id, vi.id));
    expect(still?.priceTolerancePct).toBeNull();
    const set = (await vendorItemSetTolerance.run(
      { vendorItemId: vi.id, amount: null, pct: "5" },
      tools(A),
    )) as { item: { priceTolerancePct: string | null } };
    expect(set.item.priceTolerancePct).toBe("5.00");
    const [row] = await t.db.select().from(vendorItem).where(eq(vendorItem.id, vi.id));
    expect(
      (row?.ext as { priceTolerance?: { agentVersionId?: string } } | undefined)?.priceTolerance,
    ).toMatchObject({ agentVersionId: A.agentVersionId, pct: "5.00" });
    await expect(
      vendorItemSetTolerance.run({ vendorItemId: vi.id, amount: "-1", pct: null }, tools(A)),
    ).rejects.toThrow(/0 or more/);

    // $61 a sheet against $60 agreed: within 5%, noted as within tolerance.
    const within = await matchedInvoice(
      A,
      [{ description: BB, qty: "10", uom: "SHT", unitPrice: "61.00" }],
      { date: "2027-04-01" },
    );
    const r1 = await checkPrices(db, pricing(A, true), {
      documentId: within.documentId,
      settings: priceSettingsFrom({}),
    });
    expect(r1.alerts.find((a) => a.kind === "within_tolerance")).toMatchObject({
      severity: "info",
      dollarImpact: "10.0000",
    });
    expect(r1.alerts.some((a) => a.kind === "above_contract")).toBe(false);

    // $56 a sheet: $4 below, outside 5%: a saving, noted.
    const below = await matchedInvoice(
      A,
      [{ description: BB, qty: "10", uom: "SHT", unitPrice: "56.00" }],
      { date: "2027-04-02" },
    );
    const r2 = await checkPrices(db, pricing(A, true), {
      documentId: below.documentId,
      settings: priceSettingsFrom({}),
    });
    expect(r2.alerts.find((a) => a.kind === "below_contract")).toMatchObject({
      severity: "info",
      dollarImpact: "-40.0000",
    });

    // The tolerance shows where the agreed price does.
    const read = (await contractGet.run({ vendorId: vendorA, on: "2027-04-01" }, tools(A))) as {
      prices: { tolerancePct: string | null }[];
    };
    expect(read.prices[0]?.tolerancePct).toBe("5.00");

    // A contract's price row can carry it too.
    await contractSave.run(
      {
        vendorId: vendorA,
        contract: CONTRACT,
        items: [
          {
            sku: "BB34-55",
            name: "3/4 BB/BB Baltic birch 5x5",
            vendorUom: "bundle",
            stdPerVendorUom: "5",
            listPrice: "300.00",
            catalogItemId: bbItem,
            priceToleranceAmount: "2.50",
          },
        ],
      },
      tools(A),
    );
    const [saved] = await t.db.select().from(vendorItem).where(eq(vendorItem.id, vi.id));
    expect(saved).toMatchObject({ priceToleranceAmount: "2.5000", priceTolerancePct: "5.00" });
  });

  // Owner, 2026-11-15: the hand-off is AP control (every invoice) or pricing issues (only those
  // with a finding outside tolerance).
  it("hands the review off as the agent's setting says", async () => {
    const doc = await matchedInvoice(
      A,
      [{ description: BB, qty: "10", uom: "SHT", unitPrice: "60.00" }],
      { date: "2027-04-03", header: { invoiceNumber: "20600" } },
    );
    const note = {
      kind: "within_tolerance",
      severity: "info",
      title: "Baltic birch above the agreed price, within tolerance",
      body: "x",
      dollarImpact: "10.0000",
      evidence: [doc.documentId],
    };
    const issue = { ...note, kind: "above_contract", severity: "warning", title: "Over" };
    const review = (findings: (typeof note)[], settings: Record<string, unknown>) =>
      invoiceReview.run(
        { documentId: doc.documentId, findings },
        tools(A, "live", settings),
      ) as Promise<Record<string, unknown>>;
    const ap = { ap_email: "ap@millwork-a.example" };
    // AP control, the default: every invoice goes, "no findings" included.
    expect(await review([], ap)).toMatchObject({
      handoff: "ap_control",
      send: true,
      to: "ap@millwork-a.example",
      subject: "Invoice 20600 from Northline Plywood: no findings",
    });
    const noted = await review([note], ap);
    expect(noted).toMatchObject({ send: true, issues: 0, withinTolerance: 1 });
    expect(String(noted.subject)).toContain("no findings outside tolerance");
    expect(String(noted.body)).toContain("Within tolerance (1):");
    // Pricing issues: only a finding outside tolerance goes, to the pricing mailbox.
    const pricing = {
      ...ap,
      handoff: "pricing_issues",
      pricing_email: "pricing@millwork-a.example",
    };
    expect(await review([note], pricing)).toMatchObject({
      handoff: "pricing_issues",
      send: false,
      to: null,
      missingMailbox: false,
    });
    expect(await review([note, issue], pricing)).toMatchObject({
      send: true,
      to: "pricing@millwork-a.example",
      issues: 1,
    });
    // No pricing mailbox: the AP one. No mailbox at all: not sent, and the operator is told.
    expect(await review([issue], { ...ap, handoff: "pricing_issues" })).toMatchObject({
      to: "ap@millwork-a.example",
    });
    expect(await review([], {})).toMatchObject({ send: false, missingMailbox: true });
  });

  it("keeps each client's contracts its own", async () => {
    // B buys from a vendor of the same name: none of A's contract reaches it.
    const doc = await matchedInvoice(
      B,
      [{ description: BB, qty: "20", uom: "SHT", unitPrice: "62.50" }],
      { date: "2027-02-01", freight: "75.00" },
    );
    const r = await checkPrices(db, pricing(B, true), {
      documentId: doc.documentId,
      settings: priceSettingsFrom({}),
    });
    expect(
      r.alerts.filter((a) => a.kind.includes("contract") || a.kind === "terms_mismatch"),
    ).toEqual([]);
    const read = (await contractGet.run({ vendorId: vendorA }, tools(B))) as {
      contracts: unknown[];
    };
    expect(read.contracts).toEqual([]);
    await expect(save(B)).rejects.toThrow(/vendor isn't known/);
  });

  // Owner, 2026-12-01: some prices are contractual and the rest are history.
  it("checks a contract item against its agreed price only, and the rest against history only", async () => {
    // Baltic birch at $75 against $60 agreed (and $62.50 last paid); red oak up 15% on $4,850.
    const doc = await matchedInvoice(
      A,
      [
        { description: BB, qty: "10", uom: "SHT", unitPrice: "75.00" },
        { description: OAK, qty: "1", uom: "MBF", unitPrice: "5577.50" },
      ],
      { date: "2027-05-03", header: { invoiceNumber: "20700" } },
    );
    await recordPrices(db, pricing(A), { documentId: doc.documentId });
    const r = await checkPrices(db, pricing(A), {
      documentId: doc.documentId,
      settings: priceSettingsFrom({}),
    });
    const onItem = (id: string | null) => r.alerts.filter((a) => a.catalogItemId === id);
    expect(onItem(bbItem).map((a) => a.kind)).toEqual(["above_contract"]);
    const oak = r.alerts.filter((a) => a.catalogItemId && a.catalogItemId !== bbItem);
    expect(oak.length).toBeGreaterThan(0);
    expect(oak.map((a) => a.kind)).not.toContain("not_on_contract");
    expect(oak.map((a) => a.kind)).toContain("price_jump");
    const notes = (await invoiceReview.run(
      { documentId: doc.documentId, findings: r.alerts },
      tools(A),
    )) as Record<string, unknown>;
    const body = String(notes.body);
    expect(body).toContain("Against the contract:\n- Baltic birch");
    expect(body).toContain("Against past prices:\n- ");
    expect(notes.unchecked).toBe(0);
  });

  it("saves the rest of a contract's terms and notes spend against its not-to-exceed amount", async () => {
    const saved = (await contractSave.run(
      {
        vendorId: vendorA,
        contract: {
          name: "2029 installation services",
          effectiveFrom: "2029-01-01",
          netDays: 30,
          leadTimeDays: 10,
          deliveryTerms: "FOB destination",
          autoRenew: true,
          renewalNoticeDays: 60,
          terminationNoticeDays: 30,
          priceHoldUntil: "2029-06-30",
          maxIncreasePct: "3",
          multiplierCap: "2",
          minBillableHours: "2",
          notToExceedAmount: "250",
          expenses: "markup",
          expensesMarkupPct: "10",
          otherTerms: [{ topic: "Warranty", text: "One year on workmanship.", page: 4 }],
        },
        items: [],
      },
      tools(A),
    )) as { contract: Record<string, unknown> };
    expect(saved.contract).toMatchObject({
      leadTimeDays: 10,
      autoRenew: true,
      maxIncreasePct: "3.00",
      multiplierCap: "2.00",
      minBillableHours: "2.00",
      notToExceedAmount: "250.0000",
      expenses: "markup",
      expensesMarkupPct: "10.00",
      coversAllItems: false,
      otherTerms: [{ topic: "Warranty", text: "One year on workmanship.", page: 4 }],
    });
    // Each invoice here is $100: $100, then $200 (80% of $250), then $300 ($50 over).
    const caps: { kind: string }[][] = [];
    for (const [i, date] of ["2029-02-01", "2029-03-01", "2029-04-02"].entries()) {
      const doc = await matchedInvoice(
        A,
        [{ description: BB, qty: "1", uom: "SHT", unitPrice: "100.00" }],
        { date, header: { invoiceNumber: `2900${i}` } },
      );
      await recordPrices(db, pricing(A), { documentId: doc.documentId });
      const r = await checkPrices(db, pricing(A), {
        documentId: doc.documentId,
        settings: priceSettingsFrom({}),
      });
      caps.push(r.alerts.filter((a) => a.kind === "contract_cap"));
    }
    expect(caps[0]).toEqual([]);
    expect(caps[1]).toEqual([
      expect.objectContaining({ severity: "warning", dollarImpact: null, deduped: false }),
    ]);
    expect(caps[2]).toEqual([
      expect.objectContaining({ severity: "critical", dollarImpact: "50.0000" }),
    ]);
  });

  // §1.254: a field-service contract's rate rules, saved with their items and used on an invoice.
  it("saves rate rules with their items and checks labor and trips by them", async () => {
    const redline = await A.vendor("Redline Terminal Services");
    const [labor, trip] = await t.db
      .insert(catalogItem)
      .values([
        {
          tenantId: A.tenantId,
          category: "other",
          canonicalName: "Field service labor",
          standardUom: "hour",
        },
        {
          tenantId: A.tenantId,
          category: "other",
          canonicalName: "Trip charge",
          standardUom: "each",
        },
      ])
      .returning({ id: catalogItem.id });
    const saved = (await contractSave.run(
      {
        vendorId: redline,
        contract: {
          name: "RTS-KAS-0425",
          effectiveFrom: "2027-01-01",
          netDays: 45,
          multiplierCap: "2",
          rateRules: [
            { kind: "multiplier", name: "Weekend", value: "1.5", words: ["weekend"] },
            {
              kind: "uplift",
              name: "Prevailing wage",
              value: "20",
              states: ["ca"],
              appliesTo: [
                "Standard labor",
                "Trip charge - Zone 1",
                "TRP2140",
                "PM flat - Financial class",
              ],
            },
          ],
        },
        items: [
          {
            sku: "LAB105",
            name: "Standard labor",
            vendorUom: "hour",
            listPrice: "105.00",
            catalogItemId: labor?.id,
          },
          {
            sku: "TRP195",
            name: "Trip charge - Zone 1",
            vendorUom: "each",
            listPrice: "95.00",
            catalogItemId: trip?.id,
          },
          {
            sku: "TRP2140",
            name: "Trip charge - Zone 2",
            vendorUom: "each",
            listPrice: "140.00",
            catalogItemId: trip?.id,
          },
        ],
      },
      tools(A),
    )) as {
      contract: { rateRules: { name: string; states: string[]; vendorItemIds: string[] }[] };
      unmatchedRateItems: string[];
    };
    // The uplift's items by name or SKU; a name the contract's items don't have is listed.
    expect(saved.unmatchedRateItems).toEqual(["Prevailing wage: PM flat - Financial class"]);
    expect(saved.contract.rateRules[1]).toMatchObject({ states: ["CA"] });
    expect(saved.contract.rateRules[1]?.vendorItemIds).toHaveLength(3);
    expect(saved.contract.rateRules[0]?.vendorItemIds).toEqual([]);

    const doc = await A.invoiceDoc(
      redline,
      [
        // Weekend in California: 105 × 1.5 × 1.2 = $189.
        {
          sku: "LAB105",
          description: "Labor weekend - Fresno, CA 93721",
          qty: "2",
          uom: "HR",
          unitPrice: "189.00",
        },
        // Zone 2 in California: 140 × 1.2 = $168.
        {
          sku: "TRP2140",
          description: "Trip charge - Fresno CA",
          qty: "1",
          uom: "EA",
          unitPrice: "168.00",
        },
      ],
      { date: "2027-06-01", header: { invoiceNumber: "RTS-1001" } },
    );
    const other = await A.invoiceDoc(
      redline,
      // California's 20% on a line that names no state.
      [
        {
          sku: "LAB105",
          description: "Labor - corrective repair",
          qty: "3",
          uom: "HR",
          unitPrice: "126.00",
        },
      ],
      { date: "2027-06-02", header: { invoiceNumber: "RTS-1002" } },
    );
    // The catalog's rules are for millwork: a person places each service line on its item.
    const placed: [string, string | undefined][] = [
      [doc.lineIds[0] as string, labor?.id],
      [doc.lineIds[1] as string, trip?.id],
      [other.lineIds[0] as string, labor?.id],
    ];
    for (const [docLineId, catalogItemId] of placed) {
      await decideLine(db, {
        tenantId: A.tenantId,
        docLineId,
        userId: A.userId,
        decision: "matched",
        catalogItemId,
        vendorId: redline,
      });
    }
    const checked = [];
    for (const d of [doc, other]) {
      await recordPrices(db, pricing(A), { documentId: d.documentId });
      checked.push(
        await checkPrices(db, pricing(A), {
          documentId: d.documentId,
          settings: priceSettingsFrom({}),
        }),
      );
    }
    const [first, second] = checked;
    expect(first?.checked).toBe(2);
    expect(first?.alerts.filter((a) => a.catalogItemId !== null)).toEqual([]);
    expect(second?.alerts.filter((a) => a.catalogItemId !== null)).toEqual([
      expect.objectContaining({
        kind: "rate_unverified",
        dollarImpact: "63.0000",
        title:
          "Field service labor at Redline Terminal Services billed with Prevailing wage (CA), which the line doesn't show",
      }),
    ]);
  });
});
