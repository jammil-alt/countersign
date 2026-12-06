// P-9 (docs/plan.md §1.71): QuickBooks pieces of the buyer, against a throwaway database as the
// Worker's role: a vendor tied to its QuickBooks vendor (kept, found by name, or a new one's id),
// a chosen quote laid out as a QuickBooks purchase order's account lines in cents, a split ordered
// as one order per vendor, and the back office's bill-price import paging to the end and safe to
// run again. C2.4: a catalog item tied to its QuickBooks item (by the import, by name, or given) is
// ordered as an item line, the rest as account lines. Client B never reaches client A's rows (invariant 1).

import { isoToday } from "@countersign/core";
import { closeDb, createDb, type Db, tenant, vendor, withTenant } from "@countersign/db";
import { createTestDatabase, databaseAvailable, type TestDatabase } from "@countersign/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { importBillPrices, MATERIALS_ACTIONS } from "../api";
import { vendorItem } from "../schema";
import { insertShop, type ShopFixture } from "../testing.test-helper";
import { catalogCreateItem, type PackTool, packToolContext } from "../tools";
import { poContent } from "./po";
import { cents } from "./qbo";
import { matchRequestLines } from "./requests";
import {
  itemQboTool,
  poQboLinesTool,
  quoteCreate,
  quoteMarkSent,
  quoteRecord,
  requestCreate,
  requestUpdate,
  vendorQboTool,
} from "./tools";

const online = await databaseAvailable();

// biome-ignore lint/suspicious/noExplicitAny: tool outputs are read loosely in tests.
type J = any;

describe("cents", () => {
  it("rounds half up to two places, in decimal", () => {
    expect(cents("3.9999")).toBe("4.00");
    expect(cents("10.005")).toBe("10.01");
    expect(cents("10.0049")).toBe("10.00");
    expect(cents("0")).toBe("0.00");
  });
});

