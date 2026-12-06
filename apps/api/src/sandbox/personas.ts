// The Sandbox's personas (owner, 2026-11-30): its made-up people, played in tests. Each is a
// Sandbox contact with an example.com address and a 555-01xx number, and a line on who they are
// (the contact's notes). What the Sandbox sends them is kept (core `sandboxRedirect`: no delivery
// set), so their inbox is the kept sends' records; their replies go in the way a real one comes:
// an email as raw mail through the inbound handler (`handleEmail`), a text as Twilio's own
// webhook, signed with the Sandbox's subaccount token, through the real route. Parsing, threading,
// reply matching and the run's wake are the real ones; only the provider's hop is skipped.
//
// The real persona (the channel test): the Sandbox's delivery address and number set to an address
// on our inbound domain (`EMAIL_FORWARDING_DOMAIN`) and one of the Sandbox's own Twilio numbers.
// Every message to a made-up person then really goes out through Resend and Twilio to there; what
// arrives is kept as the persona's (PERSONA_MESSAGE_ENTITY), and its replies really go out from
// there through Resend and Twilio, files included. Nothing new to set up: our Resend and the
// Sandbox's Twilio subaccount, its numbers and their texting registration.

import {
  a2pServiceFor,
  accountUrl,
  buildPlainMessage,
  type FetchLike,
  globalFetch,
  type ObjectStore,
  parseForwardedEmail,
  parseReplyEmail,
  readTwilioConfig,
  resendRequest,
  TWILIO_CONNECTOR_ID,
  TWILIO_MESSAGE_ENTITY,
  type TwilioConfig,
  twilioCredentialsOf,
  twilioRequest,
  twilioSignature,
  UPLOAD_CONNECTOR_ID,
} from "@countersign/connectors";
import {
  isUuid,
  readSandboxDelivery,
  routes,
  sandboxAddressKey,
  TRUSTED_AUTHSERV_ID,
  uuidv7,
} from "@countersign/core";
import {
  connection,
  contact,
  type Db,
  document,
  externalAction,
  message,
  rawRecord,
  run,
  type Tx,
  tenant,
  withTenant,
} from "@countersign/db";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Hono } from "hono";
import { handleEmail } from "../email";
import type { Bindings } from "../env";
import { type AppContext, type AppDeps, type AppEnv, HttpError, notFound } from "../http";
import { EMAIL_MESSAGE_ENTITY } from "../reach/email";
import { connectionCredentials } from "../secrets";
import { signerFor } from "../storage";

/** What reached a real persona's own address or number. */
export const PERSONA_MESSAGE_ENTITY = "PersonaMessage";

type Channel = "email" | "sms" | "whatsapp";

export interface PersonaAttachment {
  documentId: string | null;
  filename: string;
  mimeType: string;
  sizeBytes: number | null;
  /** Hex sha256 of the bytes, where we had them (a real persona's email). */
  sha256?: string;
}

export interface PersonaMessage {
  id: string;
  at: string;
  channel: Channel;
  /** Who it was for: the made-up person a kept or redirected send was addressed to. */
  contact: { id: string; name: string } | null;
  from: string | null;
  to: string | null;
  /** An email's reply address: where an answer goes. */
  replyTo: string | null;
  subject: string | null;
  text: string;
  attachments: PersonaAttachment[];
  /**
   * kept: in the Sandbox, never sent; real: arrived at the real persona; sent: went out; reply:
   * the person's own answer, as Mezonas took it in (owner, 2026-12-02).
   */
  via: "kept" | "real" | "sent" | "reply";
  runId: string | null;
  agentId: string | null;
}

type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : null);

function attachmentsOf(v: unknown): PersonaAttachment[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((a) => {
    if (!a || typeof a !== "object") return [];
    const o = a as Json;
    return [
      {
        documentId: str(o.documentId),
        filename: str(o.filename) ?? "attachment",
        mimeType: str(o.mimeType) ?? str(o.contentType) ?? "application/octet-stream",
        sizeBytes: typeof o.sizeBytes === "number" ? o.sizeBytes : null,
        ...(str(o.sha256) ? { sha256: str(o.sha256) as string } : {}),
      },
    ];
  });
}

