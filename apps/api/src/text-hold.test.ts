// Texts held for a moment before an agent hears of them (owner, 2026-11-30; staging R-2754a4 and
// R-e357ff): a texted photo is filed as a document, and a person's photo and words sent as two
// texts start one run with both. Through the running app against the fake Twilio with media, and
// the release itself at chosen times.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createTwilioConnector, formEncode, generateEncryptionKey } from "@countersign/connectors";
import { FAKE_TWILIO_MAIN, fakeTwilio } from "@countersign/connectors/testing";
import { AgentBundle, type AgentBundleInput, needsConversion } from "@countersign/core";
import { agent, contact, document, event, rawRecord, withTenant } from "@countersign/db";
import { DEFAULT_FIXTURE_DIR } from "@countersign/llm/node";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ApiHarness, createApiHarness, OPERATOR } from "./api.test-helper";
import { quietNever } from "./quiet-hours.test-helper";
import {
  holdText,
  releaseHeldTexts,
  TEXT_HOLD_ENTITY,
  TEXT_HOLD_MS,
  TEXT_HOLD_RELEASED_ENTITY,
} from "./triggers/text-hold";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;
/** The kept message an `inbound.message` names. */
const idOf = (payload: unknown) => String((payload as { rawRecordId?: unknown })?.rawRecordId);

const ENCRYPTION_KEY = generateEncryptionKey();
const ORIGIN = "https://app.mezonas.test";
const twilio = fakeTwilio();
const DANA = "+15555550131";
const PHOTO = new Uint8Array(
  readFileSync(resolve(DEFAULT_FIXTURE_DIR, "..", "invoices", "cedar-ridge-7731.png")),
);

const h = await createApiHarness({
  connectors: () => [createTwilioConnector({ fetch: twilio.fetch })],
  env: {
    ENCRYPTION_KEY,
    APP_ORIGIN: ORIGIN,
    TWILIO_ACCOUNT_SID: FAKE_TWILIO_MAIN.accountSid,
    TWILIO_AUTH_TOKEN: FAKE_TWILIO_MAIN.authToken,
  },
  fetch: twilio.fetch,
});
afterAll(() => h?.close());

function bundle(): AgentBundle {
  return AgentBundle.parse({
    schemaVersion: 1,
    definition: {
      schemaVersion: 2,
      identity: { name: "Receipts", role: "books receipts", mission: "keep the books tidy" },
      kind: "functional",
      model: { id: "claude-opus-5-5", maxTokens: 1024 },
      instructions: "Only do what the workflow says.",
      skills: [],
      extraTools: [],
      canCommand: [],
      permissions: { mode: "suggest_only" },
      budgets: { maxSteps: 4, maxCostUsd: "0.10" },
      memory: { enabled: false },
    },
    workflows: [
      {
        slug: "main",
        name: "Main",
        workflow: {
          schemaVersion: 5,
          triggers: [
            {
              id: "msg",
              on: { type: "message", channels: ["sms"], from: { relationships: ["employee"] } },
            },
          ],
          outputs: [{ id: "out-done", name: "Done", kind: "nothing" }],
          steps: [{ id: "end", kind: "end", name: "Done", outputs: ["out-done"] }],
        },
      },
    ],
  } as AgentBundleInput);
}

