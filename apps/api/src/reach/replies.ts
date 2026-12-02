// Replies to reach-outs (docs/plan.md §1.25): a text or WhatsApp message from the contact, a call
// they spoke on, or an email reply ends the open reach-out it answers as `replied`; a STOP ends
// every open one to them as `opted_out`. The reply's words are untrusted data: kept on the
// reach-out and shown in the contact's thread, handed to later steps only as the step's output
// (never instructions, invariants 9 and 12). The run is then woken; the cron re-sends until it
// takes it.

import {
  type ContentStore,
  countForwarded,
  forwardingOf,
  parseForwardedEmail,
  parseForwardingAddress,
  parseReplyAddress,
  parseReplyEmail,
  type ReplyEmail,
  replyTagReachOutId,
  sameAddress,
  UPLOAD_CONNECTOR_ID,
} from "@countersign/connectors";
import {
  authenticatedSenders,
  bytesMatchType,
  colleagueAddress,
  isConverseSubject,
  isLimitNoticeSubject,
  isResetReply,
  REPLY_DOCUMENTS_MAX,
  type ReachChannel,
  type ReachReply,
  type ReplyAttachmentRefusal,
  reachRef,
  reachRefKey,
  redactCardNumbers,
  uuidv7,
} from "@countersign/core";
import {
  connection,
  contact,
  type Db,
  message,
  rawRecord,
  reachOut,
  type Tx,
  withTenant,
} from "@countersign/db";
import { DocumentError, storeDocument } from "@countersign/documents";
import type { EventRow } from "@countersign/senses";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
// R7
import { conversationEventOfSubject, sendWithConversation } from "../converse/wake";
import { type ContactRow, contactThread, type ThreadMessageBody } from "../messaging/contacts";
import { reportHandled } from "../observability/report";
import type { RunInstances } from "../runs/instances";
// P-3: attachments both ways
import { replyAttachments } from "./reply-media";
import { redirectedEmailSender, redirectedOpenFor, testPersonReplyFrom } from "./sandbox-delivery";
import { receiveRedirectedPlainReply } from "./sandbox-replies";
import { endReachOut, type ReachOutRow, reachOutEventType, resetDailyLimit } from "./service";

interface Wake {
  id: string;
  runId: string;
  // R7: a conversation's message (`converse:` subject) wakes a v4 conversation step too.
  subject?: string | undefined;
}

async function openFor(tx: Tx, tenantId: string, contactId: string): Promise<ReachOutRow[]> {
  return tx
    .select()
    .from(reachOut)
    .where(
      and(
        eq(reachOut.tenantId, tenantId),
        eq(reachOut.contactId, contactId),
        eq(reachOut.status, "open"),
        // The day's limit notice is an email: only an email reply answers it.
        sql`${reachOut.subject} not like 'limit:%'`,
      ),
    )
    .orderBy(desc(reachOut.updatedAt))
    .limit(20);
}

/** An email conversation's message: answered only by email, by its tag (§1.66). */
function isEmailConversation(r: ReachOutRow): boolean {
  return (
    isConverseSubject(r.subject) &&
    ((r.plan as { channels?: string[] } | null)?.channels ?? [])[0] === "email"
  );
}

async function replyLine(
  tx: Tx,
  row: ReachOutRow,
  who: ContactRow,
  reply: ReachReply,
  // Mail kept without answering is shown as received (or unverified, or from another address at
  // the contact's company), not as the answer.
  status: "replied" | "received" | "unverified" | "other_sender" = "replied",
) {
  const threadId = await contactThread(tx, who);
  const body: ThreadMessageBody = {
    direction: "in",
    channel: reply.channel,
    text: reply.text || "Replied",
    sid: "",
    rawRecordId: reply.rawRecordId ?? "",
    status,
    reachOut: {
      id: row.id,
      runId: row.runId,
      agentVersionId: row.agentVersionId,
      sources: row.sources ?? [],
    },
  };
  await tx.insert(message).values({
    tenantId: who.tenantId,
    threadId,
    senderType: "contact",
    senderId: who.id,
    body: body as unknown as Record<string, unknown>,
    sources: [
      ...(row.sources ?? []),
      ...(reply.rawRecordId ? [reply.rawRecordId] : []),
      // P-3: the documents it came with (a text's, once fetched, are on the reach-out's reply).
      ...(reply.documents ?? []),
    ],
  });
}