/**
 * The Sandbox's persona inbox, newest first: every email and text it sent to a person outside it
 * (kept, or redirected to the real persona), what reached the real persona, and (owner,
 * 2026-12-02) the people's own answers as Mezonas took them in, each with its files. With a
 * contact, only what was for them or from them.
 */
export async function personaInbox(
  tx: Tx,
  tenantId: string,
  opts: { contactId?: string; limit: number },
): Promise<PersonaMessage[]> {
  const [sent, replies] = await Promise.all([
    sentToPersonas(tx, tenantId, opts),
    repliesOf(tx, tenantId, opts),
  ]);
  return [...sent, ...replies]
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
    .slice(0, opts.limit);
}

/**
 * The people's answers, from their threads (every way in writes one: a reach-out's reply, the
 * reply to a redirected send, a text): the words, the channel, the run it answered and the
 * documents it came with, this client's only.
 */
async function repliesOf(
  tx: Tx,
  tenantId: string,
  opts: { contactId?: string; limit: number },
): Promise<PersonaMessage[]> {
  const rows = await tx
    .select({
      id: message.id,
      at: message.createdAt,
      senderId: message.senderId,
      body: message.body,
      sources: message.sources,
    })
    .from(message)
    .where(
      and(
        eq(message.tenantId, tenantId),
        eq(message.senderType, "contact"),
        sql`${message.body}->>'direction' = 'in'`,
        sql`${message.body}->>'channel' in ('email', 'sms', 'whatsapp')`,
        ...(opts.contactId ? [eq(message.senderId, opts.contactId)] : []),
      ),
    )
    .orderBy(desc(message.createdAt), desc(message.id))
    .limit(opts.limit * 2);
  type Line = (typeof rows)[number] & { runId: string | null };
  // A text answering a reach-out has two lines (as it came, and as the answer): one each.
  const byRecord = new Map<string, Line>();
  const kept: Line[] = [];
  for (const r of rows) {
    const b = r.body as Json;
    const about = b.reachOut as Json | undefined;
    const runId = str(about?.runId);
    // An answer's line also cites what the reach-out rested on: not the person's files.
    const theirs = new Set(Array.isArray(about?.sources) ? about.sources : []);
    const sources = r.sources.filter((s) => !theirs.has(s));
    const key = str(b.rawRecordId);
    const seen = key ? byRecord.get(key) : undefined;
    if (seen) {
      seen.sources = [...new Set([...seen.sources, ...sources])];
      seen.runId ??= runId;
      continue;
    }
    const row = { ...r, sources, runId };
    if (key) byRecord.set(key, row);
    kept.push(row);
  }
  const ids = [...new Set(kept.flatMap((r) => r.sources.filter((s) => isUuid(s))))];
  const docs = ids.length
    ? await tx
        .select({
          id: document.id,
          filename: document.filename,
          mimeType: document.mimeType,
          sizeBytes: document.sizeBytes,
        })
        .from(document)
        .where(and(eq(document.tenantId, tenantId), inArray(document.id, ids)))
    : [];
  const senders = [...new Set(kept.map((r) => r.senderId).filter((s): s is string => !!s))];
  const people = senders.length
    ? await tx
        .select()
        .from(contact)
        .where(and(eq(contact.tenantId, tenantId), inArray(contact.id, senders)))
    : [];
  return kept.slice(0, opts.limit).map((r) => {
    const b = r.body as Json;
    const channel = (str(b.channel) ?? "email") as Channel;
    const who = people.find((p) => p.id === r.senderId);
    return {
      id: r.id,
      at: r.at.toISOString(),
      channel,
      contact: who ? { id: who.id, name: who.name } : null,
      from: who
        ? channel === "email"
          ? who.email
          : channel === "whatsapp"
            ? (who.whatsapp ?? who.phone)
            : who.phone
        : null,
      to: null,
      replyTo: null,
      subject: null,
      text: str(b.text) ?? "",
      attachments: r.sources.flatMap((s) => {
        const d = docs.find((x) => x.id === s);
        return d
          ? [
              {
                documentId: d.id,
                filename: d.filename,
                mimeType: d.mimeType,
                sizeBytes: d.sizeBytes,
              },
            ]
          : [];
      }),
      via: "reply" as const,
      runId: r.runId,
      agentId: null,
    };
  });
}

