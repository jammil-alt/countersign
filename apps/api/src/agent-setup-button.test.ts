// The Get it live list's one button (docs/agent-setup-plan.md AS4): item 6, "Tested on <client>'s
// data", reads a passing test run of the listed version itself (a draft included, and the
// client's own try alike), says "Changed since its test" once a newer version comes after it, and
// agrees with Turn on and Activate on the same runs. Publish and start the trial is Turn on for
// a client's own agent: publish, link, activate, the trial; the trial still signs every write.
import { templateTestCopy } from "@countersign/agents";
import {
  type AgentBundleInput,
  AgentBundle as AgentBundleSchema,
  type AgentSetupList,
  setupRoutes,
  type TurnOnAnswer,
} from "@countersign/core";
import { agent, run } from "@countersign/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApiHarness, OPERATOR, testBundle } from "./api.test-helper";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

const h = await createApiHarness();
afterAll(() => h?.close());

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
type Json = any;

describe.skipIf(!h)("Get it live's one button", () => {
  const H = h as NonNullable<typeof h>;

  async function ok(method: string, path: string, body?: unknown): Promise<Json> {
    const res = await H.call(OPERATOR, method, path, body);
    expect(res.status, `${method} ${path}: ${JSON.stringify(res.json)}`).toBe(200);
    return res.json;
  }
  async function list(id: string): Promise<AgentSetupList> {
    return setupRoutes.opsAgentSetupList.response.parse(
      await ok("GET", `/api/ops/agents/${id}/setup-list`),
    ) as AgentSetupList;
  }
  const testItem = async (id: string) => (await list(id)).items.find((i) => i.id === "test");

  /** A test run of the version at client A: ours from the list, or the client's own try. */
  async function testRun(agentId: string, versionId: string, status: "running" | "succeeded") {
    const [r] = await H.t.db
      .insert(run)
      .values({
        tenantId: H.A.tenantId,
        agentId,
        agentVersionId: versionId,
        workflowSlug: "fix-record",
        mode: "test",
        status,
      })
      .returning({ id: run.id });
    return r?.id as string;
  }

  it("reads this version's own test, and Turn on and Activate agree with it", async () => {
    const made = await ok("POST", `/api/ops/clients/${H.A.tenantId}/agents`, {
      slug: "button-clerk",
      bundle: testBundle("Button clerk"),
    });
    const id = made.agent.id as string;
    const v1 = made.version.id as string;

    // Never tested: ours, before the trial, tested in place on the list.
    expect(await testItem(id)).toMatchObject({
      side: "ours",
      holds: "trial",
      state: { is: "todo" },
      fix: { kind: "action", action: "test", label: "Test this version" },
      test: { is: "untested", version: 1 },
    });

    // A test run of the draft going: it waits on the run, which opens from its line.
    const going = await testRun(id, v1, "running");
    expect(await testItem(id)).toMatchObject({
      holds: "trial",
      state: { is: "waiting" },
      fix: null,
      test: { is: "going", runId: going },
      lines: [{ label: "Going", fix: { kind: "run", runId: going } }],
    });
    await H.t.db.update(run).set({ status: "succeeded" }).where(eq(run.id, going));
    expect(await testItem(id)).toMatchObject({
      holds: null,
      state: { is: "done" },
      test: { is: "tested", version: 1, runId: going },
    });

    // A newer version: v1's test doesn't carry over. Changed since its test.
    const bundle = testBundle("Button clerk") as AgentBundleInput;
    const v2Bundle = AgentBundleSchema.parse({
      ...bundle,
      definition: { ...bundle.definition, instructions: "Change records only when asked twice." },
    });
    const v2 = await ok("POST", `/api/ops/agents/${id}/versions`, {
      bundle: v2Bundle,
      parentVersionId: v1,
    });
    const v2Id = v2.version.id as string;
    const changed = await testItem(id);
    expect(changed).toMatchObject({
      holds: "trial",
      test: { is: "changed", version: 2 },
      fix: { kind: "action", action: "test" },
    });
    expect(changed?.words.why).toContain("Changed since its test");
    // Turn on reads the same: v2 was never tried, so it holds.
    const held = (await ok("GET", `/api/ops/agents/${id}/turn-on`)) as TurnOnAnswer;
    expect(held.versionId).toBe(v2Id);
    expect(held.items.find((i) => i.kind === "tried")).toMatchObject({ holds: true });

    // The same bundle tried by the client's template test copy doesn't count for the client's
    // own agent: only its own run of this version does, as Activate reads it.
    const t = await ok("POST", "/api/ops/templates", {
      slug: "button-template",
      bundle: v2Bundle,
    });
    const copy = await templateTestCopy(H.t.db as never, {
      tenantId: H.A.tenantId,
      templateVersionId: t.version.id,
    });
    await testRun(copy.agent.id, copy.version.id, "succeeded");
    expect(
      ((await ok("GET", `/api/ops/agents/${id}/turn-on`)) as TurnOnAnswer).items.find(
        (i) => i.kind === "tried",
      ),
    ).toMatchObject({ holds: true });

    // A client's own try of v2 (a test run of the agent's latest version) counts.
    await testRun(id, v2Id, "succeeded");
    expect((await testItem(id))?.test).toMatchObject({ is: "tested", version: 2 });
    const preview = (await ok("GET", `/api/ops/agents/${id}/turn-on`)) as TurnOnAnswer;
    expect(preview.items.filter((i) => i.holds)).toEqual([]);

    // Publish and start the trial: v2 published (its id kept), linked, active, in its trial.
    const on = (await ok("POST", `/api/ops/agents/${id}/turn-on`, {
      versionId: v2Id,
    })) as TurnOnAnswer;
    expect(on).toMatchObject({ agentId: id, versionId: v2Id, started: true, stage: "trial" });
    const [row] = await H.t.db.select().from(agent).where(eq(agent.id, id));
    expect(row).toMatchObject({
      liveVersionId: v2Id,
      stage: "trial",
      runStatus: "active",
      bindings: { testkit: H.A.connectionId },
    });
    // The list reads the live version now: still tested, and its trial started.
    const after = await list(id);
    expect(after.stage).toBe("trial");
    expect(after.version).toMatchObject({ id: v2Id, status: "live" });
    expect(after.items.find((i) => i.id === "test")?.test?.is).toBe("tested");
  });

  it("names a step by its name in what holds Turn on, never by id", async () => {
    // A step whose action no tool registers: the publish check refuses it.
    const b = testBundle("Unnamed clerk") as AgentBundleInput;
    const broken = AgentBundleSchema.parse({
      ...b,
      workflows: b.workflows.map((w) => ({
        ...w,
        workflow: {
          ...(w.workflow as object),
          steps: (w.workflow as { steps: { id: string }[] }).steps.map((s, n) =>
            n === 0
              ? {
                  ...s,
                  id: "6f1e2d3c-4b5a-4c6d-8e7f-0123456789ab",
                  uses: { type: "missing", need: "Read the vendor portal" },
                }
              : s,
          ),
        },
      })),
    });
    const made = await H.call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/agents`, {
      slug: "unnamed-clerk",
      bundle: broken,
    });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    const id = (made.json as Json).agent.id as string;
    const preview = (await ok("GET", `/api/ops/agents/${id}/turn-on`)) as TurnOnAnswer;
    const invalid = preview.items.filter((i) => i.kind === "invalid");
    expect(invalid.length).toBeGreaterThan(0);
    for (const i of invalid) {
      expect(i.title).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    }
    expect(invalid.some((i) => i.title.startsWith("Update the record (step 1)"))).toBe(true);
  });
});
