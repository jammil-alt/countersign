// The Sandbox's personas (owner, 2026-11-30), against fake Resend and Twilio (nothing live): what
// the Sandbox sends its made-up people is kept (no provider called) and shows in their inbox; a
// persona's email answer goes in as raw mail through the inbound handler and its text as Twilio's
// signed webhook, and each answers the reach-out as the real reply would. The real persona (the
// channel test): with the Sandbox's delivery set to an address on our inbound domain and one of
// its own Twilio numbers, what reaches them is kept as theirs (never read as a message to an
// agent), and their answers go out through Resend and Twilio, files included.

import {
  createResendConnector,
  createTwilioConnector,
  type FetchLike,
  formEncode,
  generateEncryptionKey,
  newReplyTag,
} from "@countersign/connectors";
import {
  FAKE_RESEND_MAIN,
  FAKE_TWILIO_MAIN,
  fakeResend,
  fakeTwilio,
} from "@countersign/connectors/testing";
import { AgentBundle, type AgentBundleInput, uuidv7 } from "@countersign/core";
import {
  agent,
  appUser,
  connection,
  contact,
  document,
  membership,
  message,
  reachOut,
  run,
  stepRun,
  tenant,
  thread,
} from "@countersign/db";
import { FakeModel } from "@countersign/llm";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type ApiHarness,
  createApiHarness,
  MANUAL_TRIGGER,
  OPERATOR,
  v5Workflow,
} from "./api.test-helper";
import { handleEmail } from "./email";
import { defaultDeps } from "./http";
import { quietNever } from "./quiet-hours.test-helper";
import { attemptFrom } from "./reach/service";
import { credentialsFor, reachDepsFor } from "./runs/execute";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const ENCRYPTION_KEY = generateEncryptionKey();
const ORIGIN = "https://app.mezonas.test";
const FORWARDING = "in.staging.mezonas.com";
const resend = fakeResend();
const twilio = fakeTwilio();
const routed: FetchLike = (url, init) =>
  new URL(String(url)).hostname.endsWith(".twilio.com")
    ? twilio.fetch(url, init)
    : resend.fetch(url, init);

const h = await createApiHarness({
  connectors: () => [
    createResendConnector({ fetch: resend.fetch }),
    createTwilioConnector({ fetch: twilio.fetch }),
  ],
  env: {
    ENCRYPTION_KEY,
    APP_ORIGIN: ORIGIN,
    RESEND_API_KEY: FAKE_RESEND_MAIN.apiKey,
    RESEND_FALLBACK_DOMAIN: "mail.mezonas.test",
    EMAIL_FORWARDING_DOMAIN: FORWARDING,
    TWILIO_ACCOUNT_SID: FAKE_TWILIO_MAIN.accountSid,
    TWILIO_AUTH_TOKEN: FAKE_TWILIO_MAIN.authToken,
  },
  fetch: routed,
});
afterAll(() => h?.close());

const DANA = "dana@ridgeline.example.com";
const DANA_PHONE = "+15125550142";
const PERSONA = `persona@${FORWARDING}`;
const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const pdfBase64 = btoa(String.fromCharCode(...PDF));
const consent = (channels: string[]) =>
  Object.fromEntries(
    channels.map((ch) => [
      ch,
      { grantedAt: new Date().toISOString(), source: "test", basis: "express" },
    ]),
  );

function ordersBundle(): AgentBundle {
  return AgentBundle.parse({
    schemaVersion: 1,
    definition: {
      schemaVersion: 2,
      identity: { name: "Orders", role: "orders desk", mission: "Keep deliveries on time." },
      kind: "functional",
      model: { id: "test-model", maxTokens: 1024 },
      instructions: "Be brief.",
      skills: [{ skill: "comms.reach-out" }],
      extraTools: [],
      canCommand: [],
      permissions: { mode: "act" },
      budgets: { maxSteps: 4, maxCostUsd: "0.10" },
      memory: { enabled: false },
    },
    workflows: [
      { slug: "main", name: "Main", workflow: v5Workflow([], { triggers: [MANUAL_TRIGGER] }) },
    ],
  } as AgentBundleInput);
}