/** What the Sandbox sent its people, and what reached the real persona. */
async function sentToPersonas(
  tx: Tx,
  tenantId: string,
  opts: { contactId?: string; limit: number },
): Promise<PersonaMessage[]> {
  const rows = await tx
    .select()
    .from(rawRecord)
    .where(
      and(
        eq(rawRecord.tenantId, tenantId),
        inArray(rawRecord.entityType, [
          EMAIL_MESSAGE_ENTITY,
          TWILIO_MESSAGE_ENTITY,
          PERSONA_MESSAGE_ENTITY,
        ]),
        sql`${rawRecord.payload}->>'direction' in ('out', 'persona')`,
        ...(opts.contactId ? [sql`${rawRecord.payload}->>'contactId' = ${opts.contactId}`] : []),
      ),
    )
    .orderBy(desc(rawRecord.syncedAt), desc(rawRecord.id))
    .limit(opts.limit);
  const payloads = rows.map((r) => r.payload as Json);
  const keys = payloads.map((p) => str(p.idempotencyKey)).filter((k): k is string => !!k);
  const runs = keys.length
    ? await tx
        .select({
          key: externalAction.idempotencyKey,
          runId: externalAction.runId,
          agentId: run.agentId,
        })
        .from(externalAction)
        .leftJoin(
          run,
          and(eq(run.id, externalAction.runId), eq(run.tenantId, externalAction.tenantId)),
        )
        .where(
          and(eq(externalAction.tenantId, tenantId), inArray(externalAction.idempotencyKey, keys)),
        )
    : [];
  const ids = payloads.map((p) => str(p.contactId)).filter((k): k is string => !!k);
  const people = ids.length
    ? await tx
        .select({ id: contact.id, name: contact.name })
        .from(contact)
        .where(and(eq(contact.tenantId, tenantId), inArray(contact.id, ids)))
    : [];
  return rows.map((r) => {
    const p = r.payload as Json;
    const key = str(p.idempotencyKey);
    const ran = key ? runs.find((x) => x.key === key) : undefined;
    const who = people.find((x) => x.id === str(p.contactId));
    const base = {
      id: r.id,
      at: r.syncedAt.toISOString(),
      contact: who ? { id: who.id, name: who.name } : null,
      runId: ran?.runId ?? null,
      agentId: ran?.agentId ?? null,
    };
    if (r.entityType === PERSONA_MESSAGE_ENTITY) {
      return {
        ...base,
        channel: (str(p.channel) ?? "email") as Channel,
        from: str(p.from),
        to: str(p.to),
        replyTo: str(p.replyTo),
        subject: str(p.subject),
        text: str(p.text) ?? "",
        attachments: attachmentsOf(p.attachments),
        via: "real" as const,
      };
    }
    const via = p.kept === true ? ("kept" as const) : ("sent" as const);
    if (r.entityType === EMAIL_MESSAGE_ENTITY) {
      const out = (p.output ?? {}) as Json;
      return {
        ...base,
        channel: "email" as const,
        from: str(out.from),
        to: str(p.redirectedTo) ?? str(out.to),
        replyTo: str(out.replyTo),
        subject: str(p.subject),
        text: str(p.text) ?? "",
        attachments: attachmentsOf(out.attachments),
        via,
      };
    }
    return {
      ...base,
      channel: (str(p.channel) ?? "sms") as Channel,
      from: str(p.from),
      to: str(p.redirectedTo) ?? str(p.to),
      replyTo: null,
      subject: null,
      text: str(p.text) ?? "",
      attachments: attachmentsOf(p.attachments),
      via,
    };
  });
}

// ── Replies ──────────────────────────────────────────────────────────────────────────────────────

