// Migration 0119 (owner, 2026-12-06): a client's email handle, every handle it has had, an agent's
// email code, and the two lookups that find a client before it is known.

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "./client";
import { agentByEmailCode, clientIdByHandle } from "./queries";
import {
  asWorker,
  createTestDatabase,
  databaseAvailable,
  migrateAsOwner,
  type TestDatabase,
} from "./testing";

const online = await databaseAvailable();
const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";

async function errorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    const e = error as { code?: string; cause?: { code?: string } };
    return e.code ?? e.cause?.code ?? "unknown";
  }
  return undefined;
}

describe.skipIf(!online)("0119: client handles and agent email codes", () => {
  let t: TestDatabase;
  const sqlc = () => t.db.$client;

  /** A client as the previous Worker makes one: a name and nothing else. */
  const client = async (name: string) => {
    const [row] = await sqlc()<{ id: string; handle: string }[]>`
      insert into tenant (name) values (${name}) returning id, handle`;
    if (!row) throw new Error("no tenant");
    return row;
  };
  const agentWith = async (tenantId: string | null, id: string, slug: string) => {
    const [row] = await sqlc()<{ email_code: string | null }[]>`
      insert into agent (id, tenant_id, kind, slug, name)
      values (${id}, ${tenantId}, ${tenantId ? "client" : "template"}, ${slug}, ${slug})
      returning email_code`;
    return row?.email_code ?? null;
  };

  beforeAll(async () => {
    const created = await createTestDatabase();
    if (!created) throw new Error("database vanished");
    t = created;
  });
  afterAll(async () => {
    await t?.drop();
  });

  it("fills a handle from the name when an insert gives none, and dedupes", async () => {
    expect((await client("Acme")).handle).toBe("acme");
    expect((await client("ACME")).handle).toBe("acme-2");
    expect((await client("Acme!")).handle).toBe("acme-3");
    expect((await client("  Café  Müller & Söhne, Ltd. ")).handle).toBe("cafe-muller-sohne-lt");
    expect((await client("***")).handle).toBe("client");
    expect((await client("A very long client name indeed")).handle).toBe("a-very-long-client-n");
  });

  it("dedupes clients with the same name added in one statement", async () => {
    const rows = await sqlc()<{ handle: string }[]>`
      insert into tenant (name) values ('Twin Shop'), ('Twin Shop'), ('Twin Shop')
      returning handle`;
    expect(rows.map((r) => r.handle)).toEqual(["twin-shop", "twin-shop-2", "twin-shop-3"]);
  });

  it("adds -co to a handle that looks like an agent code or is reserved", async () => {
    expect((await client("a1b2c3")).handle).toBe("a1b2c3-co");
    expect((await client("DEADBEEF")).handle).toBe("deadbeef-co");
    expect((await client("123456")).handle).toBe("123456-co");
    expect((await client("Sloan")).handle).toBe("sloan-co");
    expect((await client("r")).handle).toBe("r-co");
    // Seven characters is not an agent code.
    expect((await client("abcdef0")).handle).toBe("abcdef0");
  });

  it("refuses a handle that breaks the format, and one that looks like a code", async () => {
    for (const bad of [
      "",
      "-a",
      "a-",
      "Acme",
      "a b",
      "abcdef",
      "0123abcd",
      "r",
      "sloan",
      "x".repeat(25),
    ]) {
      expect(
        await errorCode(sqlc()`insert into tenant (name, handle) values ('Bad', ${bad})`),
        bad,
      ).toBe(CHECK_VIOLATION);
    }
    const [ok] = await sqlc()<{ handle: string }[]>`
      insert into tenant (name, handle) values ('Given', 'given-one') returning handle`;
    expect(ok?.handle).toBe("given-one");
  });

  it("keeps an old handle answering after a rename, and no other client can take it", async () => {
    const a = await client("Rename Me");
    expect(a.handle).toBe("rename-me");
    await sqlc()`update tenant set handle = 'renamed' where id = ${a.id}`;
    const b = await client("Other");
    expect(await clientIdByHandle(t.db, "renamed")).toBe(a.id);
    expect(await clientIdByHandle(t.db, "RENAME-ME")).toBe(a.id);
    expect(await clientIdByHandle(t.db, "nobody-has-this")).toBeNull();
    expect(await errorCode(sqlc()`update tenant set handle = 'rename-me' where id = ${b.id}`)).toBe(
      UNIQUE_VIOLATION,
    );
    expect(
      await errorCode(sqlc()`insert into tenant (name, handle) values ('Thief', 'rename-me')`),
    ).toBe(UNIQUE_VIOLATION);
    // A new client named like the old handle gets the next free one.
    expect((await client("Rename Me")).handle).toBe("rename-me-2");
    // The same client may take its own old handle back.
    await sqlc()`update tenant set handle = 'rename-me' where id = ${a.id}`;
    expect(await clientIdByHandle(t.db, "renamed")).toBe(a.id);
    const rows = await sqlc()<{ handle: string }[]>`
      select handle from client_handle where tenant_id = ${a.id}`;
    // Sorted here: the database's collation orders "rename-me" and "renamed" either way.
    expect(rows.map((r) => r.handle).sort()).toEqual(["rename-me", "renamed"]);
  });

  it("fills an agent's code from the last 6 hex characters, then 8, then all 32; templates get none", async () => {
    const c = await client("Agents Inc");
    const one = "00000000-0000-4000-8000-000000a1b2c3";
    const clash = "11111111-1111-4111-8111-1111a1a1b2c3";
    const worse = "22222222-2222-4222-8222-2222a1a1b2c3";
    // Same last 8 as `clash`: its 6 and 8 are taken by the first two.
    const third = "33333333-3333-4333-8333-3333a1a1b2c3";
    expect(await agentWith(c.id, one, "one")).toBe("a1b2c3");
    expect(await agentWith(c.id, clash, "clash")).toBe("a1a1b2c3");
    expect(await agentWith(c.id, worse, "worse")).toBe(worse.replaceAll("-", ""));
    expect(await agentWith(c.id, third, "third")).toBe(third.replaceAll("-", ""));
    expect(await agentWith(null, "44444444-4444-4444-8444-44444444aaaa", "tpl")).toBeNull();
    expect(await agentByEmailCode(t.db, "A1B2C3")).toEqual({ tenantId: c.id, agentId: one });
    expect(await agentByEmailCode(t.db, "a1a1b2c3")).toEqual({ tenantId: c.id, agentId: clash });
    expect(await agentByEmailCode(t.db, "ffffff")).toBeNull();
  });

  it("is definer, reads past row-level security, and the Worker may call it", async () => {
    const rows = await sqlc()<{ name: string; secdef: boolean; config: string[] | null }[]>`
      select proname as name, prosecdef as secdef, proconfig as config from pg_proc
      where proname in ('client_by_handle', 'agent_by_email_code', 'client_handle_pick',
        'tenant_handle_fill', 'tenant_handle_keep', 'agent_email_code_pick', 'agent_email_code_fill')`;
    expect(rows.length).toBe(7);
    for (const r of rows) {
      expect(r.secdef, r.name).toBe(true);
      expect(r.config, r.name).toEqual(
        expect.arrayContaining(["row_security=off", "search_path=pg_catalog, public"]),
      );
    }
    const a = await client("Visible To Worker");
    const b = await client("Not In Scope");
    await withTenant(t.db, a.id, async (tx) => {
      await asWorker(tx);
      // Another client's handle answers, as the lookups are for before the client is known...
      expect(await clientIdByHandle(tx, b.handle)).toBe(b.id);
      // ...while a plain read of client_handle shows only this client's own.
      const seen = await tx.execute<{ tenant_id: string }>(
        sql`select tenant_id from client_handle`,
      );
      expect(new Set([...seen].map((r) => r.tenant_id))).toEqual(new Set([a.id]));
    });
  });

  it("keeps the helper functions to the triggers: the Worker may not call them", async () => {
    const code = await errorCode(
      t.db.transaction(async (tx) => {
        await asWorker(tx);
        await tx.execute(sql`select client_handle_pick('x')`);
      }),
    );
    expect(code).toBe("42501");
  });

  it("gives the Worker no way to change or delete a handle", async () => {
    const [p] = await sqlc()<{ u: boolean; d: boolean; i: boolean; s: boolean }[]>`
      select has_table_privilege('cs_runtime', 'client_handle', 'UPDATE') as u,
             has_table_privilege('cs_runtime', 'client_handle', 'DELETE') as d,
             has_table_privilege('cs_runtime', 'client_handle', 'INSERT') as i,
             has_table_privilege('cs_runtime', 'client_handle', 'SELECT') as s`;
    expect(p).toEqual({ u: false, d: false, i: true, s: true });
  });
});

