// Sending up (docs/environments-plan.md §6), as staging: the import run with this Worker's
// environment as "staging" (environmentOf mocked; the dev sign-in the harness uses doesn't read
// it). Where `origin` names an agent of staging itself, the import never touches that agent:
// - a staging agent's own file (its origin naming the agent itself) imported twice into another
//   client lands as a new agent, then merges into that copy; the agent it came from keeps its
//   versions and origin
// - the copy's own file sent again with no client named is refused, changing nothing
// - a file from production whose origin names a staging agent is looked up the reverse way only:
//   in the client named, that agent's slug is taken, and the agent is left as it was

import { TESTKIT_UPDATE_TOOL } from "@countersign/connectors";
import {
  AgentBundle,
  type AgentBundleInput,
  bundleHash,
  cloneJson,
  uuidv7,
} from "@countersign/core";
import { agent, agentVersion, skill, skillVersion } from "@countersign/db";
import { count, eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  type ApiHarness,
  createApiHarness,
  doAction,
  OPERATOR,
  v5Workflow,
} from "./api.test-helper";
import { environmentOf } from "./environment";

vi.mock("./environment", () => ({ environmentOf: () => "staging" }));

const h = await createApiHarness();
afterAll(() => h?.close());

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const update = (id: string) =>
  doAction(id, `Update ${id}`, TESTKIT_UPDATE_TOOL, { id: "r1", amount: "1.00" });

function small(name: string, list: unknown[]) {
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
        permissions: { mode: "suggest_only" },
        budgets: { maxSteps: 4, maxCostUsd: "0.10" },
        memory: { enabled: false },
      },
      workflows: [{ slug: "main", name: "Main", workflow: v5Workflow(list) }],
    } as AgentBundleInput),
  );
}

type Origin = { environment: string; agentId: string; versionId: string } | null;

/** A send-up file of one client agent. */
async function fileOf(
  source: "staging" | "production",
  a: { agentId: string; versionId: string; slug: string; bundle: unknown; origin: Origin },
) {
  return cloneJson({
    format: 1,
    source: { environment: source },
    exportedBy: "01a1a466-2cd7-7ef7-9488-b0762d65f160",
    agents: [
      {
        ...a,
        name: AgentBundle.parse(a.bundle).definition.identity.name,
        kind: "client",
        templateId: null,
        bundleHash: await bundleHash(a.bundle),
      },
    ],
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
  });
}

describe.skipIf(!h)("agent import, as staging", () => {
  const H = h as ApiHarness;

  async function ok(method: string, path: string, body?: unknown) {
    const res = await H.call(OPERATOR, method, path, body);
    expect(res.status, `${method} ${path}: ${JSON.stringify(res.json)}`).toBe(200);
    return j(res.json);
  }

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

  /** The source agent as it stands: its versions and origin. */
  async function snapshot(agentId: string) {
    const [row] = await H.t.db.select().from(agent).where(eq(agent.id, agentId));
    const versions = await H.t.db
      .select({ id: agentVersion.id, status: agentVersion.status })
      .from(agentVersion)
      .where(eq(agentVersion.agentId, agentId));
    return { origin: row?.origin ?? null, live: row?.liveVersionId ?? null, versions };
  }

  async function refused(body: Record<string, unknown>, code: string) {
    const before = await rows();
    const res = await H.call(OPERATOR, "POST", "/api/ops/agents/import", body);
    expect(res.status, JSON.stringify(res.json)).toBe(422);
    const list = j(res.json).error.details.refusals;
    expect(list.map((r: { code: string }) => r.code)).toContain(code);
    expect(await rows()).toEqual(before);
  }

  it("never merges into, or refreshes, the staging agent a file names as its origin", async () => {
    expect(environmentOf({ ENVIRONMENT: "development" })).toBe("staging");
    // Agent A, built on staging in client A.
    const made = await ok("POST", `/api/ops/clients/${H.A.tenantId}/agents`, {
      slug: "source",
      bundle: small("Source", [update("u")]),
    });
    const A = { id: made.agent.id as string, v1: made.version.id as string };
    const before = await snapshot(A.id);

    // A's own file, its origin naming A itself, imported into client B: a new agent there.
    const self = { environment: "staging", agentId: A.id, versionId: A.v1 };
    const first = await ok("POST", "/api/ops/agents/import", {
      file: await fileOf("staging", {
        agentId: A.id,
        versionId: A.v1,
        slug: "source",
        bundle: small("Source", [update("u")]),
        origin: self,
      }),
      clientId: H.B.tenantId,
    });
    const copy = first.agents[0];
    expect(copy).toMatchObject({ landed: "new" });
    expect(copy.agentId).not.toBe(A.id);

    // Sent again, changed: it merges into that copy in client B, never into A.
    const second = await ok("POST", "/api/ops/agents/import", {
      file: await fileOf("staging", {
        agentId: A.id,
        versionId: uuidv7(),
        slug: "source",
        bundle: small("Source", [update("u"), update("more")]),
        origin: self,
      }),
      clientId: H.B.tenantId,
    });
    expect(second.agents[0]).toMatchObject({ landed: "merged", agentId: copy.agentId });
    expect(await snapshot(A.id)).toEqual(before);

    // The copy's own file, sent again with no client named: refused, nothing written.
    await refused(
      {
        file: await fileOf("staging", {
          agentId: copy.agentId,
          versionId: copy.version.id,
          slug: "source",
          bundle: small("Source", [update("u")]),
          origin: { environment: "staging", agentId: A.id, versionId: A.v1 },
        }),
      },
      "client_required",
    );

    // A file from production whose origin names A: looked up the reverse way only. In A's own
    // client the slug is A's, so it is refused, and A is left as it was.
    await refused(
      {
        file: await fileOf("production", {
          agentId: uuidv7(),
          versionId: uuidv7(),
          slug: "source",
          bundle: small("Source", [update("u"), update("from-production")]),
          origin: self,
        }),
        clientId: H.A.tenantId,
      },
      "slug_taken",
    );
    expect(await snapshot(A.id)).toEqual(before);
  });
});