describe.skipIf(!online)("QuickBooks pieces of the buyer (database)", () => {
  let t: TestDatabase;
  let db: Db;
  let A: ShopFixture;
  let B: ShopFixture;
  const settings: Record<string, unknown> = {};
  const ctx = (shop: ShopFixture) =>
    packToolContext({
      tenantId: shop.tenantId,
      agentVersionId: shop.agentVersionId,
      mode: "live",
      settings,
      db,
    });
  const call = async (tool: PackTool, input: unknown, shop: ShopFixture = A): Promise<J> =>
    tool.output.parse(await tool.run(input, ctx(shop)));
  const fails = async (tool: PackTool, input: unknown, shop: ShopFixture = A) => {
    try {
      await tool.run(input, ctx(shop));
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    return null;
  };
  const v: Record<string, string> = {};
  /**
   * An RFQ asks a vendor only about the items it carries: each line gets a catalog item (added,
   * and chosen by a person, when it has none) the vendors carry.
   */
  const carried = async (requestId: string, lines: J[], vendorIds: string[]) => {
    for (const l of lines) {
      let itemId = l.catalogItemId as string | null;
      if (!itemId) {
        itemId = (await call(catalogCreateItem, { description: l.description })).item.id as string;
        await matchRequestLines(
          db,
          { tenantId: A.tenantId, agentVersionId: A.agentVersionId, runId: null, testRun: false },
          { requestId, choices: [{ lineId: l.id, catalogItemId: itemId }] },
        );
      }
      for (const vendorId of vendorIds) await A.carries(vendorId, itemId, l.description);
    }
  };

  beforeAll(async () => {
    const created = await createTestDatabase();
    if (!created) throw new Error("database vanished");
    t = created;
    const url = new URL(t.url);
    url.searchParams.set("options", "-c role=cs_worker");
    db = createDb(url.toString(), { max: 2 });
    A = await insertShop(t.db, "Millwork A");
    B = await insertShop(t.db, "Millwork B");
    v.keystone = await A.vendor("Keystone Lumber");
    v.northline = await A.vendor("Northline Plywood");
    v.cedar = await A.vendor("Cedar Ridge Supply");
    await t.db
      .update(vendor)
      .set({ externalRefs: { qbo: "56" } })
      .where(eq(vendor.id, v.keystone as string));
  });
  afterAll(async () => {
    if (db) await closeDb(db);
    await t?.drop();
  });

  it("ties a vendor to QuickBooks: kept, found by its one same name, or the new one's id", async () => {
    expect(await call(vendorQboTool, { vendorId: v.keystone })).toMatchObject({
      qboVendorId: "56",
      how: "stored",
      create: null,
    });
    // Northline: one active QuickBooks vendor of the same name, spacing and case aside.
    const found = await call(vendorQboTool, {
      vendorId: v.northline,
      qboVendors: [
        { id: "71", name: "NORTHLINE  plywood", active: true },
        { id: "72", name: "Northline Plywood", active: false },
        { id: "90", name: "Keystone Lumber" },
      ],
    });
    expect(found).toMatchObject({ qboVendorId: "71", how: "found" });
    const [row] = await t.db
      .select()
      .from(vendor)
      .where(eq(vendor.id, v.northline as string));
    expect(row?.externalRefs).toMatchObject({ qbo: "71" });
    // Cedar Ridge: two of the same name is no match; the step is told what to create.
    const none = await call(vendorQboTool, {
      vendorId: v.cedar,
      qboVendors: [
        { id: "80", name: "Cedar Ridge Supply" },
        { id: "81", name: "Cedar Ridge Supply." },
      ],
    });
    expect(none).toMatchObject({
      qboVendorId: null,
      create: { displayName: "Cedar Ridge Supply" },
    });
    // qbo.vendor.create made it: its id is kept, and a different one later is refused.
    expect(await call(vendorQboTool, { vendorId: v.cedar, qboVendorId: "99" })).toMatchObject({
      qboVendorId: "99",
      how: "given",
    });
    expect(await fails(vendorQboTool, { vendorId: v.cedar, qboVendorId: "100" })).toMatch(
      /already QuickBooks vendor 99/,
    );
    expect(await fails(vendorQboTool, { vendorId: v.cedar }, B)).toMatch(/not found/);
  });

  it("adds our vendor from a new QuickBooks id without waiting for the sync (DQ-005)", async () => {
    const made = await call(vendorQboTool, { qboVendorId: "300", name: "Harbor Fasteners" });
    expect(made).toMatchObject({
      qboVendorId: "300",
      vendorName: "Harbor Fasteners",
      how: "created",
    });
    const rows = await t.db.select().from(vendor).where(eq(vendor.tenantId, A.tenantId));
    const harbor = rows.filter((r) => r.name === "Harbor Fasteners");
    // Keyed by external_refs.qbo, as the QuickBooks sync finds a vendor first, so it updates this row.
    expect(harbor).toHaveLength(1);
    expect(harbor[0]?.id).toBe(made.vendorId);
    expect(harbor[0]?.externalRefs).toMatchObject({ qbo: "300" });
    // Again with the same id: the same vendor, no second row.
    expect(
      await call(vendorQboTool, { qboVendorId: "300", name: "Harbor Fasteners Inc" }),
    ).toMatchObject({ vendorId: made.vendorId, how: "stored" });
    // A vendor we already have by name is tied, not doubled; one tied elsewhere is refused.
    const pine = await A.vendor("Pine Hardware");
    expect(await call(vendorQboTool, { qboVendorId: "301", name: "PINE hardware" })).toMatchObject({
      vendorId: pine,
      vendorName: "Pine Hardware",
      how: "created",
    });
    expect(await fails(vendorQboTool, { qboVendorId: "302", name: "Northline Plywood" })).toMatch(
      /already QuickBooks vendor 71/,
    );
    // Client B's QuickBooks 300 is its own vendor, never client A's (invariant 1).
    const theirs = await call(vendorQboTool, { qboVendorId: "300", name: "Harbor Fasteners" }, B);
    expect(theirs.how).toBe("created");
    expect(theirs.vendorId).not.toBe(made.vendorId);
    // Neither vendorId nor a name: refused.
    expect(vendorQboTool.input.safeParse({ qboVendorId: "303" }).success).toBe(false);
  });

  let requestId: string;
  let lineIds: string[];
  let quotes: Record<string, string>;

  it("lays out the chosen quote as QuickBooks account lines in cents, and refuses without an account", async () => {
    const r = await call(requestCreate, {
      channel: "email",
      neededBy: "2099-12-01",
      lines: [
        { description: "3/4 BB/BB BALTIC BIRCH 5X5", qty: "3", unit: "sheets" },
        { description: "4/4 RED OAK FAS", qty: "150", unit: "BF" },
      ],
    });
    requestId = r.request.id;
    lineIds = r.request.lines.map((l: J) => l.id);
    await carried(requestId, r.request.lines, [v.keystone as string, v.northline as string]);
    const rfq = await call(quoteCreate, { requestId, vendorIds: [v.keystone, v.northline] });
    quotes = Object.fromEntries(rfq.quotes.map((q: J) => [q.vendorName, q.id]));
    for (const id of Object.values(quotes)) {
      await call(quoteMarkSent, { quoteRequestId: id, sentVia: "email" });
    }
    await call(quoteRecord, {
      quoteRequestId: quotes["Keystone Lumber"],
      lines: [
        { requestLineId: lineIds[0], unitPrice: "61.3333", unit: "SHT" },
        { requestLineId: lineIds[1], unitPrice: "4.605", unit: "BF" },
      ],
    });
    await call(quoteRecord, {
      quoteRequestId: quotes["Northline Plywood"],
      lines: [{ requestLineId: lineIds[1], unitPrice: "4.50", unit: "BF" }],
    });
    const input = {
      requestId,
      quoteRequestId: quotes["Keystone Lumber"],
      txnDate: "2026-11-08",
    };
    expect(await fails(poQboLinesTool, input)).toMatch(/set the QuickBooks account/);
    settings.qbo_account_id = "33";
    const out = await call(poQboLinesTool, input);
    expect(out.order).toMatchObject({
      vendorId: "56",
      txnDate: "2026-11-08",
      dueDate: "2099-12-01",
      currency: "USD",
      // 3 × 61.3333 = 183.9999 → 184.00; 150 × 4.605 = 690.75.
      expectedTotal: "874.75",
    });
    expect(out.order.lines.map((l: J) => [l.accountId, l.amount])).toEqual([
      ["33", "184.00"],
      ["33", "690.75"],
    ]);
    expect(out.order.lines[0].description).toContain("3 SHT at 61.3333");
    expect(out.order.docNumber).toMatch(/^PO-[0-9A-F]{8}$/);
    expect(out.sources).toEqual(expect.arrayContaining([requestId, quotes["Keystone Lumber"]]));
    // The step's own account wins; another client can't lay out A's order.
    expect(
      (await call(poQboLinesTool, { ...input, accountId: "44" })).order.lines[0].accountId,
    ).toBe("44");
    expect(await fails(poQboLinesTool, input, B)).toMatch(/not found/);
    settings.qbo_account_id = undefined;
  });

  it("rounds each line to cents before the total, the same on the PDF and in QuickBooks", async () => {
    settings.qbo_account_id = "33";
    const r = await call(requestCreate, {
      channel: "email",
      lines: [
        { description: "#8 X 1-1/4 WOOD SCREW", qty: "250", unit: "EA" },
        { description: "#8 X 1-5/8 WOOD SCREW", qty: "250", unit: "EA" },
      ],
    });
    const ids = r.request.lines.map((l: J) => l.id);
    await carried(r.request.id, r.request.lines, [v.keystone as string]);
    const rfq = await call(quoteCreate, { requestId: r.request.id, vendorIds: [v.keystone] });
    const quoteId = rfq.quotes[0].id;
    await call(quoteMarkSent, { quoteRequestId: quoteId, sentVia: "email" });
    await call(quoteRecord, {
      quoteRequestId: quoteId,
      lines: ids.map((id: string) => ({ requestLineId: id, unitPrice: "0.1275", unit: "EA" })),
    });
    // 250 × 0.1275 = 31.875 → 31.88 a line; 63.76 in all (not 63.75, the rounded sum).
    const out = await call(poQboLinesTool, {
      requestId: r.request.id,
      quoteRequestId: quoteId,
      txnDate: "2026-11-08",
    });
    expect(out.order.expectedTotal).toBe("63.76");
    const pdf = await withTenant(db, A.tenantId, (tx) =>
      poContent(tx, { tenantId: A.tenantId } as never, {
        requestId: r.request.id,
        quoteRequestId: quoteId,
      }),
    );
    expect(pdf.content.lines.map((l) => l.amount)).toEqual(["31.8800", "31.8800"]);
    expect(pdf.content.total).toBe("63.7600");
    settings.qbo_account_id = undefined;
  });

  it("never orders the asked number in the vendor's own unit when it gave no quantity", async () => {
    settings.qbo_account_id = "33";
    const r = await call(requestCreate, {
      channel: "email",
      lines: [{ description: "#8 X 1-5/8 WOOD SCREW", qty: "500", unit: "EA" }],
    });
    await carried(r.request.id, r.request.lines, [v.keystone as string]);
    const rfq = await call(quoteCreate, { requestId: r.request.id, vendorIds: [v.keystone] });
    const quoteId = rfq.quotes[0].id;
    await call(quoteMarkSent, { quoteRequestId: quoteId, sentVia: "email" });
    const rec = await call(quoteRecord, {
      quoteRequestId: quoteId,
      lines: [{ requestLineId: r.request.lines[0].id, unitPrice: "9.00", unit: "BX" }],
    });
    // Per box, size unknown, no quantity: not 500 boxes.
    expect(rec.lines[0].qty).toBeNull();
    expect(
      await fails(poQboLinesTool, {
        requestId: r.request.id,
        quoteRequestId: quoteId,
        txnDate: "2026-11-08",
      }),
    ).toMatch(/quoted per BX without saying how many/);
    // 5 boxes asked, quoted per case with no quantity: a case is not a box; no order of 5 cases.
    const boxes = await call(requestCreate, {
      channel: "email",
      lines: [{ description: "#8 X 2 WOOD SCREW 100/BX", qty: "5", unit: "BX" }],
    });
    await carried(boxes.request.id, boxes.request.lines, [v.keystone as string]);
    const rfq2 = await call(quoteCreate, { requestId: boxes.request.id, vendorIds: [v.keystone] });
    const q2 = rfq2.quotes[0].id;
    await call(quoteMarkSent, { quoteRequestId: q2, sentVia: "email" });
    const rec2 = await call(quoteRecord, {
      quoteRequestId: q2,
      lines: [{ requestLineId: boxes.request.lines[0].id, unitPrice: "80.00", unit: "CS" }],
    });
    expect(rec2.lines[0].qty).toBeNull();
    expect(
      await fails(poQboLinesTool, { requestId: boxes.request.id, quoteRequestId: q2 }),
    ).toMatch(/quoted per CS without saying how many/);
    settings.qbo_account_id = undefined;
  });

  it("dates the order on the client's own day, not the UTC one", async () => {
    settings.qbo_account_id = "33";
    await t.db
      .update(tenant)
      .set({ timezone: "America/Los_Angeles" })
      .where(eq(tenant.id, A.tenantId));
    try {
      const r = await call(requestCreate, {
        channel: "email",
        lines: [{ description: "3/4 BB/BB BALTIC BIRCH 5X5", qty: "2", unit: "sheets" }],
      });
      await carried(r.request.id, r.request.lines, [v.keystone as string]);
      const rfq = await call(quoteCreate, { requestId: r.request.id, vendorIds: [v.keystone] });
      const quoteId = rfq.quotes[0].id;
      await call(quoteMarkSent, { quoteRequestId: quoteId, sentVia: "email" });
      // 18:30 in Los Angeles on November 30 is December 1 in UTC.
      await call(quoteRecord, {
        quoteRequestId: quoteId,
        receivedAt: "2026-12-01T02:30:00Z",
        lines: [{ requestLineId: r.request.lines[0].id, unitPrice: "60.00", unit: "SHT" }],
      });
      const pdf = await withTenant(db, A.tenantId, (tx) =>
        poContent(tx, { tenantId: A.tenantId } as never, {
          requestId: r.request.id,
          quoteRequestId: quoteId,
        }),
      );
      expect(pdf.content.date).toBe("2026-11-30");
      const before = isoToday(new Date(), "America/Los_Angeles");
      const out = await call(poQboLinesTool, { requestId: r.request.id, quoteRequestId: quoteId });
      expect([before, isoToday(new Date(), "America/Los_Angeles")]).toContain(out.order.txnDate);
    } finally {
      await t.db.update(tenant).set({ timezone: "UTC" }).where(eq(tenant.id, A.tenantId));
      settings.qbo_account_id = undefined;
    }
  });

  it("orders a split as one QuickBooks order per vendor, each quote once", async () => {
    settings.qbo_account_id = "33";
    const northline = await call(poQboLinesTool, {
      requestId,
      quoteRequestId: quotes["Northline Plywood"],
      requestLineIds: [lineIds[1]],
      txnDate: "2026-11-08",
    });
    expect(northline.order).toMatchObject({ vendorId: "71", expectedTotal: "675.00" });
    expect(northline.order.docNumber).toMatch(/^PO-[0-9A-F]{8}-[0-9A-F]{4}$/);
    const first = await call(requestUpdate, {
      requestId,
      order: { connector: "qbo", externalId: "1001", quoteRequestId: quotes["Keystone Lumber"] },
    });
    expect(first.request.status).toBe("ordered");
    const second = await call(requestUpdate, {
      requestId,
      order: { connector: "qbo", externalId: "1002", quoteRequestId: quotes["Northline Plywood"] },
    });
    expect(second.request.orders.map((o: J) => [o.externalId, o.quoteRequestId])).toEqual([
      ["1001", quotes["Keystone Lumber"]],
      ["1002", quotes["Northline Plywood"]],
    ]);
    expect(second.request.orderExternalId).toBe("1001");
    // A quote is ordered once, and an order without its quote is not a split.
    expect(
      await fails(requestUpdate, {
        requestId,
        order: { connector: "qbo", externalId: "1003", quoteRequestId: quotes["Keystone Lumber"] },
      }),
    ).toMatch(/already ordered/);
    expect(
      await fails(requestUpdate, { requestId, order: { connector: "qbo", externalId: "1004" } }),
    ).toMatch(/already ordered/);
    // The same order again changes nothing.
    expect(
      (
        await call(requestUpdate, {
          requestId,
          order: {
            connector: "qbo",
            externalId: "1002",
            quoteRequestId: quotes["Northline Plywood"],
          },
        })
      ).changed,
    ).toEqual([]);
    settings.qbo_account_id = undefined;
  });

  it("imports bill prices page after page to the end, as the person's, and again adds nothing", async () => {
    // DQ-003: a bill line matches only the vendor item tied to its QuickBooks item.
    const plywood = await call(catalogCreateItem, { description: "3/4 BB/BB BALTIC BIRCH 5X5" });
    await t.db.insert(vendorItem).values({
      tenantId: A.tenantId,
      vendorId: v.northline as string,
      catalogItemId: plywood.item.id,
      name: "3/4 BB/BB BALTIC BIRCH 5X5",
      vendorUom: "sheet",
      stdPerVendorUom: "1",
      ext: { qbo: "10" },
    });
    for (const [id, date] of [
      ["501", "2026-08-03"],
      ["502", "2026-08-10"],
      ["503", "2026-08-17"],
    ] as const) {
      await A.qboBill({
        id,
        vendorId: v.northline as string,
        date,
        lines: [
          {
            id: "1",
            item: "Plywood",
            description: "3/4 BB/BB BALTIC BIRCH 5X5",
            qty: 4,
            unitPrice: 60,
          },
        ],
      });
    }
    const first = await importBillPrices(
      db,
      { tenantId: A.tenantId, userId: A.userId },
      { from: "2026-08-01", to: "2026-08-31" },
      1,
    );
    // C2.4: the plywood is tied to the QuickBooks item its bill lines name, once.
    expect(first).toMatchObject({
      bills: 3,
      recorded: 3,
      charges: 0,
      matched: 3,
      newItemLineCount: 0,
      more: false,
      qboItemsTied: 1,
    });
    expect(first.pages).toBeGreaterThanOrEqual(3);
    const again = await importBillPrices(
      db,
      { tenantId: A.tenantId, userId: A.userId },
      { from: "2026-08-01", to: "2026-08-31" },
    );
    expect(again).toMatchObject({ recorded: 0, alreadyRecorded: 3, qboItemsTied: 0 });
    // B has no bills of A's to read; the action checks its range.
    expect(
      await importBillPrices(
        db,
        { tenantId: B.tenantId, userId: B.userId },
        { from: "2026-08-01", to: "2026-08-31" },
      ),
    ).toMatchObject({ bills: 0, recorded: 0 });
    const action = MATERIALS_ACTIONS["import-bill-prices"];
    expect(action?.input.safeParse({ from: "2026-09-01", to: "2026-08-01" }).success).toBe(false);
    expect(action?.input.safeParse({ from: "2026-08-01", to: "2026-08-31" }).success).toBe(true);
  });

  // C2.4 (docs/plan.md §1.205): after the import above tied the plywood to QuickBooks item 10.
  it("orders a tied item as a QuickBooks item line and the rest as account lines", async () => {
    const r = await call(requestCreate, {
      channel: "email",
      lines: [
        { description: "3/4 BB/BB BALTIC BIRCH 5X5", qty: "3", unit: "sheets" },
        { description: "4/4 RED OAK FAS", qty: "150", unit: "BF" },
      ],
    });
    // The oak isn't in the catalog yet: added, and a person says the line is it.
    const oakItem = await call(catalogCreateItem, { description: "4/4 RED OAK FAS" });
    const matched = await matchRequestLines(
      db,
      { tenantId: A.tenantId, agentVersionId: A.agentVersionId, runId: null, testRun: false },
      {
        requestId: r.request.id,
        choices: [{ lineId: r.request.lines[1].id, catalogItemId: oakItem.item.id }],
      },
    );
    const [bb, oak] = matched.request.lines.map((l: J) => l.catalogItemId as string);
    expect(bb).toBeTruthy();
    expect(oak).toBe(oakItem.item.id);
    await carried(r.request.id, matched.request.lines, [v.keystone as string]);
    const rfq = await call(quoteCreate, { requestId: r.request.id, vendorIds: [v.keystone] });
    const quoteId = rfq.quotes[0].id;
    await call(quoteMarkSent, { quoteRequestId: quoteId, sentVia: "email" });
    await call(quoteRecord, {
      quoteRequestId: quoteId,
      lines: [
        { requestLineId: r.request.lines[0].id, unitPrice: "61.3333", unit: "SHT" },
        { requestLineId: r.request.lines[1].id, unitPrice: "4.605", unit: "BF" },
      ],
    });
    const input = { requestId: r.request.id, quoteRequestId: quoteId, txnDate: "2026-11-08" };

    // The plywood's tie is kept; another id for it is refused; B can't reach A's item.
    expect(await call(itemQboTool, { catalogItemId: bb })).toMatchObject({
      qboItemId: "10",
      how: "stored",
    });
    expect(await fails(itemQboTool, { catalogItemId: bb, qboItemId: "11" })).toMatch(
      /already QuickBooks item 10/,
    );
    expect(await fails(itemQboTool, { catalogItemId: bb }, B)).toMatch(/not found/);

    // The oak has no QuickBooks item: its line needs the expense account, and says so.
    expect(await fails(poQboLinesTool, input)).toMatch(/line 2 has no QuickBooks item/);
    const mixed = await call(poQboLinesTool, { ...input, accountId: "33" });
    expect(mixed.order.lines).toEqual([
      {
        itemId: "10",
        description: expect.stringContaining("3 SHT at 61.3333"),
        qty: "3",
        unitPrice: "61.3333",
        amount: "184.00",
      },
      { accountId: "33", description: expect.any(String), amount: "690.75" },
    ]);
    expect(mixed.order.expectedTotal).toBe("874.75");
    expect(mixed.untied).toEqual([{ catalogItemId: oak, name: expect.any(String) }]);
    expect(mixed.sources).toEqual(expect.arrayContaining([bb, oak]));

    // Not tied by a name that two QuickBooks items share, nor by a category or an inactive one.
    const { searchName } = await call(itemQboTool, { catalogItemId: oak });
    const none = await call(itemQboTool, {
      catalogItemId: oak,
      qboItems: [
        { id: "40", name: searchName },
        { id: "41", name: `${searchName}.` },
        { id: "42", name: searchName, type: "Category" },
        { id: "43", name: searchName, active: false },
      ],
    });
    expect(none).toMatchObject({ qboItemId: null, how: null });
    // The one active item of the same name (case and spacing aside) is it, and is kept.
    const found = await call(itemQboTool, {
      catalogItemId: oak,
      qboItems: [
        { id: "41", name: `  ${searchName.toUpperCase()} ` },
        { id: "42", name: searchName, type: "Category" },
      ],
    });
    expect(found).toMatchObject({ qboItemId: "41", how: "found" });
    // Every line an item line: no expense account needed.
    const items = await call(poQboLinesTool, input);
    expect(items.order.lines.map((l: J) => [l.itemId, l.accountId])).toEqual([
      ["10", undefined],
      ["41", undefined],
    ]);
    expect(items.untied).toEqual([]);
  });
});
