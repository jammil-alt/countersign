// Sloan on each setup item through the API (docs/agent-setup-plan.md §6, AS6), with the model
// faked: a message sent from an item ("Ask Sloan" on it) says which; Sloan reads that item with
// its read-only setup tool (the client's own list for the person asking, the seat's use in the
// SOP, the client's people) and answers with the item's possible answers as buttons, checked and
// worded by the platform. A click calls the item's own route as the person and the item reads
// "chosen in a chat with Sloan"; Sloan never answers it; for a seat that signs only the client
// admin's click counts. Nothing of ours reaches the portal (invariant 11), and one client never
// reads another's (invariant 1).
import { TESTKIT_UPDATE_TOOL } from "@countersign/connectors";
import type { ClientAgentSetup, SetupOfferView } from "@countersign/core";
import { agent, stepRun, toolCall } from "@countersign/db";
import { FakeModel, type FakeTurn } from "@countersign/llm";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  type ApiHarness,
  admin,
  createApiHarness,
  FakeWorkflowStep,
  forbiddenKeys,
  OPERATOR,
  user,
} from "./api.test-helper";
import { executeRun } from "./runs/execute";
import type { RunParams } from "./runs/instances";
import { cloudflareStepRunner } from "./runs/step-runner";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const h = await createApiHarness();
afterAll(() => h?.close());

const use = (name: string, input: unknown): FakeTurn => ({ toolUse: { name, input } });

const SEAT = "seat-bill-approver";

function bundle(): unknown {
  return {
    schemaVersion: 1,
    definition: {
      schemaVersion: 2,
      identity: { name: "Bill clerk", role: "Bills", mission: "Enter bills." },
      kind: "functional",
      model: { id: "test-model", maxTokens: 1024 },
      instructions: "Be brief.",
      skills: [],
      extraTools: [TESTKIT_UPDATE_TOOL],
      permissions: { mode: "suggest_only" },
    },
    people: [
      {
        role: "bill-approver",
        kind: "signs",
        label: "Approves bills",
        required: true,
        description: "Signs each bill it drafts, on the Desk.",
      },
    ],
    workflows: [
      {
        slug: "main",
        name: "Main",
        workflow: {
          schemaVersion: 5,
          triggers: [{ id: "t", on: { type: "manual", input: {} } }],
          outputs: [{ id: "out-done", name: "Done", kind: "nothing" }],
          steps: [
            {
              id: "update",
              name: "Update the record",
              checks: {
                approval: { required: "required", approvers: [{ who: "seat:bill-approver" }] },
              },
              kind: "do",
              doneBy: "rules",
              uses: { type: "action", action: TESTKIT_UPDATE_TOOL },
              input: { id: "r1", amount: "12.00" },
            },
            { id: "end", kind: "end", name: "Done", outputs: ["out-done"] },
          ],
        },
      },
    ],
  };
}