describe.skipIf(!online)("0119 on a database the previous Worker used", () => {
  let t: TestDatabase;

  beforeAll(async () => {
    const created = await createTestDatabase({ migrate: false });
    if (!created) throw new Error("database vanished");
    t = created;
    await migrateAsOwner(t.url, { upTo: "0118_form_short_code" });
    // The previous Worker's rows: two clients with one name, a hex-looking one, agents that share
    // their last 6 characters, and a template.
    const sqlc = t.db.$client;
    await sqlc`insert into tenant (id, name, created_at) values
      ('00000000-0000-4000-8000-000000000001', 'Acme', '2026-01-01'),
      ('00000000-0000-4000-8000-000000000002', 'Acme', '2026-01-02'),
      ('00000000-0000-4000-8000-000000000003', 'abc123', '2026-01-03')`;
    await sqlc`insert into agent (id, tenant_id, kind, slug, name, created_at) values
      ('11111111-1111-4111-8111-1111a1a1b2c3', '00000000-0000-4000-8000-000000000002', 'client', 'b', 'b', '2026-02-02'),
      ('22222222-2222-4222-8222-2222c3a1b2c3', '00000000-0000-4000-8000-000000000001', 'client', 'a', 'a', '2026-02-01')`;
    await sqlc`insert into agent (kind, slug, name) values ('template', 'tpl', 'Template')`;
    await migrateAsOwner(t.url);
  });
  afterAll(async () => {
    await t?.drop();
  });

  it("gives every client a handle, oldest first, and keeps each in client_handle", async () => {
    const rows = await t.db.$client<{ handle: string }[]>`
      select handle from tenant order by created_at`;
    expect(rows.map((r) => r.handle)).toEqual(["acme", "acme-2", "abc123-co"]);
    const [kept] = await t.db.$client<
      { n: number }[]
    >`select count(*)::int as n from client_handle`;
    expect(kept?.n).toBe(3);
  });

  it("gives every client agent a code, oldest first, and no template one", async () => {
    const rows = await t.db.$client<{ slug: string; email_code: string | null }[]>`
      select slug, email_code from agent order by created_at, slug`;
    expect(rows.find((r) => r.slug === "a")?.email_code).toBe("a1b2c3");
    expect(rows.find((r) => r.slug === "b")?.email_code).toBe("a1a1b2c3");
    expect(rows.find((r) => r.slug === "tpl")?.email_code).toBeNull();
  });

  it("still takes a tenant the previous Worker's way, a name and nothing else", async () => {
    const [row] = await t.db.$client<{ handle: string }[]>`
      insert into tenant (name) values ('Acme') returning handle`;
    expect(row?.handle).toBe("acme-3");
  });
});
