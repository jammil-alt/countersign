// The agent's "Get it live" list through the API (docs/agent-setup-plan.md AS1): one read-only
// list per client agent, ours first and the client's after, every problem by its step's name, and
// the operator's alone (no portal role reaches it; one operator never reads another's client).
import {
  type AgentBundle,
  type AgentBundleInput,
  AgentBundle as AgentBundleSchema,
  type AgentSetupList,
  setupRoutes,
} from "@countersign/core";
import { contact } from "@countersign/db";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  admin,
  createApiHarness,
  doTell,
  OPERATOR,
  OTHER_OPERATOR,
  testBundle,
  user,
  v5Workflow,
} from "./api.test-helper";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

const h = await createApiHarness();
afterAll(() => h?.close());

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function listBundle(): AgentBundle {
  const b = testBundle("Receipt coding") as AgentBundleInput;
  return AgentBundleSchema.parse({
    ...b,
    workflows: [
      ...b.workflows,
      {
        slug: "receipts",
        name: "Receipts",
        workflow: v5Workflow([doTell("thanks", "Thank the sender", "Got it")], {
          triggers: [
            {
              id: "trg-mail",
              on: { type: "message", channels: ["email"], from: { relationships: ["employee"] } },
            },
          ],
        }),
      },
    ],
  });
}

describe.skipIf(!h)("the agent's Get it live list", () => {
  const H = h as NonNullable<typeof h>;

  it("lists ours and the client's, by name, for the operator alone", async () => {
    const created = await H.call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/agents`, {
      slug: "receipt-coding",
      bundle: listBundle(),
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    const id = (created.json as { agent: { id: string } }).agent.id;
    const path = `/api/ops/agents/${id}/setup-list`;

    const res = await H.call(OPERATOR, "GET", path);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const list = setupRoutes.opsAgentSetupList.response.parse(res.json) as AgentSetupList;
    const byId = new Map(list.items.map((i) => [i.id, i]));
    expect(list.version).toMatchObject({ number: 1, status: "draft" });
    expect(list.items.slice(0, 2).map((i) => i.id)).toEqual(["copy", "area"]);
    // Built for the client, not copied; no area set or found, so it is ours to set.
    expect(byId.get("copy")?.words.what).toBe(`Built for ${list.clientName}`);
    expect(byId.get("area")).toMatchObject({ side: "ours", holds: "trial", state: { is: "todo" } });
    // The testkit is there but not linked: ours to link. The client's side is done by it.
    expect(byId.get("link")?.lines[0]).toMatchObject({ label: "Testkit", done: false });
    expect(byId.get("connect-testkit")).toMatchObject({ side: "client", state: { is: "done" } });
    // The publish check names the step by its name and number, never by id.
    const checks = byId.get("checks");
    expect(checks?.holds).toBe("publish");
    expect(
      checks?.lines.some((l) => l.label === "Update the record (step 1 in Fix a record)"),
    ).toBe(true);
    // Never tried at the client.
    expect(byId.get("test")).toMatchObject({
      holds: "trial",
      fix: { kind: "action", action: "test" },
    });
    // Its email trigger takes employees, and the client has none yet.
    expect(byId.get("senders-receipts.trg-mail")).toMatchObject({
      side: "client",
      holds: "trial",
      words: { what: "Who sends work in: employees" },
    });
    expect(byId.has("inbound-email")).toBe(true);
    expect(byId.get("scope")?.side).toBe("client");
    // Words and lines carry no ids.
    const shown = JSON.stringify(list.items.map((i) => [i.words, i.lines, i.state]));
    expect(shown).not.toMatch(UUID);
    expect(list.summary.doneWords).toMatch(/^\d+ of \d+ done\.$/);

    // An employee in the directory is someone who can send it work.
    await H.t.db.insert(contact).values({
      tenantId: H.A.tenantId,
      name: "Mark Lee",
      email: "mark@a.example.com",
      relationship: "employee",
    });
    const again = (await H.call(OPERATOR, "GET", path)).json as AgentSetupList;
    expect(again.items.find((i) => i.id === "senders-receipts.trg-mail")).toMatchObject({
      holds: null,
      state: { is: "done" },
    });

    // No portal role reaches it, and another operator's clients don't include this one.
    for (const who of [admin("a"), user("a")]) {
      expect((await H.call(who, "GET", path)).status).toBe(403);
    }
    expect((await H.call(OTHER_OPERATOR, "GET", path)).status).toBe(404);
  });
});
