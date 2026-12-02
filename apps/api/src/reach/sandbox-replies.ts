// Replies to the Sandbox's redirected plain sends (owner, 2026-11-29). The Sandbox is sealed: an
// Email or Text step's send to anyone but its own people goes to its delivery address or number
// instead (`sandboxDeliverTo`). A reach-out's reply already answers as the person it was for
// (./sandbox-delivery.ts); this does the same for a plain send. The send's record keeps where it
// went (`redirectedTo`) and, for an email, the reply tag it went with; in the Sandbox only, the
// operator's reply from there counts as the contact's: in that contact's thread, and to the agent
// that sent it (`inbound.message`) or, for a text, everything a text from the contact starts.
// Owner, 2026-12-02: a plain email sent as addressed, in any client, goes with a reply tag of its
// own (`PlainReplyTag`); the contact's reply to it is theirs in the same way, to the agent that
// sent it.

import {
  type ContentStore,
  ensureUploadConnection,
  parseForwardedEmail,
  type ReplyEmail,
  replyTagReachOutId,
  TWILIO_MESSAGE_ENTITY,
} from "@countersign/connectors";
import {
  authenticatedSenders,
  INBOUND_MESSAGE_ENTITY,
  inboundText,
  type MessagingChannel,
} from "@countersign/core";
import { contact, externalAction, message, rawRecord, run, type Tx } from "@countersign/db";
import { attachmentsToKeep, storeEmailAttachments } from "@countersign/documents";
import type { EventRow } from "@countersign/senses";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { type ContactRow, contactThread, type ThreadMessageBody } from "../messaging/contacts";
import { emitInboundMessage, inboundMessageSeen } from "../triggers/inbound-message";
import { EMAIL_MESSAGE_ENTITY, PLAIN_REPLY_TAG_ENTITY, SANDBOX_REPLY_TAG_ENTITY } from "./email";
import { redirectedOpenFor, sandboxSettings } from "./sandbox-delivery";

/** At most this many of a reply's PDFs and images are kept, as for mail to an agent. */
const MAX_ATTACHMENTS = 20;

