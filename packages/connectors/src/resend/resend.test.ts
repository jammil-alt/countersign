// The resend connector against the fake: resend.send checks the contact in code before Resend is
// called, sends from the connection's address with a tagged reply-to, once per idempotency key;
// provisioning makes a domain with DNS records and a sending key restricted to it; replies are
// parsed to their own words.
import { describe, expect, it } from "vitest";
import type { ConnectionRef } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import { captureBefore, executeWrite } from "../invoke";
import { noopLogger } from "../logger";
import { utf8 } from "../runtime";
import { parseReplyEmail, replyText } from "../upload/forwarding";
import { FAKE_RESEND_MAIN, fakeResend } from "./fake";
import {
  createDomain,
  createResendConnector,
  createSendingKey,
  EMAIL_SEND_TOOL,
  EmailBlockedError,
  type EmailServices,
  fromAddress,
  ResendConfig,
  redirectedReply,
  senderName,
  sendReplyTag,
  signedText,
  taggedReplyTo,
} from "./index";

const CONN: ConnectionRef = {
  id: "0192f7a0-0000-7000-8000-000000000001",
  tenantId: "0192f7a0-0000-7000-8000-0000000000aa",
  connector: "resend",
  status: "connected",
  externalAccountId: "mail.mezonas.test",
  config: {
    sendingDomain: "mail.mezonas.test",
    localPart: "orders",
    fromName: "Shop orders",
    replyTo: "shop-abc-secret@in.mezonas.test",
  },
  permissions: {},
};

function services(agreed: boolean) {
  const recorded: unknown[] = [];
  const sent = new Map<string, Awaited<ReturnType<EmailServices["sentFor"]>>>();
  const s: EmailServices = {
    async checkSend({ to }) {
      if (to !== "pat@shop.example") return { ok: false, message: "not a contact" };
      return agreed
        ? { ok: true, contact: { id: "c1", name: "Pat Lee" } }
        : { ok: false, message: "this contact hasn't agreed to email" };
    },
    async sentFor(key) {
      return sent.get(key) ?? null;
    },
    async recordOutbound(m) {
      recorded.push(m);
      sent.set(m.idempotencyKey, m.output);
    },
  };
  return { s, recorded };
}

