// The daily limit on reaching one person (owner, 2026-11-30), through the API against a fake Gmail
// and a FakeModel (nothing live). A message the cap alone stops waits instead of failing: it is
// opened as usual (approval unchanged) and held until midnight UTC, and the person gets one email
// that day saying they can reply RESET. A RESET proven to come from their own address starts the
// count over and the cron sends what was held; RESET from anyone else, or unproven, does nothing,
// and any other reply is only kept. Other refusals refuse as before. A conversation is held the
// same way.

import { createGmailConnector, generateEncryptionKey } from "@countersign/connectors";
import { FAKE_GOOGLE, fakeGoogle, readSentEmail } from "@countersign/connectors/testing";
import {
  AgentBundle,
  type AgentBundleInput,
  limitNoticeSubject,
  nextUtcMidnight,
} from "@countersign/core";
import { agent, contact, reachOut, stepRun, withTenant } from "@countersign/db";
import { FakeModel, type FakeTurn } from "@countersign/llm";
import { and, eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type ApiHarness,
  admin,
  createApiHarness,
  ended,
  FakeWorkflowStep,
  OPERATOR,
  publishStored,
  unsigned,
} from "./api.test-helper";
import { handleEmail } from "./email";
import { defaultDeps } from "./http";
import { quietNever } from "./quiet-hours.test-helper";
import { dailyCount, RESET_REASON, reachOutTick } from "./reach/service";
import { credentialsFor, executeRun, reachDepsFor } from "./runs/execute";
import { cloudflareStepRunner } from "./runs/step-runner";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const ENCRYPTION_KEY = generateEncryptionKey();
const DOMAIN = "in.mezonas.test";
const MAILBOX = "buyer@shop.example";
const DANA = "dana@vendor.example";
const ELI = "eli@supply.example";
const ASK = "Can you confirm Friday's delivery?";
const google = fakeGoogle();

const h = await createApiHarness({
  connectors: () => [createGmailConnector({ ...FAKE_GOOGLE, fetch: google.fetch })],
  env: {
    ENCRYPTION_KEY,
    OAUTH_STATE_SECRET: "state-secret-".repeat(4),
    APP_ORIGIN: "https://app.mezonas.test",
    EMAIL_FORWARDING_DOMAIN: DOMAIN,
  },
});
afterAll(() => h?.close());

const ITEMS = { items: ["3/4 birch ply"] };
const turn = (input: Record<string, unknown>): FakeTurn => ({ toolUse: { name: "turn", input } });
const TRIGGER = {
  type: "object",
  properties: { contactId: { type: "string" }, request: { type: "string" } },
  required: ["contactId", "request"],
};

/** One step, then the end; ids are unique across the bundle's workflows. */
function workflow(step: { id: string } & Record<string, unknown>) {
  return {
    schemaVersion: 5,
    triggers: [{ id: `trg-${step.id}`, on: { type: "manual", input: TRIGGER } }],
    outputs: [{ id: `out-${step.id}`, name: "Done", kind: "nothing" }],
    steps: [
      {
        name: "Step",
        client: { visible: true, label: "Did it" },
        checks: { approval: { required: "required" } },
        kind: "do",
        doneBy: "rules",
        ...step,
      },
      { id: `end-${step.id}`, kind: "end", name: "Done", outputs: [`out-${step.id}`] },
    ],
  };
}

