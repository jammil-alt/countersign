// The production link (docs/environment-link-plan.md). One database plays both sides: the
// harness's Worker is staging (development), and production is the same app called with
// ENVIRONMENT=production through `callEnvLink`, what the `EnvLink` entrypoint runs. Staging's
// PRODUCTION binding is a fake that calls it, so a send and a pull go the whole way round.
//
// EnvLink: no key set, a wrong or missing key, a Worker that isn't production, an unknown email
// or a client user, a client the operator doesn't serve, a template (both ways) and no client are
// refused, each audited; the client list, an import (drafts by that operator) and an export.
// Staging: link_off without the binding or the key, and on production; the client list; Send to
// production lands drafts there and is audited; a refusal there comes back as it is; a template
// isn't sent; the pull by a production agent's id; operator only.

import { DEV_USER_HEADER } from "@countersign/auth";
import { generateEncryptionKey } from "@countersign/connectors";
import { readCopyFile } from "@countersign/core";
import { agent, agentVersion, auditEvent, tenant } from "@countersign/db";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import {
  type ApiHarness,
  admin,
  createApiHarness,
  OPERATOR,
  OTHER_OPERATOR,
  testBundle,
} from "./api.test-helper";
import type { Bindings } from "./env";
import { callEnvLink, type EnvLinkMethod, productionLink } from "./env-link/link";
import type { EnvLinkService } from "./env-link/types";

// biome-ignore lint/suspicious/noExplicitAny: answers are read loosely in tests.
const j = (v: unknown) => v as any;

const KEY = "k".repeat(43);

/** What staging's PRODUCTION binding was called with, in order. */
const calls: { method: EnvLinkMethod; args: Record<string, unknown> }[] = [];
const pending: Promise<unknown>[] = [];
const ctx = {
  waitUntil: (p: Promise<unknown>) => pending.push(p),
  passThroughOnException: () => {},
  props: {},
} as unknown as ExecutionContext;
const holder: { h: ApiHarness | null } = { h: null };

/** Production: this app with ENVIRONMENT=production and no binding of its own. */
const productionEnv = (extra: Record<string, unknown> = {}): Bindings => {
  const { PRODUCTION: _none, ...rest } = (holder.h as ApiHarness).env;
  return { ...rest, ENVIRONMENT: "production", ENV_LINK_KEY: KEY, ...extra } as Bindings;
};

/** Production's EnvLink, as its entrypoint calls it. */
const link = (method: EnvLinkMethod, args: unknown, env: Bindings = productionEnv()) =>
  callEnvLink((holder.h as ApiHarness).app, env, ctx, method, args);

const fake: EnvLinkService = {
  clients: (args) => {
    calls.push({ method: "clients", args: { ...args } });
    return link("clients", args);
  },
  import: (args) => {
    calls.push({ method: "import", args: { ...args } });
    return link("import", args);
  },
  export: (args) => {
    calls.push({ method: "export", args: { ...args } });
    return link("export", args);
  },
};

// The export signs its file's link even when it answers the file (production has the key).
const h = await createApiHarness({
  env: {
    ENV_LINK_KEY: KEY,
    PRODUCTION: fake,
    ENCRYPTION_KEY: generateEncryptionKey(),
  } as Partial<Bindings>,
});
holder.h = h;
afterAll(async () => {
  await Promise.allSettled(pending);
  await h?.close();
});

