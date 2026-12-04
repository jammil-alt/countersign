// Sending up (docs/environments-plan.md §6): POST /api/ops/agents/import and its group publish,
// against a real database, as production with AGENT_FLOW_LOCK on (the import writes through the
// registry, never the routes the lock guards). Tests:
// - a new group (the Sandbox's five AP agents as staging holds them, fixtures/agent-copy, with
//   made-up step skills) lands as five new client agents, each a draft authored by the import,
//   its origin recorded, its step skills renamed for the agent here (drafts, in the client's
//   scope), with an audit row naming agents, versions and hashes; sent again, it lands unchanged
// - the file fetched from a Mezonas link; a link elsewhere refused
// - refused, changing nothing: an unknown format, a hash that doesn't match, a need that isn't
//   here, a definition the shared validator refuses, a handoff to an agent that isn't here
//   (downstream), a step an agent here hands off to removed (upstream), a client in HIPAA mode, a
//   new client agent with no client, a slug already taken
// - the group publish: two agents, the sender handing off to a step only the receiver's draft
//   has, published together; refused for a version the import didn't make
// - the merge: a draft on the agent it came from, keeping a setting changed here meanwhile; the
//   same field changed on both sides comes back as a conflict, and imports once resolved
// - approvals never loosen: a step looser than live is set back, a new step starts required
// - only in the client named: an origin in another client, or a client agent with no client
//   named, is refused; skills made before a later refusal are rolled back
// - a merged draft publishes only on the live version it was made on, and never alone
// - over a live agent, only once a whole test run of the imported draft passed here; on the
//   bench, as before
// - operator-only: a client admin is refused, an operator who doesn't serve the client sees nothing

