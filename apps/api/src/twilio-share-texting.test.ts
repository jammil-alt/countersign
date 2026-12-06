// Go-live tests (owner, 2026-12-06): staging's Sandbox texts under another client's approved US
// campaign. Its numbers move into that client's subaccount and Messaging Service, and its
// connection takes that subaccount's credentials; only the Sandbox, only on staging.

import { generateEncryptionKey, TWILIO_MESSAGING_API } from "@countersign/connectors";
import { FAKE_TWILIO_MAIN, fakeTwilio } from "@countersign/connectors/testing";
import { connection, connectionChange, membership, tenant, withTenant } from "@countersign/db";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiHarness, OPERATOR } from "./api.test-helper";
import { closeRetiredTwilio } from "./messaging/close";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
type J = any;

const twilio = fakeTwilio();
const env = {
  ENCRYPTION_KEY: generateEncryptionKey(),
  APP_ORIGIN: "https://app.mezonas.test",
  TWILIO_ACCOUNT_SID: FAKE_TWILIO_MAIN.accountSid,
  TWILIO_AUTH_TOKEN: FAKE_TWILIO_MAIN.authToken,
};
const h = await createApiHarness({ env, fetch: twilio.fetch });
afterAll(() => h?.close());

const basic = (sid: string, token: string) => `Basic ${btoa(`${sid}:${token}`)}`;