describe.skipIf(!h)("the production link", () => {
  const H = h as ApiHarness;
  const as = { key: KEY, operatorEmail: OPERATOR };

  async function ok(method: string, path: string, body?: unknown) {
    const res = await H.call(OPERATOR, method, path, body);
    expect(res.status, `${method} ${path}: ${JSON.stringify(res.json)}`).toBe(200);
    return j(res.json);
  }

  /** A request to this app as `email`, with another environment. */
  async function callWith(env: Bindings, method: string, path: string, body?: unknown) {
    const res = await H.app.request(
      path,
      {
        method,
        headers: {
          [DEV_USER_HEADER]: OPERATOR,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      env,
    );
    return { status: res.status, json: j(await res.json()) };
  }

  let n = 0;
  /** A client agent made here (a draft: the export takes its newest version). */
  async function clientAgent(tenantId: string, name = "Records clerk") {
    n++;
    const made = await ok("POST", `/api/ops/clients/${tenantId}/agents`, {
      slug: `link-agent-${n}`,
      bundle: testBundle(name),
    });
    return { id: made.agent.id as string, slug: `link-agent-${n}` };
  }

  /** The file staging's own export makes of an agent. */
  async function fileOf(agentId: string) {
    return ok("GET", `/api/ops/agents/${agentId}/export?inline=1`);
  }

  const audits = (action: string) =>
    H.t.db.select().from(auditEvent).where(eq(auditEvent.action, action));

  describe("EnvLink, production's entrypoint", () => {
    it("refuses everything when no key is set, and a wrong or missing key", async () => {
      for (const env of [
        productionEnv({ ENV_LINK_KEY: undefined }),
        productionEnv({ ENV_LINK_KEY: "  " }),
      ]) {
        expect(await link("clients", as, env)).toMatchObject({
          ok: false,
          status: 503,
          code: "link_off",
        });
      }
      for (const key of [`${KEY}x`, KEY.slice(1), "", undefined, 42]) {
        expect(await link("clients", { operatorEmail: OPERATOR, key })).toMatchObject({
          ok: false,
          status: 403,
          code: "bad_key",
        });
      }
      const rows = await audits("link.clients");
      expect(rows.some((r) => r.outcome === "refused" && r.target.code === "bad_key")).toBe(true);
      // Refused before the operator was looked at: no actor.
      expect(rows.every((r) => r.actorUserId === null)).toBe(true);
    });

    it("answers only on production", async () => {
      for (const ENVIRONMENT of ["staging", "development", ""]) {
        expect(await link("clients", as, productionEnv({ ENVIRONMENT }))).toMatchObject({
          ok: false,
          code: "not_production",
        });
      }
    });

    it("acts only for an operator on production, found by email", async () => {
      for (const operatorEmail of ["nobody@example.com", admin("a"), "", undefined]) {
        expect(await link("clients", { key: KEY, operatorEmail })).toMatchObject({
          ok: false,
          status: 403,
          code: "not_an_operator",
        });
      }
      // The email as typed, in any case.
      const out = await link("clients", { key: KEY, operatorEmail: " Operator@Example.com " });
      expect(out.ok).toBe(true);
    });

    it("lists the clients the operator serves there", async () => {
      const mine = j(await link("clients", as));
      expect(mine.ok).toBe(true);
      const ids = mine.value.clients.map((c: { id: string }) => c.id);
      expect(ids).toEqual(expect.arrayContaining([H.A.tenantId, H.B.tenantId]));
      expect(ids).not.toContain(H.C.tenantId);
      expect(Object.keys(mine.value.clients[0]).sort()).toEqual(["id", "name"]);
      const theirs = j(await link("clients", { key: KEY, operatorEmail: OTHER_OPERATOR }));
      expect(theirs.value.clients.map((c: { id: string }) => c.id)).toEqual([H.C.tenantId]);
    });

    it("imports as drafts by that operator, through the import and its audit rows", async () => {
      const a = await clientAgent(H.A.tenantId);
      const file = await fileOf(a.id);
      const out = j(await link("import", { ...as, clientId: H.B.tenantId, file }));
      expect(out.ok, JSON.stringify(out)).toBe(true);
      expect(out.value.clientId).toBe(H.B.tenantId);
      const landed = out.value.agents[0];
      expect(landed).toMatchObject({ slug: a.slug, landed: "new", kind: "client" });
      const [row] = await H.t.db.select().from(agent).where(eq(agent.id, landed.agentId));
      expect(row).toMatchObject({ tenantId: H.B.tenantId, liveVersionId: null });
      const [v] = await H.t.db
        .select()
        .from(agentVersion)
        .where(eq(agentVersion.id, landed.version.id));
      expect(v).toMatchObject({ status: "draft", authorType: "import", authorId: H.operator });
      // The route's row names the link, with the operator as the actor; the import's own row too.
      const [routeRow] = await audits("link POST /api/ops/agents/import");
      expect(routeRow).toMatchObject({ outcome: "ok", actorUserId: H.operator });
      const imports = await H.t.db
        .select()
        .from(auditEvent)
        .where(and(eq(auditEvent.action, "agent.import"), eq(auditEvent.tenantId, H.B.tenantId)));
      expect(imports.at(-1)).toMatchObject({ actorUserId: H.operator });
    });

    it("refuses a client the operator doesn't serve, no client, and a template", async () => {
      const a = await clientAgent(H.A.tenantId);
      const file = await fileOf(a.id);
      const before = await H.t.db.select({ n: sql<number>`count(*)::int` }).from(agent);
      expect(await link("import", { ...as, clientId: H.C.tenantId, file })).toMatchObject({
        ok: false,
        status: 403,
        code: "not_served",
      });
      expect(await link("import", { ...as, file })).toMatchObject({
        ok: false,
        status: 422,
        code: "client_required",
      });
      const template = {
        ...file,
        agents: file.agents.map((x: object) => ({ ...x, kind: "template" })),
      };
      expect(await link("import", { ...as, clientId: H.B.tenantId, file: template })).toMatchObject(
        { ok: false, status: 422, code: "template_refused" },
      );
      expect(await H.t.db.select({ n: sql<number>`count(*)::int` }).from(agent)).toEqual(before);
      const refused = await audits("link.import");
      expect(refused.find((r) => r.target.code === "not_served")).toMatchObject({
        actorUserId: H.operator,
        outcome: "refused",
      });
    });

    it("passes the import's own refusals back as they are", async () => {
      const a = await clientAgent(H.A.tenantId);
      const file = await fileOf(a.id);
      // HIPAA mode there.
      await H.t.db
        .update(tenant)
        .set({ settings: sql`${tenant.settings} || '{"compliance":{"hipaa":true}}'::jsonb` })
        .where(eq(tenant.id, H.B.tenantId));
      try {
        const out = j(await link("import", { ...as, clientId: H.B.tenantId, file }));
        expect(out).toMatchObject({ ok: false, status: 422, code: "import_refused" });
        expect(out.details.refusals.map((r: { code: string }) => r.code)).toContain("hipaa");
      } finally {
        await H.t.db
          .update(tenant)
          .set({ settings: sql`${tenant.settings} - 'compliance'` })
          .where(eq(tenant.id, H.B.tenantId));
      }
    });

    it("exports a client agent it serves, never a template or another operator's client", async () => {
      const a = await clientAgent(H.A.tenantId);
      const out = j(await link("export", { ...as, agentId: a.id }));
      expect(out.ok, JSON.stringify(out)).toBe(true);
      const read = await readCopyFile(out.value);
      expect(read.file?.source.environment).toBe("production");
      expect(read.file?.client?.id).toBe(H.A.tenantId);
      expect(read.file?.agents.map((x) => x.agentId)).toContain(a.id);
      const [row] = await audits("link GET /api/ops/agents/:id/export");
      expect(row).toMatchObject({ outcome: "ok", actorUserId: H.operator });

      const c = (
        await H.t.db
          .insert(agent)
          .values({ tenantId: H.C.tenantId, kind: "client", slug: "theirs", name: "Theirs" })
          .returning()
      )[0];
      expect(await link("export", { ...as, agentId: c?.id })).toMatchObject({
        ok: false,
        status: 404,
      });
      const t = await ok("POST", "/api/ops/templates", {
        slug: "link-template",
        bundle: testBundle("Template clerk"),
      });
      expect(await link("export", { ...as, agentId: t.agent.id })).toMatchObject({
        ok: false,
        status: 422,
        code: "template_refused",
      });
    });
  });

  describe("staging's side", () => {
    it("is off without the binding or the key, and on production", async () => {
      const id = (await clientAgent(H.A.tenantId)).id;
      const { PRODUCTION: _p, ...noBinding } = H.env;
      // Production has no link of its own, whatever it is bound to (its sign-in isn't dev's, so
      // this is checked on the function the routes start with).
      expect(() => productionLink(productionEnv({ PRODUCTION: fake }), {})).toThrow(
        expect.objectContaining({ status: 409, code: "link_off" }),
      );
      for (const env of [
        noBinding as Bindings,
        { ...H.env, ENV_LINK_KEY: undefined } as unknown as Bindings,
      ]) {
        const before = calls.length;
        const clients = await callWith(env, "GET", "/api/ops/production/clients");
        expect(clients.status).toBe(409);
        expect(clients.json.error.code).toBe("link_off");
        const send = await callWith(env, "POST", `/api/ops/agents/${id}/send`, {
          clientId: H.B.tenantId,
        });
        expect(send.status).toBe(409);
        const pull = await callWith(env, "POST", "/api/ops/agents/pull", {
          productionAgentId: id,
        });
        expect(pull.json.error.code).toBe("link_off");
        expect(calls.length).toBe(before);
      }
    });

    it("needs a sign-in from the last 12 hours to reach production (owner, 2026-12-06)", () => {
      const now = new Date("2026-12-06T12:00:00Z");
      const sec = Math.floor(now.getTime() / 1000);
      expect(productionLink(H.env, { provedAt: sec - 11 * 3600 }, now).key).toBe(KEY);
      expect(productionLink(H.env, { provedAt: sec - 12 * 3600 }, now).key).toBe(KEY);
      expect(() => productionLink(H.env, { provedAt: sec - 12 * 3600 - 1 }, now)).toThrow(
        expect.objectContaining({ status: 403, code: "sign_in_again" }),
      );
      // No proof time (the dev sign-in, a Claude connection with the second step off): not held.
      expect(productionLink(H.env, {}, now).key).toBe(KEY);
    });

    it("lists production's clients for the signed-in operator", async () => {
      const out = await ok("GET", "/api/ops/production/clients");
      expect(out.clients.map((c: { id: string }) => c.id)).toEqual(
        expect.arrayContaining([H.A.tenantId, H.B.tenantId]),
      );
      expect(calls.at(-1)).toEqual({
        method: "clients",
        args: { key: KEY, operatorEmail: OPERATOR },
      });
    });

    it("sends an agent to a production client as drafts, audited here", async () => {
      const a = await clientAgent(H.A.tenantId, "Sent clerk");
      const out = await ok("POST", `/api/ops/agents/${a.id}/send`, { clientId: H.B.tenantId });
      expect(out.clientId).toBe(H.B.tenantId);
      expect(out.agents[0]).toMatchObject({ slug: a.slug, landed: "new" });
      expect(out.agents[0].version).toMatchObject({ status: "draft" });
      const sent = calls.at(-1);
      expect(sent?.method).toBe("import");
      expect(sent?.args).toMatchObject({
        key: KEY,
        operatorEmail: OPERATOR,
        clientId: H.B.tenantId,
      });
      expect(j(sent?.args.file).source.environment).toBe("staging");
      const [row] = (await audits("agent.send")).filter((r) => r.tenantId === H.A.tenantId);
      expect(row).toMatchObject({ outcome: "ok", actorUserId: H.operator });
      expect(row?.target).toMatchObject({ link: "production", productionClient: H.B.tenantId });

      // Sent again unchanged: production says so, and makes no draft.
      const again = await ok("POST", `/api/ops/agents/${a.id}/send`, { clientId: H.B.tenantId });
      expect(again.agents[0]).toMatchObject({ landed: "unchanged", version: null });
    });

    it("answers production's refusal as it is, and never sends a template", async () => {
      const a = await clientAgent(H.A.tenantId);
      const res = await H.call(OPERATOR, "POST", `/api/ops/agents/${a.id}/send`, {
        clientId: H.C.tenantId,
      });
      expect(res.status).toBe(403);
      expect(j(res.json).error.code).toBe("not_served");

      const t = await ok("POST", "/api/ops/templates", {
        slug: "link-template-2",
        bundle: testBundle("Template clerk"),
      });
      const before = calls.length;
      const tpl = await H.call(OPERATOR, "POST", `/api/ops/agents/${t.agent.id}/send`, {
        clientId: H.B.tenantId,
      });
      expect(tpl.status).toBe(422);
      expect(j(tpl.json).error.code).toBe("template_refused");
      expect(calls.length).toBe(before);
    });

    it("pulls a production agent by its id into the stand-in", async () => {
      const a = await clientAgent(H.A.tenantId, "Pulled clerk");
      const out = await ok("POST", "/api/ops/agents/pull", { productionAgentId: a.id });
      expect(out.client).toMatchObject({ name: "Client A, from production" });
      expect(out.agents.map((x: { slug: string }) => x.slug)).toContain(a.slug);
      expect(calls.at(-1)).toEqual({
        method: "export",
        args: { key: KEY, operatorEmail: OPERATOR, agentId: a.id },
      });
      const pulls = await audits("agent.pull");
      expect(pulls.at(-1)?.target).toMatchObject({
        link: "production",
        productionAgent: a.id,
        source: "production",
      });
      // Exactly one source.
      const both = await H.call(OPERATOR, "POST", "/api/ops/agents/pull", {
        productionAgentId: a.id,
        url: "https://app.mezonas.com/x.json",
      });
      expect(both.status).toBe(422);
    });

    it("is the back office's only", async () => {
      for (const [method, path, body] of [
        ["GET", "/api/ops/production/clients", undefined],
        ["POST", `/api/ops/agents/${H.A.tenantId}/send`, { clientId: H.B.tenantId }],
      ] as const) {
        const res = await H.call(admin("a"), method, path, body);
        expect(res.status).toBe(403);
      }
    });
  });
});
