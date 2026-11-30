// docs/plan.md §1.253: the agent's Autonomy tab and What if, from its first draft to live. Both
// read the version on the page through the SOP's reader; What if is one model call over the
// outline, its answer checked against the steps the outline has.

import { agent } from "@countersign/db";
import { FakeModel } from "@countersign/llm";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ApiHarness, admin, createApiHarness, OPERATOR, testBundle } from "./api.test-helper";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const model = new FakeModel();
const h = await createApiHarness({ llm: model });
afterAll(() => h?.close());

describe.skipIf(!h)("Autonomy and What if (§1.253)", () => {
  const H = h as ApiHarness;
  const ids = { template: "", trial: "" };

  beforeAll(async () => {
    const tpl = await H.call(OPERATOR, "POST", "/api/ops/templates", {
      slug: "autonomy-tpl",
      bundle: testBundle("Records clerk"),
    });
    expect(tpl.status, JSON.stringify(tpl.json)).toBe(200);
    ids.template = j(tpl.json).agent.id;
    await H.call(
      OPERATOR,
      "POST",
      `/api/ops/agents/${ids.template}/versions/${j(tpl.json).version.id}/publish`,
    );
    const fork = await H.call(OPERATOR, "POST", `/api/ops/templates/${ids.template}/fork`, {
      clientId: H.A.tenantId,
      serviceName: "Records clerk",
    });
    expect(fork.status, JSON.stringify(fork.json)).toBe(200);
    ids.trial = j(fork.json).agent.id;
    await H.t.db.update(agent).set({ stage: "trial" }).where(eq(agent.id, ids.trial));
  });

  it("lists what waits for a person and what it does on its own, now and once live", async () => {
    const res = await H.call(OPERATOR, "GET", `/api/ops/agents/${ids.trial}/autonomy`);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const view = j(res.json);
    expect(view.stage.id).toBe("trial");
    expect(view.version.number).toBeGreaterThanOrEqual(1);
    const now = Object.fromEntries(
      view.now.items.map((i: { name: string; group: string }) => [i.name, i.group]),
    );
    expect(now.Confirm).toBe("waits");
    expect(now["Operator note"]).toBe("own");
    expect(view.live).not.toBeNull();
    expect(view.never).toContain("Deletes anything in your tools");
    expect(JSON.stringify(view)).not.toContain("Change records only when asked.");

    // A version by its number; one it doesn't have is not found.
    const by = await H.call(
      OPERATOR,
      "GET",
      `/api/ops/agents/${ids.trial}/autonomy?version=${view.version.number}`,
    );
    expect(by.status).toBe(200);
    expect(
      (await H.call(OPERATOR, "GET", `/api/ops/agents/${ids.trial}/autonomy?version=999`)).status,
    ).toBe(404);
  });

  it("is the back office's: a template is refused, a client never reaches it", async () => {
    const tpl = await H.call(OPERATOR, "GET", `/api/ops/agents/${ids.template}/autonomy`);
    expect(tpl.status).toBe(422);
    expect(j(tpl.json).error ?? j(tpl.json).code).toBeTruthy();
    expect((await H.call(admin("a"), "GET", `/api/ops/agents/${ids.trial}/autonomy`)).status).toBe(
      403,
    );
  });

  it("walks a scenario through the outline, without a run", async () => {
    model.push({
      toolUse: {
        name: "walk_through",
        input: {
          narration: "It updates the record, then waits for your admin to confirm.",
          steps: [
            { number: "1", what: "Updates the record", status: "waits", why: "In trial" },
            { number: "2", what: "Waits for your admin", status: "waits", why: "Your admin" },
            { number: "3", what: "Leaves a note", status: "own", why: null },
          ],
          assumed: ["The record exists"],
          gap: null,
        },
      },
    });
    const res = await H.call(OPERATOR, "POST", `/api/ops/agents/${ids.trial}/what-if`, {
      turns: [{ role: "you", text: "A record with the wrong amount comes in" }],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const body = j(res.json);
    expect(body.ok).toBe(true);
    expect(body.stage).toBe("now");
    expect(body.answer.steps.map((s: { name: string }) => s.name)).toEqual([
      "Update the record",
      "Confirm",
      "Operator note",
    ]);
    const request = model.requests.at(-1);
    const system = JSON.stringify(request?.system);
    expect(system).toContain("Step 2: Confirm.");
    expect(system).not.toContain("Change records only when asked.");
    expect(JSON.stringify(request?.messages)).toContain(
      "<scenario>A record with the wrong amount comes in</scenario>",
    );
  });

  it("refuses an answer that names a step the outline doesn't have", async () => {
    model.push({
      toolUse: {
        name: "walk_through",
        input: {
          narration: "It skips to step 9.",
          steps: [{ number: "9", what: "Something", status: "own", why: null }],
          assumed: [],
          gap: null,
        },
      },
    });
    const res = await H.call(OPERATOR, "POST", `/api/ops/agents/${ids.trial}/what-if`, {
      stage: "live",
      turns: [
        { role: "you", text: "A record comes in" },
        { role: "answer", text: "It updates the record." },
        { role: "you", text: "And if nobody confirms?" },
      ],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(j(res.json).ok).toBe(false);
    expect(JSON.stringify(model.requests.at(-1)?.system)).toContain("Read it as live");
  });

  it("refuses a conversation that doesn't end on a question", async () => {
    const res = await H.call(OPERATOR, "POST", `/api/ops/agents/${ids.trial}/what-if`, {
      turns: [
        { role: "you", text: "A" },
        { role: "answer", text: "B" },
      ],
    });
    expect(res.status).toBe(400);
  });
});
