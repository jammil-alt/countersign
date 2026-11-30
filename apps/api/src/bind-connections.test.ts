// Which connection an agent is linked to (agent setup AS2, docs/agent-setup-plan.md §8 "Linking"):
// exactly one usable connection of a kind is linked by code, at copy and when the client connects;
// two or more link nothing (the list asks); a disconnected one never is. Staging, 2026-11-27: the
// Sandbox kept its first, never-connected QuickBooks connection beside the one connected later, and
// every new test copy was bound to the dead one.
import { agent, agentChange, areaOwner, connection } from "@countersign/db";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApiHarness, OPERATOR, testBundle } from "./api.test-helper";
import { bindOnConnect, connectionsToBind } from "./runs/bind-connections";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const h = await createApiHarness();
afterAll(() => h?.close());

/** `nosign` needs no sign-in; every other connector here signs in. */
const connectors = {
  get: (id: string) => ({ manifest: { auth: id === "nosign" ? "none" : "oauth2" } }),
};

describe.skipIf(!h)("connectionsToBind", () => {
  const H = h as NonNullable<typeof h>;
  const tx = () => H.t.db as never;
  const add = (connector: string, status: string) =>
    H.t.db
      .insert(connection)
      .values({ tenantId: H.A.tenantId, connector, status: status as "connected" })
      .returning()
      .then((r) => r[0] as NonNullable<(typeof r)[0]>);
  const bind = (
    needed: string[],
    bindings: Record<string, string> = {},
    rebind = false,
  ): Promise<Record<string, string>> =>
    connectionsToBind(tx(), {
      tenantId: H.A.tenantId,
      needed,
      bindings,
      rebind,
      connectors,
    });

  it("links the one connected connection, never an older disconnected one", async () => {
    const dead = await add("qbo-one", "disconnected");
    const live = await add("qbo-one", "connected");
    // Unbound: the connected one, though it is newer. A connector the client lacks stays unbound.
    expect(await bind(["qbo-one", "none-here"])).toEqual({ "qbo-one": live.id });
    // Bound to the dead one: a client agent keeps the operator's binding.
    expect(await bind(["qbo-one"], { "qbo-one": dead.id })).toEqual({});
    // A test copy moves to the connected one.
    expect(await bind(["qbo-one"], { "qbo-one": dead.id }, true)).toEqual({ "qbo-one": live.id });
    // Bound to a connected one already: nothing changes.
    expect(await bind(["qbo-one"], { "qbo-one": live.id }, true)).toEqual({});
  });

  it("never binds a disconnected connection, even when it is the only one", async () => {
    await add("qbo-dead", "disconnected");
    expect(await bind(["qbo-dead"])).toEqual({});
    expect(await bind(["qbo-dead"], {}, true)).toEqual({});
  });

  it("binds nothing when two are connected (the list asks which)", async () => {
    await add("qbo-two", "connected");
    await add("qbo-two", "connected");
    expect(await bind(["qbo-two"])).toEqual({});
  });

  it("counts a pending connection only for a tool that needs no sign-in", async () => {
    const pending = await add("nosign", "pending");
    await add("oauth-pending", "pending");
    expect(await bind(["nosign", "oauth-pending"])).toEqual({ nosign: pending.id });
  });
});

