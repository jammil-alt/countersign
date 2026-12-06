// People in a Sandbox test run (owner, 2026-11-27), against fake Resend and the testkit (nothing
// live). "Ask me" is refused outside the Sandbox, and when a Contact step's channel has no address
// for the test person. In the Sandbox, a Contact step's message goes to the operator who started
// the run (never to the person it names), with "[Test · For Dana Whitfield]" on its subject, with
// nobody's click (AS8, owner 2026-11-30: every message goes to the test person); the run waits,
// and their email reply by the tag is Dana's answer. A Send step's email to the test person goes
// out with nobody's click; one to anyone else is held for the operator's decision and never sent.
// A write waits for the operator's decision: approved, it is still not written; rejected, the step
// takes its reject path. Without "Ask me", nothing is sent or waited for.

import {
  type ConnectionRef,
  createResendConnector,
  generateEncryptionKey,
} from "@countersign/connectors";
import { FAKE_RESEND_MAIN, fakeResend } from "@countersign/connectors/testing";
import {
  AgentBundle,
  type AgentBundleInput,
  TEST_PERSON_CONTACT_ID,
  uuidv7,
} from "@countersign/core";
import {
  agent,
  appUser,
  connection,
  contact,
  externalAction,
  inboxItem,
  membership,
  run as runTable,
  stepRun,
  tenant,
} from "@countersign/db";
import { FakeModel, type FakeTurn } from "@countersign/llm";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  type ApiHarness,
  admin,
  createApiHarness,
  doAction,
  ended,
  FakeWorkflowStep,
  OPERATOR,
  refSubject,
  unsigned,
  v5Workflow,
} from "./api.test-helper";
import { dbVoiceServices } from "./calls/services";
import { handleEmail } from "./email";
import { defaultDeps } from "./http";
import { dbMessagingServices } from "./messaging/services";
import { quietNever } from "./quiet-hours.test-helper";
import { dbEmailServices } from "./reach/email";
import { credentialsFor, executeRun } from "./runs/execute";
import { cloudflareStepRunner } from "./runs/step-runner";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const ENCRYPTION_KEY = generateEncryptionKey();
const ORIGIN = "https://app.mezonas.test";
const FORWARDING = "in.mezonas.test";
const resend = fakeResend();

const h = await createApiHarness({
  connectors: () => [createResendConnector({ fetch: resend.fetch })],
  env: {
    ENCRYPTION_KEY,
    APP_ORIGIN: ORIGIN,
    RESEND_API_KEY: FAKE_RESEND_MAIN.apiKey,
    RESEND_FALLBACK_DOMAIN: "mail.mezonas.test",
    EMAIL_FORWARDING_DOMAIN: FORWARDING,
  },
  fetch: resend.fetch,
});
afterAll(() => h?.close());

// A real address: the step names a real person, and still nothing reaches them.
const DANA = "dana@ridgeline.co";
const MY_PHONE = "+15125551234";
/** Owner, 2026-12-04: a colleague at the client, tried as a one-off tester. */
const ROBIN = "robin@ridgeline.co";
/** One of the Sandbox's personas: a made-up address. */
const LEE = "lee@example.com";
/** A one-off tester no contact of the client has: their own email and phone. */
const SOLO = "sol@realmail.co";
const SOLO_PHONE = "+15125557788";
const GOAL = "Find out how many sheets of ply they need and by when.";
const FOUND = { qty: 12, neededBy: "Friday" };
const turn = (input: Record<string, unknown>): FakeTurn => ({ toolUse: { name: "turn", input } });
const consent = (channels: string[]) =>
  Object.fromEntries(
    channels.map((ch) => [
      ch,
      { grantedAt: new Date().toISOString(), source: "test", basis: "express" },
    ]),
  );

/** A workflow with ids of its own: ids are unique across a bundle's workflows. */
function workflowOf(slug: string, list: unknown[]) {
  return v5Workflow(
    [...list, { id: `end-${slug}`, kind: "end", name: "Done", outputs: [`out-${slug}`] }],
    {
      triggers: [{ id: `trg-${slug}`, on: { type: "manual", input: {} } }],
      outputs: [{ id: `out-${slug}`, name: "Done", kind: "nothing" } as { id: string }],
      end: false,
    },
  );
}

function contactStep(channel: "email" | "sms", id = "talk") {
  return {
    id,
    name: "Ask Dana",
    kind: "do",
    doneBy: "contact",
    contact: {
      with: "{{trigger.contactId}}",
      channel,
      goal: GOAL,
      mayShare: [],
      maxTurns: 4,
      messages: { first: "required", later: "within_goal" },
      deadline: { after: "3 days", hours: "clock", ifNoAnswer: "stop" },
    },
    output: [
      { name: "qty", type: "number", required: true, about: "How many sheets" },
      { name: "neededBy", type: "text", required: true, about: "By when" },
    ],
  };
}