describe.skipIf(!h)("the Sandbox's personas", () => {
  const H = h as ApiHarness;
  let sandbox = "";
  let agentId = "";
  let versionId = "";
  let dana = "";
  let agentNumber = "";
  let personaNumber = "";
  let messagesUrl = "";

  const deps = () =>
    reachDepsFor({
      db: H.db,
      platform: H.platform,
      transport: new FakeModel(),
      instances: H.instances,
      credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY }),
    });
  const ops = (path: string) => `/api/ops/clients/${sandbox}${path}`;

  async function reachDana(nodeId: string, channel: "email" | "sms") {
    const [r] = await H.t.db
      .insert(run)
      .values({
        tenantId: sandbox,
        agentId,
        agentVersionId: versionId,
        workflowSlug: "main",
        mode: "live",
        trigger: { type: "manual", payload: {} },
        status: "running",
      })
      .returning();
    const [sr] = await H.t.db
      .insert(stepRun)
      .values({
        tenantId: sandbox,
        runId: r?.id as string,
        nodeId,
        nodeType: "skill",
        status: "running",
      })
      .returning();
    const id = uuidv7();
    await H.t.db.insert(reachOut).values({
      id,
      tenantId: sandbox,
      agentId,
      agentVersionId: versionId,
      runId: r?.id as string,
      stepRunId: sr?.id as string,
      nodeId,
      contactId: dana,
      subject: `purpose:${nodeId}`,
      purpose: "Confirm Friday's delivery",
      urgency: "normal",
      plan: {
        channels: [channel],
        escalateAfter: "1 hour",
        language: "en",
        message: { template: { en: "Can you confirm Friday's delivery?" } },
        emailSubject: "Friday's delivery",
        expectReply: true,
        timeout: "2 days",
        urgentOutsideHours: true,
        automatic: true,
        approvedBy: null,
        replyTag: newReplyTag(id),
        data: {},
        checks: [],
      },
      status: "open",
    });
    const n = await attemptFrom(deps(), sandbox, id, () => new Date());
    expect(n, JSON.stringify((await rowOf(id))?.attempts)).toBe(1);
    return id;
  }
  const rowOf = async (id: string) =>
    (await H.t.db.select().from(reachOut).where(eq(reachOut.id, id)))[0];
  const inbox = async (query = "") => {
    const res = await H.call(OPERATOR, "GET", ops(`/personas/inbox${query}`));
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    return j(res.json).messages as ReturnType<typeof j>[];
  };
  const reply = (body: unknown) => H.call(OPERATOR, "POST", ops("/personas/reply"), body);

  beforeAll(async () => {
    const [row] = await H.t.db
      .insert(tenant)
      .values({ name: "Sandbox", settings: { sandbox: true, approvals: { undoSeconds: 0 } } })
      .returning();
    sandbox = row?.id as string;
    const [you] = await H.t.db
      .insert(appUser)
      .values({ email: "admin@sandbox.example.com", name: "Sandbox admin" })
      .returning();
    await H.t.db.insert(membership).values([
      { tenantId: sandbox, userId: H.operator, role: "operator" },
      { tenantId: sandbox, userId: you?.id as string, role: "client_admin" },
    ]);
    const fwd = await H.call(
      "admin@sandbox.example.com",
      "GET",
      "/api/connections/upload/forwarding",
    );
    expect(fwd.status, JSON.stringify(fwd.json)).toBe(200);
    const mail = await H.call(OPERATOR, "POST", ops("/email"), {
      domain: "ridgeline.example",
      localPart: "orders",
      fromName: "Ridgeline orders",
    });
    expect(mail.status, JSON.stringify(mail.json)).toBe(200);
    const emailConn = j(mail.json).setup.connection.connectionId as string;
    expect(
      (await H.call(OPERATOR, "PUT", ops("/messaging"), { quietHours: quietNever() })).status,
    ).toBe(200);
    const made = await H.call(OPERATOR, "POST", ops("/messaging/twilio"));
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    messagesUrl = j(made.json).setup.webhooks.messages;
    for (const n of ["+15125550101", "+15125550102"]) {
      const bought = await H.call(OPERATOR, "POST", ops("/messaging/numbers"), { phoneNumber: n });
      expect(bought.status, JSON.stringify(bought.json)).toBe(200);
    }
    agentNumber = "+15125550101";
    // The real persona's number: a real one (the fake sells only 555-01xx, which read as made up).
    personaNumber = "+15127770102";
    const [tw] = await H.t.db
      .select({ id: connection.id, config: connection.config })
      .from(connection)
      .where(and(eq(connection.tenantId, sandbox), eq(connection.connector, "twilio")));
    // As the Sandbox on our Twilio has it: texting registration approved, both numbers its own.
    const config = j(tw?.config);
    config.a2p = { ...config.a2p, status: "approved" };
    config.numbers[1] = { ...config.numbers[1], phoneNumber: personaNumber };
    await H.t.db
      .update(connection)
      .set({ config })
      .where(eq(connection.id, tw?.id as string));
    const people = await H.t.db
      .insert(contact)
      .values([
        {
          tenantId: sandbox,
          name: "Dana Whitfield",
          email: DANA,
          phone: DANA_PHONE,
          relationship: "employee",
          notes: "AP clerk at Northfork. Answers in one line.",
          consent: consent(["email", "sms"]),
        },
        {
          tenantId: sandbox,
          name: "The real persona",
          email: PERSONA,
          phone: personaNumber,
          relationship: "employee",
          consent: consent(["email", "sms"]),
        },
      ])
      .returning();
    dana = people[0]?.id as string;
    const created = await H.call(OPERATOR, "POST", ops("/agents"), {
      slug: "orders",
      bundle: ordersBundle(),
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    agentId = j(created.json).agent.id;
    versionId = j(created.json).version.id;
    expect(
      (await H.call(OPERATOR, "POST", `/api/ops/agents/${agentId}/versions/${versionId}/publish`))
        .status,
    ).toBe(200);
    await H.t.db.update(agent).set({ runStatus: "active" }).where(eq(agent.id, agentId));
    const ch = await H.call(OPERATOR, "PUT", `/api/ops/agents/${agentId}/channels`, {
      channels: { email: emailConn, sms: tw?.id },
    });
    expect(ch.status, JSON.stringify(ch.json)).toBe(200);
  });

  it("lists the personas, and keeps what the Sandbox sends them", async () => {
    const res = await H.call(OPERATOR, "GET", ops("/personas"));
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(j(res.json).personas).toEqual([
      expect.objectContaining({
        id: dana,
        email: DANA,
        whoTheyAre: "AP clerk at Northfork. Answers in one line.",
      }),
    ]);
    expect(j(res.json).delivery).toEqual({ email: null, phone: null });
    // Any other client has no personas.
    expect(
      (await H.call(OPERATOR, "GET", `/api/ops/clients/${H.A.tenantId}/personas`)).status,
    ).toBe(422);

    const sent = resend.emails.length;
    await reachDana("kept-email", "email");
    expect(resend.emails.length).toBe(sent);
    const [msg] = await inbox(`?contact=${dana}`);
    expect(msg).toMatchObject({
      channel: "email",
      via: "kept",
      to: DANA,
      // Main's reference after it: "· Ref M-…".
      subject: expect.stringMatching(/^Friday's delivery/),
      contact: { id: dana, name: "Dana Whitfield" },
    });
    expect(msg.replyTo).toMatch(/\+[a-z2-7]{34}@/);
    expect(msg.runId).toBeTruthy();
  });

  it("takes Dana's email answer in through the inbound mail, file and all, as her reply", async () => {
    const id = await reachDana("kept-answer", "email");
    const [msg] = await inbox(`?contact=${dana}`);
    const res = await reply({
      contact: dana,
      channel: "email",
      answers: msg.id,
      text: "Friday works. The delivery note is attached.",
      files: [{ filename: "note.pdf", mimeType: "application/pdf", contentBase64: pdfBase64 }],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(j(res.json)).toMatchObject({ via: "kept", channel: "email", from: DANA });
    const answered = await rowOf(id);
    expect(answered).toMatchObject({ status: "ended", outcome: "replied" });
    expect(j(answered?.reply).text).toContain("Friday works.");
    // Owner, 2026-12-02: her answer shows in her inbox after the message, its file a document.
    const [mine, theirs] = await inbox(`?contact=${dana}`);
    expect(theirs.id).toBe(msg.id);
    expect(mine).toMatchObject({
      via: "reply",
      channel: "email",
      from: DANA,
      contact: { id: dana, name: "Dana Whitfield" },
      runId: msg.runId,
      attachments: [
        {
          documentId: j(answered?.reply).documents[0],
          filename: "note.pdf",
          mimeType: "application/pdf",
          sizeBytes: PDF.byteLength,
        },
      ],
    });
    expect(mine.text).toContain("Friday works.");
    // A person's own answer is not one they answer.
    const again = await reply({ contact: dana, channel: "email", answers: mine.id, text: "Hi" });
    expect(again.status).toBe(404);
  });

  it("never shows another client's document on a persona's reply", async () => {
    const [doc] = await H.t.db
      .insert(document)
      .values({
        tenantId: H.A.tenantId,
        source: "upload",
        storageKey: `other/${uuidv7()}.pdf`,
        mimeType: "application/pdf",
        filename: "theirs.pdf",
        sizeBytes: 9,
        sha256: "f".repeat(64),
      })
      .returning();
    // Dana's thread, made by her answer above.
    const [t] = await H.t.db
      .select({ id: thread.id })
      .from(thread)
      .where(and(eq(thread.tenantId, sandbox), eq(thread.subjectId, dana)));
    const [line] = await H.t.db
      .insert(message)
      .values({
        tenantId: sandbox,
        threadId: t?.id as string,
        senderType: "contact",
        senderId: dana,
        body: { direction: "in", channel: "email", text: "See attached", sid: "", rawRecordId: "" },
        sources: [doc?.id as string],
      })
      .returning();
    const shown = (await inbox(`?contact=${dana}`)).find((m) => m.id === line?.id);
    expect(shown).toMatchObject({ via: "reply", text: "See attached", attachments: [] });
  });

  // Staging, 2026-12-02: an email that is only an attachment, as a vendor's often is.
  it("takes an email answer with a file and no words; refuses one with neither", async () => {
    const id = await reachDana("kept-file-only", "email");
    const [msg] = await inbox(`?contact=${dana}`);
    const empty = await reply({ contact: dana, channel: "email", answers: msg.id, text: "" });
    expect(empty.status).toBe(400);
    const res = await reply({
      contact: dana,
      channel: "email",
      answers: msg.id,
      text: "",
      files: [{ filename: "note.pdf", mimeType: "application/pdf", contentBase64: pdfBase64 }],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(await rowOf(id)).toMatchObject({ status: "ended", outcome: "replied" });
  });

  it("takes Dana's text answer in through Twilio's signed webhook, as her reply", async () => {
    const sent = twilio.messages.size;
    const id = await reachDana("kept-text", "sms");
    expect(twilio.messages.size).toBe(sent);
    const [msg] = (await inbox(`?contact=${dana}`)).filter((m) => m.channel === "sms");
    expect(msg).toMatchObject({ via: "kept", from: agentNumber, to: DANA_PHONE });
    // A kept text can't carry files: Twilio hosts them.
    const withFile = await reply({
      contact: dana,
      channel: "sms",
      answers: msg.id,
      text: "Yes",
      files: [{ filename: "note.pdf", mimeType: "application/pdf", contentBase64: pdfBase64 }],
    });
    expect(j(withFile.json).error.code).toBe("files_need_real_text");
    const res = await reply({
      contact: dana,
      channel: "sms",
      answers: msg.id,
      text: "Yes, Friday.",
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(j(res.json)).toMatchObject({ via: "kept", from: DANA_PHONE, to: agentNumber });
    // Matched when the webhook's event is dispatched, after its answer.
    await expect.poll(async () => (await rowOf(id))?.status, { timeout: 5000 }).toBe("ended");
    expect(await rowOf(id)).toMatchObject({ outcome: "replied" });
  });

  it("as the real persona: really sends, keeps what arrives as theirs, and answers for real", async () => {
    const set = await H.call(OPERATOR, "PUT", ops("/sandbox-delivery"), {
      email: PERSONA,
      phone: personaNumber,
    });
    expect(set.status, JSON.stringify(set.json)).toBe(200);

    // Email: out through Resend to the persona's address.
    const id = await reachDana("real-email", "email");
    const out = resend.emails.at(-1);
    expect(out).toMatchObject({
      to: [PERSONA],
      subject: expect.stringMatching(/^\[For Dana Whitfield\] Friday's delivery/),
    });
    // As it arrives through Email Routing, with a file.
    const boundary = "b1";
    const raw = new TextEncoder().encode(
      [
        `From: Ridgeline orders <${String(out?.from).replace(/.*</, "").replace(/>$/, "")}>`,
        `To: ${PERSONA}`,
        `Reply-To: ${out?.reply_to}`,
        `Subject: ${out?.subject}`,
        "Message-ID: <out-1@ridgeline.example>",
        `Content-Type: multipart/mixed; boundary="${boundary}"`,
        "",
        `--${boundary}`,
        "Content-Type: text/plain; charset=utf-8",
        "",
        "Can you confirm Friday's delivery?",
        `--${boundary}`,
        'Content-Type: application/pdf; name="order.pdf"',
        'Content-Disposition: attachment; filename="order.pdf"',
        "Content-Transfer-Encoding: base64",
        "",
        pdfBase64,
        `--${boundary}--`,
        "",
      ].join("\r\n"),
    );
    await handleEmail(
      {
        from: "orders@ridgeline.example",
        to: PERSONA,
        raw: new Response(raw).body as ReadableStream<Uint8Array>,
        rawSize: raw.length,
      },
      H.env,
      () => {},
      {
        ...defaultDeps,
        openDb: () => ({ db: H.db, close: async () => {} }),
        instances: () => H.instances,
        objects: () => H.objects,
        extractionTransport: () => null,
      },
    );
    const [arrived] = await inbox();
    expect(arrived).toMatchObject({
      via: "real",
      channel: "email",
      to: PERSONA,
      replyTo: out?.reply_to,
      attachments: [
        expect.objectContaining({ filename: "order.pdf", mimeType: "application/pdf" }),
      ],
    });
    expect(arrived.attachments[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((await rowOf(id))?.status).toBe("open");
    // The persona answers for real: from its address, to the reply address, with a file.
    const res = await reply({
      contact: dana,
      channel: "email",
      answers: arrived.id,
      text: "Friday works.",
      files: [{ filename: "note.pdf", mimeType: "application/pdf", contentBase64: pdfBase64 }],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(j(res.json)).toMatchObject({ via: "real", from: PERSONA, to: out?.reply_to });
    expect(resend.emails.at(-1)).toMatchObject({
      to: [out?.reply_to],
      attachments: [expect.objectContaining({ filename: "note.pdf" })],
    });
    expect(String(resend.emails.at(-1)?.from)).toContain(PERSONA);

    // Text: out through Twilio to the persona's number.
    await reachDana("real-text", "sms");
    const text = [...twilio.messages.values()].at(-1);
    expect(text).toMatchObject({ to: personaNumber, from: agentNumber });
    // As Twilio hands it to the persona's number: kept as theirs, not a message to an agent.
    const msg = await twilio.inbound({
      account: j(text).account_sid,
      from: agentNumber,
      to: personaNumber,
      body: j(text).body,
      url: messagesUrl,
    });
    const hook = await H.call(
      null,
      "POST",
      messagesUrl.replace(ORIGIN, ""),
      formEncode(msg.params),
      {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature": msg.signature,
      },
    );
    expect(hook.status).toBe(200);
    const [got] = await inbox();
    expect(got).toMatchObject({
      via: "real",
      channel: "sms",
      from: agentNumber,
      to: personaNumber,
    });
    const before = twilio.requests.length;
    const answer = await reply({
      contact: dana,
      channel: "sms",
      answers: got.id,
      text: "Yes, Friday.",
      files: [{ filename: "note.pdf", mimeType: "application/pdf", contentBase64: pdfBase64 }],
    });
    expect(answer.status, JSON.stringify(answer.json)).toBe(200);
    expect(j(answer.json)).toMatchObject({ via: "real", from: personaNumber, to: agentNumber });
    const sentForm = twilio.requests.slice(before).find((r) => r.url.endsWith("/Messages.json"));
    expect(sentForm?.form).toMatchObject({
      From: personaNumber,
      To: agentNumber,
      Body: "Yes, Friday.",
    });
    expect(sentForm?.body).toContain("MediaUrl=");
  });
});