export interface PersonaFile {
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface PersonaReply {
  contactId: string;
  channel: Channel;
  text: string;
  subject?: string;
  /** The inbox message it answers (its id); its sender is where the answer goes. */
  answers?: string;
  /** Where it goes when it answers nothing: an agent's address or number. */
  to?: string;
  files: PersonaFile[];
}

export interface PersonaReplyResult {
  via: "kept" | "real";
  channel: Channel;
  from: string;
  to: string;
  /** What took it: Mezonas' inbound mail or Twilio webhook, or the provider's id for a real send. */
  detail: string;
}

interface Setting {
  tenant: { id: string; settings: Json };
  person: typeof contact.$inferSelect;
  answered: PersonaMessage | null;
  twilio: { row: typeof connection.$inferSelect; config: TwilioConfig } | null;
}

/** The Sandbox, the persona, the message answered and the Sandbox's Twilio connection. */
async function settingFor(tx: Tx, tenantId: string, input: PersonaReply): Promise<Setting> {
  const [t] = await tx.select().from(tenant).where(eq(tenant.id, tenantId));
  if (!t) throw notFound("client");
  const settings = (t.settings ?? {}) as Json;
  if (settings.sandbox !== true) {
    throw new HttpError(422, "not_sandbox", "personas answer in the Mezonas Lab client only");
  }
  const [person] = await tx
    .select()
    .from(contact)
    .where(and(eq(contact.tenantId, tenantId), eq(contact.id, input.contactId)));
  if (!person) throw notFound("contact");
  let answered: PersonaMessage | null = null;
  if (input.answers) {
    const inbox = await personaInbox(tx, tenantId, { limit: 500 });
    // A person's own answer is not one they answer.
    answered = inbox.find((m) => m.id === input.answers && m.via !== "reply") ?? null;
    if (!answered) throw notFound("inbox message");
  }
  const [row] = await tx
    .select()
    .from(connection)
    .where(
      and(
        eq(connection.tenantId, tenantId),
        eq(connection.connector, TWILIO_CONNECTOR_ID),
        eq(connection.status, "connected"),
      ),
    )
    .orderBy(connection.createdAt)
    .limit(1);
  const config = row ? readTwilioConfig(row.config) : null;
  return {
    tenant: { id: t.id, settings },
    person,
    answered,
    twilio: row && config ? { row, config } : null,
  };
}

export interface PersonaDeps {
  app: Hono<AppEnv>;
  env: Bindings;
  deps: AppDeps;
  db: Db;
  defer(work: () => Promise<unknown>): void;
  /** The Worker's, so work the Twilio webhook leaves for after its answer is waited for. */
  executionCtx?: AppContext["executionCtx"];
}

/** A persona answers, or writes first: as a kept persona into Mezonas, or for real. */
export async function personaReply(
  d: PersonaDeps,
  tenantId: string,
  input: PersonaReply,
): Promise<PersonaReplyResult> {
  const s = await withTenant(d.db, tenantId, (tx) => settingFor(tx, tenantId, input));
  // DECISION: an answer goes the way the message came: to a kept one, in through Mezonas; to one
  // that reached the real persona, out for real from where it arrived. A first message goes in.
  const real = s.answered?.via === "real";
  if (input.channel === "email") return real ? realEmail(d, s, input) : keptEmail(d, s, input);
  return real ? realText(d, s, input) : keptText(d, s, input);
}

function replySubject(input: PersonaReply, answered: PersonaMessage | null): string {
  if (input.subject) return input.subject;
  const was = (answered?.subject ?? "").replace(/^(re:\s*)+/i, "");
  return was ? `Re: ${was}` : "A message";
}

function emailTarget(input: PersonaReply, answered: PersonaMessage | null): string {
  const to = answered ? (answered.replyTo ?? answered.from) : input.to;
  if (!to) {
    throw new HttpError(422, "no_recipient", "give `to` (an agent's address) or `answers`");
  }
  return to.toLowerCase();
}

/** The Message-ID a kept or real email carried, if its record kept one. */
async function messageIdOf(d: PersonaDeps, tenantId: string, id: string): Promise<string | null> {
  return withTenant(d.db, tenantId, async (tx) => {
    const [r] = await tx
      .select({ payload: rawRecord.payload })
      .from(rawRecord)
      .where(and(eq(rawRecord.tenantId, tenantId), eq(rawRecord.id, id)));
    const p = (r?.payload ?? {}) as Json;
    return str((p.output as Json | undefined)?.messageId) ?? str(p.messageId);
  });
}

async function keptEmail(d: PersonaDeps, s: Setting, input: PersonaReply) {
  const from = s.person.email?.toLowerCase();
  if (!from) throw new HttpError(422, "no_address", `${s.person.name} has no email address`);
  const to = emailTarget(input, s.answered);
  const domain = from.slice(from.lastIndexOf("@") + 1);
  const inReplyTo = s.answered ? await messageIdOf(d, s.tenant.id, s.answered.id) : null;
  const mime = buildPlainMessage({
    from: { address: from, name: s.person.name },
    to,
    subject: replySubject(input, s.answered),
    text: input.text,
    messageId: `<${uuidv7()}@${domain}>`,
    date: new Date(),
    ...(input.files.length ? { attachments: input.files } : {}),
  });
  // DECISION: the verdict Cloudflare Email Routing would write for a sender whose domain is set up
  // (SPF, DKIM and DMARC passing). A persona's address is made up and its mail comes only from
  // this route, an operator's in the Sandbox: it is taken as proven, as a test message's sender
  // is (../triggers/test-message.ts).
  const headers = [
    `Authentication-Results: ${TRUSTED_AUTHSERV_ID}; spf=pass smtp.mailfrom=${domain}; dkim=pass header.d=${domain}; dmarc=pass header.from=${domain}`,
    ...(inReplyTo ? [`In-Reply-To: ${inReplyTo}`, `References: ${inReplyTo}`] : []),
  ];
  const raw = new TextEncoder().encode(`${headers.join("\r\n")}\r\n${mime}`);
  await handleEmail(
    { from, to, raw: new Blob([raw]).stream(), rawSize: raw.byteLength },
    d.env,
    (p) => d.defer(() => p),
    d.deps,
  );
  return {
    via: "kept" as const,
    channel: "email" as const,
    from,
    to,
    detail: "taken in by Mezonas' inbound mail",
  };
}

async function keptText(d: PersonaDeps, s: Setting, input: PersonaReply) {
  if (input.files.length > 0) {
    // DECISION: a kept persona's text can't carry files: Twilio hosts a text's files and we fetch
    // them only from Twilio. The real persona (the channel test) sends them.
    throw new HttpError(
      422,
      "files_need_real_text",
      "a kept persona's text can't carry files: send them by email, or from the real persona",
    );
  }
  if (!s.twilio) {
    throw new HttpError(409, "no_twilio", "Mezonas Lab has no Twilio connection to take texts on");
  }
  const own = input.channel === "whatsapp" ? s.person.whatsapp : s.person.phone;
  if (!own) throw new HttpError(422, "no_number", `${s.person.name} has no number for that`);
  const to = s.answered?.from ?? input.to;
  if (!to) throw new HttpError(422, "no_recipient", "give `to` (an agent's number) or `answers`");
  const prefix = input.channel === "whatsapp" ? "whatsapp:" : "";
  const sid = `SM${crypto.randomUUID().replace(/-/g, "")}`;
  const form: Record<string, string> = {
    MessageSid: sid,
    SmsMessageSid: sid,
    AccountSid: s.twilio.config.subaccountSid,
    From: `${prefix}${own}`,
    To: `${prefix}${to}`,
    Body: input.text,
    NumMedia: "0",
    NumSegments: "1",
    ApiVersion: "2010-04-01",
  };
  const creds = twilioCredentialsOf(
    await withTenant(d.db, s.tenant.id, async (tx) =>
      (await connectionCredentials(tx, d.env, s.twilio?.row as never)).get(),
    ),
  );
  if (!creds) throw new HttpError(409, "no_twilio", "Mezonas Lab's Twilio credentials are missing");
  const signature = await twilioSignature(creds.authToken, s.twilio.config.webhooks.messages, form);
  const path = routes.twilioInboundMessage.path.replace(":tenantId", s.tenant.id);
  const res = await d.app.request(
    path,
    {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature": signature,
      },
      body: new URLSearchParams(form).toString(),
    },
    d.env,
    d.executionCtx,
  );
  if (!res.ok) {
    throw new HttpError(502, "not_taken", `Mezonas' Twilio webhook answered ${res.status}`);
  }
  return {
    via: "kept" as const,
    channel: input.channel,
    from: own,
    to,
    detail: "taken in by Mezonas' Twilio webhook",
  };
}