import { createQboConnector, type FetchLike, TESTKIT_UPDATE_TOOL } from "@countersign/connectors";
import { FAKE_QBO_CLIENT, fakeQbo } from "@countersign/connectors/testing";
import {
  AgentBundle,
  type AgentBundleInput,
  bundleHash,
  cloneJson,
  customSkillRefs,
  hashJson,
  parseSkillRef,
  SkillDefinition,
  uuidv7,
} from "@countersign/core";
import { agent, agentVersion, auditEvent, run, skill, skillVersion, tenant } from "@countersign/db";
import { count, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import apInvoiceBooking from "../../../fixtures/agent-copy/ap-invoice-booking.json";
import itemPricingAnalyst from "../../../fixtures/agent-copy/item-pricing-analyst.json";
import masterItemManager from "../../../fixtures/agent-copy/master-item-manager.json";
import nightlyBillCatchUp from "../../../fixtures/agent-copy/nightly-bill-catch-up.json";
import vendorManager from "../../../fixtures/agent-copy/vendor-manager.json";
import {
  type ApiHarness,
  admin,
  createApiHarness,
  doAction,
  OPERATOR,
  OTHER_OPERATOR,
  storedSkill,
  v5Workflow,
} from "./api.test-helper";
import { deployFirstRefusal } from "./routes/ops-agent-import";

/** What the fake export link serves. */
const served: { body: string } = { body: "" };
// Real Responses (a byte stream, as a Worker's fetch hands back), typed as the narrow FetchLike.
const fetch = (async (url: string, init?: { redirect?: string }) => {
  // A link that moved: a Worker's fetch with redirect "manual" hands the 3xx back.
  if (url.startsWith("https://staging.mezonas.com/moved")) {
    expect(init?.redirect).toBe("manual");
    return new Response(null, { status: 302, headers: { location: "https://example.com/" } });
  }
  const here = url.startsWith("https://staging.mezonas.com/");
  return new Response(here ? served.body : "", { status: here ? 200 : 404 });
}) as unknown as FetchLike;

const qbo = fakeQbo();
const h = await createApiHarness({
  // Development plays production, here with the flow locked: the send-up is how flow reaches it.
  env: { AGENT_FLOW_LOCK: "on" } as never,
  fetch,
  connectors: () => [
    createQboConnector({
      ...FAKE_QBO_CLIENT,
      environment: "sandbox",
      fetch: qbo.fetch,
      sleep: async () => {},
    }),
  ],
});
afterAll(() => h?.close());

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const FIVE = [
  apInvoiceBooking,
  itemPricingAnalyst,
  masterItemManager,
  vendorManager,
  nightlyBillCatchUp,
];

const STEP_SKILL = {
  schemaVersion: 1,
  category: "in-a-step",
  name: "Step text",
  description: "A step's own text",
  mode: "task",
  model: { id: "claude-haiku-5-5" },
  instructions: "Do the step.",
  tools: [],
  input: { type: "object" },
  output: { type: "object" },
};

interface Entry {
  agentId: string;
  slug: string;
  name: string;
  kind: "client" | "template";
  templateId: string | null;
  versionId: string;
  bundle: unknown;
  bundleHash: string;
  origin: { environment: string; agentId: string; versionId: string } | null;
}

/** A file of `entries`, carrying a made-up definition for every custom: skill they pin. */
async function fileOf(
  entries: Entry[],
  defs: Record<string, Record<string, unknown>> = {},
): Promise<Record<string, unknown>> {
  const refs = new Set(entries.flatMap((a) => customSkillRefs(AgentBundle.parse(a.bundle))));
  const skills = await Promise.all(
    [...refs].map(async (ref) => {
      const { id, version } = parseSkillRef(ref);
      // As a stored version holds it (with the schema's defaults), so its hash is the stored one.
      const definition = cloneJson(SkillDefinition.parse({ ...(defs[id] ?? STEP_SKILL), id }));
      return { id, version: version as number, definition, hash: await hashJson(definition) };
    }),
  );
  return cloneJson({
    format: 1,
    source: { environment: "staging" },
    exportedBy: "01a1a466-2cd7-7ef7-9488-b0762d65f160",
    agents: entries,
    skills,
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
  });
}

async function entry(
  slug: string,
  bundle: unknown,
  origin: Entry["origin"] = null,
): Promise<Entry> {
  return {
    agentId: uuidv7(),
    slug,
    name: AgentBundle.parse(bundle).definition.identity.name,
    kind: "client",
    templateId: null,
    versionId: uuidv7(),
    bundle,
    bundleHash: await bundleHash(bundle),
    origin,
  };
}

/**
 * A fixture as exported: its template is the other agent whose step skills it pins (a fork pins
 * the template's).
 */
function fixture(a: (typeof FIVE)[number]): Entry {
  const owners = AgentBundle.parse(a.bundle)
    .definition.skills.map((s) => /^custom:step-([0-9a-f-]{36})-/.exec(s.skill)?.[1])
    .filter((o): o is string => o !== undefined && o !== a.agentId);
  return {
    agentId: a.agentId,
    slug: a.slug,
    name: a.name,
    kind: "client",
    templateId: owners[0] ?? null,
    versionId: a.versionId,
    bundle: a.bundle,
    bundleHash: a.bundleHash,
    origin: null,
  };
}

/** A small agent: one manual workflow of `list` (an End is added). */
function small(name: string, list: unknown[], mode: "act" | "suggest_only" = "suggest_only") {
  return cloneJson(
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
        permissions: { mode },
        budgets: { maxSteps: 4, maxCostUsd: "0.10" },
        memory: { enabled: false },
      },
      workflows: [{ slug: "main", name: "Main", workflow: v5Workflow(list) }],
    } as AgentBundleInput),
  );
}

const update = (id: string, extra: Record<string, unknown> = {}) =>
  doAction(id, `Update ${id}`, TESTKIT_UPDATE_TOOL, { id: "r1", amount: "1.00" }, extra);

const handoff = (id: string, agentSlug: string, step: string) => ({
  id,
  kind: "handoff",
  name: id,
  to: { agent: agentSlug, step },
  input: {},
});

describe("deploy first message", () => {
  const X = "abc1234def5678";
  const Y = "def5678abc1234";
  it("names both commits and links the comparison when they differ", () => {
    const r = deployFirstRefusal(Y, X);
    expect(r?.code).toBe("deploy_first");
    expect(r?.message).toContain("runs abc1234");
    expect(r?.message).toContain("came from def5678");
    expect(r?.message).toContain("compare/abc1234...def5678");
  });
  it("says nothing when the commits are equal", () => {
    expect(deployFirstRefusal(X, X)).toBeNull();
  });
  it("says nothing when either commit is unknown", () => {
    expect(deployFirstRefusal(undefined, X)).toBeNull();
    expect(deployFirstRefusal(Y, null)).toBeNull();
  });
});