describe.skipIf(!h)("linking at copy and on connect", () => {
  const H = h as NonNullable<typeof h>;
  let templateId = "";

  beforeAll(async () => {
    const created = await H.call(OPERATOR, "POST", "/api/ops/templates", {
      slug: "linking-clerk",
      bundle: testBundle(),
      releaseNote: "First",
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    templateId = j(created.json).agent.id;
    const published = await H.call(
      OPERATOR,
      "POST",
      `/api/ops/agents/${templateId}/versions/${j(created.json).version.id}/publish`,
    );
    expect(published.status, JSON.stringify(published.json)).toBe(200);
  });

  const changes = (agentId: string) =>
    H.t.db.select().from(agentChange).where(eq(agentChange.agentId, agentId));

  it("says what the copy will do, then links the one usable connection and keeps the area", async () => {
    // Client A has one testkit connection, pending: testkit needs no sign-in, so it counts.
    const preview = await H.call(
      OPERATOR,
      "GET",
      `/api/ops/templates/${templateId}/fork-preview?clientId=${H.A.tenantId}`,
    );
    expect(preview.status, JSON.stringify(preview.json)).toBe(200);
    expect(j(preview.json).connectors).toEqual([
      expect.objectContaining({
        connector: "testkit",
        will: "link",
        usable: 1,
        connection: expect.objectContaining({ id: H.A.connectionId }),
      }),
    ]);

    const forked = await H.call(OPERATOR, "POST", `/api/ops/templates/${templateId}/fork`, {
      clientId: H.A.tenantId,
      slug: "linking-a",
      area: "purchasing",
    });
    expect(forked.status, JSON.stringify(forked.json)).toBe(200);
    const id = j(forked.json).agent.id;
    expect(j(forked.json).agent.bindings).toEqual({ testkit: H.A.connectionId });
    const [row] = await H.t.db.select().from(agent).where(eq(agent.id, id));
    expect(row?.area).toBe("purchasing");
    expect(row?.bindings).toEqual({ testkit: H.A.connectionId });
    // Logged as an operational change, by the operator who copied it.
    const logged = (await changes(id)).map((c) => c.change as { kind?: string; after?: unknown });
    expect(logged).toContainEqual(
      expect.objectContaining({
        kind: "operational",
        after: { bindings: { testkit: H.A.connectionId }, area: "purchasing" },
      }),
    );
    // Its area owner is there for it.
    const owners = await H.t.db
      .select()
      .from(areaOwner)
      .where(and(eq(areaOwner.tenantId, H.A.tenantId), eq(areaOwner.area, "purchasing")));
    expect(owners).toHaveLength(1);
  });

  it("refuses an area that isn't one", async () => {
    const forked = await H.call(OPERATOR, "POST", `/api/ops/templates/${templateId}/fork`, {
      clientId: H.A.tenantId,
      slug: "linking-bad-area",
      area: "astrology",
    });
    expect(forked.status).toBe(400);
  });

  it("links on connect only an agent being set up, and only to the one usable connection", async () => {
    const forked = await H.call(OPERATOR, "POST", `/api/ops/templates/${templateId}/fork`, {
      clientId: H.B.tenantId,
      slug: "linking-b",
    });
    expect(forked.status, JSON.stringify(forked.json)).toBe(200);
    const id = j(forked.json).agent.id as string;
    const tx = H.t.db as never;
    const input = {
      tenantId: H.B.tenantId,
      connector: "testkit",
      connectionId: H.B.connectionId,
      actorId: null,
    };
    // As if copied before the client connected: not linked yet.
    await H.t.db.update(agent).set({ bindings: {} }).where(eq(agent.id, id));
    expect(await bindOnConnect(tx, H.platform, input)).toEqual([id]);
    const [linked] = await H.t.db.select().from(agent).where(eq(agent.id, id));
    expect(linked?.bindings).toEqual({ testkit: H.B.connectionId });
    expect((await changes(id)).length).toBeGreaterThan(0);
    // Already linked: nothing to do.
    expect(await bindOnConnect(tx, H.platform, input)).toEqual([]);

    // Past the bench (its trial started): the operator's binding stays as it is.
    await H.t.db.update(agent).set({ bindings: {}, stage: "trial" }).where(eq(agent.id, id));
    expect(await bindOnConnect(tx, H.platform, input)).toEqual([]);
    await H.t.db.update(agent).set({ stage: "bench" }).where(eq(agent.id, id));

    // A disconnected connection is never linked.
    await H.t.db
      .update(connection)
      .set({ status: "disconnected" })
      .where(eq(connection.id, H.B.connectionId));
    expect(await bindOnConnect(tx, H.platform, input)).toEqual([]);
    await H.t.db
      .update(connection)
      .set({ status: "connected" })
      .where(eq(connection.id, H.B.connectionId));

    // Two connected: nothing is linked, at copy or on connect; the list asks which.
    await H.t.db
      .insert(connection)
      .values({ tenantId: H.B.tenantId, connector: "testkit", status: "connected" });
    expect(await bindOnConnect(tx, H.platform, input)).toEqual([]);
    const [still] = await H.t.db
      .select()
      .from(agent)
      .where(and(eq(agent.id, id), eq(agent.tenantId, H.B.tenantId)));
    expect(still?.bindings).toEqual({});
    const preview = await H.call(
      OPERATOR,
      "GET",
      `/api/ops/templates/${templateId}/fork-preview?clientId=${H.B.tenantId}`,
    );
    expect(j(preview.json).connectors).toEqual([
      expect.objectContaining({ connector: "testkit", will: "pick", usable: 2, connection: null }),
    ]);
    const second = await H.call(OPERATOR, "POST", `/api/ops/templates/${templateId}/fork`, {
      clientId: H.B.tenantId,
      slug: "linking-b2",
    });
    expect(second.status, JSON.stringify(second.json)).toBe(200);
    expect(j(second.json).agent.bindings).toEqual({});
  });

  it("refuses a preview for a client the operator does not serve", async () => {
    const preview = await H.call(
      OPERATOR,
      "GET",
      `/api/ops/templates/${templateId}/fork-preview?clientId=${H.C.tenantId}`,
    );
    expect(preview.status).toBe(404);
  });
});