describe.skipIf(!h)("Sloan on a setup item", () => {
  const H = h as ApiHarness;
  let sloanId = "";
  let clerkId = "";
  let adminThread = "";
  let userThread = "";

  /** A person writes from an item; Sloan's `chat` run answers with the fake model. */
  async function ask(
    who: string,
    threadId: string,
    body: Record<string, unknown>,
    script: (m: string) => FakeTurn[],
  ) {
    const before = H.instances.started.size;
    const posted = await H.call(who, "POST", `/api/threads/${threadId}/messages`, body);
    expect(posted.status, JSON.stringify(posted.json)).toBe(200);
    const messageId = j(posted.json).messages.at(-1).id as string;
    await H.settle();
    const started = [...H.instances.started.values()]
      .slice(before)
      .filter((p) => p.agentId === sloanId);
    expect(started.map((p) => p.workflowSlug)).toEqual(["chat"]);
    const params = started[0] as RunParams;
    const result = await executeRun(
      {
        db: H.db,
        platform: H.platform,
        transport: new FakeModel(script(messageId)),
        instances: H.instances,
      },
      params,
      cloudflareStepRunner(new FakeWorkflowStep()),
    );
    expect(result).toMatchObject({ status: "succeeded" });
    const calls = await H.t.db
      .select({ tool: toolCall.tool, status: toolCall.status, output: toolCall.output })
      .from(toolCall)
      .innerJoin(stepRun, eq(stepRun.id, toolCall.stepRunId))
      .where(eq(stepRun.runId, params.runId))
      .orderBy(toolCall.createdAt, toolCall.id);
    return { messageId, posted: j(posted.json).messages.at(-1), calls };
  }

  const messages = async (who: string, threadId: string) => {
    const res = await H.call(who, "GET", `/api/threads/${threadId}/messages`);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(forbiddenKeys(res.json)).toEqual([]);
    return j(res.json).messages as {
      id: string;
      text: string;
      offer?: SetupOfferView | null;
      about?: { item: string; agent: string } | null;
    }[];
  };

  const seatOf = async (who: string) => {
    const res = await H.call(who, "GET", `/api/getting-started/agents/${clerkId}`);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    return (res.json as { setup: ClientAgentSetup }).setup.items.find((i) => i.id === SEAT);
  };

  beforeAll(async () => {
    const installed = await H.call(
      OPERATOR,
      "POST",
      "/api/ops/platform-templates/supervisor/install",
      { version: 1 },
    );
    expect(installed.status, JSON.stringify(installed.json)).toBe(200);
    const sloan = await H.call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/supervisor`, {});
    expect(sloan.status, JSON.stringify(sloan.json)).toBe(200);
    sloanId = j(sloan.json).supervisor.id;
    await H.t.db
      .update(agent)
      .set({ runStatus: "active", stage: "live" })
      .where(eq(agent.id, sloanId));

    // The agent being set up: its seat that signs is still empty.
    const created = await H.call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/agents`, {
      slug: "bill-clerk",
      bundle: bundle(),
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    clerkId = j(created.json).agent.id;
    await H.call(OPERATOR, "PATCH", `/api/ops/agents/${clerkId}/operation`, {
      bindings: { testkit: H.A.connectionId },
    });
    await H.call(
      OPERATOR,
      "POST",
      `/api/ops/agents/${clerkId}/versions/${j(created.json).version.id}/publish`,
    );

    adminThread = j((await H.call(admin("a"), "POST", "/api/threads", { subject: "account" })).json)
      .thread.id;
    userThread = j((await H.call(user("a"), "POST", "/api/threads", { subject: "account" })).json)
      .thread.id;
  });

  it("keeps what a message is about only for an agent of the client the person sees", async () => {
    const theirs = await H.call(OPERATOR, "POST", `/api/ops/clients/${H.B.tenantId}/agents`, {
      slug: "their-clerk",
      bundle: bundle(),
    });
    const other = j(theirs.json).agent.id as string;
    const refused = await H.call(admin("a"), "POST", `/api/threads/${adminThread}/messages`, {
      text: "What does this mean?",
      about: { agentId: other, itemId: SEAT },
    });
    expect(refused.status).toBe(404);
    const bad = await H.call(admin("a"), "POST", `/api/threads/${adminThread}/messages`, {
      text: "What does this mean?",
      about: { agentId: clerkId, itemId: "Not an id!" },
    });
    expect(bad.status).toBe(400);
  });

  it("reads the item asked about, and offers its answers as buttons the platform words", async () => {
    const outsider = "01a00000-0000-7000-8000-0000000000ff";
    const { messageId, posted, calls } = await ask(
      admin("a"),
      adminThread,
      { text: "What does this mean?", about: { agentId: clerkId, itemId: SEAT } },
      (m) => [
        use("account__setup_item", {}),
        use("account__setup_reply", {
          threadId: adminThread,
          text: "The approver signs each bill it drafts. Who should it be?",
          sources: [m],
          serviceId: clerkId,
          itemId: SEAT,
          options: [
            { kind: "seat", userIds: [H.A.user], backupUserIds: [H.A.admin] },
            { kind: "seat", userIds: [outsider] },
            { kind: "open" },
          ],
        }),
        use("finish", { replyId: "reply", sources: [m] }),
      ],
    );
    expect(posted.about).toMatchObject({ agentId: clerkId, itemId: SEAT, item: "Approves bills" });
    expect(calls.map((c) => [c.tool, c.status])).toEqual([
      ["account.setup_item", "succeeded"],
      ["account.setup_reply", "succeeded"],
    ]);
    const read = j(calls[0]?.output);
    expect(read).toMatchObject({
      agent: { id: clerkId, name: "Bill clerk" },
      item: { id: SEAT, kind: "seat", adminOnly: true, canAnswer: true },
      offers: ["seat", "open"],
      asker: { admin: true, canAnswer: true },
      sources: [clerkId],
    });
    expect(read.people.team.map((p: { id: string }) => p.id).sort()).toEqual(
      [H.A.admin, H.A.user].sort(),
    );
    // The seat's use in the SOP: the step that names it, by its name and number.
    expect(read.seat.steps).toEqual([
      { step: "Update the record (step 1)", does: "approves", note: null },
    ]);
    expect(forbiddenKeys(read, /^(model|models|bundle|instructions|prompt|costUsd)$/i)).toEqual([]);
    expect(j(calls[1]?.output)).toMatchObject({ offered: 2, dropped: [expect.any(String)] });

    // The admin sees the buttons, worded from their own people; nothing is answered yet.
    const list = await messages(admin("a"), adminThread);
    const asked = list.find((x) => x.id === messageId);
    expect(asked?.about).toMatchObject({ item: "Approves bills", agent: "Bill clerk" });
    const answer = list.at(-1);
    expect(answer?.text).toBe("The approver signs each bill it drafts. Who should it be?");
    expect(answer?.offer).toMatchObject({
      agentId: clerkId,
      itemId: SEAT,
      item: "Approves bills",
      settled: false,
      canChoose: true,
      adminOnly: true,
    });
    expect(answer?.offer?.choices.map((c) => [c.kind, c.names, c.backups])).toEqual([
      ["seat", ["Client A user"], ["Client A admin"]],
      ["open", [], null],
    ]);
    expect((await seatOf(admin("a")))?.state.is).toBe("todo");

    // A click calls the seat's own route as the admin, from that answer.
    const choice = answer?.offer?.choices[0];
    if (choice?.call.route !== "seat") throw new Error("no seat choice");
    const fromSloan = { agentId: clerkId, itemId: SEAT, messageId: answer?.id };
    // Only from one of Sloan's answers, for this item.
    const forged = await H.call(
      admin("a"),
      "PUT",
      `/api/getting-started/people/${choice.call.role}`,
      {
        ...choice.call.body,
        fromSloan: { ...fromSloan, messageId },
      },
    );
    expect(forged.status).toBe(422);
    const wrongItem = await H.call(
      admin("a"),
      "PUT",
      `/api/getting-started/people/${choice.call.role}`,
      { ...choice.call.body, fromSloan: { ...fromSloan, itemId: "scope" } },
    );
    expect(wrongItem.status).toBe(422);
    // A client user's click never fills a seat that signs.
    expect(
      (
        await H.call(user("a"), "PUT", `/api/getting-started/people/${choice.call.role}`, {
          ...choice.call.body,
          fromSloan,
        })
      ).status,
    ).toBe(403);
    expect((await seatOf(admin("a")))?.state.is).toBe("todo");

    const clicked = await H.call(
      admin("a"),
      "PUT",
      `/api/getting-started/people/${choice.call.role}`,
      { ...choice.call.body, fromSloan },
    );
    expect(clicked.status, JSON.stringify(clicked.json)).toBe(200);
    expect(await seatOf(admin("a"))).toMatchObject({
      state: { is: "done", by: "client", how: "sloan", who: "Client A admin" },
    });
    // The back office reads the same: done by the client, in a chat with Sloan.
    const ours = await H.call(OPERATOR, "GET", `/api/ops/agents/${clerkId}/setup-list`);
    expect(ours.status, JSON.stringify(ours.json)).toBe(200);
    expect(j(ours.json).items.find((i: { id: string }) => i.id === SEAT)?.state).toMatchObject({
      is: "done",
      how: "sloan",
    });
    // Done: the buttons are gone.
    expect((await messages(admin("a"), adminThread)).at(-1)?.offer).toMatchObject({
      settled: true,
      canChoose: false,
      choices: [],
    });

    // Answered again on the item itself, it reads as answered there.
    const again = await H.call(admin("a"), "PUT", "/api/getting-started/people/bill-approver", {
      userIds: [H.A.admin],
    });
    expect(again.status, JSON.stringify(again.json)).toBe(200);
    expect((await seatOf(admin("a")))?.state.how).toBe("item");
  });

  it("offers a client user nothing on a seat only the admin fills", async () => {
    // Empty the seat again, so it is open.
    await H.t.db.update(agent).set({ people: {} }).where(eq(agent.id, clerkId));
    const { calls } = await ask(
      user("a"),
      userThread,
      { text: "Who should approve?", about: { agentId: clerkId, itemId: SEAT } },
      (m) => [
        use("account__setup_item", {}),
        use("account__setup_reply", {
          threadId: userThread,
          text: "Pick one",
          sources: [m],
          serviceId: clerkId,
          itemId: SEAT,
          options: [{ kind: "seat", userIds: [H.A.user] }],
        }),
        use("threads__post", {
          threadId: userThread,
          text: "Only your admin fills this one. Ask Dana.",
          audience: "client",
          sources: [m],
        }),
        use("finish", { replyId: "reply", sources: [m] }),
      ],
    );
    expect(calls.map((c) => [c.tool, c.status])).toEqual([
      ["account.setup_item", "succeeded"],
      ["account.setup_reply", "failed"],
      ["threads.post", "succeeded"],
    ]);
    expect(j(calls[0]?.output)).toMatchObject({
      item: { id: SEAT, canAnswer: false, adminOnly: true },
      offers: [],
      asker: { admin: false, canAnswer: false },
    });
    expect(j(calls[1]?.output).error).toMatch(/only the client admin/);
    const list = await messages(user("a"), userThread);
    expect(list.at(-1)?.offer ?? null).toBeNull();
  });
});