describe.skipIf(!h)("texts held a moment before an agent hears of them", () => {
  const H = h as ApiHarness;
  const A = () => H.A.tenantId;
  const ops = (path = "") => `/api/ops/clients/${A()}${path}`;
  let setup: ReturnType<typeof j> = null;
  let number = "";
  let agentId = "";
  let danaId = "";

  async function textIn(
    body: string,
    media: NonNullable<Parameters<typeof twilio.inbound>[0]["media"]> = [],
  ) {
    const msg = await twilio.inbound({
      account: setup.twilio.subaccountSid,
      from: DANA,
      to: number,
      body,
      url: setup.webhooks.messages,
      channel: "sms",
      media,
    });
    const res = await H.call(
      null,
      "POST",
      setup.webhooks.messages.replace(ORIGIN, ""),
      formEncode(msg.params),
      {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature": msg.signature,
      },
    );
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    await H.settle();
    return msg;
  }

  const inboundEvents = () =>
    H.t.db
      .select()
      .from(event)
      .where(and(eq(event.tenantId, A()), eq(event.type, "inbound.message")));

  beforeAll(async () => {
    await H.call(OPERATOR, "PUT", ops("/messaging"), { quietHours: quietNever() });
    await H.call(OPERATOR, "POST", ops("/messaging/twilio"));
    const bought = await H.call(OPERATOR, "POST", ops("/messaging/numbers"), {
      phoneNumber: "+15125550101",
    });
    setup = j(bought.json).setup;
    number = setup.twilio.numbers[0].phoneNumber;
    const [dana] = await H.t.db
      .insert(contact)
      .values({ tenantId: A(), name: "Dana Whitfield", phone: DANA, relationship: "employee" })
      .returning();
    danaId = dana?.id as string;
    const created = await H.call(OPERATOR, "POST", ops("/agents"), {
      slug: "receipts",
      bundle: bundle(),
    });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    agentId = j(created.json).agent.id;
    await H.call(
      OPERATOR,
      "POST",
      `/api/ops/agents/${agentId}/versions/${j(created.json).version.id}/publish`,
    );
    await H.t.db.update(agent).set({ runStatus: "active" }).where(eq(agent.id, agentId));
  });

  it("files a texted photo as a document and starts one run with the words and the file", async () => {
    const msg = await textIn("Keystone receipt, 55 Twin Lane, company Visa", [
      { contentType: "image/png", bytes: PHOTO },
    ]);
    const [doc] = await H.t.db
      .select()
      .from(document)
      .where(and(eq(document.tenantId, A()), eq(document.filename, `mms-${msg.sid}-0.png`)));
    expect(doc).toBeDefined();
    const events = (await inboundEvents()).filter(
      (e) => (e.payload as { agentId: string }).agentId === agentId,
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toMatchObject({
      agentId,
      channel: "sms",
      contactId: danaId,
      documents: [doc?.id],
    });
    // The run reads the person's words from one kept message, named by the event.
    const [kept] = await H.t.db
      .select()
      .from(rawRecord)
      .where(eq(rawRecord.id, idOf(events[0]?.payload)));
    expect(kept?.payload).toMatchObject({
      agentId,
      channel: "sms",
      text: "Keystone receipt, 55 Twin Lane, company Visa",
    });
    expect([...H.instances.started.values()].filter((r) => r.agentId === agentId)).toHaveLength(1);
  });

  it("releases a person's photo and words sent as two texts in one run, after the hold", async () => {
    const at = new Date("2026-11-30T18:06:00.000Z");
    const twoTexts = await withTenant(H.db, A(), async (tx) => {
      const conn = setup.connectionId as string | undefined;
      const [any] = await tx
        .select({ id: rawRecord.connectionId })
        .from(rawRecord)
        .where(and(eq(rawRecord.tenantId, A()), eq(rawRecord.connector, "twilio")))
        .limit(1);
      const connectionId = conn ?? (any?.id as string);
      const texts = [
        { sid: "SM-photo-1", text: "", at },
        { sid: "SM-words-1", text: "For 55 Twin Lane, company Visa", at: new Date(+at + 8000) },
      ];
      for (const t of texts) {
        const [raw] = await tx
          .insert(rawRecord)
          .values({
            tenantId: A(),
            connectionId,
            connector: "twilio",
            entityType: "Message",
            externalId: t.sid,
            externalVersion: null,
            payload: { direction: "in", channel: "sms", from: DANA, to: number, text: t.text },
            syncedAt: t.at,
          })
          .returning();
        await holdText(tx, {
          tenantId: A(),
          connectionId,
          agentId,
          contactId: danaId,
          rawRecordId: raw?.id as string,
          sid: t.sid,
          wanted: [],
          now: t.at,
        });
      }
      return texts;
    });
    const release = (sid: string, now: Date) =>
      withTenant(H.db, A(), (tx) =>
        releaseHeldTexts(tx, { tenantId: A(), sid, now, registry: H.platform.events }),
      );
    // The photo's own job leaves it to the newer text's.
    expect(await release("SM-photo-1", new Date(+at + 70_000))).toEqual({ status: "newer" });
    // Within the hold after the last text: wait.
    expect(await release("SM-words-1", new Date(+at + 9000))).toMatchObject({ status: "wait" });
    // Past it: one release with both texts' words, oldest first.
    const done = await release("SM-words-1", new Date(+at + 8000 + TEXT_HOLD_MS + 1));
    expect(done.status).toBe("released");
    const ev = done.status === "released" ? done.events : [];
    expect(ev).toHaveLength(1);
    const [kept] = await H.t.db
      .select()
      .from(rawRecord)
      .where(eq(rawRecord.id, idOf(ev[0]?.payload)));
    expect(kept?.payload).toMatchObject({
      text: "For 55 Twin Lane, company Visa",
      texts: twoTexts.map((t) => ({ sid: t.sid })),
    });
    // Released once: again, nothing.
    expect(await release("SM-words-1", new Date(+at + 200_000))).toEqual({ status: "nothing" });
    const marks = await H.t.db
      .select()
      .from(rawRecord)
      .where(and(eq(rawRecord.tenantId, A()), eq(rawRecord.entityType, TEXT_HOLD_RELEASED_ENTITY)));
    const holds = await H.t.db
      .select()
      .from(rawRecord)
      .where(and(eq(rawRecord.tenantId, A()), eq(rawRecord.entityType, TEXT_HOLD_ENTITY)));
    expect(marks.length).toBe(holds.length);
  });

  it("knows an iPhone's HEIC photo as one to convert", () => {
    expect(needsConversion("image/heic")).toBe(true);
    expect(needsConversion("image/HEIF; x=1")).toBe(true);
    expect(needsConversion("image/heic-sequence")).toBe(true);
    expect(needsConversion("image/jpeg")).toBe(false);
  });
});
