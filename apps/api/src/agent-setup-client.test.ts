// The client's side of an agent's setup list through the API (docs/agent-setup-plan.md §5, AS5):
// "Get <agent> ready" reads the client's items only, in their words, with nothing of ours
// (invariant 11); Home's and the Inbox's lines count what it needs from the person reading; "Who
// sends it work?" marks the people the client admin picks so the trigger takes them, logged on
// each contact; one client never reads another's.
import {
  type AgentBundle,
  type AgentBundleInput,
  AgentBundle as AgentBundleSchema,
  type ClientAgentSetup,
  setupRoutes,
} from "@countersign/core";
import { contact, contactChange } from "@countersign/db";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  admin,
  createApiHarness,
  doTell,
  forbiddenKeys,
  OPERATOR,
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

function bundle(): AgentBundle {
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

describe.skipIf(!h)("Get an agent ready", () => {
  const H = h as NonNullable<typeof h>;
  const SENDERS = "senders-receipts.trg-mail";

  it("lists the client's items in their words, with nothing of ours", async () => {
    const created = await H.call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/agents`, {
      slug: "receipt-coding",
      bundle: bundle(),
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    const id = (created.json as { agent: { id: string } }).agent.id;
    const path = `/api/getting-started/agents/${id}`;

    const res = await H.call(admin("a"), "GET", path);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const { setup } = setupRoutes.portalAgentSetup.response.parse(res.json) as {
      setup: ClientAgentSetup;
    };
    expect(setup).toMatchObject({ agentId: id, name: "Receipt coding", viewer: { admin: true } });
    const ids = setup.items.map((i) => i.id);
    // Ours never shows: the copy, the area, the links, the checks, the test.
    for (const ours of ["copy", "area", "link", "checks", "test", "current"]) {
      expect(ids).not.toContain(ours);
    }
    expect(ids).toEqual(expect.arrayContaining([SENDERS, "scope"]));
    expect(setup.items.find((i) => i.id === SENDERS)).toMatchObject({
      what: "Who sends it work?",
      group: "trial",
      canAnswer: true,
      answer: { kind: "senders", pickable: true, marks: "employees", matches: 0 },
    });
    expect(setup.items.find((i) => i.id === "scope")).toMatchObject({ adminOnly: true });
    // Nothing of the agent's version: no bundle, prompts, models or cost, and no version's id.
    expect(forbiddenKeys(res.json, /^(model|models|version|versionId)$/i)).toEqual([]);
    expect(JSON.stringify(setup.items.map((i) => [i.what, i.why, i.state]))).not.toMatch(UUID);

    // Home's and the Inbox's line: what it needs from the admin; nothing from a client user yet.
    const lines = await H.call(admin("a"), "GET", "/api/getting-started/agents");
    expect(lines.status, JSON.stringify(lines.json)).toBe(200);
    const mine = (lines.json as { agents: { agentId: string; needs: number }[] }).agents.find(
      (a) => a.agentId === id,
    );
    expect(mine?.needs).toBe(setup.summary.open);
    expect(mine?.needs).toBeGreaterThan(0);
    const theirs = (await H.call(user("a"), "GET", "/api/getting-started/agents")).json as {
      agents: { agentId: string; needs: number }[];
    };
    expect(theirs.agents.find((a) => a.agentId === id)?.needs).toBe(0);

    // A client user reads it; another client and the operator don't reach it.
    const read = await H.call(user("a"), "GET", path);
    expect(read.status).toBe(200);
    expect((read.json as { setup: ClientAgentSetup }).setup.viewer.admin).toBe(false);
    expect((await H.call(admin("b"), "GET", path)).status).toBe(404);
    expect((await H.call(OPERATOR, "GET", path)).status).toBe(403);
  });

  it("marks who sends it work, for the admin alone, logged on each contact", async () => {
    const created = await H.call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/agents`, {
      slug: "receipt-coding-2",
      bundle: bundle(),
    });
    const id = (created.json as { agent: { id: string } }).agent.id;
    const [mark] = await H.t.db
      .insert(contact)
      .values({ tenantId: H.A.tenantId, name: "Mark Lee", email: "mark.lee@a.example.com" })
      .returning();
    const at = `/api/getting-started/agents/${id}/senders/${SENDERS}`;
    const body = { contactIds: [mark?.id], userIds: [H.A.user] };

    // A client user reads; only the admin marks people.
    expect((await H.call(user("a"), "POST", at, body)).status).toBe(403);
    // Another client's people aren't this one's.
    expect((await H.call(admin("b"), "POST", at, body)).status).toBe(404);

    const res = await H.call(admin("a"), "POST", at, body);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const { setup } = res.json as { setup: ClientAgentSetup };
    const item = setup.items.find((i) => i.id === SENDERS);
    expect(item?.state.is).toBe("done");
    expect(item?.answer).toMatchObject({ kind: "senders", matches: 2 });
    expect(item?.answer.kind === "senders" && item.answer.people).toContain("Mark Lee");

    // Mark is marked as an employee, logged; the team member picked joined the directory.
    const [after] = await H.t.db
      .select()
      .from(contact)
      .where(eq(contact.id, mark?.id as string));
    expect(after?.relationship).toBe("employee");
    const log = await H.t.db
      .select()
      .from(contactChange)
      .where(
        and(
          eq(contactChange.tenantId, H.A.tenantId),
          eq(contactChange.contactId, mark?.id as string),
        ),
      );
    expect(log.map((l) => (l.change as { source?: string }).source)).toContain("agent_setup");
    const added = await H.t.db
      .select()
      .from(contact)
      .where(and(eq(contact.tenantId, H.A.tenantId), eq(contact.email, user("a"))));
    expect(added[0]?.relationship).toBe("employee");

    // An item that isn't who sends it work isn't marked here.
    const wrong = await H.call(
      admin("a"),
      "POST",
      `/api/getting-started/agents/${id}/senders/scope`,
      {
        contactIds: [mark?.id],
      },
    );
    expect(wrong.status).toBe(404);
  });
});
