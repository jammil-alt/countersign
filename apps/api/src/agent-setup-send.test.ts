// Sending setup items to a colleague through the API (docs/agent-setup-plan.md §7, AS7): the admin
// sends one item or several to one person in one branded email from the lead; the item waits on
// them on both sides and is theirs to answer; once done it is "Done by" them. Someone not listed is
// added as an employee and invited (the admin only; anyone else is told to ask the admin). A seat
// that signs, the scope and an item only an admin answers don't go to a client user; HIPAA mode
// refuses the email; one client never reaches another's.
import {
  type AgentBundle,
  type AgentBundleInput,
  AgentBundle as AgentBundleSchema,
  type ClientAgentSetup,
  type SetupSendPeople,
  type SetupSendResult,
  setupRoutes,
} from "@countersign/core";
import { appUser, contact, membership, notification, tenant } from "@countersign/db";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  admin,
  createApiHarness,
  doTell,
  OPERATOR,
  testBundle,
  user,
  v5Workflow,
} from "./api.test-helper";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

const ORIGIN = "https://app.mezonas.test";
/** What went to Resend: one JSON body per email. */
const resend: Record<string, unknown>[] = [];

const h = await createApiHarness({
  env: {
    APP_ORIGIN: ORIGIN,
    RESEND_API_KEY: "re_test",
    RESEND_FALLBACK_DOMAIN: "mezonas.test",
  },
  fetch: async (url, init) => {
    if (!String(url).includes("resend")) throw new Error(`no network in tests: ${String(url)}`);
    resend.push(JSON.parse(String(init?.body)));
    const body = JSON.stringify({ id: `re_${resend.length}` });
    return {
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      text: async () => body,
      json: async () => JSON.parse(body),
    } as never;
  },
});
afterAll(() => h?.close());

const SENDERS = "senders-receipts.trg-mail";

/** Each agent takes work from people with a tag of its own, so no earlier test's people match. */
function bundle(tag: string): AgentBundle {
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
              on: { type: "message", channels: ["email"], from: { tags: [tag] } },
            },
          ],
        }),
      },
    ],
  });
}