function fetchOf(d: PersonaDeps): FetchLike {
  return d.deps.fetch?.(d.env) ?? globalFetch();
}

async function realEmail(d: PersonaDeps, s: Setting, input: PersonaReply) {
  const from = s.answered?.to;
  if (!from) throw new HttpError(422, "no_address", "the message has no address it arrived at");
  const apiKey = d.env.RESEND_API_KEY?.trim();
  if (!apiKey) throw new HttpError(409, "no_resend", "RESEND_API_KEY is not set");
  const to = emailTarget(input, s.answered);
  const inReplyTo = s.answered ? await messageIdOf(d, s.tenant.id, s.answered.id) : null;
  const out = (await resendRequest(fetchOf(d), apiKey, "POST", "/emails", {
    from: `${s.person.name.replace(/["<>]/g, "")} <${from}>`,
    to: [to],
    subject: replySubject(input, s.answered),
    text: input.text,
    ...(inReplyTo ? { headers: { "In-Reply-To": inReplyTo, References: inReplyTo } } : {}),
    ...(input.files.length
      ? {
          attachments: input.files.map((f) => ({
            filename: f.filename,
            content: base64(f.bytes),
            content_type: f.mimeType,
          })),
        }
      : {}),
  })) as { id?: unknown } | null;
  return {
    via: "real" as const,
    channel: "email" as const,
    from,
    to,
    detail: `sent through Resend (${str(out?.id) ?? "no id"})`,
  };
}

