// Compliance controls (docs/plan.md §1.35): the audit log written by every session route, the
// operator's audit and access-review routes, security headers, a client's HIPAA mode (turning it
// on, offering connectors, the run-time tool policy and model guard) and retiring a client.

import { createTwilioConnector, MemoryObjectStore } from "@countersign/connectors";
import { AUDIT_REFRESH_HEADER, parseCoveredProcessors } from "@countersign/core";
import { appUser, auditEvent, connection, tenant } from "@countersign/db";
import type { LlmTransport } from "@countersign/llm";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { admin, createApiHarness, OPERATOR, OTHER_OPERATOR } from "./api.test-helper";
import {
  ComplianceRefusal,
  guardModels,
  hipaaToolPolicy,
  profileReader,
} from "./compliance/policy";
import { purgeRetiredFiles } from "./compliance/retention";

const h = await createApiHarness({
  env: { BAA_PROCESSORS: "cloudflare,neon,workos,anthropic" },
  connectors: () => [createTwilioConnector()],
});
afterAll(() => h?.close());

describe.skipIf(!h)("compliance", () => {
  const harness = h as NonNullable<typeof h>;
  const call = harness.call.bind(harness);
  const { A, B, C } = harness;

  const rows = (where = sql`true`) =>
    harness.t.db.select().from(auditEvent).where(where).orderBy(auditEvent.id);

  describe("the audit log", () => {
    it("writes a row for a portal read, with who, the client, the route and the origin", async () => {
      const res = await call(admin("a"), "GET", "/api/runs", undefined, {
        "cf-connecting-ip": "203.0.113.9",
        "user-agent": "test-agent",
      });
      expect(res.status).toBe(200);
      const [row] = (await rows(eq(auditEvent.action, "GET /api/runs"))).slice(-1);
      expect(row).toMatchObject({
        tenantId: A.tenantId,
        actorKind: "user",
        actorEmail: admin("a"),
        actorRole: "client_admin",
        outcome: "ok",
        httpStatus: 200,
        ip: "203.0.113.9",
        userAgent: "test-agent",
      });
    });

    it("writes refused requests too: a client user reaching the back office", async () => {
      const res = await call(admin("a"), "GET", "/api/ops/clients");
      expect(res.status).toBe(403);
      const [row] = (await rows(eq(auditEvent.action, "GET /api/ops/clients"))).slice(-1);
      expect(row).toMatchObject({ outcome: "refused", httpStatus: 403, actorEmail: admin("a") });
    });

    it("names the client a back-office request acted in, from ?client= or a path id", async () => {
      await call(OPERATOR, "GET", `/api/ops/clients/${B.tenantId}/compliance`);
      const [row] = (
        await rows(eq(auditEvent.action, "GET /api/ops/clients/:id/compliance"))
      ).slice(-1);
      expect(row).toMatchObject({ tenantId: B.tenantId, target: { id: B.tenantId } });
    });

    it("is read by operators, limited to the clients they serve", async () => {
      const mine = await call(OPERATOR, "GET", "/api/ops/audit?limit=500");
      expect(mine.status).toBe(200);
      const events = (mine.json as { events: { client: { id: string } | null }[] }).events;
      expect(events.length).toBeGreaterThan(0);
      const clients = new Set(events.map((e) => e.client?.id ?? null));
      expect(clients.has(C.tenantId)).toBe(false);
      const other = await call(OTHER_OPERATOR, "GET", "/api/ops/audit?limit=500");
      const otherClients = new Set(
        (other.json as { events: { client: { id: string } | null }[] }).events.map(
          (e) => e.client?.id ?? null,
        ),
      );
      expect(otherClients.has(A.tenantId)).toBe(false);
      expect((await call(admin("a"), "GET", "/api/ops/audit")).status).toBe(403);
    });

    it("filters and pages", async () => {
      const page = await call(OPERATOR, "GET", "/api/ops/audit?limit=1&action=GET%20/api/");
      const body = page.json as { events: { id: string; action: string }[]; nextBefore: string };
      expect(body.events).toHaveLength(1);
      expect(body.events[0]?.action.startsWith("GET /api/")).toBe(true);
      expect(body.nextBefore).toBe(body.events[0]?.id);
      const next = await call(OPERATOR, "GET", `/api/ops/audit?limit=1&before=${body.nextBefore}`);
      const older = (next.json as { events: { id: string }[] }).events[0];
      expect(older && older.id < body.nextBefore).toBe(true);
    });

    // S6.9: the log says what happened in words and names what each id is; a page's poll is
    // kept, tagged as a refresh.
    it("reads in words with names, and tags a page's refresh", async () => {
      await call(OPERATOR, "GET", `/api/ops/clients/${A.tenantId}/compliance`);
      await call(OPERATOR, "GET", `/api/ops/clients/${A.tenantId}/compliance`, undefined, {
        [AUDIT_REFRESH_HEADER]: "1",
      });
      const res = await call(
        OPERATOR,
        "GET",
        `/api/ops/audit?limit=2&action=${encodeURIComponent("GET /api/ops/clients/:id/compliance")}`,
      );
      expect(res.status).toBe(200);
      const [polled, opened] = (res.json as { events: Record<string, unknown>[] }).events;
      expect(opened).toMatchObject({
        words: expect.not.stringMatching(/\/api|:id/),
        names: { id: "Client A" },
        refresh: false,
        actor: { name: expect.any(String) },
      });
      expect(polled).toMatchObject({ refresh: true, target: { id: A.tenantId, refresh: "1" } });
      expect(String(opened?.words)).toMatch(/^Viewed /);
    });

    it("reviews access: each user, their roles, and when they were last seen", async () => {
      const res = await call(OPERATOR, "GET", "/api/ops/access-review");
      expect(res.status).toBe(200);
      const users = (
        res.json as {
          users: { email: string; memberships: { client: { id: string } }[]; lastSeenAt: string }[];
        }
      ).users;
      const a = users.find((u) => u.email === admin("a"));
      expect(a?.memberships.map((m) => m.client.id)).toEqual([A.tenantId]);
      expect(a?.lastSeenAt).toBeTruthy();
      expect(users.some((u) => u.memberships.some((m) => m.client.id === C.tenantId))).toBe(false);
    });
  });

  describe("the Security section (§1.102)", () => {
    it("lists the clients served with their tier and people, and the vendors with a BAA", async () => {
      const res = await call(OPERATOR, "GET", "/api/ops/security");
      expect(res.status).toBe(200);
      const body = res.json as {
        covered: string[];
        clients: { id: string; tier: string; admins: number; users: number }[];
        audit30d: { events: number; refused: number };
      };
      expect(body.covered).toEqual(["cloudflare", "neon", "workos", "anthropic"]);
      const ids = body.clients.map((c) => c.id);
      expect(ids).toContain(A.tenantId);
      expect(ids).not.toContain(C.tenantId);
      const a = body.clients.find((c) => c.id === A.tenantId);
      expect(a?.tier).toBe("standard");
      expect(a?.admins).toBeGreaterThanOrEqual(1);
      expect(body.audit30d.events).toBeGreaterThan(0);
      expect(body.audit30d.refused).toBeLessThanOrEqual(body.audit30d.events);
    });

    it("says which clients served use each vendor (QA2 SC1)", async () => {
      const made = await harness.t.db
        .insert(connection)
        .values([
          { tenantId: A.tenantId, connector: "bankfeed", status: "connected" },
          { tenantId: C.tenantId, connector: "billcom", status: "connected" },
        ])
        .returning({ id: connection.id });
      const res = await call(OPERATOR, "GET", "/api/ops/security");
      expect(res.status).toBe(200);
      const vendors = (res.json as { vendorClients: Record<string, string[]> }).vendorClients;
      expect(vendors.neon).toContain(A.tenantId);
      expect(vendors.neon).not.toContain(C.tenantId);
      expect(vendors.plaid).toContain(A.tenantId);
      // Client C isn't served by this operator: its BILL connection isn't listed.
      expect(vendors.billcom ?? []).not.toContain(C.tenantId);
      await harness.t.db.delete(connection).where(
        inArray(
          connection.id,
          made.map((m) => m.id),
        ),
      );
    });

    it("gives each client its people's last sign-in (sign-ins name no client)", async () => {
      const userId = async (email: string) =>
        (
          await harness.t.db
            .select({ id: appUser.id })
            .from(appUser)
            .where(eq(appUser.email, email))
        )[0]?.id as string;
      const at = new Date(Date.now() - 60_000);
      const signIn = async (email: string, when: Date, outcome: "ok" | "refused" = "ok") =>
        harness.t.db.insert(auditEvent).values({
          tenantId: null,
          actorKind: "user",
          actorUserId: await userId(email),
          actorEmail: email,
          action: "session.sign_in",
          outcome,
          createdAt: when,
        });
      // As session.ts writes them: no client and no role on the row.
      await signIn(admin("a"), at);
      await signIn(admin("a"), new Date(), "refused");
      // An operator's sign-in is not the client's, though they serve it.
      await signIn(OPERATOR, new Date(at.getTime() + 30_000));
      // Client C's person signs in later still; A's line doesn't move.
      await signIn(admin("c"), new Date(at.getTime() + 40_000));
      const res = await call(OPERATOR, "GET", "/api/ops/security");
      expect(res.status).toBe(200);
      const clients = (res.json as { clients: { id: string; lastSignInAt: string | null }[] })
        .clients;
      expect(clients.find((c) => c.id === A.tenantId)?.lastSignInAt).toBe(at.toISOString());
    });

    it("is for operators only", async () => {
      expect((await call(admin("a"), "GET", "/api/ops/security")).status).toBe(403);
    });
  });

  it("sends security headers on every API answer", async () => {
    const res = await call(admin("a"), "GET", "/api/runs");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    const health = await call(null, "GET", "/api/health");
    expect(health.headers.get("cache-control")).toBe("no-store");
  });

  describe("HIPAA mode", () => {
    it("can't be turned on while an uncovered connector is offered", async () => {
      expect(
        (
          await call(OPERATOR, "PUT", `/api/ops/clients/${A.tenantId}/connectors`, {
            offered: ["upload", "twilio"],
          })
        ).status,
      ).toBe(200);
      const view = await call(OPERATOR, "GET", `/api/ops/clients/${A.tenantId}/compliance`);
      expect(view.json).toMatchObject({ hipaa: false, readiness: { ready: false } });
      const on = await call(OPERATOR, "PUT", `/api/ops/clients/${A.tenantId}/compliance`, {
        hipaa: true,
        reason: "Clinic",
      });
      expect(on.status).toBe(409);
      expect(JSON.stringify(on.json)).toContain("Twilio");
    });

    it("turns on with a reason once nothing uncovered is offered, and is logged", async () => {
      await call(OPERATOR, "PUT", `/api/ops/clients/${A.tenantId}/connectors`, {
        offered: ["upload", "testkit"],
      });
      const on = await call(OPERATOR, "PUT", `/api/ops/clients/${A.tenantId}/compliance`, {
        hipaa: true,
        reason: "Clinic",
      });
      expect(on.status).toBe(200);
      expect(on.json).toMatchObject({
        hipaa: true,
        changes: [{ setting: "hipaa", to: true, reason: "Clinic" }],
      });
      expect(
        (on.json as { processors: { id: string; covered: boolean }[] }).processors.find(
          (p) => p.id === "openai",
        ),
      ).toMatchObject({ covered: false });
    });

    it("refuses to offer an uncovered connector to a HIPAA client", async () => {
      const res = await call(OPERATOR, "PUT", `/api/ops/clients/${A.tenantId}/connectors`, {
        offered: ["upload", "twilio"],
      });
      expect(res.status).toBe(409);
      expect(JSON.stringify(res.json)).toContain("no signed BAA");
    });

    it("refuses tool calls and model calls that need an uncovered vendor, for that client only", async () => {
      const covered = parseCoveredProcessors("cloudflare,neon,workos,anthropic");
      const policy = hipaaToolPolicy(profileReader(harness.db), covered);
      expect(
        await policy.refuseTool({
          tenantId: A.tenantId,
          toolId: "sms.send",
          connectorId: "twilio",
        }),
      ).toContain("Twilio");
      expect(
        await policy.refuseTool({
          tenantId: B.tenantId,
          toolId: "sms.send",
          connectorId: "twilio",
        }),
      ).toBeNull();
      expect(
        await policy.refuseTool({
          tenantId: A.tenantId,
          toolId: "testkit.records.search",
          connectorId: "testkit",
        }),
      ).toBeNull();

      const inner: LlmTransport = { create: vi.fn(async () => ({}) as never) };
      const guarded = guardModels(inner, A.tenantId, profileReader(harness.db), covered);
      await expect(
        guarded.create({ model: "openai:gpt-5.5", max_tokens: 10, messages: [] }),
      ).rejects.toBeInstanceOf(ComplianceRefusal);
      await guarded.create({ model: "claude-sonnet-5-5", max_tokens: 10, messages: [] });
      expect(inner.create).toHaveBeenCalledTimes(1);
      const forB = guardModels(inner, B.tenantId, profileReader(harness.db), covered);
      await forB.create({ model: "openai:gpt-5.5", max_tokens: 10, messages: [] });
      expect(inner.create).toHaveBeenCalledTimes(2);

      // xAI and Google are vendors of their own: refused to the HIPAA client until listed.
      for (const model of [
        "xai:grok-4.7",
        "google:gemini-3.1-pro",
        "google:gemini-3.5-flash-lite",
      ]) {
        const refused = await guarded
          .create({ model, max_tokens: 10, messages: [] })
          .catch((e: unknown) => e);
        expect(refused).toBeInstanceOf(ComplianceRefusal);
        expect(String((refused as Error).message)).toContain(
          model.startsWith("xai:") ? "xAI" : "Google (Gemini API)",
        );
      }
      expect(inner.create).toHaveBeenCalledTimes(2);
      await forB.create({ model: "xai:grok-4.7", max_tokens: 10, messages: [] });
      expect(inner.create).toHaveBeenCalledTimes(3);
      // Once their BAAs are recorded, they pass for the HIPAA client too.
      const withBoth = parseCoveredProcessors("cloudflare,neon,workos,anthropic,xai,google");
      const allowed = guardModels(inner, A.tenantId, profileReader(harness.db), withBoth);
      await allowed.create({ model: "xai:grok-4.7", max_tokens: 10, messages: [] });
      await allowed.create({ model: "google:gemini-3.1-pro", max_tokens: 10, messages: [] });
      expect(inner.create).toHaveBeenCalledTimes(5);
      await expect(
        allowed.create({ model: "openai:gpt-5.5", max_tokens: 10, messages: [] }),
      ).rejects.toBeInstanceOf(ComplianceRefusal);

      // §1.88: the vendor catalog's embeddings go to OpenAI: refused to the HIPAA client.
      const embedding = {
        model: "openai:text-embedding-3-large",
        input: ["3/4 baltic birch"],
        dimensions: 4,
      };
      const withEmbed: LlmTransport = {
        create: vi.fn(async () => ({}) as never),
        embed: vi.fn(async () => ({
          model: "x",
          embeddings: [[0, 0, 0, 1]],
          usage: { inputTokens: 1 },
        })),
      };
      const refusedEmbed = await guardModels(
        withEmbed,
        A.tenantId,
        profileReader(harness.db),
        covered,
      )
        .embed?.(embedding)
        .catch((e: unknown) => e);
      expect(refusedEmbed).toBeInstanceOf(ComplianceRefusal);
      expect(String((refusedEmbed as Error).message)).toContain("OpenAI");
      await guardModels(withEmbed, B.tenantId, profileReader(harness.db), covered).embed?.(
        embedding,
      );
      expect(withEmbed.embed).toHaveBeenCalledTimes(1);
      // A transport with no embeddings stays without them.
      expect(
        guardModels(inner, A.tenantId, profileReader(harness.db), covered).embed,
      ).toBeUndefined();
    });
  });

  describe("retiring a client", () => {
    it("needs the client's name typed again", async () => {
      const res = await call(OPERATOR, "POST", `/api/ops/clients/${B.tenantId}/retire`, {
        reason: "Contract ended",
        confirmName: "Client A",
      });
      expect(res.status).toBe(422);
    });

    it("retires: the client's users can't sign in, its connections are gone, and it is logged", async () => {
      expect((await call(admin("b"), "GET", "/api/runs")).status).toBe(200);
      const res = await call(OPERATOR, "POST", `/api/ops/clients/${B.tenantId}/retire`, {
        confirmName: "client b",
      });
      expect(res.status).toBe(200);
      expect(res.json).toMatchObject({
        retiredAt: expect.any(String),
        purgeAfter: expect.any(String),
        // No reason asked for: the log says what happened.
        changes: [{ setting: "retired", reason: "Retired from the back office" }],
      });
      expect((await call(admin("b"), "GET", "/api/runs")).status).toBe(403);
      const conn = await harness.t.db.execute<{ status: string; c: unknown }>(
        sql`select status, credentials_encrypted as c from connection where tenant_id = ${B.tenantId}`,
      );
      for (const r of conn) expect(r).toMatchObject({ status: "disconnected", c: null });
      // The operator still sees it, to see the retirement through.
      expect(
        (await call(OPERATOR, "GET", `/api/ops/clients/${B.tenantId}/compliance`)).status,
      ).toBe(200);
      // It leaves the clients list and its pickers, and is listed only as retired.
      const listed = (await call(OPERATOR, "GET", "/api/ops/clients?view=names")).json as {
        clients: { id: string; retiredAt?: string }[];
      };
      expect(listed.clients.map((c) => c.id)).not.toContain(B.tenantId);
      expect(listed.clients.map((c) => c.id)).toContain(A.tenantId);
      const full = (await call(OPERATOR, "GET", "/api/ops/clients")).json as typeof listed;
      expect(full.clients.map((c) => c.id)).not.toContain(B.tenantId);
      const retired = (await call(OPERATOR, "GET", "/api/ops/clients?view=names&retired=only"))
        .json as typeof listed;
      expect(retired.clients).toEqual([
        expect.objectContaining({ id: B.tenantId, retiredAt: expect.any(String) }),
      ]);
      expect(
        (
          await call(OPERATOR, "POST", `/api/ops/clients/${B.tenantId}/retire`, {
            reason: "again",
            confirmName: "Client B",
          })
        ).status,
      ).toBe(409);
    });

    it("deletes a retired client's files 30 days later, once, and leaves other clients' alone", async () => {
      const objects = new MemoryObjectStore();
      const bytes = new Uint8Array([1, 2, 3]);
      await objects.put(`tenants/${B.tenantId}/content/ab/abc`, bytes);
      await objects.put(`tenants/${B.tenantId}/feedback/x.jpg`, bytes);
      await objects.put(`tenants/${A.tenantId}/content/ab/abc`, bytes);
      const soon = await purgeRetiredFiles(harness.db, objects, new Date(Date.now() + 86_400_000));
      expect(soon).toEqual([]);
      const later = new Date(Date.now() + 31 * 86_400_000);
      expect(await purgeRetiredFiles(harness.db, objects, later)).toEqual([
        { tenantId: B.tenantId, files: 2 },
      ]);
      expect((await objects.list({ prefix: `tenants/${B.tenantId}/` })).objects).toEqual([]);
      expect((await objects.list({ prefix: `tenants/${A.tenantId}/` })).objects).toHaveLength(1);
      expect(await purgeRetiredFiles(harness.db, objects, later)).toEqual([]);
      const [t] = await harness.t.db
        .select({ settings: tenant.settings })
        .from(tenant)
        .where(eq(tenant.id, B.tenantId));
      expect(t?.settings).toMatchObject({ purge: { files_deleted_at: later.toISOString() } });
      expect(
        await rows(
          and(eq(auditEvent.tenantId, B.tenantId), eq(auditEvent.action, "client.purge_files")),
        ),
      ).toHaveLength(1);
    });
  });
});