/** Constant-time equality of two reply tags. */
function sameTag(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/**
 * Whether a reply to a redirected email is from where it went: `proven` when Cloudflare's header
 * proves that address (DMARC for the From, SPF for the envelope), `claimed` when it is only on the
 * envelope or in From, null from anyone else.
 */
export function redirectedReplySender(input: {
  deliveredTo: string;
  envelopeFrom: string;
  from: string | null;
  authenticated: readonly string[];
}): "proven" | "claimed" | null {
  const to = input.deliveredTo.trim().toLowerCase();
  if (!to) return null;
  if (input.authenticated.includes(to)) return "proven";
  const claimed =
    input.envelopeFrom.trim().toLowerCase() === to || input.from?.trim().toLowerCase() === to;
  return claimed ? "claimed" : null;
}

/**
 * The plain email a reply tag names: a redirected one in the Sandbox only, or one sent as
 * addressed (owner, 2026-12-02) in any client; null when it names neither.
 */
async function taggedPlainEmail(
  tx: Tx,
  tenantId: string,
  tag: string,
): Promise<{
  outboundId: string;
  contactId: string;
  deliveredTo: string;
  idempotencyKey: string;
  redirected: boolean;
} | null> {
  const id = replyTagReachOutId(tag);
  if (!id) return null;
  const [kept] = await tx
    .select({
      connectionId: rawRecord.connectionId,
      externalId: rawRecord.externalId,
      entityType: rawRecord.entityType,
      payload: rawRecord.payload,
    })
    .from(rawRecord)
    .where(
      and(
        eq(rawRecord.id, id),
        eq(rawRecord.tenantId, tenantId),
        inArray(rawRecord.entityType, [SANDBOX_REPLY_TAG_ENTITY, PLAIN_REPLY_TAG_ENTITY]),
      ),
    );
  const redirected = kept?.entityType === SANDBOX_REPLY_TAG_ENTITY;
  if (redirected && !(await sandboxSettings(tx, tenantId))) return null;
  // The reply address's tag must be the one kept for the send (its id alone is not enough).
  const sent = (kept?.payload as { replyTag?: unknown } | undefined)?.replyTag;
  if (!kept || typeof sent !== "string" || !sameTag(sent, tag)) return null;
  const [out] = await tx
    .select({ id: rawRecord.id, payload: rawRecord.payload })
    .from(rawRecord)
    .where(
      and(
        eq(rawRecord.tenantId, tenantId),
        eq(rawRecord.connectionId, kept.connectionId),
        eq(rawRecord.entityType, EMAIL_MESSAGE_ENTITY),
        sql`${rawRecord.payload}->>'idempotencyKey' = ${kept.externalId}`,
      ),
    )
    .limit(1);
  const p = (out?.payload ?? {}) as {
    contactId?: unknown;
    redirectedTo?: unknown;
    output?: { to?: unknown };
  };
  // Where it went: the Sandbox's delivery address, or the contact's own as addressed.
  const deliveredTo = redirected ? p.redirectedTo : p.output?.to;
  if (!out || typeof p.contactId !== "string" || typeof deliveredTo !== "string") return null;
  return {
    outboundId: out.id,
    contactId: p.contactId,
    deliveredTo,
    idempotencyKey: kept.externalId,
    redirected,
  };
}

/** The agent (its version and run) whose external action made the send under this key, if any. */
async function senderAgentOf(tx: Tx, tenantId: string, idempotencyKey: string) {
  const [action] = await tx
    .select({
      agentVersionId: externalAction.agentVersionId,
      agentId: run.agentId,
      runId: run.id,
    })
    .from(externalAction)
    .leftJoin(run, and(eq(run.id, externalAction.runId), eq(run.tenantId, externalAction.tenantId)))
    .where(
      and(eq(externalAction.tenantId, tenantId), eq(externalAction.idempotencyKey, idempotencyKey)),
    )
    .limit(1);
  return {
    agentId: action?.agentId ?? null,
    agentVersionId: action?.agentVersionId ?? null,
    runId: action?.runId ?? null,
  };
}

/**
 * An email to a reply address whose tag names no reach-out: the reply to a plain send (in the
 * Sandbox, a redirected one; anywhere, one sent as addressed), when it is from where it went. Proven, it is the contact's: kept
 * (a raw record `InboundMessage` on the upload connection, its PDFs and images as documents), in
 * their thread as theirs, and `inbound.message` to the agent that sent it, from the contact. Only
 * claimed (no DMARC, SPF not passing), it is kept in their thread as unverified and goes no
 * further. Null when it is none of these (the caller drops it, as before).
 */
// DECISION (owner, 2026-11-29): the reply to a plain send reaches the agent that sent it as a
// message from the contact (`inbound.message`; the router's People filters decide which of its
// message triggers take it), as the contact's own mail to the agent's address would; nothing else
// waits on a plain send. Its words are data only (invariants 9 and 12).
export async function receiveRedirectedPlainReply(
  tx: Tx,
  input: {
    tenantId: string;
    tag: string;
    mail: { from: string; to: string; raw: Uint8Array };
    parsed: ReplyEmail;
    content: ContentStore | undefined;
    now: Date;
  },
): Promise<{ events: EventRow[]; fresh: string[] } | null> {
  const { tenantId, mail, parsed, now } = input;
  const sent = await taggedPlainEmail(tx, tenantId, input.tag);
  if (!sent) return null;
  const sender = redirectedReplySender({
    deliveredTo: sent.deliveredTo,
    envelopeFrom: mail.from,
    from: parsed.from,
    authenticated: authenticatedSenders({
      envelopeFrom: mail.from,
      from: parsed.from,
      auth: parsed.auth,
    }),
  });
  const [who] = await tx
    .select()
    .from(contact)
    .where(and(eq(contact.id, sent.contactId), eq(contact.tenantId, tenantId)));
  if (!who || !sender) {
    console.log("email to a plain send's reply address not from where it went; dropped", {
      tenantId,
    });
    return null;
  }
  const none = { events: [] as EventRow[], fresh: [] as string[] };
  // An out-of-office or a bounce answers nothing.
  if (parsed.automatic === "auto_reply") return none;
  const conn = await ensureUploadConnection(tx, tenantId);
  const messageKey = parsed.messageId?.slice(0, 300) || (await sha256Hex(mail.raw));
  const key = `${sent.redirected ? "sandbox" : "plain"}:${sent.outboundId}:${messageKey}`;
  // The same message again (Email Routing retries, a resend): kept once.
  if (await inboundMessageSeen(tx, { tenantId, connectionId: conn.id, key })) return none;
  const proven = sender === "proven";
  const { agentId, agentVersionId, runId } = await senderAgentOf(tx, tenantId, sent.idempotencyKey);
  const events: EventRow[] = [];
  const documents: string[] = [];
  const fresh: string[] = [];
  if (proven && input.content) {
    const files = await parseForwardedEmail(mail.raw, { envelopeFrom: mail.from }).catch(
      () => null,
    );
    const stored = await storeEmailAttachments(tx, input.content, {
      tenantId,
      connectionId: conn.id,
      attachments: attachmentsToKeep(files?.attachments ?? [], MAX_ATTACHMENTS).kept,
      meta: {
        email: {
          from: who.email,
          envelopeFrom: mail.from.toLowerCase(),
          to: mail.to.toLowerCase(),
          subject: parsed.subject,
          messageId: parsed.messageId,
          authenticated: true,
          authenticatedAs: sent.deliveredTo,
          agentId,
          // Played by the operator from the Sandbox's delivery address.
          ...(sent.redirected ? { sandboxFor: who.id } : {}),
        },
      },
    });
    for (const d of stored.documents) {
      documents.push(d.id);
      if (d.created) fresh.push(d.id);
    }
    events.push(...stored.events);
  }
  // The reply's own words, card numbers redacted (PCI DSS 3.3, docs/plan.md §1.35).
  const text = inboundText(parsed.text);
  const [kept] = await tx
    .insert(rawRecord)
    .values({
      tenantId,
      connectionId: conn.id,
      connector: conn.connector,
      entityType: INBOUND_MESSAGE_ENTITY,
      externalId: key,
      externalVersion: null,
      payload: {
        agentId,
        channel: "email",
        // As the contact's (in the Sandbox, the operator played them from the delivery address).
        from: who.email,
        contactId: who.id,
        ...(sent.redirected ? { sandboxDeliveredTo: sent.deliveredTo } : {}),
        inReplyTo: sent.outboundId,
        subject: parsed.subject?.slice(0, 300) ?? null,
        messageId: parsed.messageId,
        ...(proven ? {} : { unverified: true }),
        // The sender's words: data for `inbound.get`, never instructions (invariant 9).
        text,
        documents,
      },
      syncedAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: rawRecord.id });
  if (!kept) return none;
  await threadLine(tx, who, {
    text,
    rawRecordId: kept.id,
    status: proven ? null : "unverified",
    sources: [sent.outboundId, kept.id, ...documents],
    agentVersionId,
  });
  if (proven && agentId) {
    const ev = await emitInboundMessage(tx, undefined, {
      tenantId,
      agentId,
      channel: "email",
      contactId: who.id,
      rawRecordId: kept.id,
      documents,
      now,
      // Staging, 2026-12-02: which run's email it answers, so its workflow can tell a reply from
      // a new request (`{{trigger.inReplyTo.runId}}`).
      ...(runId ? { inReplyTo: { runId } } : {}),
    });
    if (ev) events.push(ev);
  }
  return { events, fresh };
}

async function threadLine(
  tx: Tx,
  who: ContactRow,
  line: {
    text: string;
    rawRecordId: string;
    status: string | null;
    sources: string[];
    agentVersionId: string | null;
  },
) {
  const threadId = await contactThread(tx, who);
  const body: ThreadMessageBody = {
    direction: "in",
    channel: "email",
    text: line.text || "Replied",
    sid: "",
    rawRecordId: line.rawRecordId,
    status: line.status,
  };
  await tx.insert(message).values({
    tenantId: who.tenantId,
    threadId,
    senderType: "contact",
    senderId: who.id,
    agentVersionId: line.agentVersionId,
    body: body as unknown as Record<string, unknown>,
    sources: line.sources,
  });
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The contact a text from `from` answers as, in the Sandbox: the contact of the most recent plain
 * send redirected to that number on that channel, unless an open reach-out redirected there claims
 * it first (matched as before, `matchRepliesIn`). Null anywhere else.
 */
// DECISION (owner, 2026-11-29): as reach-out texts are matched, by the number the message went to
// and nothing more: the most recent send wins, with no time limit.
export async function redirectedTextContact(
  tx: Tx,
  tenantId: string,
  input: { from: string; channel: MessagingChannel },
): Promise<ContactRow | null> {
  const from = input.from.trim().replace(/^whatsapp:/i, "");
  if (!from || !(await sandboxSettings(tx, tenantId))) return null;
  if (await redirectedOpenFor(tx, tenantId, { from, channel: input.channel })) return null;
  const [sent] = await tx
    .select({ payload: rawRecord.payload })
    .from(rawRecord)
    .where(
      and(
        eq(rawRecord.tenantId, tenantId),
        eq(rawRecord.entityType, TWILIO_MESSAGE_ENTITY),
        sql`${rawRecord.payload}->>'direction' = 'out'`,
        sql`${rawRecord.payload}->>'channel' = ${input.channel}`,
        sql`${rawRecord.payload}->>'redirectedTo' = ${from}`,
      ),
    )
    .orderBy(desc(rawRecord.syncedAt))
    .limit(1);
  const contactId = (sent?.payload as { contactId?: unknown } | undefined)?.contactId;
  if (typeof contactId !== "string") return null;
  const [who] = await tx
    .select()
    .from(contact)
    .where(and(eq(contact.id, contactId), eq(contact.tenantId, tenantId)));
  return who ?? null;
}