async function realText(d: PersonaDeps, s: Setting, input: PersonaReply) {
  const from = s.answered?.to;
  const to = s.answered?.from;
  if (!from || !to || !s.twilio) {
    throw new HttpError(409, "no_twilio", "Mezonas Lab's Twilio connection or numbers are missing");
  }
  const creds = twilioCredentialsOf(
    await withTenant(d.db, s.tenant.id, async (tx) =>
      (await connectionCredentials(tx, d.env, s.twilio?.row as never)).get(),
    ),
  );
  if (!creds) throw new HttpError(409, "no_twilio", "Mezonas Lab's Twilio credentials are missing");
  const prefix = input.channel === "whatsapp" ? "whatsapp:" : "";
  const form: Record<string, string> = {
    From: `${prefix}${from}`,
    To: `${prefix}${to}`,
    Body: input.text,
  };
  const service = input.channel === "sms" ? a2pServiceFor(s.twilio.config, from) : null;
  if (service) form.MessagingServiceSid = service;
  // The files as Twilio fetches an agent's: a five-minute link to our storage.
  const urls: string[] = [];
  if (input.files.length) {
    const objects: ObjectStore = d.deps.objects(d.env);
    const signer = signerFor(d.env, d.env.APP_ORIGIN ?? "");
    for (const f of input.files) {
      const key = `persona/${s.tenant.id}/${uuidv7()}/${f.filename.replace(/[^\w.-]/g, "_")}`;
      await objects.put(key, f.bytes, { contentType: f.mimeType });
      urls.push(await signer.signedGetUrl(key, { expiresInSeconds: 300 }));
    }
  }
  const created = (await twilioRequest(
    fetchOf(d),
    creds,
    "POST",
    `${accountUrl(creds.accountSid)}/Messages.json`,
    { form, ...(urls.length ? { repeated: { name: "MediaUrl", values: urls } } : {}) },
  )) as { sid?: unknown } | null;
  return {
    via: "real" as const,
    channel: input.channel,
    from,
    to,
    detail: `sent through Twilio (${str(created?.sid) ?? "no sid"})`,
  };
}

