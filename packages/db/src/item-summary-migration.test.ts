// Migration 0108 (owner, 2026-11-30): `item_summary`, a run item's summary for the person who acts
// on it. It applies on a database the previous Worker used; a client sees only its own; one row per
// item; a summary is there exactly when it is done; nobody at runtime deletes one.

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Tx, withOperator, withTenant } from "./client";
import { type ClientFixture, insertClient } from "./fixtures.test-helper";
import {
  asWorker,
  createTestDatabase,
  databaseAvailable,
  migrateAsOwner,
  type TestDatabase,
} from "./testing";

const online = await databaseAvailable();

async function errorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    const e = error as { code?: string; cause?: { code?: string } };
    return e.code ?? e.cause?.code ?? "unknown";
  }
  return undefined;
}

describe.skipIf(!online)("0108 on a database the previous Worker used", () => {
  let t: TestDatabase;

  beforeAll(async () => {
    const created = await createTestDatabase({ migrate: false });
    if (!created) throw new Error("database vanished");
    t = created;
    await migrateAsOwner(t.url, { upTo: "0107_reconciliation_area" });
    await insertClient(t.db, "Earlier");
    await migrateAsOwner(t.url);
  });
  afterAll(async () => {
    await t?.drop();
  });

  it("applies, empty", async () => {
    const [n] = await t.db.$client<{ n: number }[]>`select count(*)::int as n from item_summary`;
    expect(n?.n).toBe(0);
  });
});

describe.skipIf(!online)("0108: item_summary", () => {
  let t: TestDatabase;
  let A: ClientFixture;
  let B: ClientFixture;

  beforeAll(async () => {
    const created = await createTestDatabase();
    if (!created) throw new Error("database vanished");
    t = created;
    A = await insertClient(t.db, "A");
    B = await insertClient(t.db, "B");
  });
  afterAll(async () => {
    await t?.drop();
  });

  const as = <T>(scope: "A" | "operator", fn: (tx: Tx) => Promise<T>) => {
    const go = async (tx: Tx) => {
      await asWorker(tx);
      return fn(tx);
    };
    return scope === "A"
      ? withTenant(t.db, A.tenantId, go)
      : withOperator(t.db, [A.tenantId, B.tenantId], go);
  };
  const run = (tx: Tx, q: string) => tx.execute(sql.raw(q));
  const insert = (c: ClientFixture, subject: string, status: string, summary: string | null) =>
    `insert into item_summary (tenant_id, run_id, subject_type, subject_id, status, summary)
     values ('${c.tenantId}', '${c.runId}', 'inbox_item', '${subject}', '${status}',
             ${summary === null ? "null" : `'${summary}'`})`;

  it("forces row-level security", async () => {
    const rows = await t.db.execute<{ rls: boolean; forced: boolean }>(sql`
      select relrowsecurity as rls, relforcerowsecurity as forced from pg_class
      where relname = 'item_summary'`);
    expect([...rows]).toEqual([{ rls: true, forced: true }]);
  });

  it("shows a client its own summaries only, and refuses another client's", async () => {
    await as("operator", (tx) => run(tx, insert(A, A.agentId, "done", "Asked Dana.")));
    await as("operator", (tx) => run(tx, insert(B, B.agentId, "done", "Asked Sam.")));
    const seen = await as("A", (tx) =>
      tx.execute<{ s: string }>(
        sql`select summary as s from item_summary where subject_id in (${A.agentId}, ${B.agentId})`,
      ),
    );
    expect([...seen].map((r) => r.s)).toEqual(["Asked Dana."]);
    expect(
      await errorCode(as("A", (tx) => run(tx, insert(B, A.userId, "done", "Not yours.")))),
    ).toBe("42501");
  });

  it("keeps one row per item, and a summary exactly when it is done", async () => {
    expect(await errorCode(as("A", (tx) => run(tx, insert(A, A.agentId, "done", "Again."))))).toBe(
      "23505",
    );
    expect(await errorCode(as("A", (tx) => run(tx, insert(A, A.userId, "done", null))))).toBe(
      "23514",
    );
    expect(await errorCode(as("A", (tx) => run(tx, insert(A, A.userId, "failed", "Half."))))).toBe(
      "23514",
    );
    await as("A", (tx) => run(tx, insert(A, A.userId, "failed", null)));
    await as("A", (tx) =>
      run(
        tx,
        `update item_summary set status = 'done', summary = 'Now done.', tries = 2
               where subject_id = '${A.userId}'`,
      ),
    );
  });

  it("is never deleted at runtime", async () => {
    expect(await errorCode(as("A", (tx) => run(tx, "delete from item_summary")))).toBe("42501");
  });
});