describe.skipIf(!h)("the Sandbox texting under another client's campaign", () => {
  const H = h as NonNullable<typeof h>;
  let sandbox = "";
  let sourceSub = "";
  let sourceToken = "";
  let service = "";
  let sandboxNumber = "";
  let secondNumber = "";
  const ops = (id: string, path = "") => `/api/ops/clients/${id}/messaging${path}`;
  const share = (body: unknown) => H.call(OPERATOR, "POST", ops(sandbox, "/share-texting"), body);

  async function stored(tenantId: string): Promise<J> {
    return withTenant(H.t.db, tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(connection)
        .where(and(eq(connection.tenantId, tenantId), eq(connection.connector, "twilio")));
      return row;
    });
  }

  beforeAll(async () => {
    const [row] = await H.t.db
      .insert(tenant)
      .values({ name: "Sandbox", settings: { sandbox: true } })
      .returning();
    if (!row) throw new Error("no sandbox");
    sandbox = row.id;
    await H.t.db
      .insert(membership)
      .values({ tenantId: sandbox, userId: H.operator, role: "operator" });

    // The source (client A): a subaccount, a number and an approved campaign on its service.
    const a = await H.call(OPERATOR, "POST", ops(H.A.tenantId, "/twilio"));
    expect(a.status, JSON.stringify(a.json)).toBe(200);
    sourceSub = (a.json as J).setup.twilio.subaccountSid;
    sourceToken = twilio.accounts.get(sourceSub)?.token ?? "";
    const bought = await H.call(OPERATOR, "POST", ops(H.A.tenantId, "/numbers"), {
      phoneNumber: "+15125550101",
    });
    expect(bought.status, JSON.stringify(bought.json)).toBe(200);
    const svc = await twilio.fetch(`${TWILIO_MESSAGING_API}/Services`, {
      method: "POST",
      headers: {
        authorization: basic(sourceSub, sourceToken),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: "FriendlyName=Source&UseInboundWebhookOnNumber=true",
    });
    service = JSON.parse(await svc.text()).sid;
    const src = await stored(H.A.tenantId);
    await withTenant(H.t.db, H.A.tenantId, (tx) =>
      tx
        .update(connection)
        .set({
          config: {
            ...src.config,
            a2p: {
              ...src.config.a2p,
              brandSid: `BN${"a".repeat(32)}`,
              messagingServiceSid: service,
              brandStatus: "APPROVED",
              campaignStatus: "VERIFIED",
              status: "approved",
              checkedAt: new Date().toISOString(),
            },
          },
        })
        .where(eq(connection.id, src.id)),
    );

    // The Sandbox: its own subaccount and a number, no registration.
    const s = await H.call(OPERATOR, "POST", ops(sandbox, "/twilio"));
    expect(s.status, JSON.stringify(s.json)).toBe(200);
    const sb = await H.call(OPERATOR, "POST", ops(sandbox, "/numbers"), {
      phoneNumber: "+15125550102",
    });
    expect(sb.status, JSON.stringify(sb.json)).toBe(200);
    sandboxNumber = (sb.json as J).setup.twilio.numbers[0].sid;
    const sb2 = await H.call(OPERATOR, "POST", ops(sandbox, "/numbers"), {
      phoneNumber: "+17375550103",
    });
    expect(sb2.status, JSON.stringify(sb2.json)).toBe(200);
    secondNumber = (sb2.json as J).setup.twilio.numbers.find(
      (n: J) => n.phoneNumber === "+17375550103",
    ).sid;
  });

  it("refuses a client that isn't the Sandbox", async () => {
    const r = await H.call(OPERATOR, "POST", ops(H.B.tenantId, "/share-texting"), {
      fromClient: H.A.tenantId,
      reason: "go-live tests",
    });
    expect(r.status).toBe(403);
  });

  it("refuses a source whose texting isn't approved", async () => {
    const r = await share({ fromClient: H.B.tenantId, reason: "go-live tests" });
    expect(r.status).toBe(409);
  });

  it("refuses while a Sandbox number is a WhatsApp sender", async () => {
    const path = ops(sandbox, `/numbers/${secondNumber}/whatsapp`);
    expect((await H.call(OPERATOR, "PUT", path, { enabled: true })).status).toBe(200);
    const r = await share({ fromClient: H.A.tenantId, reason: "go-live tests" });
    expect(r.status).toBe(409);
    expect((await H.call(OPERATOR, "PUT", path, { enabled: false })).status).toBe(200);
  });

  it("moves the Sandbox's numbers into the source's campaign and texts from there", async () => {
    const before = await stored(sandbox);
    // An earlier try that stopped part way had moved one number already.
    const moved = twilio.numbers.get(secondNumber);
    if (moved) moved.account_sid = sourceSub;
    const r = await share({ fromClient: H.A.tenantId, reason: "go-live tests" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const setup = (r.json as J).setup.twilio;
    expect(setup.subaccountSid).toBe(sourceSub);
    expect(setup.a2p.status).toBe("approved");
    expect(setup.a2p.messagingServiceSid).toBe(service);

    // Twilio: the number is in the source's subaccount and its service, webhooks unchanged.
    expect(twilio.numbers.get(sandboxNumber)?.account_sid).toBe(sourceSub);
    expect(twilio.numbers.get(secondNumber)?.account_sid).toBe(sourceSub);
    const inService = await twilio.fetch(
      `${TWILIO_MESSAGING_API}/Services/${service}/PhoneNumbers`,
      {
        headers: { authorization: basic(sourceSub, sourceToken) },
      },
    );
    const sids = JSON.parse(await inService.text()).phone_numbers.map((p: J) => p.sid);
    expect(sids).toEqual(expect.arrayContaining([sandboxNumber, secondNumber]));

    // Ours: the Sandbox's connection keeps its own webhooks, now with the source's subaccount.
    const after = await stored(sandbox);
    expect(after.externalAccountId).toBe(sourceSub);
    expect(after.config.webhooks).toEqual(before.config.webhooks);
    expect(after.config.sharedTexting.previousSubaccountSid).toBe(before.config.subaccountSid);
    const changes = await withTenant(H.t.db, sandbox, (tx) =>
      tx.select().from(connectionChange).where(eq(connectionChange.connectionId, after.id)),
    );
    expect(changes.map((c) => (c.change as J).kind)).toContain("texting_shared");

    // Its numbers still read back through its new credentials.
    const avail = await H.call(OPERATOR, "GET", ops(sandbox, "/numbers/available?country=US"));
    expect(avail.status, JSON.stringify(avail.json)).toBe(200);
  });

  it("is done once", async () => {
    const r = await share({ fromClient: H.A.tenantId, reason: "again" });
    expect(r.status).toBe(409);
  });

  it("closes nothing at Twilio when the Sandbox is retired", async () => {
    // The Sandbox can't be retired from the back office; the hourly pass is guarded anyway.
    await H.t.db.update(tenant).set({ retiredAt: new Date() }).where(eq(tenant.id, sandbox));
    const done = await closeRetiredTwilio(H.t.db, { env: H.env, fetch: twilio.fetch }, new Date());
    expect(done).toEqual([{ tenantId: sandbox, released: 0, closed: true }]);
    expect(twilio.accounts.get(sourceSub)?.status ?? "active").toBe("active");
    expect(twilio.numbers.get(sandboxNumber)?.account_sid).toBe(sourceSub);
  });
});
