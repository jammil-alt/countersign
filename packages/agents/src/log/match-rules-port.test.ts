// Reconcile (2026-11-28): `reconcile.compare` reads the client's saved match rules (§1.215) through
// its port, one client's only (invariant 1): a rule saved for client A matches A's items, and
// client B, with the same items and no rule, is left with them unmatched.

import { matchRule } from "@countersign/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ReconcileOutput, reconcileTool } from "../tools/reconcile";
import type { ToolInvocation } from "../tools/types";
import { type Client, createHarness, type Harness } from "./harness.test-helper";
import { dbMatchRulesPort } from "./match-rules-port";
import { dbPlatformStore } from "./platform-store";

const h = await createHarness();
afterAll(() => h?.close());

describe.skipIf(!h)("reconcile.compare with saved match rules", () => {
  const H = h as Harness;

  beforeAll(async () => {
    // Side A calls the vendor "NW Supply"; side B, "Northwind Supply": a person said they're one.
    await H.t.db.insert(matchRule).values({
      tenantId: H.A.tenantId,
      config: "bill_to_po",
      field: "counterparty",
      aValue: "nw supply",
      bValue: "northwind supply",
      createdBy: H.A.adminId,
    });
  });

  const invoke = (c: Client): ToolInvocation => ({
    tenantId: c.tenantId,
    agentId: "a",
    agentVersionId: "v",
    runId: "0192f7a0-0000-7000-8000-00000000e001",
    stepRunId: "0192f7a0-0000-7000-8000-00000000e002",
    stepId: "s",
    mode: "live",
    platform: dbPlatformStore(H.db),
    matchRules: dbMatchRulesPort(H.db),
  });

  const input = {
    config: "bill_to_po",
    sides: [
      {
        name: "Bills",
        rows: [{ date: "2026-10-01", amount: "410.00", counterparty: "NW Supply" }],
      },
      {
        name: "Purchase orders",
        rows: [{ date: "2026-09-20", amount: "410.00", counterparty: "Northwind Supply" }],
      },
    ],
  };

  it("matches by the client's own rule", async () => {
    const r = (await reconcileTool.run(input, invoke(H.A))) as ReconcileOutput;
    expect(r.status).toBe("balanced");
    expect(r.pairs[0]?.matches[0]?.tier).toBe("client_rule");
  });

  it("never uses another client's rule", async () => {
    const r = (await reconcileTool.run(input, invoke(H.B))) as ReconcileOutput;
    expect(r.pairs[0]?.matches.some((m) => m.tier === "client_rule")).toBe(false);
  });
});