describe.skipIf(!h)("Send items to a colleague", () => {
  const H = h as NonNullable<typeof h>;
  let slug = 0;

  async function agentIn(tenantId: string): Promise<string> {
    slug += 1;
    const created = await H.call(OPERATOR, "POST", `/api/ops/clients/${tenantId}/agents`, {
      slug: `receipt-coding-send-${slug}`,
      bundle: bundle(`sends-receipts-${slug}`),
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    return (created.json as { agent: { id: string } }).agent.id;
  }
  const read = async (who: string, id: string) => {
    const res = await H.call(who, "GET", `/api/getting-started/agents/${id}`);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    return (res.json as { setup: ClientAgentSetup }).setup;
  };
  const send = (who: string, id: string, body: unknown) =>
    H.call(who, "POST", `/api/getting-started/agents/${id}/send`, body);

  it("lists the team first, then employees, each saying whether they can sign in", async () => {
    const id = await agentIn(H.A.tenantId);
    await H.t.db.insert(contact).values({
      tenantId: H.A.tenantId,
      name: "Tom Baker",
      email: "tom@a.example.com",
      relationship: "employee",
    });
    const res = await H.call(admin("a"), "GET", `/api/getting-started/agents/${id}/send/people`);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const view = setupRoutes.portalAgentSetupSendPeople.response.parse(res.json) as SetupSendPeople;
    expect(view.canInvite).toBe(true);
    expect(view.admin).toBe("Client A admin");
    expect(view.people.map((p) => [p.name, p.role, p.login, p.me])).toEqual([
      ["Client A admin", "admin", "invited", true],
      ["Client A user", "team", "invited", false],
      ["Tom Baker", "employee", "no", false],
    ]);
    // Nobody who serves the client is listed.
    expect(JSON.stringify(view)).not.toContain("Operator");
    const asUser = await H.call(user("a"), "GET", `/api/getting-started/agents/${id}/send/people`);
    expect((asUser.json as SetupSendPeople).canInvite).toBe(false);
    expect(
      (await H.call(admin("b"), "GET", `/api/getting-started/agents/${id}/send/people`)).status,
    ).toBe(404);
  });

  it("sends an item to a teammate, who answers it, and the sender sees it done by them", async () => {
    const id = await agentIn(H.A.tenantId);
    resend.length = 0;
    const res = await send(admin("a"), id, {
      itemIds: [SENDERS],
      to: { userId: H.A.user },
      note: "You know who's on the road. Thanks.",
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const out = setupRoutes.portalAgentSetupSend.response.parse(res.json) as {
      setup: ClientAgentSetup;
      sent: SetupSendResult;
    };
    expect(out.sent).toEqual({ to: "Client A user", invited: false, emailed: true, count: 1 });
    expect(out.setup.items.find((i) => i.id === SENDERS)).toMatchObject({
      state: { is: "waiting", waitingOn: "Client A user" },
      sent: { to: "Client A user", toMe: false, by: "Client A admin", again: false },
    });
    await H.settle();

    // Our branded email, from the lead's hello address, to them, listing the item, with the note
    // and the link to their own items.
    const [row] = await H.t.db
      .select()
      .from(notification)
      .where(
        and(
          eq(notification.tenantId, H.A.tenantId),
          eq(notification.kind, "intake_reminder"),
          sql`${notification.dedupeKey} like ${`intake_reminder:send:${id}:%`}`,
        ),
      );
    expect(row?.status).toBe("sent");
    expect(row?.link).toBe(`${ORIGIN}/getting-started/agents/${id}/mine`);
    const mail = resend.find((m) => JSON.stringify(m.to).includes(user("a")));
    expect(mail?.subject).toBe("Client asked you to help set up Receipt coding");
    expect(String(mail?.text)).toContain("Say who on the team sends it work.");
    expect(String(mail?.text)).toContain("You know who's on the road. Thanks.");
    expect(String(mail?.text)).toContain(`/getting-started/agents/${id}/mine`);

    // To them it is theirs to do, and Home counts it.
    const theirs = await read(user("a"), id);
    expect(theirs.items.find((i) => i.id === SENDERS)).toMatchObject({
      canAnswer: true,
      state: { is: "todo" },
      sent: { toMe: true, by: "Client A admin" },
    });
    const lines = (await H.call(user("a"), "GET", "/api/getting-started/agents")).json as {
      agents: { agentId: string; needs: number }[];
    };
    expect(lines.agents.find((a) => a.agentId === id)?.needs).toBe(1);
    // Nothing else is theirs to answer.
    expect(
      (await H.call(user("a"), "POST", `/api/setup/${id}/items/nothing-here`, {})).status,
    ).toBe(403);

    const [tom] = await H.t.db
      .insert(contact)
      .values({ tenantId: H.A.tenantId, name: "Jess Kim", email: "jess@a.example.com" })
      .returning();
    const marked = await H.call(
      user("a"),
      "POST",
      `/api/getting-started/agents/${id}/senders/${SENDERS}`,
      { contactIds: [tom?.id] },
    );
    expect(marked.status, JSON.stringify(marked.json)).toBe(200);

    const after = await read(admin("a"), id);
    expect(after.items.find((i) => i.id === SENDERS)?.state).toMatchObject({
      is: "done",
      who: "Client A user",
      by: "client",
    });
  });

  it("adds someone not listed as an employee and invites them, for the admin alone", async () => {
    const id = await agentIn(H.A.tenantId);
    const to = { name: "Mark Lee", email: "Mark.Lee@a.example.com" };
    // A client user passes on only what was sent to them, and only to someone who can sign in.
    expect((await send(user("a"), id, { itemIds: [SENDERS], to })).status).toBe(422);
    const handed = await send(admin("a"), id, { itemIds: [SENDERS], to: { userId: H.A.user } });
    expect(handed.status).toBe(200);
    const refused = await send(user("a"), id, { itemIds: [SENDERS], to });
    expect(refused.status).toBe(403);
    expect(JSON.stringify(refused.json)).toContain("Ask Client A admin to invite Mark Lee");

    const res = await send(admin("a"), id, { itemIds: [SENDERS], to });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect((res.json as { sent: SetupSendResult }).sent).toMatchObject({
      to: "Mark Lee",
      invited: true,
    });
    const [listed] = await H.t.db
      .select()
      .from(contact)
      .where(and(eq(contact.tenantId, H.A.tenantId), eq(contact.email, "mark.lee@a.example.com")));
    expect(listed?.relationship).toBe("employee");
    const [m] = await H.t.db
      .select({
        role: membership.role,
        canSign: membership.canSign,
        agentIds: membership.agentIds,
      })
      .from(membership)
      .innerJoin(appUser, eq(appUser.id, membership.userId))
      .where(
        and(eq(membership.tenantId, H.A.tenantId), eq(appUser.email, "mark.lee@a.example.com")),
      );
    // Invited to answer (a reader can't), and he sees only this agent.
    expect(m).toEqual({ role: "client_user", canSign: true, agentIds: [id] });
    // Sending again to the same address finds him; nobody is invited twice.
    const again = await send(admin("a"), id, { itemIds: [SENDERS], to });
    expect((again.json as { sent: SetupSendResult }).sent.invited).toBe(false);
  });

  it("never sends the admin's own items, or to yourself, or across clients", async () => {
    const id = await agentIn(H.A.tenantId);
    const scope = await send(admin("a"), id, { itemIds: ["scope"], to: { userId: H.A.user } });
    expect(scope.status).toBe(422);
    expect(JSON.stringify(scope.json)).toContain("can't be sent");
    const self = await send(admin("a"), id, { itemIds: [SENDERS], to: { userId: H.A.admin } });
    expect(self.status).toBe(422);
    // An item only an admin answers goes only to an admin.
    const setup = await read(admin("a"), id);
    const adminsOnly = setup.items.find((i) => i.canSend && i.sendTo === "admins");
    if (adminsOnly) {
      const res = await send(admin("a"), id, {
        itemIds: [adminsOnly.id],
        to: { userId: H.A.user },
      });
      expect(res.status).toBe(422);
      expect(JSON.stringify(res.json)).toContain("Only an admin can answer");
    }
    // Another client's people and agents aren't this one's.
    expect(
      (await send(admin("a"), id, { itemIds: [SENDERS], to: { userId: H.B.user } })).status,
    ).toBe(404);
    expect(
      (await send(admin("b"), id, { itemIds: [SENDERS], to: { userId: H.B.user } })).status,
    ).toBe(404);
    expect(
      (await send(OPERATOR, id, { itemIds: [SENDERS], to: { userId: H.A.user } })).status,
    ).toBe(403);
  });

  it("refuses the email in HIPAA mode, as the intake's does", async () => {
    const id = await agentIn(H.B.tenantId);
    await H.t.db
      .update(tenant)
      .set({
        settings: sql`coalesce(${tenant.settings}, '{}'::jsonb) || '{"compliance":{"hipaa":true}}'::jsonb`,
      })
      .where(eq(tenant.id, H.B.tenantId));
    const res = await send(admin("b"), id, { itemIds: [SENDERS], to: { userId: H.B.user } });
    expect(res.status).toBe(409);
    expect((res.json as { error: { code: string } }).error.code).toBe("hipaa");
    const setup = await read(admin("b"), id);
    expect(setup.items.find((i) => i.id === SENDERS)?.sent).toBeNull();
  });
});
