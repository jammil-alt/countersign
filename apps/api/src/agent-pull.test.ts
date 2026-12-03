// Pulling down (docs/environments-plan.md §5): POST /api/ops/agents/pull on a staging Worker, a
// production export landed in the client's stand-in. Tests: the stand-in made once and reused;
// the swaps (schedule off, intake, approver, a persona per role, bindings, stage kept); nothing
// written in any other client; pulling again, with and without changes since the last pull; the
// cases runs made; an agent that needs a connection the stand-in lacks stays a draft; HIPAA, a
// template and a bad source refused; operator only; the audit row.

import { type FetchLike, TESTKIT_UPDATE_TOOL } from "@countersign/connectors";
import {
  AgentBundle,
  type AgentBundleInput,
  bundleHash,
  cloneJson,
  hashJson,
  SkillDefinition,
  uuidv7,
} from "@countersign/core";
import {
  agent,
  agentVersion,
  auditEvent,
  connection,
  contact,
  run,
  skill,
  skillVersion,
  tenant,
  testCase,
} from "@countersign/db";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import {
  type ApiHarness,
  admin,
  createApiHarness,
  doAction,
  OPERATOR,
  storedSkill,
  v5Workflow,
} from "./api.test-helper";

const served: { body: string } = { body: "" };
const seen: { init: { redirect?: string; signal?: unknown } | undefined } = { init: undefined };
const fetch: FetchLike = async (url, init) => {
  seen.init = init;
  const redirect = url.includes("redirect");
  const good = url.startsWith("https://app.mezonas.com/") && !redirect;
  return {
    status: redirect ? 302 : good ? 200 : 404,
    ok: good,
    headers: { get: () => null },
    text: async () => served.body,
  };
};

// This Worker is not production (development plays staging here).
const h = await createApiHarness({ fetch });
afterAll(() => h?.close());

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const REAL_APPROVER = "0192f7a0-0000-7000-8000-000000000001";
const SOURCE_CLIENT = { id: "0192f7a0-0000-7000-8000-0000000000aa", name: "Acme Supply" };

/** A production agent with a schedule, a sender list, an approver and a people role. */
function prodAgent(name: string, list: unknown[] = []) {
  const b = cloneJson(
    AgentBundle.parse({
      schemaVersion: 1,
      definition: {
        schemaVersion: 2,
        identity: { name, role: "works", mission: "work" },
        kind: "functional",
        model: { id: "claude-opus-5-5", maxTokens: 1024 },
        instructions: "Work.",
        skills: [],
        canCommand: [],
        permissions: { mode: "suggest_only", approver: REAL_APPROVER },
        budgets: { maxSteps: 4, maxCostUsd: "0.10" },
        memory: { enabled: false },
        emailIntake: { mode: "list", senders: ["ap@realclient.com"] },
      },
      workflows: [{ slug: "main", name: "Main", workflow: v5Workflow(list) }],
      people: [{ role: "purchaser", description: "Buys" }],
    } as AgentBundleInput),
  );
  b.workflows[0]?.workflow.triggers.push({
    id: "trg-sched",
    on: { type: "schedule", cron: "0 9 * * 1" },
  } as never);
  return b;
}

async function entry(name: string, slug: string, list: unknown[] = []) {
  const bundle = prodAgent(name, list);
  return {
    agentId: uuidv7(),
    slug,
    name,
    kind: "client",
    templateId: null,
    versionId: uuidv7(),
    bundle,
    bundleHash: await bundleHash(bundle),
    origin: null,
    setup: { stage: "trial", area: null, grants: {} },
  };
}

const CASE = {
  name: "Lookalike invoice",
  input: { lines: 2 },
  fixtures: [],
  expected: { total: "10.00" },
  matcher: { kind: "subset" },
  required: true,
  sourceRef: "run-1",
};

function fileOf(agents: Awaited<ReturnType<typeof entry>>[], extra: Record<string, unknown> = {}) {
  return cloneJson({
    format: 1,
    source: { environment: "production" },
    exportedBy: "01a1a466-2cd7-7ef7-9488-b0762d65f160",
    agents,
    skills: [],
    browserScripts: [],
    needs: {
      tools: [],
      skills: [],
      connectors: [],
      packs: [],
      models: [],
      stepKinds: [],
      release: "unknown",
    },
    client: SOURCE_CLIENT,
    ...extra,
  });
}