/** Ends `row` as replied with `reply`, writes the reply in the thread; null when already ended. */
export async function recordReply(
  tx: Tx,
  row: ReachOutRow,
  reply: ReachReply,
  now: Date,
): Promise<Wake | null> {
  const ended = await endReachOut(tx, row, { outcome: "replied", reply }, now);
  if (!ended) return null;
  const [who] = await tx
    .select()
    .from(contact)
    .where(and(eq(contact.id, row.contactId), eq(contact.tenantId, row.tenantId)));
  if (who) await replyLine(tx, ended, who, reply);
  return { id: ended.id, runId: ended.runId, subject: ended.subject };
}

async function rawText(tx: Tx, tenantId: string, id: unknown): Promise<string> {
  if (typeof id !== "string") return "";
  const [r] = await tx
    .select({ payload: rawRecord.payload })
    .from(rawRecord)
    .where(and(eq(rawRecord.id, id), eq(rawRecord.tenantId, tenantId)));
  const p = (r?.payload ?? {}) as { text?: unknown; summary?: unknown };
  const t = typeof p.text === "string" ? p.text : typeof p.summary === "string" ? p.summary : "";
  return t.slice(0, 4000);
}

/** One client's events: the replies and opt-outs among them, in that client's transaction. */
export async function matchReplies(
  db: Db,
  tenantId: string,
  events: readonly Pick<EventRow, "type" | "payload" | "tenantId">[],
  now: Date,
): Promise<Wake[]> {
  const relevant = events.filter(
    (e) =>
      e.tenantId === tenantId && (e.type === "message.received" || e.type === "call.completed"),
  );
  if (relevant.length === 0) return [];
  return withTenant(db, tenantId, (tx) => matchRepliesIn(tx, tenantId, relevant, now));
}

/** matchReplies inside the caller's transaction (the dispatcher's, which claimed the events). */
export async function matchRepliesIn(
  tx: Tx,
  tenantId: string,
  events: readonly Pick<EventRow, "type" | "payload" | "tenantId">[],
  now: Date,
): Promise<Wake[]> {
  const relevant = events.filter(
    (e) =>
      e.tenantId === tenantId && (e.type === "message.received" || e.type === "call.completed"),
  );
  const woken: Wake[] = [];
  for (const e of relevant) {
    const p = (e.payload ?? {}) as Record<string, unknown>;
    const contactId = typeof p.contactId === "string" ? p.contactId : null;
    if (!contactId) continue;
    // Owner, 2026-11-27: in the Sandbox, a text from the delivery phone answers the most recent
    // open reach-out redirected to it, as the made-up person it was for.
    const redirected =
      e.type === "message.received" && p.keyword !== "stop" && typeof p.from === "string"
        ? await redirectedOpenFor(tx, tenantId, {
            from: p.from,
            channel: p.channel === "whatsapp" ? "whatsapp" : "sms",
          })
        : null;
    const open = redirected ? [redirected] : await openFor(tx, tenantId, contactId);
    if (open.length === 0) continue;
    if (e.type === "message.received") {
      if (p.keyword === "stop") {
        // An opt-out stops everything at once.
        for (const row of open) {
          const ended = await endReachOut(
            tx,
            row,
            { outcome: "opted_out", reason: "the contact texted STOP" },
            now,
          );
          if (ended) woken.push({ id: ended.id, runId: ended.runId, subject: ended.subject });
        }
        continue;
      }
      const channel = (p.channel === "whatsapp" ? "whatsapp" : "sms") as ReachChannel;
      // P-4: an open conversation message on the reply's channel takes it first (§1.66); else
      // the most recently updated open reach-out, as before.
      const talking = open.find(
        (r) =>
          isConverseSubject(r.subject) &&
          ((r.plan as { channels?: string[] } | null)?.channels ?? [])[0] === channel,
      );
      // DECISION (P-4): in a conversation, "YES" (an opt-in word) or "HELP" is also their answer
      // to the question asked; STOP still stops everything, above.
      if (p.keyword && !talking) continue;
      // Owner, 2026-12-02: a text never answers an email conversation; there may be several
      // with this person at once, each matched by its own email reply address.
      const row = talking ?? open.find((r) => !isEmailConversation(r));
      if (!row) continue;
      const rawRecordId = typeof p.rawRecordId === "string" ? p.rawRecordId : null;
      const reply: ReachReply = {
        channel,
        text: await rawText(tx, tenantId, p.rawRecordId),
        untrusted: true,
        rawRecordId,
        at: now.toISOString(),
        // P-3: its PDFs and images, filed by the reply's job; pending until each has an outcome.
        ...(await replyAttachments(tx, tenantId, rawRecordId)),
      };
      const w = await recordReply(tx, row, reply, now);
      if (w) woken.push(w);
      continue;
    }
    // call.completed: they spoke with the voice agent, on our call or theirs.
    if (p.outcome !== "answered") continue;
    const ours = open.find((r) =>
      ((r.attempts ?? []) as { ref?: string }[]).some((a) => a.ref === p.callSid),
    );
    const row = ours ?? (p.direction === "in" ? open[0] : undefined);
    if (!row) continue;
    const reply: ReachReply = {
      channel: "voice",
      text: await rawText(tx, tenantId, p.rawRecordId),
      untrusted: true,
      rawRecordId: typeof p.rawRecordId === "string" ? p.rawRecordId : null,
      at: now.toISOString(),
      documents: [],
    };
    const w = await recordReply(tx, row, reply, now);
    if (w) woken.push(w);
  }
  return woken;
}