/** AS8: a Send step's email, signed by default like every send. */
function sendStep(to: string, id = "mail") {
  return doAction(
    id,
    "Email the receipt",
    "email.send",
    { to, subject: "Your receipt", body: "We coded your receipt." },
    { doneBy: "rules" },
  );
}

function bundle(): AgentBundle {
  return AgentBundle.parse({
    schemaVersion: 1,
    definition: {
      schemaVersion: 2,
      identity: { name: "Orders", role: "orders desk", mission: "Keep deliveries on time." },
      kind: "functional",
      model: { id: "test-model", maxTokens: 1024 },
      instructions: "Be brief.",
      skills: [],
      extraTools: ["testkit.record.update"],
      canCommand: [],
      permissions: { mode: "act" },
      budgets: { maxSteps: 4, maxCostUsd: "0.10" },
      memory: { enabled: false },
    },
    workflows: [
      { slug: "ask", name: "Ask", workflow: workflowOf("ask", [contactStep("email")]) },
      {
        slug: "text",
        name: "Text",
        workflow: workflowOf("text", [contactStep("sms", "text-talk")]),
      },
      { slug: "mail-me", name: "Mail me", workflow: workflowOf("mail-me", [sendStep(OPERATOR)]) },
      {
        slug: "mail-dana",
        name: "Mail Dana",
        workflow: workflowOf("mail-dana", [sendStep(DANA, "mail-d")]),
      },
      {
        slug: "mail-robin",
        name: "Mail Robin",
        workflow: workflowOf("mail-robin", [sendStep(ROBIN, "mail-r")]),
      },
      {
        slug: "mail-lee",
        name: "Mail Lee",
        workflow: workflowOf("mail-lee", [sendStep(LEE, "mail-l")]),
      },
      {
        slug: "mail-solo",
        name: "Mail Sol",
        workflow: workflowOf("mail-solo", [sendStep(SOLO, "mail-s")]),
      },
      {
        slug: "fix",
        name: "Fix",
        workflow: workflowOf("fix", [
          doAction("update", "Update the record", "testkit.record.update", {
            id: "r1",
            amount: "12.00",
          }),
        ]),
      },
    ],
  } as AgentBundleInput);
}

