// §1.255 against a throwaway database, as the Worker's role: the Redline contract saved through
// Save to records (its service schedule and rate rules with their items), then its October
// invoice, read as work orders, checked through the tool: the same findings as the pure check,
// and an answer typed for the steps after it.

import { readFileSync } from "node:fs";
import { closeDb, createDb, type Db } from "@countersign/db";
import { createTestDatabase, databaseAvailable, type TestDatabase } from "@countersign/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MATERIALS_ACTIONS } from "../api";
import { ContractSaveInput, contractGet, contractSave } from "../contracts/tools";
import { catalogItem } from "../schema";
import { insertShop, type ShopFixture } from "../testing.test-helper";
import { packToolContext } from "../tools";
import { billWorkOrdersTool } from "./billing";
import { markBilledTool, recordWorkOrdersTool } from "./history";
import { ServiceCheckOut } from "./reading";
import { serviceInvoiceCheck } from "./tools";

const online = await databaseAvailable();
const fixture = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../fixtures/service/${name}`, import.meta.url), "utf8"),
  );

describe.skipIf(!online)("the work-order check (database)", () => {
  let t: TestDatabase;
  let db: Db;
  let A: ShopFixture;

  beforeAll(async () => {
    const created = await createTestDatabase();
    if (!created) throw new Error("database vanished");
    t = created;
    const url = new URL(t.url);
    url.searchParams.set("options", "-c role=cs_worker");
    db = createDb(url.toString(), { max: 2 });
    A = await insertShop(t.db, "Keystone ATM Services");
  });
  afterAll(async () => {
    if (db) await closeDb(db);
    await t?.drop();
  });

  const tools = (mode: "live" | "test" = "live") =>
    packToolContext({
      tenantId: A.tenantId,
      agentVersionId: A.agentVersionId,
      mode,
      db,
      settings: {},
    });

  it("saves the contract's schedule and checks the invoice's 76 work orders", async () => {
    // The contract's items on the master list first (in an agent, the Master item manager adds
    // them; a contract's prices are placed on master items, never guessed onto one).
    const input = fixture("RTS-KAS-0425.contract.json");
    const units: Record<string, "hour" | "each"> = { hour: "hour", each: "each" };
    const made = await t.db
      .insert(catalogItem)
      .values(
        (input.items as { name: string; vendorUom: string }[]).map((it) => ({
          tenantId: A.tenantId,
          category: "other" as const,
          canonicalName: it.name,
          standardUom: units[it.vendorUom] ?? "each",
        })),
      )
      .returning({ id: catalogItem.id });
    input.items = input.items.map((it: Record<string, unknown>, i: number) => ({
      ...it,
      catalogItemId: made[i]?.id,
    }));
    const saved = (await contractSave.run(input, tools())) as {
      vendorId: string;
      unmatchedRateItems: string[];
      contract: { serviceTerms: { zones: unknown[] }; rateRules: { when?: string }[] };
      prices: { created: number; unplaced: number };
    };
    expect(saved.unmatchedRateItems).toEqual([]);
    expect(saved.contract.serviceTerms.zones).toHaveLength(2);
    expect(saved.contract.rateRules.map((r) => r.when ?? null)).toEqual([
      "after_hours",
      "weekend",
      "holiday",
      null,
      null,
      null,
    ]);
    const got = (await contractGet.run(
      { vendorId: saved.vendorId, on: "2026-11-04" },
      tools(),
    )) as {
      prices: { name: string; price: string }[];
    };
    expect(got.prices.map((p) => [p.name, p.price])).toEqual(
      expect.arrayContaining([
        ["Standard labor", "105.0000"],
        ["Trip charge - Zone 2", "140.0000"],
      ]),
    );

    const out = (await serviceInvoiceCheck.run(
      { reading: fixture("RTS-240871.reading.json") },
      tools(),
    )) as { check: unknown; subject: string; body: string; vendorId: string };
    const check = ServiceCheckOut.parse(out.check);
    expect(out.vendorId).toBe(saved.vendorId);
    expect(check.invoice).toMatchObject({
      billed: "52060.78",
      allowed: "51842.29",
      held: "462.72",
    });
    expect(check.counts).toMatchObject({ tickets: 76, withFindings: 8 });
    expect(out.subject).toBe(
      "Invoice RTS-240871 from Redline Terminal Services LLC: 10 findings, $218.49 over the contract",
    );
    expect(out.body).toContain(
      "- RTS-WO-771343 bills $60.87 prevailing wage in TX, which has none ($60.87).",
    );
  });

  // Owner, 2026-12-02: the work orders checked are kept; a later invoice billing one again, the
  // same invoice sent again and a work order already billed to a customer are caught.
  it("keeps the checked work orders, and catches them billed again", async () => {
    const reading = fixture("RTS-240871.reading.json");
    type Out = {
      vendorId: string;
      check: {
        invoice: { allowed: string };
        tickets: { number: string; findings: { code: string }[] }[];
      };
      reviewedBefore: { at: string } | null;
    };
    const first = (await serviceInvoiceCheck.run({ reading }, tools())) as Out;
    expect(first.reviewedBefore).toBeNull();
    // A test run saves nothing; a live one saves the 76.
    const asTest = (await recordWorkOrdersTool.run(
      { vendorId: first.vendorId, check: first.check },
      tools("test"),
    )) as { saved: number };
    expect(asTest.saved).toBe(76);
    expect((await serviceInvoiceCheck.run({ reading }, tools())) as Out).toMatchObject({
      reviewedBefore: null,
    });
    const saved = (await recordWorkOrdersTool.run(
      { vendorId: first.vendorId, check: first.check },
      tools(),
    )) as { saved: number };
    expect(saved.saved).toBe(76);
    // The same invoice again: named as checked before.
    const again = (await serviceInvoiceCheck.run({ reading }, tools())) as Out;
    expect(again.reviewedBefore?.at).toBeTruthy();
    // A later invoice billing RTS-WO-771610 again: $0, billed before.
    const later = {
      ...reading,
      invoiceNumber: "RTS-250001",
      total: reading.tickets.find((k: { number: string }) => k.number === "RTS-WO-771610").total,
      tickets: reading.tickets.filter((k: { number: string }) => k.number === "RTS-WO-771610"),
    };
    const second = (await serviceInvoiceCheck.run({ reading: later }, tools())) as Out;
    expect(second.check.tickets[0]?.findings.map((f) => f.code)).toContain("billed_before");
    expect(second.check.invoice.allowed).toBe("0.00");

    // Billed to the customer once: marked, then left to a person when billed again.
    const line = {
      workOrder: "RTS-WO-771610",
      clientId: "C-100",
      assetId: "A-1",
      amount: "520.25",
    };
    const marked = (await markBilledTool.run(
      { vendorId: first.vendorId, invoiceNumber: "RTS-240871", lines: [line] },
      tools(),
    )) as { marked: number };
    expect(marked.marked).toBe(1);
    const item = reading.tickets.find((k: { number: string }) => k.number === "RTS-WO-771610");
    const row = {
      client_id: "C-100",
      asset_id: "A-1",
      ownership: "Owned",
      maintenance_plan: "None",
    };
    const bill = (await billWorkOrdersTool.run(
      {
        matched: [{ item: { ...item, serviceDate: "2026-10-10" }, row }],
        vendorId: first.vendorId,
      },
      tools(),
    )) as { lines: unknown[]; exceptions: { workOrder: string; reason: string }[] };
    expect(bill.lines).toEqual([]);
    expect(bill.exceptions[0]?.reason).toMatch(
      /^already billed to C-100 on \d{4}-\d{2}-\d{2}, from invoice RTS-240871$/,
    );
    // Sent by email, without the vendor: the record of checked work orders names it.
    const byEmail = (await billWorkOrdersTool.run(
      { matched: [{ item: { ...item, serviceDate: "2026-10-10" }, row }] },
      tools(),
    )) as { vendorId: string | null; lines: unknown[] };
    expect(byEmail.vendorId).toBe(first.vendorId);
    expect(byEmail.lines).toEqual([]);
  });

  it("loads a contract in the back office, adding its service items to the master list", async () => {
    const B = await insertShop(t.db, "Keystone (second)");
    const out = (await MATERIALS_ACTIONS["contract-save"]?.run(db, {
      tenantId: B.tenantId,
      userId: B.userId,
      input: ContractSaveInput.parse(fixture("RTS-KAS-0425.contract.json")),
    } as never)) as {
      itemsAdded: number;
      prices: { created: number; unplaced: number };
      unmatchedRateItems: string[];
    };
    expect(out).toMatchObject({
      itemsAdded: 6,
      prices: { created: 6, unplaced: 0 },
      unmatchedRateItems: [],
    });
    // Saved again: the same master items, nothing added.
    const again = (await MATERIALS_ACTIONS["contract-save"]?.run(db, {
      tenantId: B.tenantId,
      userId: B.userId,
      input: ContractSaveInput.parse(fixture("RTS-KAS-0425.contract.json")),
    } as never)) as { itemsAdded: number; prices: { updated: number } };
    expect(again).toMatchObject({ itemsAdded: 0, prices: { updated: 6 } });
  });
});