function bundle(): AgentBundle {
  return AgentBundle.parse({
    schemaVersion: 1,
    definition: {
      schemaVersion: 2,
      identity: { name: "Buyer", role: "Purchasing", mission: "Buy the right things." },
      kind: "functional",
      model: { id: "test-model", maxTokens: 1024 },
      instructions: "Be brief.",
      skills: [{ skill: "comms.reach-out" }, { skill: "comms.converse" }],
      extraTools: [],
      canCommand: [],
      permissions: { mode: "suggest_only" },
      budgets: { maxSteps: 4, maxCostUsd: "0.10" },
      memory: { enabled: false },
    },
    workflows: [
      {
        slug: "reach",
        name: "Reach",
        workflow: workflow({
          id: "reach",
          uses: { type: "skill", skill: "comms.reach-out" },
          input: {
            to: { contactId: "{{trigger.contactId}}" },
            about: ["{{trigger.request}}"],
            purpose: "Confirm Friday's delivery",
            message: { template: { en: ASK } },
            urgency: "fyi",
            expectReply: true,
            timeout: "2 days",
          },
        }),
      },
      {
        slug: "talk",
        name: "Talk",
        workflow: workflow({
          id: "talk",
          uses: { type: "skill", skill: "comms.converse" },
          input: {
            to: { contactId: "{{trigger.contactId}}" },
            channel: "email",
            goal: "Get the items needed for this request.",
            result: {
              type: "object",
              properties: { items: { type: "array", items: { type: "string" } } },
              required: ["items"],
            },
            opening: "Ask which items they need.",
            confirm: false,
            about: ["{{trigger.request}}"],
          },
        }),
      },
    ],
    people: [{ role: "vendor", description: "Sells things", required: false }],
  } as AgentBundleInput);
}

