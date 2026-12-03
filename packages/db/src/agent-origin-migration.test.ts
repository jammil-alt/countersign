// Migration 0114: `agent.origin` (where an agent copied from another environment came from) and the
// `import` author type on agent versions.

import { AgentOrigin } from "@countersign/core";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ClientFixture, insertClient } from "./fixtures.test-helper";
import { agent, agentVersion, testCase } from "./schema";
import { createTestDatabase, databaseAvailable, type TestDatabase } from "./testing";

const online = await databaseAvailable();

describe.skipIf(!online)("0114: agent.origin and the import author type", () => {
  let t: TestDatabase;
  let A: ClientFixture;

  beforeAll(async () => {
    const created = await createTestDatabase();
    if (!created) throw new Error("database vanished");
    t = created;
    A = await insertClient(t.db, "A");
  });
  afterAll(async () => {
    await t?.drop();
  });

  it("is null for an agent built here and holds an origin when set", async () => {
    const [before] = await t.db.select().from(agent).where(eq(agent.id, A.agentId));
    expect(before?.origin).toBeNull();
    const origin = {
      environment: "staging" as const,
      agentId: "0192f0a0-0000-7000-8000-000000000001",
      versionId: "0192f0a0-0000-7000-8000-000000000002",
    };
    expect(AgentOrigin.parse(origin)).toEqual(origin);
    await t.db.update(agent).set({ origin }).where(eq(agent.id, A.agentId));
    const [after] = await t.db.select().from(agent).where(eq(agent.id, A.agentId));
    expect(after?.origin).toEqual(origin);
  });

  it("accepts an import version and still refuses an unknown author type", async () => {
    const [base] = await t.db
      .select()
      .from(agentVersion)
      .where(eq(agentVersion.agentId, A.agentId));
    if (!base) throw new Error("no version");
    const make = (authorType: string, version: number) =>
      t.db.insert(agentVersion).values({
        tenantId: A.tenantId,
        agentId: A.agentId,
        version,
        bundle: base.bundle,
        bundleHash: "h2",
        authorType: authorType as "import",
      });
    await make("import", 2);
    await expect(make("nobody", 3)).rejects.toThrow();
  });

  it("takes a test case aimed at an agent", async () => {
    const [row] = await t.db
      .insert(testCase)
      .values({
        tenantId: A.tenantId,
        targetKind: "agent",
        targetId: A.agentId,
        name: "from a run",
        input: {},
        expected: {},
        matcher: {},
      })
      .returning();
    expect(row?.targetKind).toBe("agent");
  });

  it("refuses a bad origin in core", () => {
    const good = {
      environment: "staging" as const,
      agentId: "0192f0a0-0000-7000-8000-000000000001",
      versionId: "0192f0a0-0000-7000-8000-000000000002",
    };
    expect(AgentOrigin.safeParse({ ...good, environment: "dev" }).success).toBe(false);
    expect(AgentOrigin.safeParse({ ...good, agentId: "a-1" }).success).toBe(false);
    expect(AgentOrigin.safeParse({ ...good, extra: 1 }).success).toBe(false);
  });

  it("refuses an unknown test case kind and takes an agent suite run", async () => {
    const base = {
      tenantId: A.tenantId,
      targetId: A.agentId,
      name: "x",
      input: {},
      expected: {},
      matcher: {},
    };
    await expect(
      t.db.insert(testCase).values({ ...base, targetKind: "nothing" as "agent" }),
    ).rejects.toThrow();
    await t.db.execute(sql`insert into test_suite_run (tenant_id, target_kind, target_id, version_id)
      values (${A.tenantId}, 'agent', ${A.agentId}, ${A.agentVersionId})`);
  });
});