export async function wakeAll(instances: RunInstances | undefined, woken: readonly Wake[]) {
  if (!instances) return;
  for (const w of woken) {
    try {
      await sendWithConversation(
        instances,
        w.runId,
        { type: reachOutEventType(w.id), payload: { reachOutId: w.id } },
        conversationEventOfSubject(w.subject),
      );
    } catch (error) {
      reportHandled(`waking run ${w.runId} for reach-out ${w.id} failed`, error, { job: "reach" });
    }
  }
}

// ── Email replies ───────────────────────────────────────────────────────────────────────────────

/** The client's forwarding address (its upload connection's), where reach-out replies come back. */
export async function forwardingAddress(tx: Tx, tenantId: string): Promise<string | null> {
  const [conn] = await tx
    .select()
    .from(connection)
    .where(and(eq(connection.tenantId, tenantId), eq(connection.connector, UPLOAD_CONNECTOR_ID)))
    .orderBy(connection.createdAt)
    .limit(1);
  return conn ? (forwardingOf(conn).address ?? null) : null;
}

/**
 * Where an email reply was sent: the reply address, the forwarding address with a tag, or the
 * forwarding address itself (`untagged`: a reply only if it names one of ours, else forwarded mail).
 */
type ReplyTarget =
  | { form: "reply"; tenantId: string; tag: string | null }
  | { form: "forwarding"; tenantId: string; tag: string; bare: string }
  | { form: "untagged"; tenantId: string; bare: string };

function replyTarget(to: string, domain: string): ReplyTarget | null {
  const reply = parseReplyAddress(to, domain);
  if (reply) return { form: "reply", ...reply };
  if (!to.includes("+")) {
    const own = parseForwardingAddress(to, domain);
    return own ? { form: "untagged", tenantId: own.tenantId, bare: to } : null;
  }
  // Reach-outs sent before reply addresses: `<forwarding address>+<id in hex>`.
  const plus = /^([^@+]+)\+([a-z0-9]{6,40})@(.+)$/.exec(to);
  if (!plus) return null;
  const target = parseForwardingAddress(to, domain);
  if (!target) return null;
  return {
    form: "forwarding",
    tenantId: target.tenantId,
    tag: plus[2] as string,
    bare: `${plus[1]}@${plus[3]}`,
  };
}