describe.skipIf(!h)("the daily limit on reaching one person", () => {
  const H = h as ApiHarness;
  const A = () => H.A.tenantId;
  let agentId = "";
  const ids: Record<string, string> = {};
  const appDeps = {
    ...defaultDeps,
    openDb: () => ({ db: H.db, close: async () => {} }),
    instances: () => H.instances,
    objects: () => H.objects,
    extractionTransport: () => H.extraction.transport,
  };
  const deps = (transport = new FakeModel()) => ({
    db: H.db,
    platform: H.platform,
    transport,
    instances: H.instances,
    credentials: credentialsFor(H.db, { current: ENCRYPTION_KEY }),
  });
  const sentTo = async (to: string) =>
    (await Promise.all(google.sent.map((s) => readSentEmail(s.message as string)))).filter((m) =>
      m.to.includes(to),
    );

  let mails = 0;
  /** An email to `to` from `from`; `proven`: Cloudflare's SPF pass for the sender. */
  async function mail(to: string, from: string, text: string, proven = true) {
    mails++;
    const raw = new TextEncoder().encode(
      [
        ...(proven
          ? [`Authentication-Results: mx.cloudflare.net; spf=pass smtp.mailfrom=${from}`]
          : []),
        `From: <${from}>`,
        `To: ${to}`,
        "Subject: Re: limit",
        `Message-ID: <${mails}-limit@reply.example>`,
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
      appDeps,
    );
    await Promise.all(pending);
  }

  async function startRun(slug: string, contactId: string, request: string) {
    const before = [...H.instances.started.keys()];
    const res = await H.call(OPERATOR, "POST", `/api/ops/agents/${agentId}/run`, {
      workflow: slug,
      input: { contactId, request },
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    await H.settle();
    const params = [...H.instances.started.entries()].find(([k]) => !before.includes(k))?.[1];
    if (!params) throw new Error("no run started");
    return params;
  }

  /** Today's reach-outs up to the cap (25), already ended, in `runId`. */
  async function fill(contactId: string, runId: string, agentVersionId: string) {
    await H.t.db.insert(reachOut).values(
      Array.from({ length: 25 }, (_, i) => ({
        tenantId: A(),
        agentId,
        agentVersionId,
        runId,
        nodeId: `earlier-${contactId}-${i}`,
        contactId,
        subject: `earlier-${i}`,
        purpose: "Earlier",
        urgency: "normal",
        plan: {},
        status: "ended" as const,
        outcome: "no_reply" as const,
        endedAt: new Date(),
      })),
    );
  }

  const rowsOf = (runId: string) => H.t.db.select().from(reachOut).where(eq(reachOut.runId, runId));
  const noticesTo = (contactId: string) =>
    H.t.db
      .select()
      .from(reachOut)
      .where(and(eq(reachOut.contactId, contactId), like(reachOut.subject, "limit:%")));
  const output = async (runId: string, nodeId: string) => {
    const [row] = await H.t.db
      .select()
      .from(stepRun)
      .where(and(eq(stepRun.runId, runId), eq(stepRun.nodeId, nodeId)));
    return j(row?.output);
  };
  const resolve = async (type: string, decision: "approve" | "reject") => {
    const items = j((await H.call(admin("a"), "GET", "/api/inbox")).json).items;
    const item = items.find((i: { id: string }) => `inbox-${i.id.replace(/-/g, "")}` === type);
    const ok = await H.call(admin("a"), "POST", `/api/inbox/${item.id}/resolve`, { decision });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    return H.instances.events.find((e) => e.event.type === type)?.event.payload;
  };

  beforeAll(async () => {
    const quiet = await H.call(OPERATOR, "PUT", `/api/ops/clients/${A()}/messaging`, {
      quietHours: quietNever(),
    });
    expect(quiet.status).toBe(200);
    await H.call(OPERATOR, "PUT", `/api/ops/clients/${A()}/connectors`, { offered: ["gmail"] });
    const g = await H.call(admin("a"), "POST", "/api/connections/gmail/authorize");
    const state = new URL(j(g.json).redirectUrl).searchParams.get("state") ?? "";
    const done = await H.call(admin("a"), "POST", "/api/connections/gmail/callback", {
      params: { code: google.issueCode({ address: MAILBOX }), state },
    });
    expect(done.status, JSON.stringify(done.json)).toBe(200);
    const gmail = j(done.json).connection.connection.id;
    // Replies come back to the client's reply addresses (its forwarding address's domain).
    expect((await H.call(admin("a"), "GET", "/api/connections/upload/forwarding")).status).toBe(
      200,
    );
    for (const [key, name, email, consent] of [
      ["dana", "Dana Vend", DANA, true],
      ["eli", "Eli Supply", ELI, true],
      ["gus", "Gus Noconsent", "gus@vendor.example", false],
      ["hal", "Hal Optout", "hal@vendor.example", true],
    ] as const) {
      const made = await H.call(admin("a"), "POST", "/api/contacts", {
        name,
        email,
        ...(consent ? { consent: { channels: ["email"], source: "asked us to write" } } : {}),
      });
      expect(made.status, JSON.stringify(made.json)).toBe(200);
      ids[key] = j(made.json).contact.id;
    }
    await H.t.db
      .update(contact)
      .set({ optedOutAt: new Date(), optOutSource: "manual" })
      .where(eq(contact.id, ids.hal as string));
    const created = await H.call(OPERATOR, "POST", `/api/ops/clients/${A()}/agents`, {
      slug: "buyer",
      bundle: bundle(),
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    expect(j(created.json).errors ?? []).toEqual([]);
    agentId = j(created.json).agent.id;
    const pub = await publishStored(H, A(), agentId, j(created.json).version.id);
    expect(pub.status, JSON.stringify(pub.json)).toBe(200);
    const ch = await H.call(OPERATOR, "PUT", `/api/ops/agents/${agentId}/channels`, {
      channels: { email: gmail },
    });
    expect(ch.status, JSON.stringify(ch.json)).toBe(200);
    await H.t.db
      .update(agent)
      .set({ runStatus: "active", stage: "live" })
      .where(eq(agent.id, agentId));
  });

  it("holds a message at the cap, emails one notice a day, and sends it at a proven RESET", async () => {
    const dana = ids.dana as string;
    const first = await startRun("reach", dana, "PO-1");
    await fill(dana, first.runId, first.agentVersionId);
    const midnight = nextUtcMidnight(new Date()).toISOString();

    // A capped message is opened as usual, held until midnight UTC, and Dana gets the notice.
    const second = await startRun("reach", dana, "PO-2");
    const rejecting = new FakeWorkflowStep(async (_name, type) => {
      expect(type.startsWith("inbox-")).toBe(true);
      const [held] = await rowsOf(second.runId);
      expect(held).toMatchObject({ status: "awaiting_approval", attempts: [] });
      expect(held?.nextAttemptAt?.toISOString()).toBe(midnight);
      const notices = await sentTo(DANA);
      expect(notices).toHaveLength(1);
      expect(notices[0]?.from).toBe(MAILBOX);
      expect(notices[0]?.subject).toMatch(/^We've reached today's limit for contacting you · Ref/);
      expect(unsigned(notices[0]?.text)?.trim()).toMatch(
        /^We've reached our limit for contacting you today on behalf of .+\. If you'd like us to continue, reply RESET\. Otherwise we'll pick this up tomorrow\.$/,
      );
      expect(notices[0]?.replyTo[0]).toMatch(/^r-[a-z2-7]{26}\+[a-z2-7]{34}@/);
      return resolve(type, "reject");
    });
    expect(await executeRun(deps(), second, cloudflareStepRunner(rejecting))).toMatchObject({
      status: "cancelled",
      reason: "rejected",
    });

    // A second capped message the same day: held, and no second notice.
    const step = new FakeWorkflowStep(async (_name, type) => {
      const woke = () => H.instances.events.find((e) => e.event.type === type)?.event.payload;
      if (type.startsWith("inbox-")) {
        expect(await sentTo(DANA)).toHaveLength(1);
        expect(await noticesTo(dana)).toHaveLength(1);
        return resolve(type, "approve");
      }
      const [held] = (await rowsOf(first.runId)).filter((r) => r.nodeId === "reach");
      expect(held).toMatchObject({ status: "open", attempts: [] });
      expect(held?.nextAttemptAt?.toISOString()).toBe(midnight);
      const [notice] = await noticesTo(dana);
      const tag = j(notice?.plan).replyTag as string;
      const replyAddress = (await sentTo(DANA))[0]?.replyTo[0] as string;
      expect(replyAddress).toContain(tag);

      // RESET from a stranger, unproven from Dana, or from Dana's colleague: nothing changes.
      await mail(replyAddress, "mallory@evil.example", "RESET");
      await mail(replyAddress, DANA, "RESET", false);
      await mail(replyAddress, "sam@vendor.example", "RESET");
      const [still] = await noticesTo(dana);
      expect(still).toMatchObject({ status: "open", reason: null });
      const [waiting] = (await rowsOf(first.runId)).filter((r) => r.nodeId === "reach");
      expect(waiting?.nextAttemptAt?.toISOString()).toBe(midnight);
      await reachOutTick(reachDepsFor(deps()), A(), new Date());
      expect(await sentTo(DANA)).toHaveLength(1);

      // Dana's own proven RESET: the count starts over and the cron sends what was held.
      await mail(replyAddress, DANA, "Reset\n\nThanks");
      const [reset] = await noticesTo(dana);
      expect(reset).toMatchObject({ status: "ended", outcome: "replied", reason: RESET_REASON });
      expect(await withTenant(H.db, A(), (tx) => dailyCount(tx, A(), dana, new Date()))).toBe(0);
      await reachOutTick(reachDepsFor(deps()), A(), new Date());
      const sent = await sentTo(DANA);
      expect(sent.map((m) => unsigned(m.text)?.trim())).toEqual([
        expect.stringMatching(/reply RESET/),
        ASK,
      ]);
      // Dana answers the message itself: the step ends as replied.
      await mail(sent[1]?.replyTo[0] as string, DANA, "Yes, Friday works");
      return woke();
    });
    expect(await executeRun(deps(), first, cloudflareStepRunner(step))).toEqual(ended());
    expect(await output(first.runId, "reach")).toMatchObject({
      outcome: "replied",
      reply: { text: "Yes, Friday works" },
    });
    expect(await noticesTo(dana)).toHaveLength(1);
  });

  it("refuses as before when the cap is not the only reason", async () => {
    for (const [key, outcome] of [
      ["gus", "not_allowed"],
      ["hal", "opted_out"],
    ] as const) {
      const id = ids[key] as string;
      const params = await startRun("reach", id, `PO-${key}`);
      await fill(id, params.runId, params.agentVersionId);
      // The step's own sign-off of its output, as for any refusal.
      const step = new FakeWorkflowStep(async (_name, type) => resolve(type, "approve"));
      expect(await executeRun(deps(), params, cloudflareStepRunner(step))).toEqual(ended());
      expect(await output(params.runId, "reach")).toMatchObject({ outcome, attempts: 0 });
      expect(await noticesTo(id)).toEqual([]);
      const rows = (await rowsOf(params.runId)).filter((r) => r.nodeId === "reach");
      expect(rows).toMatchObject([{ status: "ended", outcome, nextAttemptAt: null }]);
    }
    expect(await sentTo("gus@vendor.example")).toEqual([]);
    expect(await sentTo("hal@vendor.example")).toEqual([]);
  });

  it("holds a conversation's first message the same way; another reply is only kept", async () => {
    const eli = ids.eli as string;
    const params = await startRun("talk", eli, "REQ-9");
    await fill(eli, params.runId, params.agentVersionId);
    const midnight = nextUtcMidnight(new Date());
    const OPENING = "Hi Eli, which items do you need?";
    const model = new FakeModel([
      turn({ action: "ask", message: OPENING }),
      turn({ action: "done", result: ITEMS }),
    ]);
    const step = new FakeWorkflowStep(async (_name, type) => {
      const woke = () => H.instances.events.find((e) => e.event.type === type)?.event.payload;
      if (type.startsWith("inbox-")) {
        expect((await sentTo(ELI)).map((m) => unsigned(m.text)?.trim())).toEqual([
          expect.stringMatching(/reply RESET/),
        ]);
        return resolve(type, "approve");
      }
      const [m1] = (await rowsOf(params.runId)).filter((r) => r.subject.startsWith("converse:"));
      expect(m1).toMatchObject({ status: "open", attempts: [] });
      expect(m1?.nextAttemptAt?.toISOString()).toBe(midnight.toISOString());
      // Its wait for a reply starts when it goes.
      expect(m1?.dueAt?.getTime()).toBeGreaterThan(midnight.getTime());
      // Eli writes back something other than RESET: kept in the thread, nothing sent.
      const notice = (await sentTo(ELI))[0];
      await mail(notice?.replyTo[0] as string, ELI, "What is this about?");
      const [answered] = await noticesTo(eli);
      expect(answered).toMatchObject({ status: "ended", outcome: "replied", reason: null });
      expect(answered?.subject).toBe(limitNoticeSubject(new Date()));
      const thread = j(
        (await H.call(admin("a"), "GET", `/api/contacts/${eli}/messages`)).json,
      ).items;
      expect(
        thread.some(
          (m: { direction: string; text: string }) =>
            m.direction === "in" && m.text.includes("What is this about?"),
        ),
      ).toBe(true);
      await reachOutTick(reachDepsFor(deps()), A(), new Date());
      expect(await sentTo(ELI)).toHaveLength(1);
      // At midnight UTC the count resets and the cron sends it.
      await reachOutTick(reachDepsFor(deps()), A(), new Date(midnight.getTime() + 60_000));
      const sent = await sentTo(ELI);
      expect(sent.map((m) => unsigned(m.text)?.trim())).toEqual([
        expect.stringMatching(/reply RESET/),
        OPENING,
      ]);
      await mail(sent[1]?.replyTo[0] as string, ELI, "Just the birch ply");
      return woke();
    });
    expect(await executeRun(deps(model), params, cloudflareStepRunner(step))).toEqual(ended());
    expect(await output(params.runId, "talk")).toMatchObject({
      outcome: "completed",
      result: ITEMS,
    });
  });
});