describe.skipIf(!h)("people in a Sandbox test run", () => {
  const H = h as ApiHarness;
  let sandbox = "";
  let agentId = "";
  let versionId = "";
  let dana = "";
  let me = "";
  let model = new FakeModel();
  const SANDBOX_ADMIN = "admin@sandbox-people.example.com";

  const deps = () => ({
    db: H.db,
    platform: H.platform,
    transport: model,
    instances: H.instances,
    credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY }),
  });

  const testRun = (workflow: string, body: Record<string, unknown> = {}, id = agentId) =>
    H.call(OPERATOR, "POST", `/api/ops/agents/${id}/versions/${versionId}/test-run`, {
      workflow,
      payload: { contactId: dana },
      ...body,
    });

  /** The operator answers from their own mailbox, to the reply address with its tag. */
  async function replyAs(from: string, to: string, subject: string, text: string, n: number) {
    const raw = new TextEncoder().encode(
      [
        // The first answer is unproven, as from a domain with no DMARC and a broken SPF (the
        // owner's own, staging 2026-11-27): in a Sandbox test, the tag is the proof.
        `Authentication-Results: mx.cloudflare.net; spf=${n === 2 ? "softfail" : "pass"} smtp.mailfrom=${from}`,
        `From: Me <${from}>`,
        `To: ${to}`,
        `Subject: Re: ${subject}`,
        `Message-ID: <reply-people-${n}@mailbox.test>`,
        "Content-Type: text/plain; charset=utf-8",
        "",
        text,
      ].join("\r\n"),
    );
    const pending: Promise<unknown>[] = [];
    await handleEmail(
      { from, to, raw: new Response(raw).body as ReadableStream<Uint8Array>, rawSize: raw.length },
      H.env,
      (p) => pending.push(p),
      {
        ...defaultDeps,
        openDb: () => ({ db: H.db, close: async () => {} }),
        instances: () => H.instances,
        objects: () => H.objects,
        extractionTransport: () => null,
      },
    );
    await Promise.all(pending);
    await H.settle();
  }

  const openItem = async (runId: string) => {
    const [item] = await H.t.db
      .select()
      .from(inboxItem)
      .where(and(eq(inboxItem.runId, runId), eq(inboxItem.status, "open")));
    if (!item) throw new Error("nothing asked");
    return item;
  };

  const decide = async (itemId: string, decision: "approve" | "reject") => {
    const done = await H.call(OPERATOR, "POST", `/api/ops/inbox/${itemId}/resolve`, { decision });
    expect(done.status, JSON.stringify(done.json)).toBe(200);
  };

  beforeAll(async () => {
    const [row] = await H.t.db
      .insert(tenant)
      .values({
        name: "Sandbox",
        settings: {
          sandbox: true,
          connectors_offered: ["testkit"],
          approvals: { undoSeconds: 0 },
          messaging: { quietHours: quietNever() },
        },
      })
      .returning();
    sandbox = row?.id as string;
    const [you] = await H.t.db
      .insert(appUser)
      .values({ email: SANDBOX_ADMIN, name: "Sandbox admin" })
      .returning();
    await H.t.db.insert(membership).values([
      { tenantId: sandbox, userId: H.operator, role: "operator" },
      { tenantId: sandbox, userId: you?.id as string, role: "client_admin" },
    ]);
    const fwd = await H.call(SANDBOX_ADMIN, "GET", "/api/connections/upload/forwarding");
    expect(fwd.status, JSON.stringify(fwd.json)).toBe(200);
    const made = await H.call(OPERATOR, "POST", `/api/ops/clients/${sandbox}/email`, {
      domain: "ridgeline.example",
      localPart: "orders",
      fromName: "Ridgeline orders",
    });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    const emailConn = j(made.json).setup.connection.connectionId as string;
    const [testkit] = await H.t.db
      .insert(connection)
      .values({ tenantId: sandbox, connector: "testkit", status: "pending" })
      .returning();
    const auth = await H.call(SANDBOX_ADMIN, "POST", "/api/connections/testkit/authorize");
    expect(auth.status, JSON.stringify(auth.json)).toBe(200);
    const people = await H.t.db
      .insert(contact)
      .values([
        {
          tenantId: sandbox,
          name: "Dana Whitfield",
          email: DANA,
          relationship: "vendor",
          consent: consent(["email"]),
        },
        // The operator, as an employee of the Sandbox: their phone is known from here.
        {
          tenantId: sandbox,
          name: "Operator (you)",
          email: OPERATOR,
          phone: MY_PHONE,
          relationship: "employee",
          consent: consent(["email", "sms"]),
        },
        // A persona: the Sandbox keeps what is sent to them (no delivery address is set).
        { tenantId: sandbox, name: "Lee Park", email: LEE, consent: consent(["email"]) },
      ])
      .returning();
    dana = people[0]?.id as string;
    me = people[1]?.id as string;
    const created = await H.call(OPERATOR, "POST", `/api/ops/clients/${sandbox}/agents`, {
      slug: "orders-people",
      bundle: bundle(),
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    agentId = j(created.json).agent.id;
    versionId = j(created.json).version.id;
    const ops = await H.call(OPERATOR, "PATCH", `/api/ops/agents/${agentId}/operation`, {
      bindings: { testkit: testkit?.id },
    });
    expect(ops.status, JSON.stringify(ops.json)).toBe(200);
    const ch = await H.call(OPERATOR, "PUT", `/api/ops/agents/${agentId}/channels`, {
      channels: { email: emailConn },
    });
    expect(ch.status, JSON.stringify(ch.json)).toBe(200);
    await H.t.db
      .update(agent)
      .set({ runStatus: "active", stage: "live" })
      .where(eq(agent.id, agentId));
  });

  it("is refused outside the Sandbox, and with no address for a Contact step's channel", async () => {
    // A client's own agent never sends from a test run.
    const own = bundle();
    own.workflows = own.workflows.filter((w) => w.slug === "fix");
    const created = await H.call(OPERATOR, "POST", `/api/ops/clients/${H.A.tenantId}/agents`, {
      slug: "orders-client",
      bundle: own,
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    const client = j(created.json);
    await H.call(admin("a"), "POST", "/api/connections/testkit/authorize");
    const bound = await H.call(OPERATOR, "PATCH", `/api/ops/agents/${client.agent.id}/operation`, {
      bindings: { testkit: H.A.connectionId },
    });
    expect(bound.status, JSON.stringify(bound.json)).toBe(200);
    const outside = await H.call(
      OPERATOR,
      "POST",
      `/api/ops/agents/${client.agent.id}/versions/${client.version.id}/test-run`,
      { workflow: "fix", payload: {}, people: "ask_me" },
    );
    expect(outside.status).toBe(422);
    expect(j(outside.json).error.code).toBe("not_sandbox");
    expect(j(outside.json).error.message).toContain(
      "People in a test are asked only in Mezonas Lab",
    );

    // A text with no phone known for the operator.
    await H.t.db.update(contact).set({ phone: null }).where(eq(contact.id, me));
    const noPhone = await testRun("text", { people: "ask_me" });
    expect(noPhone.status).toBe(422);
    expect(j(noPhone.json).error.code).toBe("no_test_person");
    expect(j(noPhone.json).error.message).toContain("We have no phone number to text you at");
    await H.t.db.update(contact).set({ phone: MY_PHONE }).where(eq(contact.id, me));
    const withPhone = await testRun("text", { people: "ask_me" });
    expect(withPhone.status, JSON.stringify(withPhone.json)).toBe(200);
    const params = H.instances.started.get(j(withPhone.json).runId);
    expect(params?.testPeople).toEqual({ by: H.operator, email: OPERATOR, phone: MY_PHONE });
  });

  it("sends a Contact step's message to the operator only, waits, and their reply is Dana's answer", async () => {
    const res = await testRun("ask", { people: "ask_me" });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const params = H.instances.started.get(j(res.json).runId);
    if (!params) throw new Error("no test run");
    const OPENING = "Hi Dana, how many sheets do you need, and by when?";
    const CONFIRM = "To confirm: 12 sheets by Friday?";
    model = new FakeModel([
      turn({ action: "ask", message: OPENING }),
      turn({ action: "confirm", message: CONFIRM, result: FOUND }),
      turn({ action: "done", result: FOUND, confirmed: true }),
    ]);
    const before = resend.emails.length;
    const conversation = `conversation-${params.runId}_ctalk`;
    const waits: string[] = [];
    const step = new FakeWorkflowStep(async (_name, type) => {
      waits.push(type);
      expect(type).toBe(conversation);
      const from = H.instances.events.length;
      const out = resend.emails.slice(before);
      // AS8: every message goes to the test person, so nobody is asked to sign one.
      const asked = await H.t.db
        .select({ id: inboxItem.id })
        .from(inboxItem)
        .where(eq(inboxItem.runId, params.runId));
      expect(asked).toHaveLength(0);
      const sent = out.at(-1);
      // To the operator, never to Dana, marked as the test's.
      expect(out.every((m) => m.to?.length === 1 && m.to[0] === OPERATOR)).toBe(true);
      // One short line from the goal's first sentence, whatever the compiled goal adds after it
      // (staging, 2026-11-27: the whole goal went over the send tool's 200 characters).
      expect(sent?.subject).toMatch(
        refSubject(`[Test · For Dana Whitfield] ${GOAL.replace(/\.$/, "")}`),
      );
      expect(unsigned(sent?.text as string) ?? sent?.text).toContain(
        waits.length === 1 ? OPENING : CONFIRM,
      );
      await replyAs(
        OPERATOR,
        sent?.reply_to as string,
        sent?.subject as string,
        waits.length === 1 ? "12 sheets, by Friday" : "Yes",
        waits.length + 1,
      );
      const woke = H.instances.events.slice(from).find((e) => e.event.type === conversation);
      if (!woke) throw new Error("the conversation's event wasn't sent");
      return woke.event.payload;
    });
    const result = await executeRun(deps(), params, cloudflareStepRunner(step));
    expect(result).toEqual(ended());
    expect(waits).toHaveLength(2);
    const [row] = await H.t.db
      .select()
      .from(stepRun)
      .where(and(eq(stepRun.runId, params.runId), eq(stepRun.nodeId, "talk")));
    expect(row?.output).toMatchObject({ status: "done", found: FOUND });
    expect(resend.emails.slice(before).some((m) => m.to?.includes(DANA))).toBe(false);
  });

  it("without people, sends nothing and waits for nobody", async () => {
    const res = await testRun("ask");
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const params = H.instances.started.get(j(res.json).runId);
    if (!params) throw new Error("no test run");
    expect(params.testPeople).toBeUndefined();
    model = new FakeModel([turn({ action: "ask", message: "Hi Dana, which sheets?" })]);
    const before = resend.emails.length;
    const result = await executeRun(deps(), params, cloudflareStepRunner(new FakeWorkflowStep()));
    expect(result).toEqual(ended());
    expect(resend.emails.length).toBe(before);
    const [row] = await H.t.db
      .select()
      .from(stepRun)
      .where(and(eq(stepRun.runId, params.runId), eq(stepRun.nodeId, "talk")));
    expect(j(row?.output).summary).toContain("Test run: nothing was sent.");
  });

  it("waits for the operator's decision on a write: approved, it is still not written", async () => {
    const run = async (decision: "approve" | "reject") => {
      const res = await testRun("fix", { payload: {}, people: "ask_me" });
      expect(res.status, JSON.stringify(res.json)).toBe(200);
      const params = H.instances.started.get(j(res.json).runId);
      if (!params) throw new Error("no test run");
      const step = new FakeWorkflowStep(async (_name, type) => {
        const item = await openItem(params.runId);
        expect(type).toBe(`inbox-${item.id.replace(/-/g, "")}`);
        expect(item).toMatchObject({
          kind: "approval",
          assigneeRole: "operator",
          assigneeUserId: H.operator,
        });
        expect(j(item.payload)).toMatchObject({ testRun: true, notWritten: true });
        await decide(item.id, decision);
        return H.instances.events.find((e) => e.event.type === type)?.event.payload;
      });
      const result = await executeRun(deps(), params, cloudflareStepRunner(step));
      expect(step.waits).toHaveLength(1);
      const actions = await H.t.db
        .select()
        .from(externalAction)
        .where(eq(externalAction.runId, params.runId));
      // Never executed, either way (invariant 8).
      expect(actions.map((a) => a.status)).toEqual(["proposed"]);
      const [row] = await H.t.db
        .select()
        .from(stepRun)
        .where(and(eq(stepRun.runId, params.runId), eq(stepRun.nodeId, "update")));
      return { result, row };
    };
    const yes = await run("approve");
    expect(yes.result).toEqual(ended());
    expect(yes.row).toMatchObject({ status: "succeeded" });
    expect(yes.row?.summary).toContain("test run, not written");
    const no = await run("reject");
    expect(no.result).toMatchObject({ status: "cancelled", reason: "rejected", nodeId: "update" });
    expect(no.row).toMatchObject({ status: "skipped" });
  });

  // AS8 (owner 2026-11-30, docs/agent-setup-plan.md §8): a test run's send goes out unsigned only
  // when, as it is made, its every recipient is the run's test person.
  it("sends a Send step's email to the test person with nobody's click", async () => {
    const res = await testRun("mail-me", { payload: {}, people: "ask_me" });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const params = H.instances.started.get(j(res.json).runId);
    if (!params) throw new Error("no test run");
    const before = resend.emails.length;
    const step = new FakeWorkflowStep();
    const result = await executeRun(deps(), params, cloudflareStepRunner(step));
    expect(result).toEqual(ended());
    expect(step.waits).toHaveLength(0);
    const asked = await H.t.db
      .select({ id: inboxItem.id })
      .from(inboxItem)
      .where(eq(inboxItem.runId, params.runId));
    expect(asked).toHaveLength(0);
    const out = resend.emails.slice(before);
    expect(out).toHaveLength(1);
    expect(out[0]?.to).toEqual([OPERATOR]);
    const actions = await H.t.db
      .select()
      .from(externalAction)
      .where(eq(externalAction.runId, params.runId));
    expect(actions.map((a) => a.status)).toEqual(["done"]);
    const [row] = await H.t.db
      .select()
      .from(stepRun)
      .where(and(eq(stepRun.runId, params.runId), eq(stepRun.nodeId, "mail")));
    expect(row).toMatchObject({ status: "succeeded" });
  });

  it("holds a Send step's email to anyone else, and never sends it", async () => {
    const res = await testRun("mail-dana", { payload: {}, people: "ask_me" });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const params = H.instances.started.get(j(res.json).runId);
    if (!params) throw new Error("no test run");
    const before = resend.emails.length;
    const step = new FakeWorkflowStep(async (_name, type) => {
      const item = await openItem(params.runId);
      expect(item).toMatchObject({ kind: "approval", assigneeUserId: H.operator });
      expect(j(item.payload)).toMatchObject({ testRun: true, notWritten: true });
      await decide(item.id, "approve");
      return H.instances.events.find((e) => e.event.type === type)?.event.payload;
    });
    const result = await executeRun(deps(), params, cloudflareStepRunner(step));
    expect(result).toEqual(ended());
    expect(step.waits).toHaveLength(1);
    expect(resend.emails.length).toBe(before);
    const actions = await H.t.db
      .select()
      .from(externalAction)
      .where(eq(externalAction.runId, params.runId));
    expect(actions.map((a) => a.status)).toEqual(["proposed"]);
  });

  // Owner, 2026-12-04: the Sandbox's personas still count as test people.
  it("sends to a persona in a Sandbox test run with test people, kept by the sealed Sandbox", async () => {
    const res = await testRun("mail-lee", { payload: {}, testPeople: [{ personId: me }] });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(j(res.json).mayReach).toMatchObject({ standIn: null, personas: true });
    const params = H.instances.started.get(j(res.json).runId);
    if (!params) throw new Error("no test run");
    const before = resend.emails.length;
    const step = new FakeWorkflowStep();
    const result = await executeRun(deps(), params, cloudflareStepRunner(step));
    expect(result).toEqual(ended());
    expect(step.waits).toHaveLength(0);
    const actions = await H.t.db
      .select()
      .from(externalAction)
      .where(eq(externalAction.runId, params.runId));
    expect(actions.map((a) => a.status)).toEqual(["done"]);
    // Kept, handed to no provider: nobody real gets it.
    expect(resend.emails.length).toBe(before);
  });

  it("holds a send to the test person in a test run without people in it", async () => {
    const res = await testRun("mail-me", { payload: {} });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const params = H.instances.started.get(j(res.json).runId);
    if (!params) throw new Error("no test run");
    const before = resend.emails.length;
    const result = await executeRun(deps(), params, cloudflareStepRunner(new FakeWorkflowStep()));
    expect(result).toEqual(ended());
    expect(resend.emails.length).toBe(before);
    const actions = await H.t.db
      .select()
      .from(externalAction)
      .where(eq(externalAction.runId, params.runId));
    expect(actions.map((a) => a.status)).toEqual(["proposed"]);
  });
});

// Owner, 2026-12-04 (docs/environment-link-plan.md, item 7): AS8 extended to every client's test
// runs, both environments. A client's own agent, in a client that isn't the Sandbox: its test run
// sends to its test people only, with nobody's click; anyone else is held. An external person is
// added only with their own tick.
describe.skipIf(!h)("test people in any client's test run", () => {
  const H = h as ApiHarness;
  let clientId = "";
  let agentId = "";
  let versionId = "";
  let dana = "";
  let me = "";
  const ADMIN = "admin@ridgeline-people.example.com";

  const deps = () => ({
    db: H.db,
    platform: H.platform,
    transport: new FakeModel(),
    instances: H.instances,
    credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY }),
  });
  const testRun = (workflow: string, body: Record<string, unknown> = {}) =>
    H.call(OPERATOR, "POST", `/api/ops/agents/${agentId}/versions/${versionId}/test-run`, {
      workflow,
      payload: {},
      ...body,
    });
  /** Runs a started test to its end: what it sent and what became of its sends. */
  async function ran(runId: string) {
    const params = H.instances.started.get(runId);
    if (!params) throw new Error("no test run");
    const before = resend.emails.length;
    const step = new FakeWorkflowStep(async (_name, type) => {
      // A held send waits for the operator's decision: approved, it still never goes.
      const [item] = await H.t.db
        .select()
        .from(inboxItem)
        .where(and(eq(inboxItem.runId, runId), eq(inboxItem.status, "open")));
      if (!item) throw new Error("nothing asked");
      const done = await H.call(OPERATOR, "POST", `/api/ops/inbox/${item.id}/resolve`, {
        decision: "approve",
      });
      expect(done.status, JSON.stringify(done.json)).toBe(200);
      return H.instances.events.find((e) => e.event.type === type)?.event.payload;
    });
    const result = await executeRun(deps(), params, cloudflareStepRunner(step));
    expect(result).toEqual(ended());
    const actions = await H.t.db
      .select()
      .from(externalAction)
      .where(eq(externalAction.runId, runId));
    return {
      params,
      waits: step.waits.length,
      sent: resend.emails.slice(before),
      actions: actions.map((a) => a.status),
    };
  }

  beforeAll(async () => {
    const [row] = await H.t.db
      .insert(tenant)
      .values({
        name: "Ridgeline",
        settings: {
          connectors_offered: ["testkit"],
          approvals: { undoSeconds: 0 },
          messaging: { quietHours: quietNever() },
        },
      })
      .returning();
    clientId = row?.id as string;
    const [you] = await H.t.db
      .insert(appUser)
      .values({ email: ADMIN, name: "Ridgeline admin" })
      .returning();
    await H.t.db.insert(membership).values([
      { tenantId: clientId, userId: H.operator, role: "operator" },
      { tenantId: clientId, userId: you?.id as string, role: "client_admin" },
    ]);
    const fwd = await H.call(ADMIN, "GET", "/api/connections/upload/forwarding");
    expect(fwd.status, JSON.stringify(fwd.json)).toBe(200);
    const made = await H.call(OPERATOR, "POST", `/api/ops/clients/${clientId}/email`, {
      domain: "ridgeline-people.example",
      localPart: "orders",
      fromName: "Ridgeline orders",
    });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    const emailConn = j(made.json).setup.connection.connectionId as string;
    const people = await H.t.db
      .insert(contact)
      .values([
        {
          tenantId: clientId,
          name: "Dana Whitfield",
          email: DANA,
          relationship: "vendor",
          consent: consent(["email"]),
        },
        {
          tenantId: clientId,
          name: "Operator (you)",
          email: OPERATOR,
          relationship: "employee",
          consent: consent(["email"]),
        },
        {
          tenantId: clientId,
          name: "Robin Hale",
          email: ROBIN,
          relationship: "employee",
          consent: consent(["email"]),
        },
      ])
      .returning();
    dana = people[0]?.id as string;
    me = people[1]?.id as string;
    const own = bundle();
    own.workflows = own.workflows.filter((w) => w.slug.startsWith("mail-") || w.slug === "ask");
    const created = await H.call(OPERATOR, "POST", `/api/ops/clients/${clientId}/agents`, {
      slug: "orders-anywhere",
      bundle: own,
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    agentId = j(created.json).agent.id;
    versionId = j(created.json).version.id;
    const ch = await H.call(OPERATOR, "PUT", `/api/ops/agents/${agentId}/channels`, {
      channels: { email: emailConn },
    });
    expect(ch.status, JSON.stringify(ch.json)).toBe(200);
    await H.t.db
      .update(agent)
      .set({ runStatus: "active", stage: "live" })
      .where(eq(agent.id, agentId));
  });

  it("refuses an external pick without the tick, naming them, and allows it with the tick", async () => {
    const without = await testRun("mail-dana", { testPeople: [{ personId: dana }] });
    expect(without.status).toBe(422);
    expect(j(without.json).error.code).toBe("external_test_person");
    expect(j(without.json).error.message).toContain("Dana Whitfield isn't on the client's team");

    const ticked = await testRun("mail-dana", {
      testPeople: [{ personId: dana, confirmExternal: true }],
    });
    expect(ticked.status, JSON.stringify(ticked.json)).toBe(200);
    // Who it may reach, before it starts.
    expect(j(ticked.json).mayReach).toEqual({
      standIn: null,
      personas: false,
      people: [
        {
          personId: dana,
          name: "Dana Whitfield",
          email: DANA,
          phone: null,
          external: true,
          // The operator adding them is the consent, recorded on the run.
          consent: { by: H.operator, at: expect.any(String) },
        },
      ],
    });
    const run = await H.call(OPERATOR, "GET", `/api/ops/runs/${j(ticked.json).runId}`);
    expect(run.status, JSON.stringify(run.json)).toBe(200);
    expect(j(run.json).mayReach.people[0]).toMatchObject({ name: "Dana Whitfield" });
    const out = await ran(j(ticked.json).runId);
    expect(out.waits).toBe(0);
    expect(out.actions).toEqual(["done"]);
    expect(out.sent.map((m) => m.to)).toEqual([[DANA]]);
  });

  it("sends to a test person with nobody's click, and holds a send to anyone else", async () => {
    const mine = await testRun("mail-me", { testPeople: [{ personId: me }] });
    expect(mine.status, JSON.stringify(mine.json)).toBe(200);
    expect(j(mine.json).mayReach.people[0]).toMatchObject({ personId: me, external: false });
    const sent = await ran(j(mine.json).runId);
    expect(sent.waits).toBe(0);
    expect(sent.actions).toEqual(["done"]);
    expect(sent.sent.map((m) => m.to)).toEqual([[OPERATOR]]);

    const other = await testRun("mail-dana", { testPeople: [{ personId: me }] });
    expect(other.status, JSON.stringify(other.json)).toBe(200);
    const held = await ran(j(other.json).runId);
    expect(held.waits).toBe(1);
    expect(held.actions).toEqual(["proposed"]);
    expect(held.sent).toEqual([]);
  });

  it("counts a one-off tester only for its own run, and never saves them", async () => {
    const once = await testRun("mail-robin", { testPeople: [{ name: "Robin", email: ROBIN }] });
    expect(once.status, JSON.stringify(once.json)).toBe(200);
    const first = await ran(j(once.json).runId);
    expect(first.params.testPeople?.people).toEqual([
      {
        personId: null,
        name: "Robin",
        email: ROBIN,
        phone: null,
        external: false,
        consent: { by: H.operator, at: expect.any(String) },
      },
    ]);
    expect(first.actions).toEqual(["done"]);
    expect(first.sent.map((m) => m.to)).toEqual([[ROBIN]]);
    // Not saved to the client's people: Robin's contact is the one there was.
    const robins = await H.t.db.select().from(contact).where(eq(contact.email, ROBIN));
    expect(robins).toHaveLength(1);

    const next = await testRun("mail-robin", { testPeople: [{ personId: me }] });
    expect(next.status, JSON.stringify(next.json)).toBe(200);
    const second = await ran(j(next.json).runId);
    expect(second.actions).toEqual(["proposed"]);
    expect(second.sent).toEqual([]);
  });

  it("asks for the tick for a one-off tester nobody here knows", async () => {
    const res = await testRun("mail-robin", { testPeople: [{ email: "stranger@elsewhere.co" }] });
    expect(res.status).toBe(422);
    expect(j(res.json).error.code).toBe("external_test_person");
    expect(j(res.json).error.message).toContain("stranger@elsewhere.co");
  });

  it("asks for the tick when a known email comes with a stranger's phone", async () => {
    const res = await testRun("mail-robin", {
      testPeople: [{ name: "Robin", email: ROBIN, phone: "+15550109999" }],
    });
    expect(res.status).toBe(422);
    expect(j(res.json).error.code).toBe("external_test_person");
  });

  it("talks with a test person as addressed in a Contact step, marked as the test's", async () => {
    const res = await testRun("ask", {
      payload: { contactId: dana },
      testPeople: [{ personId: dana, confirmExternal: true }],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const params = H.instances.started.get(j(res.json).runId);
    if (!params) throw new Error("no test run");
    const model = new FakeModel([
      turn({ action: "ask", message: "Hi Dana, how many sheets, and by when?" }),
      turn({ action: "done", result: FOUND, confirmed: true }),
    ]);
    const before = resend.emails.length;
    const conversation = `conversation-${params.runId}_ctalk`;
    const step = new FakeWorkflowStep(async (_name, type) => {
      expect(type).toBe(conversation);
      const out = resend.emails.slice(before);
      // To Dana herself, with nobody's click, marked as the test's.
      expect(out.map((m) => m.to)).toEqual([[DANA]]);
      expect(out[0]?.subject).toContain("[Test · For Dana Whitfield]");
      const asked = await H.t.db
        .select({ id: inboxItem.id })
        .from(inboxItem)
        .where(eq(inboxItem.runId, params.runId));
      expect(asked).toHaveLength(0);
      const from = H.instances.events.length;
      const raw = new TextEncoder().encode(
        [
          `Authentication-Results: mx.cloudflare.net; spf=pass smtp.mailfrom=${DANA}; dmarc=pass header.from=ridgeline.co`,
          `From: Dana <${DANA}>`,
          `To: ${out[0]?.reply_to as string}`,
          `Subject: Re: ${out[0]?.subject as string}`,
          "Message-ID: <reply-anywhere-1@mailbox.test>",
          "Content-Type: text/plain; charset=utf-8",
          "",
          "12 sheets, by Friday",
        ].join("\r\n"),
      );
      const pending: Promise<unknown>[] = [];
      await handleEmail(
        {
          from: DANA,
          to: out[0]?.reply_to as string,
          raw: new Response(raw).body as ReadableStream<Uint8Array>,
          rawSize: raw.length,
        },
        H.env,
        (p) => pending.push(p),
        {
          ...defaultDeps,
          openDb: () => ({ db: H.db, close: async () => {} }),
          instances: () => H.instances,
          objects: () => H.objects,
          extractionTransport: () => null,
        },
      );
      await Promise.all(pending);
      await H.settle();
      const woke = H.instances.events.slice(from).find((e) => e.event.type === conversation);
      if (!woke) throw new Error("the conversation's event wasn't sent");
      return woke.event.payload;
    });
    const result = await executeRun(
      { ...deps(), transport: model },
      params,
      cloudflareStepRunner(step),
    );
    expect(result).toEqual(ended());
    expect(step.waits).toHaveLength(1);
  });

  // Owner, 2026-12-04: a one-off tester gets the run's messages though no contact has their
  // address: the operator adding them is the consent, for that run only.
  it("sends a one-off tester no contact has the run's email, text and call, for that run only", async () => {
    const res = await testRun("mail-solo", {
      testPeople: [{ name: "Sol", email: SOLO, phone: SOLO_PHONE, confirmExternal: true }],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const runId = j(res.json).runId as string;
    const out = await ran(runId);
    expect(out.waits).toBe(0);
    expect(out.actions).toEqual(["done"]);
    expect(out.sent.map((m) => m.to)).toEqual([[SOLO]]);
    // Never saved to the client's people.
    expect(await H.t.db.select().from(contact).where(eq(contact.email, SOLO))).toEqual([]);

    // The contact and consent check of every channel, as the connectors ask it.
    const [conn] = await H.t.db.select().from(connection).where(eq(connection.tenantId, clientId));
    const ref = conn as unknown as ConnectionRef;
    const now = new Date();
    const email = dbEmailServices(H.db, ref);
    const texts = dbMessagingServices(H.db, ref);
    const calls = dbVoiceServices(H.db, ref, {} as never);
    const checks = async (id: string | undefined) => [
      await email.checkSend({ to: SOLO, now, runId: id }),
      await texts.checkSend({
        channel: "sms",
        to: SOLO_PHONE,
        now,
        ignoreQuietHours: true,
        runId: id,
      }),
      await calls.checkCall({ to: SOLO_PHONE, now, ignoreQuietHours: true, runId: id }),
    ];
    for (const c of await checks(runId)) {
      expect(c).toMatchObject({ ok: true, contact: { id: TEST_PERSON_CONTACT_ID, name: "Sol" } });
    }

    // A normal run, even one whose trigger names the same tester, is refused as before.
    const [row] = await H.t.db.select().from(runTable).where(eq(runTable.id, runId));
    if (!row) throw new Error("no run row");
    const liveId = uuidv7();
    await H.t.db.insert(runTable).values({ ...row, id: liveId, mode: "live" });
    for (const c of await checks(liveId)) expect(c.ok).toBe(false);

    // Another run without that tester is refused, and so is a send with no run.
    const other = await testRun("mail-me", { testPeople: [{ personId: me }] });
    expect(other.status, JSON.stringify(other.json)).toBe(200);
    for (const c of await checks(j(other.json).runId)) expect(c.ok).toBe(false);
    for (const c of await checks(undefined)) expect(c.ok).toBe(false);
  });

  it("without test people, a client's test run still sends nothing", async () => {
    const res = await testRun("mail-me");
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(j(res.json).mayReach).toBeUndefined();
    const out = await ran(j(res.json).runId);
    expect(out.actions).toEqual(["proposed"]);
    expect(out.sent).toEqual([]);
  });
});
