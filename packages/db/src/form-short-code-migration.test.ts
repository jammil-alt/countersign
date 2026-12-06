// Migration 0118 (owner, 2026-12-06): a form request's short link code, and the one lookup that
// finds its client and request before the client is known.

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "./client";
import { type ClientFixture, insertClient } from "./fixtures.test-helper";
import { asWorker, createTestDatabase, databaseAvailable, type TestDatabase } from "./testing";

const online = await databaseAvailable();

describe.skipIf(!online)("0118: form_request.short_code", () => {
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

  it("is a definer lookup that reads past row-level security, and the Worker may call it", async () => {
    const rows = await t.db.execute<{ secdef: boolean; config: string[] | null }>(sql`
      select prosecdef as secdef, proconfig as config from pg_proc
      where proname = 'form_request_by_code'`);
    expect([...rows]).toEqual([
      { secdef: true, config: expect.arrayContaining(["row_security=off"]) },
    ]);
    const found = await withTenant(t.db, A.tenantId, async (tx) => {
      await asWorker(tx);
      return tx.execute(sql`select * from form_request_by_code('NOSUCHCODE')`);
    });
    expect([...found]).toEqual([]);
  });

  it("keeps each code to one request", async () => {
    const rows = await t.db.execute<{ indexdef: string }>(sql`
      select indexdef from pg_indexes where indexname = 'form_request_short_code_key'`);
    expect([...rows][0]?.indexdef).toContain("UNIQUE");
  });
});