const a1 = await entry("Pull Agent One", "pull-one");
const a2 = await entry("Pull Agent Two", "pull-two");

describe.skipIf(!h)("agent pull (pull down)", () => {
  const H = h as ApiHarness;
  const URL = "https://app.mezonas.com/export.json";

  const pull = (file: unknown, extra: Record<string, unknown> = {}, who = OPERATOR) => {
    served.body = JSON.stringify(file);
    return H.call(who, "POST", "/api/ops/agents/pull", { url: URL, ...extra });
  };
  const standIns = () =>
    H.t.db
      .select()
      .from(tenant)
      .then((rows) =>
        rows.filter((t) => (t.settings as { standIn?: unknown } | null)?.standIn !== undefined),
      );
  /** What a pull must leave as it was: the other clients' agents, contacts, connections and runs. */
  async function others() {
    const ids = [H.A.tenantId, H.B.tenantId, H.C.tenantId];
    const n = async (t: typeof agent | typeof contact | typeof connection | typeof run) =>
      (await H.t.db.select({ n: count() }).from(t).where(inArray(t.tenantId, ids)))[0]?.n;
    return [await n(agent), await n(contact), await n(connection), await n(run)];
  }

  it("makes the stand-in once, swaps what is real, keeps the stage, publishes, writes nowhere else", async () => {
    const before = await others();
    const res = await pull(fileOf([a1, a2], { testCases: [{ ...CASE, agentId: a1.agentId }] }));
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const out = j(res.json);
    expect(out.client).toMatchObject({ name: "Acme Supply, from production", created: true });
    expect(out.swaps).toMatchObject({ schedulesOff: 2, emailIntake: 2, approver: 2 });
    expect(out.agents.map((a: { landed: string }) => a.landed)).toEqual(["new", "new"]);
    expect(out.agents.every((a: { published: boolean }) => a.published)).toBe(true);
    expect(out.personas).toHaveLength(1);
    expect(out.testCases).toBe(1);

    const [t] = await standIns();
    expect(t?.id).toBe(out.client.id);
    expect(t?.settings).toMatchObject({ sandbox: true });
    const rows = await H.t.db.select().from(agent).where(eq(agent.tenantId, out.client.id));
    expect(rows.map((r) => r.slug).sort()).toEqual(["pull-one", "pull-two"]);
    for (const r of rows) {
      expect(r.stage).toBe("trial");
      expect(r.liveVersionId).not.toBeNull();
      expect(r.origin).toMatchObject({ environment: "production" });
      expect(r.channels).toEqual({});
      const [v] = await H.t.db
        .select()
        .from(agentVersion)
        .where(eq(agentVersion.id, r.liveVersionId as string));
      expect(v?.authorType).toBe("import");
      const def = v?.bundle.definition;
      expect(def?.permissions.approver).toBeUndefined();
      expect(def?.emailIntake).toEqual({ mode: "list", senders: ["people@example.com"] });
      const sched = v?.bundle.workflows[0]?.workflow.triggers.find((x) => x.id === "trg-sched");
      expect(sched?.on).toMatchObject({ type: "schedule", cron: "0 9 * * 1", off: true });
      // The persona, never a real contact.
      const contactId = (r.people as Record<string, { contactIds: string[] }>).purchaser
        ?.contactIds[0];
      const [c] = await H.t.db
        .select()
        .from(contact)
        .where(eq(contact.id, contactId as string));
      expect(c?.email).toMatch(/@example\.com$/);
      expect(c?.phone).toMatch(/^\+1512555/);
    }
    // Nothing else came down: no connections, runs.
    expect(
      (
        await H.t.db
          .select({ n: count() })
          .from(connection)
          .where(eq(connection.tenantId, out.client.id))
      )[0]?.n,
    ).toBe(0);
    expect(
      (await H.t.db.select({ n: count() }).from(run).where(eq(run.tenantId, out.client.id)))[0]?.n,
    ).toBe(0);
    // The case, against the stand-in's agent.
    const cases = await H.t.db.select().from(testCase).where(eq(testCase.tenantId, out.client.id));
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({
      targetKind: "agent",
      source: "run",
      name: "Lookalike invoice",
      targetId: rows.find((r) => r.slug === "pull-one")?.id,
    });
    // No other client changed.
    expect(await others()).toEqual(before);
    // The audit row.
    const audit = await H.t.db.select().from(auditEvent).where(eq(auditEvent.action, "agent.pull"));
    expect(audit.length).toBeGreaterThan(0);
  });

  it("pulls again into the same stand-in; changes since the last pull stop it until forced", async () => {
    const before = await others();
    const again = await pull(fileOf([a1, a2], { testCases: [{ ...CASE, agentId: a1.agentId }] }));
    expect(again.status, JSON.stringify(again.json)).toBe(200);
    expect(j(again.json).client.created).toBe(false);
    expect(await standIns()).toHaveLength(1);
    expect(j(again.json).agents.map((a: { landed: string }) => a.landed)).toEqual([
      "unchanged",
      "unchanged",
    ]);
    // The old case is archived, the new one is the one live.
    const cases = await H.t.db.select().from(testCase).where(eq(testCase.targetKind, "agent"));
    expect(cases.filter((c) => c.archivedAt === null)).toHaveLength(1);
    expect(cases).toHaveLength(2);
    // The personas were found, not made again.
    const personas = await H.t.db
      .select()
      .from(contact)
      .where(and(eq(contact.tenantId, j(again.json).client.id)));
    expect(personas).toHaveLength(1);

    // A change made in the stand-in...
    const [row] = await H.t.db.select().from(agent).where(eq(agent.slug, "pull-one"));
    const [live] = await H.t.db
      .select()
      .from(agentVersion)
      .where(eq(agentVersion.id, row?.liveVersionId as string));
    const edited = cloneJson(live?.bundle as AgentBundle);
    edited.definition.instructions = "Work differently.";
    const saved = await H.call(OPERATOR, "POST", `/api/ops/agents/${row?.id}/versions`, {
      bundle: edited,
      parentVersionId: live?.id,
    });
    expect(saved.status, JSON.stringify(saved.json)).toBe(200);

    // ...is named, and nothing changes.
    const blocked = await pull(fileOf([a1, a2]));
    expect(blocked.status).toBe(409);
    expect(j(blocked.json).error.code).toBe("unsent_changes");
    expect(j(blocked.json).error.details.agents[0]).toMatchObject({ slug: "pull-one" });

    // Force replaces it with a new version of the pulled agent.
    const forced = await pull(fileOf([a1, a2]), { force: true });
    expect(forced.status, JSON.stringify(forced.json)).toBe(200);
    const one = j(forced.json).agents.find((a: { slug: string }) => a.slug === "pull-one");
    expect(one).toMatchObject({ landed: "replaced", published: true });
    expect(await others()).toEqual(before);
  });

  it("leaves an agent that needs a connection the stand-in lacks as a draft, and says which", async () => {
    const needs = await entry("Pull Writer", "pull-writer", [
      doAction("save", "Save", TESTKIT_UPDATE_TOOL, { id: "r1", amount: "1.00" }),
    ]);
    const res = await pull(fileOf([needs]));
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const out = j(res.json);
    expect(out.missingConnections).toContain("testkit");
    expect(out.agents[0]).toMatchObject({ published: false });
    expect(out.agents[0].notPublished).toBeTruthy();
  });

  it("refuses a HIPAA client, a template, a file without its client and another source, writing nothing", async () => {
    const stand = await standIns();
    const before = await others();
    const hipaa = await pull(
      fileOf([await entry("H", "hipaa-one")], {
        client: { ...SOURCE_CLIENT, id: uuidv7(), hipaa: true },
      }),
    );
    expect(hipaa.status).toBe(422);
    expect(JSON.stringify(j(hipaa.json).error.details.refusals)).toContain("hipaa");
    const tpl = await pull(fileOf([{ ...(await entry("T", "tpl-one")), kind: "template" }]));
    expect(tpl.status).toBe(422);
    const noClient = await pull({ ...fileOf([await entry("N", "no-client")]), client: undefined });
    expect(noClient.status).toBe(422);
    const odd = await pull(
      fileOf([await entry("O", "odd-one")], { source: { environment: "mars" } }),
    );
    expect(odd.status).toBe(422);
    expect(await standIns()).toHaveLength(stand.length);
    expect(await others()).toEqual(before);
  });

  it("fetches without following redirects, with a timeout, and refuses a redirecting link", async () => {
    await pull(fileOf([a1, a2]), { force: true });
    expect(seen.init?.redirect).toBe("manual");
    expect(seen.init?.signal).toBeDefined();
    served.body = JSON.stringify(fileOf([a1]));
    const res = await H.call(OPERATOR, "POST", "/api/ops/agents/pull", {
      url: "https://app.mezonas.com/redirect.json",
    });
    expect(res.status).toBe(422);
    expect(JSON.stringify(j(res.json).error.details.refusals)).toContain("somewhere else");
  });

  it("never writes a shared skill: a hash staging lacks lands as the stand-in's own", async () => {
    const def = (instructions: string) => ({
      schemaVersion: 1,
      id: "custom:shared-note",
      category: "in-a-step",
      name: "Shared note",
      description: "A note",
      mode: "task",
      model: { id: "claude-haiku-5-5" },
      instructions,
      tools: [],
      input: { type: "object" },
      output: { type: "object" },
    });
    await storedSkill(H, def("Shared here."), null);
    const sharedVersions = async () =>
      (
        await H.t.db
          .select({ n: count() })
          .from(skillVersion)
          .innerJoin(skill, eq(skill.id, skillVersion.skillId))
          .where(isNull(skill.tenantId))
      )[0]?.n;
    const before = await sharedVersions();
    const e = await entry("Pull Skilled", "pull-skilled");
    (e.bundle as AgentBundle).definition.skills.push({
      skill: "custom:shared-note@1",
      settings: {},
    } as never);
    e.bundleHash = await bundleHash(e.bundle);
    const parsedDef = SkillDefinition.parse(def("From production."));
    const file = fileOf([e], {
      skills: [
        {
          id: "custom:shared-note",
          version: 1,
          definition: parsedDef,
          hash: await hashJson(parsedDef),
        },
      ],
    });
    const res = await pull(file);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(await sharedVersions()).toBe(before);
    const own = await H.t.db
      .select()
      .from(skill)
      .where(and(eq(skill.slug, "shared-note"), eq(skill.tenantId, j(res.json).client.id)));
    expect(own).toHaveLength(1);
  });

  it("clamps delete off in a crafted matrix, copying the rest once the stand-in has the connection", async () => {
    const [t] = await standIns();
    const [c] = await H.t.db
      .insert(connection)
      .values({ tenantId: t?.id as string, connector: "testkit", status: "connected" })
      .returning();
    const matrix = {
      testkit: { read: "auto", create: "approval", update: "approval", delete: "auto" },
    };
    const first = await pull(fileOf([a1, a2], { client: { ...SOURCE_CLIENT, matrix } }), {
      force: true,
    });
    expect(first.status, JSON.stringify(first.json)).toBe(200);
    const [after] = await H.t.db
      .select()
      .from(connection)
      .where(eq(connection.id, c?.id as string));
    expect(after?.permissions).toMatchObject({ read: "auto", delete: "off" });
    // Without a connection of a kind, the answer says to connect, then pull again.
    const lacking = await pull(
      fileOf([a1], { client: { ...SOURCE_CLIENT, matrix: { qbo: matrix.testkit } } }),
      { force: true },
    );
    expect(j(lacking.json).notes.join(" ")).toContain("pull again");
  });

  it("refuses a stand-in that isn't a Sandbox client, changing nothing", async () => {
    const [t] = await standIns();
    const settings = t?.settings as Record<string, unknown>;
    await H.t.db
      .update(tenant)
      .set({ settings: { ...settings, sandbox: false } })
      .where(eq(tenant.id, t?.id as string));
    const before = await others();
    const res = await pull(fileOf([a1, a2]), { force: true });
    expect(res.status).toBe(422);
    expect(JSON.stringify(j(res.json).error.details.refusals)).toContain("stand_in_not_sandbox");
    expect(await others()).toEqual(before);
    await H.t.db
      .update(tenant)
      .set({ settings })
      .where(eq(tenant.id, t?.id as string));
  });

  it("is for operators only", async () => {
    const res = await pull(fileOf([await entry("X", "x-one")]), {}, admin("a"));
    expect(res.status).toBe(403);
  });
});
