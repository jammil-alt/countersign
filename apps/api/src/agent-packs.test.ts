// Staging, 2026-11-30: an agent's page showed every report of every pack its client has on (Price
// watch, Catalog and Website on an expense agent). `portalService` now names only the packs the
// agent works in: its area's, or one whose tools its live version names.

import { agent, agentVersion, tenantPack } from "@countersign/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type ApiHarness, admin, createApiHarness, testBundle } from "./api.test-helper";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

const h = await createApiHarness();
afterAll(() => h?.close());

describe.skipIf(!h)("an agent's page shows only its own packs' reports", () => {
  const H = h as ApiHarness;
  const owner = H.t.db;
  const ids = {} as Record<"buyer" | "expenses" | "uses", string>;

  async function addAgent(
    slug: string,
    area: (typeof agent.$inferInsert)["area"],
    bundleText = "",
  ) {
    const tenantId = H.A.tenantId;
    const [a] = await owner
      .insert(agent)
      .values({
        tenantId,
        kind: "client",
        slug,
        name: slug,
        serviceName: slug,
        runStatus: "active",
        stage: "live",
        area,
      })
      .returning();
    if (!a) throw new Error("no agent");
    const bundle = testBundle(slug);
    const [v] = await owner
      .insert(agentVersion)
      .values({
        tenantId,
        agentId: a.id,
        version: 1,
        // A note naming a pack's tool, as a workflow step that uses it would.
        bundle: bundleText
          ? { ...bundle, definition: { ...bundle.definition, instructions: bundleText } }
          : bundle,
        bundleHash: `hash-${slug}`,
        status: "live",
        authorType: "operator",
      })
      .returning();
    if (!v) throw new Error("no version");
    await owner.update(agent).set({ liveVersionId: v.id }).where(eq(agent.id, a.id));
    return a.id;
  }

  beforeAll(async () => {
    for (const pack of ["materials", "marketing"]) {
      await owner
        .insert(tenantPack)
        .values({ tenantId: H.A.tenantId, pack, version: "1.0.0" })
        .onConflictDoNothing();
    }
    ids.buyer = await addAgent("packs-buyer", "purchasing");
    ids.expenses = await addAgent("packs-expenses", "bookkeeping");
    ids.uses = await addAgent(
      "packs-uses",
      null,
      'Uses "materials.price_watch" to look prices up.',
    );
  });

  const packsOf = async (id: string) => {
    const res = await H.call(admin("a"), "GET", `/api/services/${id}`);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    return j(res.json).packs as string[];
  };

  it("an agent in a pack's area gets that pack, not the client's others", async () => {
    expect(await packsOf(ids.buyer)).toEqual(["materials"]);
  });

  it("an agent in another area that uses no pack's tools gets none", async () => {
    expect(await packsOf(ids.expenses)).toEqual([]);
  });

  it("an agent whose live version names a pack's tools gets that pack", async () => {
    expect(await packsOf(ids.uses)).toEqual(["materials"]);
  });
});