function base64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/** The Reply-To header's address, read from the raw header block; null when there is none. */
function replyToOf(raw: Uint8Array): string | null {
  const text = new TextDecoder().decode(raw.subarray(0, 64 * 1024));
  const end = text.search(/\r?\n\r?\n/);
  const head = (end < 0 ? text : text.slice(0, end)).replace(/\r?\n[ \t]+/g, " ");
  const line = /^reply-to:[ \t]*(.+)$/im.exec(head)?.[1] ?? null;
  if (!line) return null;
  const address =
    /<([^<>\s]+@[^<>\s]+)>/.exec(line)?.[1] ?? /([^\s,;"<>]+@[^\s,;"<>]+)/.exec(line)?.[1];
  return address ? address.toLowerCase() : null;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ── The real persona's inbound ───────────────────────────────────────────────────────────────────

/** The Sandbox whose delivery address is `to` (a real persona on our inbound domain), if any. */
async function sandboxWithAddress(db: Db, to: string): Promise<string | null> {
  const rows = await db
    .select({ id: tenant.id, settings: tenant.settings })
    .from(tenant)
    .where(sql`${tenant.settings}->'sandboxDelivery'->>'email' = ${to}`);
  const hit = rows.find((r) => (r.settings as Json | null)?.sandbox === true);
  return hit?.id ?? null;
}

/**
 * Mail to the real persona's address, kept as theirs: who wrote, the subject, the words, and each
 * file's name, type, size and sha256 (not the file). Null when `to` is no Sandbox's persona.
 */
export async function receivePersonaMail(
  db: Db,
  mail: { from: string; to: string; raw: Uint8Array },
): Promise<{ tenantId: string } | null> {
  const to = mail.to.trim().toLowerCase();
  const tenantId = await sandboxWithAddress(db, to);
  if (!tenantId) return null;
  const parsed = await parseReplyEmail(mail.raw, { envelopeFrom: mail.from }).catch(() => null);
  const files = await parseForwardedEmail(mail.raw).catch(() => null);
  const attachments = await Promise.all(
    (files?.attachments ?? []).map(async (a) => ({
      filename: a.filename,
      mimeType: a.mimeType,
      sizeBytes: a.bytes.byteLength,
      sha256: await sha256Hex(a.bytes),
    })),
  );
  await withTenant(db, tenantId, async (tx) => {
    const [upload] = await tx
      .select({ id: connection.id })
      .from(connection)
      .where(and(eq(connection.tenantId, tenantId), eq(connection.connector, UPLOAD_CONNECTOR_ID)))
      .orderBy(connection.createdAt)
      .limit(1);
    if (!upload) return;
    await tx
      .insert(rawRecord)
      .values({
        tenantId,
        connectionId: upload.id,
        connector: UPLOAD_CONNECTOR_ID,
        entityType: PERSONA_MESSAGE_ENTITY,
        externalId: parsed?.messageId ?? uuidv7(),
        externalVersion: null,
        payload: {
          direction: "persona",
          channel: "email",
          from: parsed?.from ?? mail.from.toLowerCase(),
          to,
          // Where an answer goes: the Reply-To an agent's mail carries, else who wrote.
          replyTo: replyToOf(mail.raw) ?? parsed?.from ?? null,
          subject: parsed?.subject ?? null,
          text: parsed?.text ?? "",
          messageId: parsed?.messageId ?? null,
          attachments,
        },
        syncedAt: new Date(),
      })
      .onConflictDoNothing();
  });
  return { tenantId };
}

/** Whether `to` is the Sandbox's real persona number (its delivery phone). */
export function isPersonaNumber(settings: unknown, to: string): boolean {
  if ((settings as Json | null)?.sandbox !== true) return false;
  const phone = readSandboxDelivery(settings).phone;
  return !!phone && sandboxAddressKey("sms", phone) === sandboxAddressKey("sms", to);
}

/** A text to the real persona's number, kept as theirs: who, the words and each file's type. */
export async function keepPersonaText(
  tx: Tx,
  input: {
    tenantId: string;
    connectionId: string;
    sid: string;
    channel: Channel;
    from: string;
    to: string;
    text: string;
    media: readonly { contentType: string | null }[];
  },
): Promise<void> {
  await tx
    .insert(rawRecord)
    .values({
      tenantId: input.tenantId,
      connectionId: input.connectionId,
      connector: TWILIO_CONNECTOR_ID,
      entityType: PERSONA_MESSAGE_ENTITY,
      externalId: input.sid,
      externalVersion: null,
      payload: {
        direction: "persona",
        channel: input.channel,
        from: input.from,
        to: input.to,
        text: input.text,
        attachments: input.media.map((m, i) => ({
          filename: `attachment-${i + 1}`,
          mimeType: m.contentType ?? "application/octet-stream",
        })),
      },
      syncedAt: new Date(),
    })
    .onConflictDoNothing();
}
