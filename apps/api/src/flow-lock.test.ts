// The line in production (docs/environments-plan.md §2): with AGENT_FLOW_LOCK=on the API refuses
// changes to an agent's flow and keeps its settings editable; with the flag unset nothing changes.

import { routes } from "@countersign/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type ApiHarness,
  createApiHarness,
  OPERATOR,
  storedSkill,
  testBundle,
} from "./api.test-helper";
import { flowLockedRoute, flowLockOn } from "./flow-lock";
import type { RunDeps } from "./runs/execute";
import { runDepsFromEnv } from "./runs/execute";

const h = await createApiHarness();
afterAll(() => h?.close());

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

type Bundle = ReturnType<typeof testBundle>;
const edit = (fn: (b: Bundle) => void, name = "Records clerk"): Bundle => {
  const b = JSON.parse(JSON.stringify(testBundle(name))) as Bundle;
  fn(b);
  return b;
};
const steps = (b: Bundle) => b.workflows[0]?.workflow.steps as { id: string; name?: string }[];

describe.skipIf(!h)("the flow lock", () => {
  const H = h as ApiHarness;
  let agentId = "";
  let clientAgentId = "";
  let v1 = "";

  const save = (bundle: unknown, id = agentId) =>
    H.call(OPERATOR, "POST", `/api/ops/agents/${id}/versions`, { bundle });
  const versions = async (id = agentId) =>
    j((await H.call(OPERATOR, "GET", `/api/ops/agents/${id}`)).json).versions.length as number;
  const lock = (on: string | undefined) => {
    if (on === undefined) delete H.env.AGENT_FLOW_LOCK;
    else H.env.AGENT_FLOW_LOCK = on;
  };

  beforeAll(async () => {
    const created = await H.call(OPERATOR, "POST", "/api/ops/templates", {
      slug: "lock-clerk",
      bundle: testBundle(),
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    agentId = j(created.json).agent.id;
    v1 = j(created.json).version.id;
    await H.call(OPERATOR, "POST", `/api/ops/agents/${agentId}/versions/${v1}/publish`);
    const forked = await H.call(OPERATOR, "POST", `/api/ops/templates/${agentId}/fork`, {
      clientId: H.A.tenantId,
      serviceName: "Record keeping",
    });
    clientAgentId = j(forked.json).agent.id;
    const published = await H.call(
      OPERATOR,
      "POST",
      `/api/ops/agents/${clientAgentId}/versions/${j(forked.json).version.id}/publish`,
    );
    expect(published.status, JSON.stringify(published.json)).toBe(200);
  });

  it("reads the flag as `on`, else off", () => {
    expect(flowLockOn({ AGENT_FLOW_LOCK: "on" })).toBe(true);
    expect(flowLockOn({ AGENT_FLOW_LOCK: " ON " })).toBe(true);
    for (const v of [undefined, "", "off", "yes", "1", "true"]) {
      expect(flowLockOn({ AGENT_FLOW_LOCK: v })).toBe(false);
    }
    expect(flowLockOn(undefined)).toBe(false);
  });

  describe("unset: nothing changes", () => {
    it("saves a flow change, and the Builder's and builds' routes answer as before", async () => {
      lock(undefined);
      const before = await versions();
      const added = await save(
        edit((b) => {
          steps(b).splice(1, 0, {
            id: "extra",
            name: "Wait",
            kind: "wait",
            for: "1 hour",
          } as never);
        }),
      );
      expect(added.status, JSON.stringify(added.json)).toBe(200);
      expect(await versions()).toBe(before + 1);
      expect((await H.call(OPERATOR, "GET", "/api/ops/builds")).status).toBe(200);
      expect((await H.call(OPERATOR, "GET", "/api/ops/builder/sessions")).status).toBe(200);
      const session = await H.call(OPERATOR, "GET", "/api/session");
      expect(j(session.json).flowLock).toBeUndefined();
    });
  });

  describe("on", () => {
    it("lets settings through and refuses the flow, saving nothing", async () => {
      lock("on");
      try {
        const latest = j((await H.call(OPERATOR, "GET", `/api/ops/agents/${agentId}`)).json).latest;
        const parent = latest.id as string;
        const base = latest.bundle as Bundle;
        const change = (fn: (b: Bundle) => void) => {
          const b = JSON.parse(JSON.stringify(base)) as Bundle;
          fn(b);
          return b;
        };
        let parentNow = parent;
        const send = (bundle: Bundle) =>
          H.call(OPERATOR, "POST", `/api/ops/agents/${agentId}/versions`, {
            bundle,
            parentVersionId: parentNow,
          });

        const count = await versions();
        // Settings: a step's name, the agent's mode, a workflow on or off.
        const settings = await send(
          change((b) => {
            const s = steps(b)[0];
            if (s) s.name = "Update it";
            b.definition.permissions.mode = "act";
            const w = b.workflows[0];
            if (w) w.enabled = false;
          }),
        );
        expect(settings.status, JSON.stringify(settings.json)).toBe(200);
        expect(await versions()).toBe(count + 1);
        parentNow = j(settings.json).version.id;
        // The flow, each refused with the same code, and no version is left behind.
        const flow: [string, (b: Bundle) => void][] = [
          [
            "add",
            (b) => {
              steps(b).push({ id: "n9", name: "Wait", kind: "wait", for: "1 hour" } as never);
            },
          ],
          [
            "remove",
            (b) => {
              steps(b).splice(1, 1);
            },
          ],
          [
            "move",
            (b) => {
              steps(b).push(steps(b).shift() as never);
            },
          ],
          [
            "workflow",
            (b) => {
              const w = b.workflows[0];
              if (w) b.workflows.push({ ...JSON.parse(JSON.stringify(w)), slug: "second" });
            },
          ],
          [
            "trigger",
            (b) => {
              b.workflows[0]?.workflow.triggers.push({
                id: "t9",
                on: { type: "command", command: "go" },
              } as never);
            },
          ],
        ];
        for (const [name, fn] of flow) {
          const out = await send(change(fn));
          expect(out.status, `${name}: ${JSON.stringify(out.json)}`).toBe(403);
          expect(j(out.json).error.code, name).toBe("flow_locked");
        }
        expect(await versions()).toBe(count + 1);
      } finally {
        lock(undefined);
      }
    });

    it("refuses a flow change on a client agent too, and a save with no parent named", async () => {
      lock("on");
      try {
        const out = await save(
          edit((b) => {
            steps(b).pop();
          }),
          clientAgentId,
        );
        expect(out.status).toBe(403);
        expect(j(out.json).error.code).toBe("flow_locked");
      } finally {
        lock(undefined);
      }
    });

    it("refuses a new template and an agent from a bundle of its own, but not a copy", async () => {
      lock("on");
      try {
        const template = await H.call(OPERATOR, "POST", "/api/ops/templates", {
          slug: "another",
          bundle: testBundle(),
        });
        expect(template.status).toBe(403);
        const fresh = await H.call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/agents`, {
          slug: "own",
          bundle: testBundle(),
        });
        expect(fresh.status, JSON.stringify(fresh.json)).toBe(403);
        expect(j(fresh.json).error.code).toBe("flow_locked");
        const copy = await H.call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/agents`, {
          slug: "copy-of-it",
          copyFrom: clientAgentId,
        });
        expect(copy.status, JSON.stringify(copy.json)).toBe(200);
      } finally {
        lock(undefined);
      }
    });

    it("turns the Builder, builds and Loop tests away, and the session says so", async () => {
      lock("on");
      try {
        for (const [method, path] of [
          ["GET", "/api/ops/builds"],
          ["GET", "/api/ops/builder/sessions"],
          ["GET", "/api/ops/builds/00000000-0000-4000-8000-000000000001"],
        ] as const) {
          const out = await H.call(OPERATOR, method, path);
          expect(out.status, `${method} ${path}`).toBe(403);
          expect(j(out.json).error.code).toBe("flow_locked");
        }
        const session = await H.call(OPERATOR, "GET", "/api/session");
        expect(j(session.json).flowLock).toBe(true);
        // What isn't the flow still answers.
        expect((await H.call(OPERATOR, "GET", "/api/ops/skills")).status).toBe(200);
        expect((await H.call(OPERATOR, "GET", `/api/ops/agents/${agentId}`)).status).toBe(200);
      } finally {
        lock(undefined);
      }
    });

    it("keeps a client's own skill editable and turns the shared skill editor away", async () => {
      lock("on");
      try {
        const shared = await H.call(OPERATOR, "POST", "/api/ops/skills", {
          definition: { id: "custom:shared-one" },
        });
        expect(shared.status, JSON.stringify(shared.json)).toBe(403);
        expect(j(shared.json).error.code).toBe("flow_locked");
        const library = j((await H.call(OPERATOR, "GET", "/api/ops/skills")).json);
        const builtin = library.skills.find((x: { source: string }) => x.source === "builtin");
        const clone = await H.call(OPERATOR, "POST", `/api/ops/skills/${builtin.id}/clone`, {});
        expect(clone.status, JSON.stringify(clone.json)).toBe(403);
      } finally {
        lock(undefined);
      }
    });
  });

  it("lists the routes that are off whole, so a new Builder route can't be missed", () => {
    const off = Object.values(routes)
      .filter(flowLockedRoute)
      .map((r) => `${r.method} ${r.path}`);
    expect(off.length).toBeGreaterThan(30);
    for (const r of Object.values(routes)) {
      if (r.path.startsWith("/api/ops/builds") || r.path.startsWith("/api/ops/builder/")) {
        expect(flowLockedRoute(r), r.path).toBe(true);
      }
    }
    expect(off).toEqual(
      expect.arrayContaining([
        "POST /api/ops/templates",
        "POST /api/ops/agents/draft",
        "POST /api/ops/agents/:id/revise",
        "POST /api/ops/skills/:id/try-loop",
        "POST /api/ops/builder/sessions",
        "POST /api/ops/builds",
      ]),
    );
    // Settings routes are not among them.
    expect(off).not.toContain("POST /api/ops/agents/:id/versions");
    expect(off).not.toContain("PATCH /api/ops/agents/:id/operation");
  });

  describe("rollback, merges and skills", () => {
    const publish = (id: string, vid: string) =>
      H.call(OPERATOR, "POST", `/api/ops/agents/${id}/versions/${vid}/publish`);
    const withStep = (b: Bundle, id: string): Bundle => {
      const c = JSON.parse(JSON.stringify(b)) as Bundle;
      steps(c).splice(0, 0, { id, name: "Wait", kind: "wait", for: "1 hour" } as never);
      return c;
    };

    it("rolls back to a published version, but holds a draft target to the line", async () => {
      const made = await H.call(OPERATOR, "POST", "/api/ops/templates", {
        slug: "rb-clerk",
        bundle: testBundle("Rollback clerk"),
      });
      const id = j(made.json).agent.id as string;
      const v1 = j(made.json).version.id as string;
      expect((await publish(id, v1)).status).toBe(200);
      const v2 = await save(withStep(testBundle("Rollback clerk"), "w2"), id);
      expect(v2.status, JSON.stringify(v2.json)).toBe(200);
      expect((await publish(id, j(v2.json).version.id)).status).toBe(200);
      const v3 = await H.call(OPERATOR, "POST", `/api/ops/agents/${id}/versions`, {
        bundle: withStep(withStep(testBundle("Rollback clerk"), "w2"), "w3"),
        parentVersionId: j(v2.json).version.id,
      });
      expect(v3.status, JSON.stringify(v3.json)).toBe(200);
      lock("on");
      try {
        const draft = await H.call(OPERATOR, "POST", `/api/ops/agents/${id}/rollback`, {
          versionId: j(v3.json).version.id,
        });
        expect(draft.status, JSON.stringify(draft.json)).toBe(403);
        const back = await H.call(OPERATOR, "POST", `/api/ops/agents/${id}/rollback`, {
          versionId: v1,
        });
        expect(back.status, JSON.stringify(back.json)).toBe(200);
      } finally {
        lock(undefined);
      }
    });

    it("applies a template's update merge, and refuses a promotion that changes the flow", async () => {
      const made = await H.call(OPERATOR, "POST", "/api/ops/templates", {
        slug: "mg-clerk",
        bundle: testBundle("Merge clerk"),
      });
      const tid = j(made.json).agent.id as string;
      await publish(tid, j(made.json).version.id);
      const forked = await H.call(OPERATOR, "POST", `/api/ops/templates/${tid}/fork`, {
        clientId: H.A.tenantId,
        serviceName: "Merging",
      });
      const cid = j(forked.json).agent.id as string;
      expect((await publish(cid, j(forked.json).version.id)).status).toBe(200);
      // The template gains a step; the client's agent takes it by the update merge.
      const t2 = await save(withStep(testBundle("Merge clerk"), "m2"), tid);
      expect((await publish(tid, j(t2.json).version.id)).status).toBe(200);
      lock("on");
      try {
        const update = await H.call(OPERATOR, "POST", `/api/ops/agents/${cid}/update`, {
          resolutions: [],
        });
        expect(update.status, JSON.stringify(update.json)).toBe(200);
      } finally {
        lock(undefined);
      }
      // The client's agent adds a step of its own, published; promoting it would change the template's flow.
      const c2 = await save(withStep(testBundle("Merge clerk"), "m3"), cid);
      expect(c2.status, JSON.stringify(c2.json)).toBe(200);
      expect((await publish(cid, j(c2.json).version.id)).status).toBe(200);
      lock("on");
      try {
        const promote = await H.call(OPERATOR, "POST", `/api/ops/agents/${cid}/promote`, {
          resolutions: [],
        });
        expect(promote.status, JSON.stringify(promote.json)).toBe(403);
        expect(j(promote.json).error.code).toBe("flow_locked");
      } finally {
        lock(undefined);
      }
    });

    it("turns away a shared skill's save, publish and rollback, and a Loop, but not a client's skill", async () => {
      const def = (id: string, more: Record<string, unknown> = {}) => ({
        schemaVersion: 1,
        id,
        name: "A skill",
        description: "Checks a record",
        category: "purchasing",
        mode: "task",
        model: { id: "claude-haiku-5-5" },
        instructions: "Check the record.",
        tools: [],
        input: { type: "object", properties: {} },
        output: { type: "object", properties: { ok: { type: "boolean" } } },
        ...more,
      });
      const shared = await storedSkill(H, def("custom:fl-shared"));
      const own = await storedSkill(H, def("custom:fl-own"), H.A.tenantId);
      const loop = await storedSkill(H, def("custom:fl-loop"), H.A.tenantId);
      lock("on");
      try {
        for (const [path, body] of [
          [`/api/ops/skills/${shared.skillId}/versions`, { definition: def("custom:fl-shared") }],
          [`/api/ops/skills/${shared.skillId}/versions/${shared.versionId}/publish`, undefined],
          [`/api/ops/skills/${shared.skillId}/rollback`, { versionId: shared.versionId }],
        ] as const) {
          const out = await H.call(OPERATOR, "POST", path, body);
          expect(out.status, path).toBe(403);
          expect(j(out.json).error.code).toBe("flow_locked");
        }
        const mine = await H.call(OPERATOR, "POST", `/api/ops/skills/${own.skillId}/versions`, {
          definition: def("custom:fl-own", { instructions: "Check it twice." }),
        });
        expect(mine.status, JSON.stringify(mine.json)).toBe(200);
        const asLoop = await H.call(OPERATOR, "POST", `/api/ops/skills/${loop.skillId}/versions`, {
          definition: { ...def("custom:fl-loop"), loop: {} },
        });
        expect(asLoop.status, JSON.stringify(asLoop.json)).toBe(403);
      } finally {
        lock(undefined);
      }
    });

    it("turns away Save as skill", async () => {
      lock("on");
      try {
        const out = await H.call(
          OPERATOR,
          "POST",
          `/api/ops/agents/${clientAgentId}/save-as-skill`,
          {
            workflow: {},
            stepId: "n1",
            name: "A skill",
            description: "From a step.",
            scope: "client",
          },
        );
        expect(out.status, JSON.stringify(out.json)).toBe(403);
        expect(j(out.json).error.code).toBe("flow_locked");
      } finally {
        lock(undefined);
      }
    });

    it("keeps an area owner from drafting a flow fix while the lock is on", () => {
      const deps = (env: object) =>
        runDepsFromEnv(env as never, { db: H.db, platform: H.platform });
      const on: RunDeps = deps({ ...H.env, AGENT_FLOW_LOCK: "on" });
      expect(on.flowLock).toBe(true);
      expect(deps({ ...H.env }).flowLock).toBeUndefined();
    });
  });
});
