// §1.262: a client's WhatsApp sender, followed from Twilio's Senders API v2 (a fake here). ONLINE
// turns the number's switch on; online -> OFFLINE turns it off and tells people once; OFFLINE
// before it was ever online is normal and silent; a rejected display name is told; the check is
// the operator's, never the client admin's.

import { generateEncryptionKey } from "@countersign/connectors";
import { FAKE_TWILIO_MAIN, fakeTwilio } from "@countersign/connectors/testing";
import { connection, connectionChange, inboxItem, withTenant } from "@countersign/db";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, createApiHarness, OPERATOR } from "./api.test-helper";
import { A2P_CRON_MINUTE, a2pCronTick } from "./messaging/a2p";
import { WHATSAPP_SUBJECT } from "./messaging/whatsapp-senders";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
type J = any;

const twilio = fakeTwilio();
const h = await createApiHarness({
  env: {
    ENCRYPTION_KEY: generateEncryptionKey(),
    APP_ORIGIN: "https://app.mezonas.test",
    TWILIO_ACCOUNT_SID: FAKE_TWILIO_MAIN.accountSid,
    TWILIO_AUTH_TOKEN: FAKE_TWILIO_MAIN.authToken,
  },
  fetch: twilio.fetch,
});
afterAll(() => h?.close());

