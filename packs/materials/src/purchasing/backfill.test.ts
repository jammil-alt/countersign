// Prices from QuickBooks bills against a throwaway database, as the Worker's role. DQ-003: a line
// matches a vendor item only by its QuickBooks item, never by wording; every other item line is
// listed for the Master item manager, and its answers are recorded against the master item named
// (with a vendor item tied to the QuickBooks item, or none for a line without one). Account lines
// are counted and left, a re-run and a bill's next version add nothing twice, a test run writes
// nothing, the range is read in pages, and one client's bills never price another's catalog
// (invariant 1).

import { closeDb, connection, createDb, type Db, document, externalAction } from "@countersign/db";
import { createTestDatabase, databaseAvailable, type TestDatabase } from "@countersign/db/testing";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseLine } from "../catalog/keys";
import { catalogItem, priceObservation, vendorItem } from "../schema";
import { insertShop, type ShopFixture } from "../testing.test-helper";
import { packToolContext } from "../tools";
import { backfillFromBillsTool } from "./tools";

const online = await databaseAvailable();

// biome-ignore lint/suspicious/noExplicitAny: tool outputs are read loosely in tests.
type J = any;

describe.skipIf(!online)("prices from QuickBooks bills (database)", () => {
  let t: TestDatabase;
  let db: Db;
  let A: ShopFixture;
  let B: ShopFixture;
  let northline: string;
  let bb: string;
  let oak: string;
  let rental: string;
  let bill145: string;

  const run = async (input: unknown, shop: ShopFixture = A, mode: "live" | "test" = "live") =>
    backfillFromBillsTool.output.parse(
      await backfillFromBillsTool.run(
        input,
        packToolContext({
          tenantId: shop.tenantId,
          agentVersionId: shop.agentVersionId,
          mode,
          db,
        }),
      ),
    ) as J;
  const prices = (tenantId: string) =>
    t.db.select().from(priceObservation).where(eq(priceObservation.tenantId, tenantId));
  const vendorItems = (tenantId: string) =>
    t.db.select().from(vendorItem).where(eq(vendorItem.tenantId, tenantId));
  const masterItem = async (shop: ShopFixture, text: string) => {
    const p = parseLine(text);
    const [row] = await t.db
      .insert(catalogItem)
      .values({
        tenantId: shop.tenantId,
        category: p.category,
        canonicalName: text,
        attributes: p.attributes,
        standardUom: p.standardUom,
      })
      .returning();
    return row?.id ?? "";
  };
  const errorOf = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e: Error) => e.message,
    );

  beforeAll(async () => {
    const created = await createTestDatabase();
    if (!created) throw new Error("database vanished");
    t = created;
    const url = new URL(t.url);
    url.searchParams.set("options", "-c role=cs_worker");
    db = createDb(url.toString(), { max: 2 });
    A = await insertShop(t.db, "Millwork A");
    B = await insertShop(t.db, "Millwork B");
    northline = await A.vendor("Northline Plywood");
    // The catalog knows the plywood by its very wording, and the vendor has an item named so:
    // neither matches a bill line (DQ-003).
    bb = await masterItem(A, "3/4 BB/BB BALTIC BIRCH 5X5");
    oak = await masterItem(A, "4/4 RED OAK FAS");
    rental = await masterItem(A, "FORKLIFT RENTAL");
    await t.db.insert(vendorItem).values({
      tenantId: A.tenantId,
      vendorId: northline,
      catalogItemId: bb,
      name: "3/4 BB/BB BALTIC BIRCH 5X5",
      vendorUom: "sheet",
      stdPerVendorUom: "1",
    });
    ({ transactionId: bill145 } = await A.qboBill({
      id: "145",
      vendorId: northline,
      date: "2026-08-03",
      lines: [
        {
          id: "1",
          item: "Plywood",
          description: "3/4 BB/BB BALTIC BIRCH 5X5",
          qty: 10,
          unitPrice: 62.5,
        },
        // No description: the item's name is read instead.
        { id: "2", item: "4/4 RED OAK FAS", qty: 250, unitPrice: 4.85 },
        { id: "3", account: "Equipment rental", description: "Forklift rental", amount: 85 },
        { id: "4", item: "Misc", description: "SHOP SUPPLIES", qty: 1, unitPrice: 14.99 },
        // No QuickBooks item at all.
        { id: "5", item: "", itemId: null, description: "EDGE BANDING", qty: 2, unitPrice: 5 },
      ],
    }));
    await A.qboBill({
      id: "146",
      vendorId: northline,
      date: "2026-09-10",
      lines: [
        {
          id: "1",
          item: "Plywood",
          description: "3/4 BB/BB BALTIC BIRCH 5X5",
          qty: 20,
          unitPrice: 64,
        },
      ],
    });
    // Outside the range.
    await A.qboBill({
      id: "147",
      vendorId: northline,
      date: "2025-12-30",
      lines: [
        {
          id: "1",
          item: "Plywood",
          description: "3/4 BB/BB BALTIC BIRCH 5X5",
          qty: 1,
          unitPrice: 50,
        },
      ],
    });
    const bVendor = await B.vendor("Northline Plywood");
    await B.qboBill({
      id: "145",
      vendorId: bVendor,
      date: "2026-08-03",
      lines: [
        {
          id: "1",
          item: "Plywood",
          description: "3/4 BB/BB BALTIC BIRCH 5X5",
          qty: 3,
          unitPrice: 70,
        },
      ],
    });
  });
  afterAll(async () => {
    if (db) await closeDb(db);
    await t?.drop();
  });

  it("writes nothing in a test run, and says what it would have done", async () => {
    const r = await run({ from: "2026-01-01", to: "2026-12-31" }, A, "test");
    expect(r).toMatchObject({ bills: 2, itemLines: 5, accountLines: 1, recorded: 0 });
    expect(r.newItemLineCount).toBe(6);
    expect(await prices(A.tenantId)).toEqual([]);
  });

  it("matches no line by its wording: every line, account lines too, is listed for the Master item manager", async () => {
    const r = await run({ from: "2026-01-01", to: "2026-12-31" });
    expect(r).toMatchObject({
      bills: 2,
      lines: 6,
      itemLines: 5,
      accountLines: 1,
      recorded: 0,
      matched: 0,
      newVendorItems: 0,
      skipped: 0,
      newItemLineCount: 6,
    });
    expect(r.newItemLines[0]).toEqual({
      lineRef: `${bill145}:1`,
      lineNo: null,
      vendorId: northline,
      vendorName: "Northline Plywood",
      description: "3/4 BB/BB BALTIC BIRCH 5X5",
      sku: null,
      qboItemId: "10",
      qboItemName: "Plywood",
      unit: null,
      pack: null,
      qboAccountId: null,
      qboAccountName: null,
      qty: "10.0000",
      unitPrice: "62.5000",
      amount: "625.0000",
      currency: "USD",
    });
    // The account line: its amount and its account, no quantity or unit price.
    expect(r.newItemLines[2]).toMatchObject({
      lineRef: `${bill145}:3`,
      description: "Forklift rental",
      qboItemId: null,
      qboAccountId: "7",
      qboAccountName: "Equipment rental",
      qty: null,
      unitPrice: null,
      amount: "85.0000",
    });
    expect(r.newItemLines.map((l: J) => [l.description, l.qboItemId])).toEqual([
      ["3/4 BB/BB BALTIC BIRCH 5X5", "10"],
      ["4/4 RED OAK FAS", "11"],
      ["Forklift rental", null],
      ["SHOP SUPPLIES", "13"],
      ["EDGE BANDING", null],
      ["3/4 BB/BB BALTIC BIRCH 5X5", "10"],
    ]);
    // No master item made, no vendor item, no price.
    expect(await prices(A.tenantId)).toEqual([]);
    expect(
      await t.db.select().from(catalogItem).where(eq(catalogItem.tenantId, A.tenantId)),
    ).toHaveLength(3);
    expect(await vendorItems(A.tenantId)).toHaveLength(1);
  });

  it("records the answered lines against the master item named; the next line with that QuickBooks item matches by it", async () => {
    const r = await run({
      from: "2026-08-01",
      to: "2026-08-31",
      answers: [
        { lineRef: `${bill145}:1`, catalogItemId: bb },
        { lineRef: `${bill145}:2`, catalogItemId: oak },
        { lineRef: `${bill145}:5`, catalogItemId: oak },
        { lineRef: `${bill145}:3`, catalogItemId: rental },
        // Not answered (the Master item manager keeps every entry): skipped, extra fields too.
        { lineRef: `${bill145}:4`, catalogItemId: "", description: "SHOP SUPPLIES" },
        { lineRef: `${bill145}:4`, catalogItemId: null },
      ],
    });
    expect(r).toMatchObject({
      bills: 1,
      recorded: 4,
      answered: 4,
      // The page reads bill 145 after its answers: those lines are priced already.
      alreadyRecorded: 4,
      matched: 0,
      // The oak had no vendor item: one is made, tied to its QuickBooks item.
      newVendorItems: 1,
      newItemLineCount: 1,
    });
    expect(r.newItemLines.map((l: J) => l.description)).toEqual(["SHOP SUPPLIES"]);
    const vis = await vendorItems(A.tenantId);
    // The vendor's plywood item in sheets is tied to QuickBooks item 10; the oak's is new.
    expect(vis.map((v) => [v.catalogItemId, v.ext]).sort()).toEqual(
      [
        [bb, { qbo: "10" }],
        [oak, { from: "qbo_bill", qbo: "11" }],
      ].sort(),
    );
    const rows = await prices(A.tenantId);
    expect(
      rows.map((p) => [p.rawLineId, p.catalogItemId, p.unitPriceStd, p.vendorItemId]).sort(),
    ).toEqual(
      [
        ["1", bb, "62.5000", vis.find((v) => v.catalogItemId === bb)?.id],
        ["2", oak, "4.8500", vis.find((v) => v.catalogItemId === oak)?.id],
        // No QuickBooks item: recorded with no vendor item.
        ["5", oak, "5.0000", null],
        // The account line: its amount, as one standard unit, with no vendor item.
        ["3", rental, "85.0000", null],
      ].sort(),
    );
    expect(rows.find((p) => p.rawLineId === "3")).toMatchObject({
      qtyStd: "1.0000",
      ext: expect.objectContaining({
        amountOnly: true,
        account: { id: "7", name: "Equipment rental" },
      }),
    });
    for (const p of rows) {
      expect(p.agentVersionId).toBe(A.agentVersionId);
      expect(p.ext).toMatchObject({ source: "qbo_bill", matchMethod: "answer", uomAssumed: true });
    }
    expect(vis.find((v) => v.catalogItemId === bb)).toMatchObject({ lastPrice: "62.5000" });

    // Bill 146's plywood line names QuickBooks item 10: matched by it, never by its words.
    const next = await run({ from: "2026-09-01", to: "2026-09-30" });
    expect(next).toMatchObject({ bills: 1, recorded: 1, matched: 1, newItemLineCount: 0 });
    const [p146] = (await prices(A.tenantId)).filter((p) => p.observedOn === "2026-09-10");
    expect(p146).toMatchObject({
      catalogItemId: bb,
      unitPriceStd: "64.0000",
      vendorItemId: vis.find((v) => v.catalogItemId === bb)?.id,
      ext: expect.objectContaining({ matchMethod: "qbo_item" }),
    });
  });

  it("adds nothing twice: a re-run, an answer again, or a bill's next version", async () => {
    const again = await run({
      from: "2026-01-01",
      to: "2026-12-31",
      answers: [{ lineRef: `${bill145}:1`, catalogItemId: oak }],
    });
    expect(again).toMatchObject({ recorded: 0, answered: 0, alreadyRecorded: 6 });
    // QuickBooks sends bill 146 again with a new SyncToken (edited after the price was recorded).
    await A.qboBill({
      id: "146",
      syncToken: "1",
      vendorId: northline,
      date: "2026-09-10",
      lines: [
        {
          id: "1",
          item: "Plywood",
          description: "3/4 BB/BB BALTIC BIRCH 5X5",
          qty: 20,
          unitPrice: 63,
        },
      ],
    });
    const edited = await run({ from: "2026-01-01", to: "2026-12-31" });
    expect(edited).toMatchObject({ recorded: 0, alreadyRecorded: 5 });
    expect(await prices(A.tenantId)).toHaveLength(5);
  });

  it("refuses an answer for a line or a master item it can't find", async () => {
    expect(
      await errorOf(
        run({
          from: "2026-01-01",
          to: "2026-12-31",
          answers: [{ lineRef: `${bill145}:9`, catalogItemId: bb }],
        }),
      ),
    ).toMatch(/no bill line/);
    expect(
      await errorOf(
        run({
          from: "2026-01-01",
          to: "2026-12-31",
          answers: [{ lineRef: `${bill145}:4`, catalogItemId: northline }],
        }),
      ),
    ).toMatch(/master item/);
    expect(
      await errorOf(
        run({
          from: "2026-01-01",
          to: "2026-12-31",
          answers: [{ lineRef: "145:1", catalogItemId: bb }],
        }),
      ),
    ).toMatch(/lineRef/);
  });

  it("reads a long range in pages, continuing from `next`", async () => {
    const first = await run({ from: "2025-01-01", to: "2026-12-31", limit: 1 });
    // Bill 147's plywood line matches by its QuickBooks item.
    expect(first).toMatchObject({ bills: 1, recorded: 1, matched: 1 });
    expect(first.next).toMatch(/^2025-12-30:/);
    const second = await run({ from: "2025-01-01", to: "2026-12-31", limit: 1, after: first.next });
    expect(second).toMatchObject({ bills: 1, recorded: 0, alreadyRecorded: 4 });
    const third = await run({ from: "2025-01-01", to: "2026-12-31", limit: 5, after: second.next });
    expect(third).toMatchObject({ bills: 1, next: null });
    expect(await prices(A.tenantId)).toHaveLength(6);
    await expect(async () =>
      backfillFromBillsTool.run({ from: "2026-02-01", to: "2026-01-01" }, {} as never),
    ).rejects.toThrow(/after/);
  });

  it("leaves a bill booked from an invoice it registered: its prices are recorded once", async () => {
    // Staging, 2026-12-01: the AP agent registered Northline's invoice 20601 (its own lines
    // priced) and booked it as a bill with that number; the nightly run read the bill as new.
    const C = await insertShop(t.db, "Millwork C");
    const vendorId = await C.vendor("Northline Plywood");
    const item = await masterItem(C, "3/4 BB/BB BALTIC BIRCH 5X5");
    const invoice = await C.invoiceDoc(
      vendorId,
      [{ description: "3/4 BB/BB BALTIC BIRCH 5X5", qty: "10", uom: "SHT", unitPrice: "62.50" }],
      { date: "2026-08-03", header: { invoiceNumber: "INV-20601" } },
    );
    await t.db.insert(priceObservation).values({
      tenantId: C.tenantId,
      catalogItemId: item,
      vendorId,
      observedOn: "2026-08-03",
      unitPriceStd: "62.5000",
      qtyStd: "10.0000",
      standardUom: "sheet",
      currency: "USD",
      docLineId: invoice.lineIds[0] ?? null,
    });
    const line = { id: "1", item: "Plywood", description: "3/4 BB/BB BALTIC BIRCH 5X5" };
    await C.qboBill({
      id: "155",
      docNumber: "inv 20601",
      vendorId,
      date: "2026-08-03",
      lines: [{ ...line, qty: 10, unitPrice: 62.5 }],
    });
    // Another bill of the vendor's, never registered: read as before.
    await C.qboBill({
      id: "156",
      docNumber: "20602",
      vendorId,
      date: "2026-08-04",
      lines: [{ ...line, qty: 4, unitPrice: 63 }],
    });
    const r = await run({ from: "2026-08-01", to: "2026-08-31" }, C);
    expect(r).toMatchObject({ bills: 2, lines: 2, alreadyRecorded: 1, newItemLineCount: 1 });
    expect(r.newItemLines.map((l: J) => l.lineRef.split(":")[1])).toEqual(["1"]);
    expect(await prices(C.tenantId)).toHaveLength(1);
  });

  // AP tests, 2026-12-02: a bill's discount and tax went to the Master item manager and became
  // master items ("Promotional discount"). Owner, 2026-12-02: freight, delivery, surcharges and
  // fees are charges too, on an item line as on an account line.
  it("records a bill's charges against their charge items, never listing them: returns, discounts, tax, freight and fees", async () => {
    const G = await insertShop(t.db, "Millwork G");
    const vendorId = await G.vendor("Pecan Grove Fasteners");
    await G.qboBill({
      id: "5521",
      docNumber: "PGF-5521",
      vendorId,
      date: "2026-08-07",
      lines: [
        {
          id: "1",
          item: "Screws",
          description: "#8 X 1-1/4 WOOD SCREW",
          qty: 100,
          unitPrice: 0.12,
        },
        { id: "2", account: "Discounts taken", description: "Promotional discount", amount: 5 },
        { id: "3", account: "Sales tax payable", description: "Sales tax", amount: 0.99 },
        { id: "4", account: "Supplies", description: "Return RMA 2207", amount: -15 },
        { id: "5", account: "Freight", description: "Delivery", amount: 25 },
        { id: "6", item: "Freight", description: "Fuel surcharge", qty: 1, unitPrice: 9 },
        { id: "7", account: "Supplies", description: "Small order fee", amount: 10 },
      ],
    });
    const listed = await run({ from: "2026-08-01", to: "2026-08-31", listOnly: true }, G);
    expect(listed.unrecordedBills).toMatchObject([{ qboId: "5521", lineCount: 1 }]);
    const r = await run({ from: "2026-08-01", to: "2026-08-31" }, G);
    expect(r).toMatchObject({ lines: 7, skipped: 0, charges: 6, newItemLineCount: 1 });
    expect(r.newItemLines.map((l: J) => l.description)).toEqual(["#8 X 1-1/4 WOOD SCREW"]);
    // Owner, 2026-12-02: each under its standard name, credits negative, with the goods subtotal
    // (the screws, $12) and the charge's share of it.
    const rows = await t.db
      .select({
        label: sql<string>`${priceObservation.ext} ->> 'label'`,
        kind: sql<string>`${priceObservation.ext} ->> 'charge'`,
        amount: priceObservation.unitPriceStd,
        subtotal: priceObservation.goodsSubtotal,
        pct: priceObservation.subtotalPct,
      })
      .from(priceObservation)
      .where(eq(priceObservation.tenantId, G.tenantId))
      .orderBy(priceObservation.rawLineId);
    expect(rows.map((x) => [x.label, x.kind, x.amount, x.subtotal, x.pct])).toEqual([
      ["Promotional discount", "promotional_discount", "-5.0000", "12.0000", "-41.6667"],
      ["Sales tax", "sales_tax", "0.9900", "12.0000", "8.2500"],
      ["Return RMA 2207", "credit_return", "-15.0000", "12.0000", "-125.0000"],
      ["Delivery", "local_delivery", "25.0000", "12.0000", "208.3333"],
      ["Fuel surcharge", "fuel_surcharge", "9.0000", "12.0000", "75.0000"],
      ["Small order fee", "small_order_fee", "10.0000", "12.0000", "83.3333"],
    ]);
    // Read again: recorded once.
    const again = await run({ from: "2026-08-01", to: "2026-08-31" }, G);
    expect(again).toMatchObject({ charges: 0, alreadyRecorded: 6 });
    expect(await prices(G.tenantId)).toHaveLength(6);
  });

  // AP tests, 2026-12-02 (nightly run 01a23521): Northline's bill 20577 carries its invoice 20601
  // as an attachment, and was priced again: the numbers differ, the attachment links them.
  it("leaves a bill whose attached invoice was registered, whatever its number", async () => {
    const E = await insertShop(t.db, "Millwork E");
    const vendorId = await E.vendor("Northline Plywood");
    const item = await masterItem(E, "3/4 BB/BB BALTIC BIRCH 5X5");
    const invoice = await E.invoiceDoc(
      vendorId,
      [{ description: "3/4 BB/BB BALTIC BIRCH 5X5", qty: "10", uom: "SHT", unitPrice: "62.50" }],
      { date: "2026-08-03", header: { invoiceNumber: "20601" } },
    );
    await t.db.insert(priceObservation).values({
      tenantId: E.tenantId,
      catalogItemId: item,
      vendorId,
      observedOn: "2026-08-03",
      unitPriceStd: "62.5000",
      qtyStd: "10.0000",
      standardUom: "sheet",
      currency: "USD",
      docLineId: invoice.lineIds[0] ?? null,
    });
    const line = { id: "1", item: "Plywood", description: "3/4 BB/BB BALTIC BIRCH 5X5" };
    await E.qboBill({
      id: "577",
      docNumber: "20577",
      vendorId,
      date: "2026-08-03",
      lines: [{ ...line, qty: 10, unitPrice: 62.5 }],
    });
    const [qbo] = await t.db
      .select({ id: connection.id })
      .from(connection)
      .where(and(eq(connection.tenantId, E.tenantId), eq(connection.connector, "qbo")));
    const attach = (status: "done" | "failed", entityId: string) =>
      t.db.insert(externalAction).values({
        tenantId: E.tenantId,
        connectionId: qbo?.id as string,
        tool: "qbo.attachable.upload",
        idempotencyKey: `attach-${entityId}-${status}`,
        input: { documentId: invoice.documentId, entity: "Bill", entityId },
        status,
      });
    // An attachment that never went through links nothing.
    await attach("failed", "577");
    let r = await run({ from: "2026-08-01", to: "2026-08-31", listOnly: true }, E);
    expect(r).toMatchObject({ bills: 1, alreadyRecorded: 0 });
    await attach("done", "577");
    r = await run({ from: "2026-08-01", to: "2026-08-31" }, E);
    expect(r).toMatchObject({ bills: 1, alreadyRecorded: 1, newItemLineCount: 0 });
    expect(await prices(E.tenantId)).toHaveLength(1);
  });

  it("lists the bills with lines not recorded yet, with their documents, recording nothing", async () => {
    // AP agents (2026-12-01): the nightly agent reads which bills to hand off, one by one.
    const D = await insertShop(t.db, "Millwork D");
    const vendorId = await D.vendor("Northline Plywood");
    const item = await masterItem(D, "3/4 BB/BB BALTIC BIRCH 5X5");
    // Bill 301's invoice was registered with its prices: not listed (#859).
    const invoice = await D.invoiceDoc(
      vendorId,
      [{ description: "3/4 BB/BB BALTIC BIRCH 5X5", qty: "10", uom: "SHT", unitPrice: "62.50" }],
      { date: "2026-08-03", header: { invoiceNumber: "301" } },
    );
    await t.db.insert(priceObservation).values({
      tenantId: D.tenantId,
      catalogItemId: item,
      vendorId,
      observedOn: "2026-08-03",
      unitPriceStd: "62.5000",
      qtyStd: "10.0000",
      standardUom: "sheet",
      currency: "USD",
      docLineId: invoice.lineIds[0] ?? null,
    });
    const line = { id: "1", item: "Plywood", description: "3/4 BB/BB BALTIC BIRCH 5X5" };
    await D.qboBill({
      id: "301",
      docNumber: "301",
      vendorId,
      date: "2026-08-03",
      lines: [{ ...line, qty: 10, unitPrice: 62.5 }],
    });
    // Bill 302 has a file attached and two lines, none recorded.
    const { transactionId: bill302 } = await D.qboBill({
      id: "302",
      docNumber: "302",
      vendorId,
      date: "2026-08-05",
      lines: [
        { ...line, qty: 4, unitPrice: 63 },
        { id: "2", account: "Shop supplies", description: "Sanding discs", amount: 40 },
      ],
    });
    const attached = await D.invoiceDoc(vendorId, [], { unlinked: true });
    await t.db
      .update(document)
      .set({ transactionId: bill302 })
      .where(eq(document.id, attached.documentId));

    const r = await run({ from: "2026-08-01", to: "2026-08-31", listOnly: true }, D);
    expect(r).toMatchObject({ bills: 2, recorded: 0, newItemLineCount: 0 });
    expect(r.unrecordedBills).toEqual([
      {
        transactionId: bill302,
        qboId: "302",
        vendorId,
        vendorName: "Northline Plywood",
        docNumber: "302",
        txnDate: "2026-08-05",
        lineCount: 2,
        documentIds: [attached.documentId],
      },
    ]);
    expect(await prices(D.tenantId)).toHaveLength(1);
    expect(
      await errorOf(
        run(
          {
            from: "2026-08-01",
            to: "2026-08-31",
            listOnly: true,
            answers: [{ lineRef: `${bill302}:1`, catalogItemId: item }],
          },
          D,
        ),
      ),
    ).toMatch(/not both/);
  });

  it("reads only the bills named by transactionIds, whatever their date", async () => {
    // AP agents (2026-12-01): the analyst itemizes one bill with no invoice.
    const E = await insertShop(t.db, "Millwork E");
    const vendorId = await E.vendor("Northline Plywood");
    const item = await masterItem(E, "3/4 BB/BB BALTIC BIRCH 5X5");
    const line = { id: "1", item: "Plywood", description: "3/4 BB/BB BALTIC BIRCH 5X5" };
    const { transactionId: one } = await E.qboBill({
      id: "401",
      vendorId,
      date: "2026-03-02",
      lines: [{ ...line, qty: 5, unitPrice: 61 }],
    });
    await E.qboBill({
      id: "402",
      vendorId,
      date: "2026-03-03",
      lines: [{ ...line, qty: 2, unitPrice: 60 }],
    });

    const listed = await run({ transactionIds: [one], listOnly: true }, E);
    expect(listed).toMatchObject({ from: null, to: null, bills: 1, next: null });
    expect(listed.unrecordedBills.map((b: J) => b.qboId)).toEqual(["401"]);

    const read = await run({ transactionIds: [one] }, E);
    expect(read.newItemLines.map((l: J) => l.lineRef)).toEqual([`${one}:1`]);
    const answered = await run(
      { transactionIds: [one], answers: [{ lineRef: `${one}:1`, catalogItemId: item }] },
      E,
    );
    expect(answered).toMatchObject({ answered: 1, newItemLineCount: 0 });
    expect(await prices(E.tenantId)).toHaveLength(1);
    expect(await run({ transactionIds: [one], listOnly: true }, E)).toMatchObject({
      unrecordedBills: [],
    });
    // Neither a range nor bills: refused.
    expect(await errorOf(run({ listOnly: true }, E))).toMatch(/transactionIds/);
  });

  it("prices each client's bills into its own catalog only", async () => {
    // B's plywood line names QuickBooks item 10 too, but A's vendor item is A's: listed.
    const r = await run({ from: "2026-01-01", to: "2026-12-31" }, B);
    expect(r).toMatchObject({ bills: 1, recorded: 0, matched: 0, newItemLineCount: 1 });
    // A's master item and A's bill line are not B's to answer with.
    const bLine = r.newItemLines[0].lineRef;
    expect(
      await errorOf(
        run(
          {
            from: "2026-01-01",
            to: "2026-12-31",
            answers: [{ lineRef: bLine, catalogItemId: bb }],
          },
          B,
        ),
      ),
    ).toMatch(/master item/);
    expect(
      await errorOf(
        run(
          {
            from: "2026-01-01",
            to: "2026-12-31",
            answers: [{ lineRef: `${bill145}:4`, catalogItemId: bb }],
          },
          B,
        ),
      ),
    ).toMatch(/no bill line/);
    expect(await prices(B.tenantId)).toEqual([]);
    expect(await prices(A.tenantId)).toHaveLength(6);
  });
});
