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