/** Constant-time equality of two reply tags. */
function sameTag(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/**
 * An email to a reply address (`r-<client>+<tag>`, or `<client forwarding address>+<tag>` for
 * reach-outs sent before reply addresses): a reply to a reach-out email. It ends the open reach-out
 * the tag names when the sender is its contact, proven by Cloudflare's own header (the From header
 * under DMARC, the envelope sender under SPF). Automatic mail (an out-of-office, a bounce) answers
 * nothing. Mail from the contact that can't answer (late, unproven, a system's) is kept in their
 * thread without waking anything (`keptOnly`), and so is mail from another address at the
 * contact's company (a colleague's, §1.194). Returns null
 * when it isn't one (the caller then treats it as forwarded mail); a reply address is never that.
 */
export async function receiveReachOutReply(
  db: Db,
  mail: { from: string; to: string; raw: Uint8Array },
  options: {
    domain: string;
    now: Date;
    forwardingAddress: (tx: Tx, tenantId: string) => Promise<string | null>;
    // P-3: where the reply's PDFs and images are stored (docs/plan.md §1.65); without it, none are.
    content?: ContentStore;
  },
): Promise<{
  tenantId: string;
  woken: Wake[];
  // P-3: `document.received` for the reply's new documents, and their ids to read.
  events: EventRow[];
  fresh: string[];
  /**
   * Kept in the contact's thread without answering (late, unverified, a system's or a
   * colleague's): no wake.
   */
  keptOnly: boolean;
} | null> {
  const to = mail.to.trim().toLowerCase();
  const target = replyTarget(to, options.domain);
  if (!target) return null;
  const handled = () => ({
    tenantId: target.tenantId,
    woken: [] as Wake[],
    events: [] as EventRow[],
    fresh: [] as string[],
    keptOnly: false,
  });
  const reachOutId =
    target.form !== "untagged" && target.tag ? replyTagReachOutId(target.tag) : null;
  const parsed = await parseReplyEmail(mail.raw, { envelopeFrom: mail.from }).catch(() => null);
  if (!parsed) return target.form === "reply" ? handled() : null;
  const filed: { events: EventRow[]; fresh: string[]; keptOnly: boolean } = {
    events: [],
    fresh: [],
    keptOnly: false,
  };
  const woken = await withTenant(db, target.tenantId, async (tx) => {
    if (target.form === "forwarding" || target.form === "untagged") {
      const stored = await options.forwardingAddress(tx, target.tenantId);
      if (!stored || !sameAddress(stored, target.bare)) return null;
      if (target.form === "forwarding" && !/^[0-9a-f]{32}$/.test(target.tag)) return null;
    }
    // Owner, 2026-11-30: a reply that lost its reply address (a new email, a forward, a mail
    // system that drops Reply-To) is matched by our Message-ID in its headers or our reference
    // (`M-…`) in its words, only among the reach-outs of a contact it claims to be from; the
    // sender checks below then decide as for a tagged reply. Mail to the forwarding address that
    // names none of ours is forwarded mail, as before.
    const byReference = !reachOutId;
    const [tagged] = reachOutId
      ? await tx
          .select()
          .from(reachOut)
          .where(and(eq(reachOut.id, reachOutId), eq(reachOut.tenantId, target.tenantId)))
      : [await reachOutByReference(tx, target.tenantId, mail.from, parsed)];
    if (!tagged && byReference) return target.form === "untagged" ? null : [];
    if (!tagged) {
      // Owner, 2026-11-29: in the Sandbox, the tag may be a redirected plain send's; owner,
      // 2026-12-02: anywhere, a plain send's as addressed. Its reply from where it went is the
      // contact's (./sandbox-replies.ts). Answers no reach-out.
      if (target.form === "reply" && target.tag) {
        const plain = await receiveRedirectedPlainReply(tx, {
          tenantId: target.tenantId,
          tag: target.tag,
          mail,
          parsed,
          content: options.content,
          now: options.now,
        });
        if (plain) {
          filed.events = plain.events;
          filed.fresh = plain.fresh;
        }
      }
      return [];
    }
    // The reply address's tag must be the one this reach-out sent (its id alone is not enough).
    if (target.form === "reply" && !byReference) {
      const sent = (tagged.plan as { replyTag?: unknown } | null)?.replyTag;
      if (typeof sent !== "string" || !sameTag(sent, target.tag as string)) return [];
    }
    let row: ReachOutRow | undefined = tagged.status !== "ended" ? tagged : undefined;
    // P-9: an email conversation's later messages carry its first message's tag (§1.66), so a
    // reply to any of them goes to the conversation's message waiting now (docs/plan.md §1.71).
    if (!row && tagged.subject.startsWith("converse:")) {
      [row] = await tx
        .select()
        .from(reachOut)
        .where(
          and(
            eq(reachOut.tenantId, target.tenantId),
            eq(reachOut.contactId, tagged.contactId),
            eq(reachOut.subject, tagged.subject),
            eq(reachOut.status, "open"),
          ),
        )
        .orderBy(desc(reachOut.createdAt))
        .limit(1);
    }
    const about = row ?? tagged;
    const [who] = await tx
      .select()
      .from(contact)
      .where(and(eq(contact.id, about.contactId), eq(contact.tenantId, target.tenantId)));
    const senders = authenticatedSenders({
      envelopeFrom: mail.from,
      from: parsed.from,
      auth: parsed.auth,
    });
    // Owner, 2026-11-27: in the Sandbox, a message to a made-up person went to the operator's own
    // address; a reply from there is the made-up person's.
    const email =
      (await redirectedEmailSender(tx, target.tenantId, [about, tagged])) ??
      who?.email?.toLowerCase() ??
      null;
    // A Sandbox "Ask me" test: the test person's reply counts by its secret tag, proven or not.
    const testPerson =
      email && !senders.includes(email)
        ? await testPersonReplyFrom(tx, target.tenantId, [about, tagged])
        : null;
    const proven =
      !!email &&
      (senders.includes(email) ||
        (testPerson === email &&
          (mail.from.trim().toLowerCase() === email || parsed.from === email)));
    // The contact's address on the envelope or in From, without proof (no DMARC, SPF not passing).
    const claimed = !!email && (mail.from.trim().toLowerCase() === email || parsed.from === email);
    // C2.3 (docs/plan.md §1.194): another address at the contact's own domain (a colleague who
    // was forwarded the email, or answers for them), on the From header or the envelope.
    const colleague =
      email && !proven && !claimed
        ? colleagueAddress(email, [parsed.from, mail.from.trim().toLowerCase()])
        : null;
    // DECISION: only mail from the contact's own address is theirs. A colleague's is kept for a
    // person, below, and never answers; anyone else writing to the tagged address is dropped (a
    // log line without content), so a stranger can't answer for them.
    if (!who || !email || (!proven && !claimed && !colleague)) {
      console.log("email to a reply address not from its contact; dropped", {
        tenantId: target.tenantId,
        reachOutId: about.id,
      });
      return [];
    }
    // The same message again (Email Routing retries, a resend): kept once, answers once.
    if (
      parsed.messageId &&
      (await replyAlreadyKept(tx, target.tenantId, parsed.messageId, proven))
    ) {
      return [];
    }
    // DECISION: an auto-reply or bounce (an out-of-office: `emailAutomation`) never answers a
    // reach-out, which stays open for the person's own reply and the cron's re-sends. It leaves a
    // log line without content and is counted on the client's inbound mail, nothing else.
    if (parsed.automatic === "auto_reply") {
      console.log("automatic reply to a reply address ignored", {
        tenantId: target.tenantId,
        reachOutId: about.id,
      });
      const upload = await uploadConnection(tx, target.tenantId);
      if (upload) {
        await countForwarded(tx, upload, { accepted: false, reason: "auto_reply" }, options.now);
      }
      return [];
    }
    // DECISION: four kinds of mail are kept but answer nothing and wake nothing (a raw record, its
    // PDFs and images as quiet documents, a "received" line in the contact's thread on the
    // reach-out), so a person sees them, enters what they say and nothing is lost:
    // - `late`: the reach-out had ended (an earlier reply, the timeout or the cron);
    // - `unverified`: from the contact's address, but not proven by Cloudflare's header (shown
    //   as unverified, never taken as their answer);
    // - `machine`: written by a system (a quoting or ticket system), which would otherwise answer
    //   every message of a conversation;
    // - `colleague` (§1.194): from another address at the contact's company, proven or not; shown
    //   as from another address, never taken as the contact's answer or the vendor's quote.
    const keepOnly = colleague
      ? "colleague"
      : !proven
        ? "unverified"
        : !row
          ? "late"
          : parsed.automatic === "machine"
            ? "machine"
            : null;
    if (keepOnly) {
      const kept = await keepEmailReply(tx, {
        tenantId: target.tenantId,
        row: about,
        mail,
        parsed,
        content: options.content,
        now: options.now,
        keepOnly,
        authenticatedAs: proven ? email : null,
      });
      await replyLine(
        tx,
        about,
        who,
        {
          channel: "email",
          text: redactCardNumbers(parsed.text),
          untrusted: true,
          rawRecordId: kept.rawRecordId,
          at: options.now.toISOString(),
          documents: kept.documents,
        },
        colleague ? "other_sender" : proven ? "received" : "unverified",
      );
      filed.keptOnly = true;
      return [];
    }
    if (!row) return [];
    // P-3: the reply is a raw record (its origin), and its PDFs and images documents of this
    // client, in this transaction: a second delivery finds the reach-out ended and keeps nothing.
    const kept = await keepEmailReply(tx, {
      tenantId: target.tenantId,
      row,
      mail,
      parsed,
      content: options.content,
      now: options.now,
      authenticatedAs: email,
    });
    const w = await recordReply(
      tx,
      row,
      {
        channel: "email",
        // A card number in a reply is never stored (PCI DSS 3.3, docs/plan.md §1.35).
        text: redactCardNumbers(parsed.text),
        untrusted: true,
        rawRecordId: kept.rawRecordId,
        at: options.now.toISOString(),
        documents: kept.documents,
        ...(kept.refused.length ? { refused: kept.refused } : {}),
      },
      options.now,
    );
    // Ended meanwhile by another delivery or the cron: roll back what was kept here.
    if (!w) throw new ReplyTaken();
    filed.events = kept.events;
    filed.fresh = kept.fresh;
    // Owner, 2026-11-30: a reply to the day's limit notice ends it like any reply and wakes
    // nothing (no run waits on it). RESET, from the contact's own proven address (or the test
    // person's, as above), starts the count over and sends what the cap held; any other words
    // are only kept in their thread.
    if (isLimitNoticeSubject(row.subject)) {
      if (isResetReply(parsed.text)) await resetDailyLimit(tx, row, options.now);
      return [];
    }
    return [w];
  }).catch((error: unknown) => {
    if (error instanceof ReplyTaken) return [] as Wake[];
    throw error;
  });
  if (woken === null) return null;
  return { tenantId: target.tenantId, woken, ...filed };
}

/**
 * The reach-out a reply without a tag names: among the reach-outs of the contacts whose address it
 * comes from (From or the envelope, proven or not: the caller checks), the one whose Message-ID its
 * In-Reply-To or References carries, else the newest whose reference (`M-…`) it writes.
 */
async function reachOutByReference(
  tx: Tx,
  tenantId: string,
  envelopeFrom: string,
  parsed: ReplyEmail,
): Promise<ReachOutRow | undefined> {
  const senders = [
    ...new Set([parsed.from, envelopeFrom.trim().toLowerCase()].filter((a): a is string => !!a)),
  ];
  const headers = [parsed.inReplyTo, ...parsed.references].filter((h): h is string => !!h);
  if (senders.length === 0 || (headers.length === 0 && parsed.refs.length === 0)) return undefined;
  const people = await tx
    .select({ id: contact.id })
    .from(contact)
    .where(and(eq(contact.tenantId, tenantId), inArray(sql`lower(${contact.email})`, senders)));
  if (people.length === 0) return undefined;
  const rows = await tx
    .select()
    .from(reachOut)
    .where(
      and(
        eq(reachOut.tenantId, tenantId),
        inArray(
          reachOut.contactId,
          people.map((p) => p.id),
        ),
      ),
    )
    .orderBy(desc(reachOut.createdAt))
    .limit(200);
  // The resend connector's Message-ID is its idempotency key (`<run>:<node>:reach:<n>`, ./service).
  const sent = (row: ReachOutRow) =>
    `<${`${row.runId}:${row.nodeId}:reach:`.replace(/[^A-Za-z0-9.-]/g, ".")}`;
  return (
    rows.find((row) => headers.some((h) => h.startsWith(sent(row)))) ??
    rows.find((row) => parsed.refs.includes(reachRef(reachRefKey(row))))
  );
}

// ── P-3: an email reply's attachments (docs/plan.md §1.65) ─────────────────────────────────────

/** An email reply, as a raw record on the client's upload connection (the address it came to). */
export const REACH_REPLY_EMAIL_ENTITY = "ReachOutReply";

class ReplyTaken extends Error {
  override name = "ReplyTaken";
}

/**
 * Whether this client already kept an email reply with this Message-ID (any reach-out), as proven
 * or as unverified as this one: an unproven copy never stands in for the proven message.
 */
async function replyAlreadyKept(
  tx: Tx,
  tenantId: string,
  messageId: string,
  proven: boolean,
): Promise<boolean> {
  // Replies are kept on the upload connection: (connection, entity) is its unique key's prefix.
  const upload = await uploadConnection(tx, tenantId);
  if (!upload) return false;
  const [seen] = await tx
    .select({ id: rawRecord.id })
    .from(rawRecord)
    .where(
      and(
        eq(rawRecord.tenantId, tenantId),
        eq(rawRecord.connectionId, upload.id),
        eq(rawRecord.entityType, REACH_REPLY_EMAIL_ENTITY),
        sql`${rawRecord.payload}->>'messageId' = ${messageId}`,
        proven
          ? sql`(${rawRecord.payload}->>'unverified') is null`
          : sql`${rawRecord.payload}->>'unverified' = 'true'`,
      ),
    )
    .limit(1);
  return !!seen;
}

async function uploadConnection(tx: Tx, tenantId: string) {
  const [upload] = await tx
    .select({ id: connection.id, tenantId: connection.tenantId })
    .from(connection)
    .where(and(eq(connection.tenantId, tenantId), eq(connection.connector, UPLOAD_CONNECTOR_ID)))
    .orderBy(connection.createdAt)
    .limit(1);
  return upload ?? null;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Keeps an email reply: a raw record (headers, the reply's own words, what each attachment
 * became) and its PDFs and images as documents of this client (`source: email`, the raw record as
 * their origin), at most REPLY_DOCUMENTS_MAX. Checks as for forwarded mail and capture: the type
 * (declared, and the bytes' own), the documents' 32 MB, inline images left out. Each refusal is
 * counted on the reply and the raw record, never dropped silently.
 */
async function keepEmailReply(
  tx: Tx,
  input: {
    tenantId: string;
    row: ReachOutRow;
    mail: { from: string; to: string; raw: Uint8Array };
    parsed: ReplyEmail;
    content: ContentStore | undefined;
    now: Date;
    /** Kept without answering: under its own key, documents quiet (`meta.via: late_reply`). */
    keepOnly?: "late" | "unverified" | "machine" | "colleague";
    /** The sender's address Cloudflare's header proved (the contact's); null when unproven. */
    authenticatedAs: string | null;
  },
): Promise<{
  rawRecordId: string | null;
  documents: string[];
  refused: ReplyAttachmentRefusal[];
  events: EventRow[];
  fresh: string[];
}> {
  const [upload] = await tx
    .select({ id: connection.id })
    .from(connection)
    .where(
      and(eq(connection.tenantId, input.tenantId), eq(connection.connector, UPLOAD_CONNECTOR_ID)),
    )
    .orderBy(connection.createdAt)
    .limit(1);
  const out = {
    rawRecordId: null as string | null,
    documents: [] as string[],
    refused: [] as ReplyAttachmentRefusal[],
    events: [] as EventRow[],
    fresh: [] as string[],
  };
  if (!upload) return out;
  let externalId = input.row.id;
  if (input.keepOnly) {
    const messageKey = input.parsed.messageId?.slice(0, 300) || (await sha256Hex(input.mail.raw));
    externalId = `${input.row.id}:${messageKey}`;
  }
  const rawRecordId = uuidv7();
  const files = await parseForwardedEmail(input.mail.raw).catch(() => null);
  const attachments: Record<string, unknown>[] = [];
  for (const s of files?.skipped ?? []) {
    const reason = s.reason === "an inline image" ? "inline_image" : "type_not_allowed";
    out.refused.push({ contentType: s.mimeType.slice(0, 200), reason });
    attachments.push({ contentType: s.mimeType.slice(0, 200), status: "refused", reason });
  }
  for (const a of files?.attachments ?? []) {
    const refuse = (reason: string) => {
      out.refused.push({ contentType: a.mimeType, reason });
      attachments.push({
        contentType: a.mimeType,
        sizeBytes: a.bytes.length,
        status: "refused",
        reason,
      });
    };
    if (!input.content) {
      refuse("not_stored");
      continue;
    }
    if (out.documents.length >= REPLY_DOCUMENTS_MAX) {
      refuse("too_many");
      continue;
    }
    if (!bytesMatchType(a.bytes, a.mimeType)) {
      refuse("type_mismatch");
      continue;
    }
    try {
      const stored = await storeDocument(tx, input.content, {
        tenantId: input.tenantId,
        source: "email",
        connectionId: upload.id,
        bytes: a.bytes,
        // The sender's name for the file, as forwarded mail keeps it (card numbers never kept).
        filename: redactCardNumbers(a.filename),
        mimeType: a.mimeType,
        meta: {
          email: {
            from: input.parsed.from ?? input.mail.from.toLowerCase(),
            envelopeFrom: input.mail.from.toLowerCase(),
            to: input.mail.to.toLowerCase(),
            subject: input.parsed.subject,
            messageId: input.parsed.messageId,
            // Whether Cloudflare's header proved the contact's address.
            authenticated: input.authenticatedAs !== null,
            authenticatedAs: input.authenticatedAs,
          },
          rawRecordId,
          reachOutId: input.row.id,
          reachOutReply: true,
          // Kept without answering: nobody asked for it, so nothing reads it or starts on it.
          ...(input.keepOnly ? { via: "late_reply" } : {}),
        },
        ...(input.keepOnly ? { announce: false } : {}),
      });
      if (!out.documents.includes(stored.document.id)) out.documents.push(stored.document.id);
      if (stored.created && !input.keepOnly) out.fresh.push(stored.document.id);
      if (stored.event) out.events.push(stored.event);
      attachments.push({
        contentType: a.mimeType,
        sizeBytes: a.bytes.length,
        status: "filed",
        documentId: stored.document.id,
      });
    } catch (error) {
      if (!(error instanceof DocumentError)) throw error;
      refuse(error.code === "too_large" ? "too_large" : "type_not_allowed");
    }
  }
  const [made] = await tx
    .insert(rawRecord)
    .values({
      id: rawRecordId,
      tenantId: input.tenantId,
      connectionId: upload.id,
      connector: UPLOAD_CONNECTOR_ID,
      entityType: REACH_REPLY_EMAIL_ENTITY,
      externalId,
      externalVersion: null,
      payload: {
        direction: "in",
        channel: "email",
        reachOutId: input.row.id,
        ...(input.keepOnly ? { keptOnly: input.keepOnly } : {}),
        ...(input.authenticatedAs === null ? { unverified: true } : {}),
        from: input.parsed.from ?? input.mail.from.toLowerCase(),
        subject: input.parsed.subject,
        messageId: input.parsed.messageId,
        // The reply's own words (quoted history cut), as the reach-out keeps them: data only.
        text: redactCardNumbers(input.parsed.text),
        attachments,
      },
      syncedAt: input.now,
    })
    .onConflictDoNothing()
    .returning({ id: rawRecord.id });
  // Another delivery of this reply got here first: everything here rolls back.
  if (!made) throw new ReplyTaken();
  out.rawRecordId = rawRecordId;
  return out;
}