describe.skipIf(!h)("agent import (send up)", () => {
  const H = h as ApiHarness;

  const post = (path: string, body: unknown, who = OPERATOR) => H.call(who, "POST", path, body);
  const importFile = (body: Record<string, unknown>, who = OPERATOR) =>
    post("/api/ops/agents/import", body, who);

  async function ok(method: string, path: string, body?: unknown) {
    const res = await H.call(OPERATOR, method, path, body);
    expect(res.status, `${method} ${path}: ${JSON.stringify(res.json)}`).toBe(200);
    return j(res.json);
  }

  /** What an import may write: agents, versions, skills and their versions. */
  async function rows() {
    const n = async (t: typeof agent | typeof agentVersion | typeof skill | typeof skillVersion) =>
      (await H.t.db.select({ n: count() }).from(t))[0]?.n;
    return {
      agents: await n(agent),
      versions: await n(agentVersion),
      skills: await n(skill),
      skillVersions: await n(skillVersion),
    };
  }

  /** Imports `body` and expects it refused with `code`, nothing written. */
  async function refused(body: Record<string, unknown>, code: string) {
    const before = await rows();
    const res = await importFile(body);
    expect(res.status, JSON.stringify(res.json)).toBe(422);
    expect(j(res.json).error.code).toBe("import_refused");
    const list = j(res.json).error.details.refusals;
    expect(list.map((r: { code: string }) => r.code)).toContain(code);
    expect(await rows()).toEqual(before);
    return list;
  }

  /** Imports and publishes a group into client B, binding each to B's testkit connection. */
  async function landLive(entries: Entry[]) {
    const out = await ok("POST", "/api/ops/agents/import", {
      file: await fileOf(entries),
      clientId: H.B.tenantId,
    });
    for (const a of out.agents) {
      await H.t.db
        .update(agent)
        .set({ bindings: { testkit: H.B.connectionId } })
        .where(eq(agent.id, a.agentId));
    }
    await ok("POST", "/api/ops/agents/import/publish", {
      versions: out.agents.map((a: { agentId: string; version: { id: string } }) => ({
        agentId: a.agentId,
        versionId: a.version.id,
      })),
    });
    return out.agents as { slug: string; agentId: string; version: { id: string } }[];
  }

  it("lands a new group as new client agents, step skills renamed for each agent here", async () => {
    const file = await fileOf(FIVE.map(fixture));
    const res = await importFile({ file, clientId: H.A.tenantId });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const out = j(res.json);
    expect(out.clientId).toBe(H.A.tenantId);
    expect(out.agents.map((a: { landed: string }) => a.landed)).toEqual(Array(5).fill("new"));
    for (const [i, a] of out.agents.entries()) {
      const source = FIVE[i] as (typeof FIVE)[number];
      expect(a.version).toMatchObject({ version: 1, status: "draft", authorType: "import" });
      const [row] = await H.t.db.select().from(agent).where(eq(agent.id, a.agentId));
      expect(row).toMatchObject({ tenantId: H.A.tenantId, kind: "client", slug: source.slug });
      expect(row?.origin).toEqual({
        environment: "staging",
        agentId: source.agentId,
        versionId: source.versionId,
      });
      const [v] = await H.t.db.select().from(agentVersion).where(eq(agentVersion.id, a.version.id));
      const own = (v?.bundle.definition.skills ?? [])
        .map((s) => s.skill)
        .filter((s) => s.startsWith(`custom:step-${a.agentId}-`));
      // The exported agent's own step skills, renamed for the agent here, as drafts in its client.
      // One for each step the agent or its template wrote, the agent's own where it has both.
      const steps = new Set(
        AgentBundle.parse(source.bundle).definition.skills.flatMap(
          (s) => /^custom:step-[0-9a-f-]{36}-(.+)@\d+$/.exec(s.skill)?.[1] ?? [],
        ),
      );
      expect(own).toHaveLength(steps.size);
      expect(
        own.map((r) => parseSkillRef(r).id.slice(`custom:step-${a.agentId}-`.length)).sort(),
      ).toEqual([...steps].sort());
      for (const ref of own) {
        const [s] = await H.t.db
          .select({ tenantId: skill.tenantId, status: skillVersion.status })
          .from(skill)
          .innerJoin(skillVersion, eq(skillVersion.skillId, skill.id))
          .where(eq(skill.slug, parseSkillRef(ref).id.slice("custom:".length)));
        expect(s).toEqual({ tenantId: H.A.tenantId, status: "draft" });
      }
    }
    const ap = out.agents[0];
    const [apv] = await H.t.db
      .select()
      .from(agentVersion)
      .where(eq(agentVersion.id, ap.version.id));
    expect(apv?.bundle.definition.skills.map((s) => s.skill)).toContain(
      `custom:step-${ap.agentId}-assess@1`,
    );
    // Invariant 14: who brought which agents, at which versions and hashes, from where.
    const audits = await H.t.db
      .select()
      .from(auditEvent)
      .where(eq(auditEvent.action, "agent.import"));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ tenantId: H.A.tenantId, actorUserId: H.operator });
    const target = audits[0]?.target as Record<string, string>;
    expect(target.source).toBe("staging");
    expect(target["agent:vendor-manager"]).toContain(vendorManager.bundleHash);
    expect(target["agent:vendor-manager"]).toContain(out.agents[3].version.bundleHash);

    // Sent again, unchanged: each lands on its copy here (by origin), and nothing new is made.
    const before = await rows();
    const again = await ok("POST", "/api/ops/agents/import", { file, clientId: H.A.tenantId });
    expect(again.agents.map((a: { landed: string }) => a.landed)).toEqual(
      Array(5).fill("unchanged"),
    );
    expect(await rows()).toEqual(before);
  });

  it("fetches the file from a Mezonas link, and from nowhere else", async () => {
    served.body = JSON.stringify(
      await fileOf([await entry("fetched", small("Fetched", [update("u")]))]),
    );
    const out = await ok("POST", "/api/ops/agents/import", {
      url: "https://staging.mezonas.com/api/ops/agent-files/x?sig=y",
      clientId: H.A.tenantId,
    });
    expect(out.agents[0]).toMatchObject({ slug: "fetched", landed: "new" });
    await refused(
      { url: "https://example.com/file.json", clientId: H.A.tenantId },
      "url_not_allowed",
    );
    // A redirect is never followed, even to a Mezonas link.
    await refused(
      { url: "https://staging.mezonas.com/moved", clientId: H.A.tenantId },
      "fetch_failed",
    );
    // Larger than 8 MB, counted in bytes (a 3-byte character each).
    served.body = "€".repeat(3 * 1024 * 1024);
    await refused(
      { url: "https://staging.mezonas.com/api/ops/agent-files/big", clientId: H.A.tenantId },
      "file_too_large",
    );
  });

  it("refuses, changing nothing: the file, needs and the validator", async () => {
    await refused({ file: { format: 99 }, clientId: H.A.tenantId }, "unknown_format");

    const tampered = await fileOf([await entry("tampered", small("Tampered", [update("u")]))]);
    j(tampered).agents[0].bundle.definition.instructions = "Something else.";
    await refused({ file: tampered, clientId: H.A.tenantId }, "hash_mismatch");

    const needs = await refused(
      {
        file: await fileOf([
          await entry("needs", small("Needs", [doAction("x", "X", "odoo.partner.create")])),
        ]),
        clientId: H.A.tenantId,
      },
      "needs_tool",
    );
    expect(needs[0].subject).toBe("odoo.partner.create");

    const badCron = small("Bad cron", [update("u")]);
    j(badCron).workflows[0].workflow.triggers = [
      { id: "nightly", on: { type: "schedule", cron: "99 99 99 99 99" } },
    ];
    await refused(
      { file: await fileOf([await entry("bad-cron", badCron)]), clientId: H.A.tenantId },
      "invalid_bundle",
    );
  });

  it("refuses a client in HIPAA mode, a client agent with no client, and a slug taken", async () => {
    const file = await fileOf([await entry("lone", small("Lone", [update("u")]))]);
    await refused({ file }, "client_required");
    await refused(
      {
        file: await fileOf([await entry("vendor-manager", small("Other", [update("u")]))]),
        clientId: H.A.tenantId,
      },
      "slug_taken",
    );
    const [b] = await H.t.db.select().from(tenant).where(eq(tenant.id, H.B.tenantId));
    await H.t.db
      .update(tenant)
      .set({ settings: { ...(b?.settings ?? {}), compliance: { hipaa: true } } })
      .where(eq(tenant.id, H.B.tenantId));
    try {
      await refused({ file, clientId: H.B.tenantId }, "hipaa");
    } finally {
      await H.t.db
        .update(tenant)
        .set({ settings: b?.settings ?? {} })
        .where(eq(tenant.id, H.B.tenantId));
    }
  });

  const receiver = { agentId: "", versionId: "" };

  it("publishes a group together, a handoff to a step only its partner's draft has", async () => {
    const landed = await landLive([
      await entry("sender", small("Sender", [handoff("pass", "receiver", "take")])),
      await entry("receiver", small("Receiver", [update("take")])),
    ]);
    const r = landed.find((a) => a.slug === "receiver") as (typeof landed)[number];
    for (const a of landed) {
      const [row] = await H.t.db.select().from(agent).where(eq(agent.id, a.agentId));
      expect(row?.liveVersionId).toBe(a.version.id);
    }
    receiver.agentId = r.agentId;
    receiver.versionId = r.version.id;
    const audits = await H.t.db
      .select()
      .from(auditEvent)
      .where(eq(auditEvent.action, "agent.import.publish"));
    expect(audits).toHaveLength(1);
    expect(Object.keys(audits[0]?.target ?? {})).toHaveLength(2);
    // A version the import didn't make is published the usual way, not here.
    const own = await ok("POST", `/api/ops/agents/${r.agentId}/versions`, {
      bundle: small("Receiver", [update("take", { name: "Take it" })]),
    });
    const res = await post("/api/ops/agents/import/publish", {
      versions: [{ agentId: r.agentId, versionId: own.version.id }],
    });
    expect(res.status).toBe(409);
    expect(j(res.json).error.code).toBe("not_an_import_draft");
  });

  it("checks handoffs both ways: downstream and upstream", async () => {
    await refused(
      {
        file: await fileOf([
          await entry("loner", small("Loner", [handoff("pass", "nobody", "x")])),
        ]),
        clientId: H.B.tenantId,
      },
      "handoff_agent_missing",
    );
    // The receiver without its step "take", which the sender here hands off to.
    const up = await refused(
      {
        file: await fileOf([
          await entry("receiver", small("Receiver", [update("other")]), {
            environment: "production",
            agentId: receiver.agentId,
            versionId: receiver.versionId,
          }),
        ]),
        clientId: H.B.tenantId,
      },
      "handoff_step_missing",
    );
    expect(up.find((r: { code: string }) => r.code === "handoff_step_missing").agent).toBe(
      "sender",
    );
  });

  it("merges into the agent it came from, keeping settings changed here; conflicts come back", async () => {
    const origin = {
      environment: "production",
      agentId: receiver.agentId,
      versionId: receiver.versionId,
    };
    // Here, meanwhile: the step's purpose and name (settings) changed and published.
    const live = await ok("GET", `/api/ops/agents/${receiver.agentId}`);
    const here = cloneJson(live.latest.bundle);
    here.workflows[0].workflow.steps[0].purpose = "Set here";
    here.workflows[0].workflow.steps[0].name = "Named here";
    const saved = await ok("POST", `/api/ops/agents/${receiver.agentId}/versions`, {
      bundle: here,
      parentVersionId: live.latest.id,
    });
    await ok("POST", `/api/ops/agents/${receiver.agentId}/versions/${saved.version.id}/publish`);

    // Staging: the step renamed too (a conflict), and a step added.
    const draft = small("Receiver", [
      update("take", { name: "Named on staging" }),
      update("added"),
    ]);
    const file = await fileOf([await entry("receiver", draft, origin)]);
    const before = await rows();
    const res = await importFile({ file, clientId: H.B.tenantId });
    expect(res.status, JSON.stringify(res.json)).toBe(409);
    expect(j(res.json).error.code).toBe("import_conflicts");
    const conflicts = j(res.json).error.details.agents[0].conflicts;
    expect(conflicts.length).toBeGreaterThan(0);
    // The merge view's names for the steps the conflicts point at.
    expect(j(res.json).error.details.agents[0].labels["step:take"]).toBe("Named on staging");
    expect(await rows()).toEqual(before);

    const resolved = await ok("POST", "/api/ops/agents/import", {
      file,
      clientId: H.B.tenantId,
      resolutions: {
        receiver: conflicts.map((c: { path: string }) => ({ path: c.path, choice: "theirs" })),
      },
    });
    const a = resolved.agents[0];
    expect(a).toMatchObject({ landed: "merged", agentId: receiver.agentId });
    expect(a.liveVersionId).toBe(saved.version.id);
    const [v] = await H.t.db.select().from(agentVersion).where(eq(agentVersion.id, a.version.id));
    expect(v?.authorType).toBe("import");
    expect(v?.parentVersionId).toBe(saved.version.id);
    const list = (v?.bundle.workflows[0]?.workflow.steps ?? []) as {
      id: string;
      name: string;
      purpose?: string;
    }[];
    const take = list.find((s) => s.id === "take");
    expect(take?.name).toBe("Named on staging");
    expect(take?.purpose).toBe("Set here");
    expect(list.some((s) => s.id === "added")).toBe(true);
    // The live version keeps running; the agent now names the version it came from.
    const [row] = await H.t.db.select().from(agent).where(eq(agent.id, receiver.agentId));
    expect(row?.liveVersionId).toBe(saved.version.id);
    expect(row?.origin?.environment).toBe("staging");
  });

  it("never loosens an approval: looser than live is set back, a new step starts required", async () => {
    const [row] = await H.t.db.select().from(agent).where(eq(agent.id, receiver.agentId));
    const off = { checks: { approval: { required: "not_required" } } };
    const draft = small("Receiver", [update("take", off), update("fresh", off)], "act");
    const res = await ok("POST", "/api/ops/agents/import", {
      file: await fileOf([
        await entry("receiver", draft, {
          environment: "production",
          agentId: receiver.agentId,
          versionId: row?.liveVersionId as string,
        }),
      ]),
      clientId: H.B.tenantId,
    });
    const a = res.agents[0];
    const [v] = await H.t.db.select().from(agentVersion).where(eq(agentVersion.id, a.version.id));
    const list = (v?.bundle.workflows[0]?.workflow.steps ?? []) as {
      id: string;
      checks?: { approval?: { required?: string } };
    }[];
    // Set back to live's; a new step's approval falls back to the default, required.
    const approval = (id: string) => list.find((s) => s.id === id)?.checks?.approval;
    expect(approval("take")?.required).toBe("required");
    expect(approval("fresh")?.required ?? "required").toBe("required");
    expect(a.approvals.map((r: { at?: string; reason: string }) => [r.at, r.reason])).toEqual([
      ["take", "looser_than_live"],
      ["fresh", "new_step"],
      [undefined, "looser_than_live"],
    ]);
    // The merge view says what the draft changes against live.
    expect(a.widenings).toContain('adds the step "fresh"');
  });

  it("publishes a Loop that came with the import only once its test set passed here", async () => {
    const loop = {
      schemaVersion: 1,
      name: "Find why",
      description: "Looks a record up and says why it is off",
      category: "investigation",
      mode: "agent",
      instructions: "Look the record up. Say why it is off.",
      tools: [],
      reads: ["testkit.record.query"],
      loop: { goal: "Say why the record is off.", maxTurns: 4, atLimit: "hand_back" },
      input: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      output: { type: "object", properties: { why: { type: "string" } }, required: ["why"] },
    };
    const bundle = small("Looker", [
      {
        id: "look",
        kind: "loop",
        name: "Find why",
        goal: "Say why the record is off.",
        reads: ["testkit.record.query"],
        output: [{ name: "why", type: "text", required: true }],
        skill: "custom:find-why@1",
      },
    ]);
    j(bundle).definition.skills = [{ skill: "custom:find-why@1", settings: {} }];
    const out = await ok("POST", "/api/ops/agents/import", {
      file: await fileOf([await entry("looker", bundle)], { "custom:find-why": loop }),
      clientId: H.B.tenantId,
    });
    const a = out.agents[0];
    await H.t.db
      .update(agent)
      .set({ bindings: { testkit: H.B.connectionId } })
      .where(eq(agent.id, a.agentId));
    const res = await post("/api/ops/agents/import/publish", {
      versions: [{ agentId: a.agentId, versionId: a.version.id }],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(422);
    expect(j(res.json).error.code).toBe("tests_failing");
    const [row] = await H.t.db.select().from(agent).where(eq(agent.id, a.agentId));
    expect(row?.liveVersionId).toBeNull();
  });

  it("merges only in the client named: another client's agent, or none named, is refused", async () => {
    const [row] = await H.t.db.select().from(agent).where(eq(agent.id, receiver.agentId));
    const file = await fileOf([
      await entry("receiver", small("Receiver", [update("take")]), {
        environment: "production",
        agentId: receiver.agentId,
        versionId: row?.liveVersionId as string,
      }),
    ]);
    await refused({ file, clientId: H.A.tenantId }, "origin_other_client");
    await refused({ file }, "client_required");
    const [after] = await H.t.db.select().from(agent).where(eq(agent.id, receiver.agentId));
    expect(after?.origin).toEqual(row?.origin);
  });

  it("rolls back the skills it made when a later check refuses", async () => {
    const lost = small("Lost", [handoff("pass", "nobody", "x")]);
    j(lost).definition.skills = [{ skill: "custom:lost-helper@1", settings: {} }];
    // refused() checks that agents, versions, skills and skill versions are all as they were.
    const list = await refused(
      { file: await fileOf([await entry("lost", lost)]), clientId: H.A.tenantId },
      "handoff_agent_missing",
    );
    // The skill itself was fine (so it was made, then rolled back).
    expect(list.map((r: { code: string }) => r.code)).toEqual(["handoff_agent_missing"]);
  });

  it("publishes a merged draft only on the live version it was made on, and only as a group", async () => {
    const [row] = await H.t.db.select().from(agent).where(eq(agent.id, receiver.agentId));
    const out = await ok("POST", "/api/ops/agents/import", {
      file: await fileOf([
        await entry("receiver", small("Receiver", [update("take"), update("later")]), {
          environment: "production",
          agentId: receiver.agentId,
          versionId: row?.liveVersionId as string,
        }),
      ]),
      clientId: H.B.tenantId,
    });
    const draft = out.agents[0].version;
    // The single publish leaves an import's draft to the group publish.
    const single = await post(
      `/api/ops/agents/${receiver.agentId}/versions/${draft.id}/publish`,
      {},
    );
    expect(single.status, JSON.stringify(single.json)).toBe(409);
    expect(j(single.json).error.code).toBe("import_draft");
    // Nor does Turn on publish it.
    const turnOn = await post(`/api/ops/agents/${receiver.agentId}/turn-on`, {
      versionId: draft.id,
    });
    expect(turnOn.status, JSON.stringify(turnOn.json)).toBe(409);
    expect(j(turnOn.json).error.code).toBe("import_draft");
    // Another version goes live here meanwhile: the draft is stale, and is imported again.
    const live = await ok("GET", `/api/ops/agents/${receiver.agentId}`);
    const here = cloneJson(live.latest.bundle);
    here.workflows[0].workflow.steps[0].purpose = "Changed again here";
    const saved = await ok("POST", `/api/ops/agents/${receiver.agentId}/versions`, {
      bundle: here,
      parentVersionId: live.latest.id,
    });
    await ok("POST", `/api/ops/agents/${receiver.agentId}/versions/${saved.version.id}/publish`);
    const res = await post("/api/ops/agents/import/publish", {
      versions: [{ agentId: receiver.agentId, versionId: draft.id }],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(409);
    expect(j(res.json).error.code).toBe("reimport");
    const [after] = await H.t.db.select().from(agent).where(eq(agent.id, receiver.agentId));
    expect(after?.liveVersionId).toBe(saved.version.id);
  });

  it("publishes over a live agent only once a test run of the imported draft passed here", async () => {
    const [landed] = await landLive([await entry("watched", small("Watched", [update("take")]))]);
    const id = landed?.agentId as string;
    /** Imports a draft merged on the agent's live version; returns the draft's id. */
    const importDraft = async (extra: string) => {
      const [row] = await H.t.db.select().from(agent).where(eq(agent.id, id));
      const out = await ok("POST", "/api/ops/agents/import", {
        file: await fileOf([
          await entry("watched", small("Watched", [update("take"), update(extra)]), {
            environment: "production",
            agentId: id,
            versionId: row?.liveVersionId as string,
          }),
        ]),
        clientId: H.B.tenantId,
      });
      return out.agents[0].version.id as string;
    };
    const publishDraft = (versionId: string) =>
      post("/api/ops/agents/import/publish", { versions: [{ agentId: id, versionId }] });
    const testRun = (versionId: string, status: "failed" | "succeeded", trigger = {}) =>
      H.t.db.insert(run).values({
        tenantId: H.B.tenantId,
        agentId: id,
        agentVersionId: versionId,
        workflowSlug: "main",
        mode: "test",
        status,
        trigger,
      });

    // Live: refused until a whole test run of that draft passed.
    await H.t.db.update(agent).set({ stage: "live" }).where(eq(agent.id, id));
    const draft = await importDraft("more");
    await testRun(draft, "failed");
    await testRun(draft, "succeeded", { range: { to: "take" } });
    const res = await publishDraft(draft);
    expect(res.status, JSON.stringify(res.json)).toBe(409);
    expect(j(res.json).error.code).toBe("untested_live_agent");
    expect(j(res.json).error.message).toContain("Watched");
    const [still] = await H.t.db.select().from(agent).where(eq(agent.id, id));
    expect(still?.liveVersionId).toBe(landed?.version.id);
    await testRun(draft, "succeeded");
    expect((await publishDraft(draft)).status).toBe(200);
    const [now] = await H.t.db.select().from(agent).where(eq(agent.id, id));
    expect(now?.liveVersionId).toBe(draft);

    // On the bench, it publishes as before, with no test run.
    await H.t.db.update(agent).set({ stage: "bench" }).where(eq(agent.id, id));
    const benched = await importDraft("again");
    expect((await publishDraft(benched)).status).toBe(200);
  });

  it("merges on the version pulled when it is newer than the last import", async () => {
    // Staging pulled the live version (purpose "Changed again here") and set the purpose back.
    const live = await ok("GET", `/api/ops/agents/${receiver.agentId}`);
    const pulled = cloneJson(live.latest.bundle);
    expect(pulled.workflows[0].workflow.steps[0].purpose).toBe("Changed again here");
    pulled.workflows[0].workflow.steps[0].purpose = "Set back on staging";
    const out = await ok("POST", "/api/ops/agents/import", {
      file: await fileOf([
        await entry("receiver", pulled, {
          environment: "production",
          agentId: receiver.agentId,
          versionId: live.latest.id,
        }),
      ]),
      clientId: H.B.tenantId,
    });
    // On the pulled base only staging changed the purpose, so it comes in with no conflict (on an
    // older import's base, both sides would have changed it).
    const a = out.agents[0];
    expect(a).toMatchObject({ landed: "merged", conflicts: [] });
    const [v] = await H.t.db.select().from(agentVersion).where(eq(agentVersion.id, a.version.id));
    const first = (v?.bundle.workflows[0]?.workflow.steps ?? [])[0] as { purpose?: string };
    expect(first.purpose).toBe("Set back on staging");
  });

  it("never adds a version to a shared skill from a client agent's import", async () => {
    await storedSkill(H, { ...STEP_SKILL, id: "custom:shared-text", name: "Shared text" });
    const uses = small("Uses shared", [update("u")]);
    j(uses).definition.skills = [{ skill: "custom:shared-text@1", settings: {} }];
    // The file's version of it differs from the shared one here.
    const list = await refused(
      { file: await fileOf([await entry("uses-shared", uses)]), clientId: H.A.tenantId },
      "shared_skill_differs",
    );
    expect(list[0].subject).toBe("custom:shared-text@1");
  });

  it("is operator-only, and scoped to the clients the operator serves", async () => {
    const file = await fileOf([await entry("scoped", small("Scoped", [update("u")]))]);
    expect((await importFile({ file, clientId: H.A.tenantId }, admin("a"))).status).toBe(403);
    expect((await importFile({ file, clientId: H.A.tenantId }, OTHER_OPERATOR)).status).toBe(404);
    const pub = await post(
      "/api/ops/agents/import/publish",
      { versions: [{ agentId: receiver.agentId, versionId: receiver.versionId }] },
      admin("a"),
    );
    expect(pub.status).toBe(403);
  });
});