describe.skipIf(!h)("the WhatsApp sender", () => {
  const H = h as NonNullable<typeof h>;
  const A = () => H.A.tenantId;
  const ops = `/api/ops/clients/${H.A.tenantId}/messaging`;
  const NUMBER = "+15125550101";
  let sub = "";
  let sender = "";

  const setup = async () =>
    ((await H.call(OPERATOR, "GET", ops)).json as J).setup.twilio.numbers.find(
      (n: J) => n.phoneNumber === NUMBER,
    );
  const check = () => H.call(OPERATOR, "POST", `${ops}/whatsapp/check`);
  const notices = () =>
    H.t.db
      .select()
      .from(inboxItem)
      .where(and(eq(inboxItem.tenantId, A()), eq(inboxItem.subjectType, WHATSAPP_SUBJECT)));
  const open = async () => (await notices()).filter((i) => i.status === "open");
  const changes = async () =>
    (
      await withTenant(H.t.db, A(), (tx) =>
        tx.select().from(connectionChange).where(eq(connectionChange.tenantId, A())),
      )
    ).filter((c) => (c.change as J).kind === "whatsapp_sender" && (c.change as J).what);
  const set = (status: string, extra: Record<string, unknown> = {}) =>
    twilio.setWhatsAppSender({ account: sub, phoneNumber: NUMBER, status, ...extra });

  beforeAll(async () => {
    const p = await H.call(OPERATOR, "POST", `${ops}/twilio`);
    expect(p.status, JSON.stringify(p.json)).toBe(200);
    sub = (p.json as J).setup.twilio.subaccountSid;
    const b = await H.call(OPERATOR, "POST", `${ops}/numbers`, { phoneNumber: NUMBER });
    expect(b.status, JSON.stringify(b.json)).toBe(200);
  });

  it("leaves a number alone while Twilio lists no sender for it", async () => {
    const res = await check();
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const n = await setup();
    expect(n.whatsapp).toBe(false);
    expect(n.whatsappSender).toBeUndefined();
  });

  it("says nothing when the sender is OFFLINE and was never online", async () => {
    sender = set("OFFLINE");
    const n = (((await check()).json as J).setup.twilio.numbers as J[])[0];
    expect(n.whatsapp).toBe(false);
    expect(n.whatsappSender).toMatchObject({ sid: sender, status: "OFFLINE" });
    expect(await notices()).toHaveLength(0);
  });

  it("turns WhatsApp on when Twilio says ONLINE, and tells the operator and the client admin", async () => {
    set("ONLINE");
    const n = (((await check()).json as J).setup.twilio.numbers as J[])[0];
    expect(n.whatsapp).toBe(true);
    expect(n.whatsappSender).toMatchObject({ status: "ONLINE", wasOnline: true, quality: "GREEN" });
    const items = await open();
    expect(items.map((i) => i.assigneeRole).sort()).toEqual(["client_admin", "operator"]);
    expect(items.every((i) => i.title === `WhatsApp is ready on ${NUMBER}`)).toBe(true);
    expect(JSON.stringify(items.map((i) => [i.title, i.payload]))).not.toMatch(/XE[0-9a-f]{32}/);
    expect(await changes()).toHaveLength(2); // OFFLINE seen, then ONLINE
  });

  it("raises nothing new on a repeat poll, hourly or by hand", async () => {
    const before = (await notices()).length;
    const changed = (await changes()).length;
    const at = new Date(Date.UTC(2026, 11, 6, 14, A2P_CRON_MINUTE));
    await a2pCronTick(H.t.db, { env: H.env, fetch: twilio.fetch }, at);
    await check();
    expect((await notices()).length).toBe(before);
    expect((await changes()).length).toBe(changed);
    // The hourly pass ran (a manual check after it stamps its own time).
    expect((await setup()).whatsappSender.checkedAt).toBeTruthy();
  });

  it("turns WhatsApp off when an online sender goes OFFLINE, with Twilio's reasons, once", async () => {
    set("OFFLINE", { reasons: [{ code: "63112", message: "Business verification lapsed" }] });
    await check();
    await check();
    const n = await setup();
    expect(n.whatsapp).toBe(false);
    const items = await open();
    expect(items).toHaveLength(2);
    expect(items[0]?.title).toBe(`WhatsApp is off on ${NUMBER}`);
    expect(JSON.stringify(items[0]?.payload)).toContain("Business verification lapsed");
    // The older "ready" notices closed.
    const all = await notices();
    expect(all.filter((i) => i.status === "resolved")).toHaveLength(2);
  });

  it("turns it back on, and tells again, when Twilio says online again", async () => {
    set("ONLINE:UPDATING");
    await check();
    expect((await setup()).whatsapp).toBe(true);
    expect((await open()).map((i) => i.title)).toEqual([
      `WhatsApp is ready on ${NUMBER}`,
      `WhatsApp is ready on ${NUMBER}`,
    ]);
  });

  it("tells when Meta turns down the display name", async () => {
    set("ONLINE", { pendingDisplayNameStatus: "DECLINED" });
    await check();
    const items = await open();
    expect(items).toHaveLength(2);
    expect(items[0]?.title).toBe(`Meta turned down the WhatsApp display name for ${NUMBER}`);
    expect((await setup()).whatsapp).toBe(true);
  });

  it("doesn't overrule an operator who turned WhatsApp off on a working sender", async () => {
    const n = await setup();
    const off = await H.call(OPERATOR, "PUT", `${ops}/numbers/${n.sid}/whatsapp`, {
      enabled: false,
    });
    expect(off.status, JSON.stringify(off.json)).toBe(200);
    await check();
    const at = new Date(Date.UTC(2026, 11, 6, 14, A2P_CRON_MINUTE));
    await a2pCronTick(H.t.db, { env: H.env, fetch: twilio.fetch }, at);
    expect((await setup()).whatsapp).toBe(false);
    const on = await H.call(OPERATOR, "PUT", `${ops}/numbers/${n.sid}/whatsapp`, {
      enabled: true,
    });
    expect(on.status, JSON.stringify(on.json)).toBe(200);
  });

  it("turns it off when the sender is gone, and the hourly pass does it too", async () => {
    twilio.removeWhatsAppSender(sender);
    const at = new Date(Date.UTC(2026, 11, 6, 15, A2P_CRON_MINUTE));
    await a2pCronTick(H.t.db, { env: H.env, fetch: twilio.fetch }, at);
    const n = await setup();
    expect(n.whatsapp).toBe(false);
    expect(n.whatsappSender.status).toBe("GONE");
    expect((await open())[0]?.title).toBe(`WhatsApp is off on ${NUMBER}`);
  });

  it("keeps a hand-set switch when no sender was ever found", async () => {
    const [row] = await withTenant(H.t.db, A(), (tx) =>
      tx
        .select()
        .from(connection)
        .where(and(eq(connection.tenantId, A()), eq(connection.connector, "twilio"))),
    );
    const config = row?.config as J;
    await withTenant(H.t.db, A(), (tx) =>
      tx
        .update(connection)
        .set({
          config: {
            ...config,
            numbers: config.numbers.map((n: J) => {
              const { whatsappSender: _gone, ...rest } = n;
              return { ...rest, whatsapp: true };
            }),
          },
        })
        .where(eq(connection.id, row?.id as string)),
    );
    await check();
    expect((await setup()).whatsapp).toBe(true);
  });

  it("is the operator's: a client admin can't check", async () => {
    const res = await H.call(admin("a"), "POST", `${ops}/whatsapp/check`);
    expect(res.status).toBe(403);
  });

  it("needs the client's Twilio subaccount first", async () => {
    const res = await H.call(
      OPERATOR,
      "POST",
      `/api/ops/clients/${H.B.tenantId}/messaging/whatsapp/check`,
    );
    expect(res.status).toBe(409); // no Twilio subaccount for this client yet
  });
});