describe("resend connector", () => {
  it("sends from the client's address, once per key, with a tagged reply-to", async () => {
    const resend = fakeResend();
    const key = await createSendingKey(resend.fetch, FAKE_RESEND_MAIN.apiKey, {
      name: "client",
      domainId: null,
    });
    const connector = createResendConnector({ fetch: resend.fetch });
    const { s, recorded } = services(true);
    const ctx = {
      tenantId: CONN.tenantId,
      connection: CONN,
      credentials: memoryCredentials({ apiKey: key }),
      logger: noopLogger,
      now: () => new Date("2026-11-04T15:00:00.000Z"),
      services: { email: s },
    };
    const input = {
      to: "Pat@Shop.example",
      subject: "Friday's delivery",
      text: "Can you confirm Friday?",
      replyTag: "0192f7a0000070008000000000000001",
    };
    const before = await captureBefore(connector, EMAIL_SEND_TOOL, input, ctx);
    expect(before.before).toEqual({
      contact: { id: "c1", name: "Pat Lee" },
      to: "pat@shop.example",
      from: "orders@mail.mezonas.test",
    });
    const w = { ...ctx, idempotencyKey: "run:reach:reach:0" };
    const r = await executeWrite(connector, EMAIL_SEND_TOOL, input, w);
    expect(r.output).toMatchObject({
      to: "pat@shop.example",
      from: "orders@mail.mezonas.test",
      replyTo: "shop-abc-secret+0192f7a0000070008000000000000001@in.mezonas.test",
      contactName: "Pat Lee",
    });
    expect(resend.emails).toHaveLength(1);
    expect(resend.emails[0]).toMatchObject({
      from: "Shop orders <orders@mail.mezonas.test>",
      to: ["pat@shop.example"],
      idempotencyKey: "run:reach:reach:0",
    });
    // A re-run with the same key returns the recorded email and sends nothing.
    await executeWrite(connector, EMAIL_SEND_TOOL, input, w);
    expect(resend.emails).toHaveLength(1);
    expect(recorded).toHaveLength(1);
  });

  it("waits out Resend's rate limit and sends once, with a timeout and no redirects", async () => {
    const resend = fakeResend();
    const key = await createSendingKey(resend.fetch, FAKE_RESEND_MAIN.apiKey, {
      name: "client",
      domainId: null,
    });
    const waits: number[] = [];
    const connector = createResendConnector({
      fetch: resend.fetch,
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    const { s, recorded } = services(true);
    const w = {
      tenantId: CONN.tenantId,
      connection: CONN,
      credentials: memoryCredentials({ apiKey: key }),
      logger: noopLogger,
      now: () => new Date("2026-11-04T15:00:00.000Z"),
      services: { email: s },
      idempotencyKey: "run:reach:reach:7",
    };
    const input = { to: "pat@shop.example", subject: "Friday", text: "Can you confirm Friday?" };
    // Another client's agent sent in the same second: Resend answers 429 twice.
    resend.rateLimited = 2;
    await executeWrite(connector, EMAIL_SEND_TOOL, input, w);
    expect(waits).toEqual([1000, 1000]);
    expect(resend.emails).toHaveLength(1);
    expect(recorded).toHaveLength(1);
    expect(resend.requests.every((r) => r.redirect === "manual" && r.signal)).toBe(true);

    // Still over the limit after the retries: the send fails as not sent, never as unconfirmed.
    resend.rateLimited = 10;
    const error = await executeWrite(connector, EMAIL_SEND_TOOL, input, {
      ...w,
      idempotencyKey: "run:reach:reach:8",
    }).catch((e) => e);
    expect(error).toMatchObject({ status: 429, notWritten: true });
    expect(resend.emails).toHaveLength(1);

    // A 5xx may have been sent: it is not marked as not sent.
    resend.rateLimited = 0;
    resend.failSends = 1;
    const failed = await executeWrite(connector, EMAIL_SEND_TOOL, input, {
      ...w,
      idempotencyKey: "run:reach:reach:9",
    }).catch((e) => e);
    expect(failed).toMatchObject({ status: 500, notWritten: false });
  });

  it("refuses a contact without email consent, before Resend is called", async () => {
    const resend = fakeResend();
    const connector = createResendConnector({ fetch: resend.fetch });
    const ctx = {
      tenantId: CONN.tenantId,
      connection: CONN,
      credentials: memoryCredentials({ apiKey: FAKE_RESEND_MAIN.apiKey }),
      logger: noopLogger,
      now: () => new Date(),
      services: { email: services(false).s },
      idempotencyKey: "k",
    };
    const input = { to: "pat@shop.example", subject: "Hi", text: "Hello" };
    await expect(captureBefore(connector, EMAIL_SEND_TOOL, input, ctx)).rejects.toThrow(
      "hasn't agreed to email",
    );
    await expect(executeWrite(connector, EMAIL_SEND_TOOL, input, ctx)).rejects.toBeInstanceOf(
      EmailBlockedError,
    );
    expect(resend.emails).toHaveLength(0);
  });

  it("makes a domain with DNS records and a key that sends only from it", async () => {
    const resend = fakeResend();
    const d = await createDomain(resend.fetch, FAKE_RESEND_MAIN.apiKey, "shop.example");
    expect(d.records.map((r) => r.type)).toEqual(["MX", "TXT"]);
    const key = await createSendingKey(resend.fetch, FAKE_RESEND_MAIN.apiKey, {
      name: "shop",
      domainId: d.id,
    });
    expect(resend.keys.get(key)).toBe("shop.example");
    // A sending key can't make domains.
    await expect(createDomain(resend.fetch, key, "other.example")).rejects.toThrow("403");
  });

  it("tags reply-to addresses and parses a reply to its own words", async () => {
    expect(taggedReplyTo("a-b-c@in.x", "abc123")).toBe("a-b-c+abc123@in.x");
    expect(taggedReplyTo(null, "abc123")).toBeNull();
    expect(replyText("Yes, Friday.\n\nOn Tue, Orders wrote:\n> Can you?")).toBe("Yes, Friday.");
    // Gmail's line above the quote, in each of the portal's languages.
    for (const line of [
      "El mar, 5 nov 2026 a las 15:00, Pat Lee (<pat.lee@gmail.test>) escribió:",
      "Le mar. 5 nov. 2026 à 15:00, Pat Lee <pat.lee@gmail.test> a écrit :",
      "Em ter., 5 de nov. de 2026 às 15:00, Pat Lee <pat.lee@gmail.test> escreveu:",
      "Il giorno mar 5 nov 2026 alle ore 15:00 Pat Lee <pat.lee@gmail.test> ha scritto:",
      "Am Di., 5. Nov. 2026 um 15:00 Uhr schrieb Pat Lee <pat.lee@gmail.test>:",
    ]) {
      expect(replyText(`Sí, el viernes.\n\n${line}\nHola`)).toBe("Sí, el viernes.");
    }
    // A sentence of the reply that happens to start alike stays.
    expect(replyText("El pedido llega el viernes.")).toBe("El pedido llega el viernes.");
    const raw = utf8(
      [
        "From: Pat <pat@shop.example>",
        "To: a-b-c+abc123@in.x",
        "Subject: Re: Friday",
        "In-Reply-To: <run.reach.0@mail.mezonas.test>",
        "References: <run.reach.0@mail.mezonas.test>",
        "Content-Type: text/plain",
        "",
        "Works for us.",
        "> quoted",
      ].join("\r\n"),
    );
    const r = await parseReplyEmail(raw);
    expect(r).toMatchObject({
      from: "pat@shop.example",
      inReplyTo: "<run.reach.0@mail.mezonas.test>",
      references: ["<run.reach.0@mail.mezonas.test>"],
      text: "Works for us.",
    });
  });
});

describe("a Sandbox redirect's reply tag (owner, 2026-11-29)", () => {
  const TAG = "abcdefghijklmnopqrstuvwxyz23456723";
  it("goes as addressed, with the step's own tag, when nothing redirects", () => {
    expect(redirectedReply(undefined, null)).toEqual({ replyTag: undefined, record: {} });
    expect(redirectedReply("ownTag1", null)).toEqual({ replyTag: "ownTag1", record: {} });
  });
  it("carries the redirect's tag on a plain send and records where it went", () => {
    expect(redirectedReply(undefined, { to: "me@realmail.co", replyTag: TAG })).toEqual({
      replyTag: TAG,
      record: { deliveredTo: "me@realmail.co", replyTag: TAG },
    });
  });
  it("keeps a reach-out's own tag: its reply answers the reach-out, as before", () => {
    expect(redirectedReply("ownTag1", { to: "me@realmail.co", replyTag: TAG })).toEqual({
      replyTag: "ownTag1",
      record: { deliveredTo: "me@realmail.co" },
    });
  });
});

// Staging, 2026-12-02: a send kept in the Sandbox (no delivery address) got no reply tag, so the
// persona's reply came back untagged and was dropped. It gets a plain send's own, as addressed.
describe("a plain send's own reply tag", () => {
  const services = {
    plainReplyTag: async (key: string) => `own-${key}`,
  } as unknown as EmailServices;
  const tagOf = (delivery: Parameters<typeof redirectedReply>[1], stepTag?: string) =>
    sendReplyTag(services, redirectedReply(stepTag, delivery), delivery, "k1");
  it("goes with a send as addressed and with a kept one, and their records keep it", async () => {
    const own = { replyTag: "own-k1", record: { replyTag: "own-k1" } };
    expect(await tagOf(null)).toEqual(own);
    expect(await tagOf({ keep: true })).toEqual(own);
  });
  it("leaves a redirect's tag and a reach-out's own as they are", async () => {
    expect(await tagOf({ to: "me@realmail.co", replyTag: "redir" })).toEqual({
      replyTag: "redir",
      record: { deliveredTo: "me@realmail.co", replyTag: "redir" },
    });
    expect(await tagOf({ keep: true }, "ownTag1")).toEqual({ replyTag: "ownTag1", record: {} });
  });
});

describe("the sender's name (owner, 2026-12-03)", () => {
  const config = ResendConfig.parse({ sendingDomain: "mail.mezonas.com", fromName: "Sandbox" });
  it("is the step's name for this email when given, else the connection's; the address stays", () => {
    expect(fromAddress(config, "Mae at Mezonas").header).toBe(
      "Mae at Mezonas <assistant@mail.mezonas.com>",
    );
    expect(fromAddress(config).header).toBe("Sandbox <assistant@mail.mezonas.com>");
    expect(fromAddress(config, ' "Mae" <x>\r\n').header).toBe("Mae x <assistant@mail.mezonas.com>");
  });
});

describe("the sender's name by recipient (owner, 2026-12-03)", () => {
  it("is the owner at Mezonas to the client's own people, at the client to anyone outside", () => {
    expect(senderName({ person: "Mae", client: "Acme Bank", internal: true })).toBe(
      "Mae at Mezonas",
    );
    expect(senderName({ person: "Mae", client: "Acme Bank", internal: false })).toBe(
      "Mae at Acme Bank",
    );
    expect(senderName({ person: "Mae", client: "", internal: false })).toBe("Mae at Mezonas");
    expect(senderName({ person: null, client: "Acme Bank", internal: false })).toBeNull();
    expect(senderName(null)).toBeNull();
  });
});

describe("a step's own email is signed (owner, 2026-12-04)", () => {
  it("ends with who sends it, once", () => {
    expect(signedText("Hi Wes,\n\nIt's on the list.\n\nThanks,", "Mae at Mezonas")).toBe(
      "Hi Wes,\n\nIt's on the list.\n\nThanks,\n\nMae at Mezonas",
    );
    expect(signedText("Thanks,\nMae at Mezonas\n", "Mae at Mezonas")).toBe(
      "Thanks,\nMae at Mezonas",
    );
    expect(signedText("Thanks,", null)).toBe("Thanks,");
  });

  it("signs a plain send by its sender, never a contact step's tagged one", async () => {
    const resend = fakeResend();
    const key = await createSendingKey(resend.fetch, FAKE_RESEND_MAIN.apiKey, {
      name: "client",
      domainId: null,
    });
    const connector = createResendConnector({ fetch: resend.fetch });
    const { s, recorded } = services(true);
    s.senderOf = async () => ({ person: "Mae", client: "Shop", internal: true });
    const ctx = {
      tenantId: CONN.tenantId,
      connection: CONN,
      credentials: memoryCredentials({ apiKey: key }),
      logger: noopLogger,
      now: () => new Date("2026-11-04T15:00:00.000Z"),
      services: { email: s },
    };
    const plain = { to: "pat@shop.example", subject: "Added", text: "Hi Pat,\n\nDone.\n\nThanks," };
    await executeWrite(connector, EMAIL_SEND_TOOL, plain, { ...ctx, idempotencyKey: "run:a:0" });
    expect(resend.emails[0]).toMatchObject({
      from: "Mae at Mezonas <orders@mail.mezonas.test>",
      text: "Hi Pat,\n\nDone.\n\nThanks,\n\nMae at Mezonas",
    });
    expect(recorded[0]).toMatchObject({ text: "Hi Pat,\n\nDone.\n\nThanks,\n\nMae at Mezonas" });
    const tagged = { ...plain, replyTag: "0192f7a0000070008000000000000001" };
    await executeWrite(connector, EMAIL_SEND_TOOL, tagged, { ...ctx, idempotencyKey: "run:b:0" });
    expect(resend.emails[1]).toMatchObject({ text: plain.text });
  });
});
