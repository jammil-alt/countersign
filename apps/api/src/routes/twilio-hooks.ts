// Twilio's webhooks (docs/plan.md §1.22): `POST /api/twilio/:tenantId/messages` (a text or WhatsApp
// message to one of the client's numbers) and `/status` (delivery status of a message we sent). No
// session: X-Twilio-Signature under the client's subaccount auth token, over the URL we gave Twilio,
// is the credential. The path's client scopes the lookup (withTenant); the AccountSid must be that
// client's subaccount and an inbound message's To one of its numbers. Unknown client, wrong
// account, bad signature: all 403 with nothing to probe.
//
// Each message is stored once (a raw record keyed by its SID; a status by SID and status), so a
// replayed delivery, signed or not, is acknowledged and does nothing. STOP and START are acted on
// in the same transaction, before anything else can send. The text is the sender's: it goes to the
// contact's thread for people to read and is reached by agents only through `message.get`
// (invariants 9 and 12); the events carry no text.

import {
  formDecode,
  keywordOfInbound,
  MESSAGE_RECEIVED_EVENT,
  MESSAGE_STATUS_EVENT,
  type MessageReceivedPayload,
  type MessageStatusPayload,
  parseInbound,
  parseStatus,
  readTwilioConfig,
  TWILIO_CONNECTOR_ID,
  TWILIO_MESSAGE_ENTITY,
  TWILIO_STATUS_ENTITY,
  twilioCredentialsOf,
  verifyTwilioSignature,
} from "@countersign/connectors";
import {
  type ConversationCapture,
  captureAllows,
  inboundText,
  redactCardNumbers,
  routes,
  TWIML_EMPTY,
} from "@countersign/core";
import { connection, message, rawRecord, type Tx, tenant, withTenant } from "@countersign/db";
import { type EventRow, emit } from "@countersign/senses";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Context, Hono } from "hono";
import { z } from "zod";
import { consumeTextReply, type Wake, wakeRelease } from "../access/release";
// §1.150: Sloan by text
import {
  isAccountTextLine,
  postToSloan,
  sloanIsOn,
  sloanTextSender,
  waitedOnByAnAgent,
} from "../account/reach";
import { readTextLimited } from "../body";
// v0.14 capture: WhatsApp conversations and their attachments
import {
  type ConversationRow,
  ensureDirectConversation,
  type StoredCapture,
} from "../conversations/capture";
import { type CaptureParams, captureAgentOf } from "../conversations/media";
import { captureDepsFor, captureJobsFor } from "../conversations/start";
import { type AppEnv, errorResponse, HttpError } from "../http";
import {
  applyKeyword,
  contactThread,
  createContact,
  findContactByNumber,
  markThreadStatus,
  type ThreadMessageBody,
} from "../messaging/contacts";
import { meter } from "../metering";
// P-3: attachments both ways
import { replyMediaJob } from "../reach/reply-media";
import { redirectedTextContact } from "../reach/sandbox-replies";
import { dispatchEvents } from "../runs/dispatch";
import { isPersonaNumber, keepPersonaText } from "../sandbox/personas";
import { connectionCredentials } from "../secrets";
// P-7: message translation
import { translateLater, translationDepsFor } from "../translate/service";
// v0.12 W2-E: inbound dispatch to agents' message triggers
import { routeInboundText } from "../triggers/inbound-text";
import { type InboundReply, replyDepsFromEnv, sendReplies } from "../triggers/replies";
import { heldMediaIndexes } from "../triggers/text-hold";

const Params = z.object({ tenantId: z.uuid() });
/** An inbound text consumed by a human release: kept without its text, once per SID. */
const RELEASE_REPLY_ENTITY = "ReleaseReply";
const MAX_BYTES = 64 * 1024;

const refuse = () => new HttpError(403, "forbidden", "unknown client or bad signature");

function twiml(c: Context<AppEnv>, status = 200) {
  return c.body(TWIML_EMPTY, status as 200, { "content-type": "text/xml; charset=utf-8" });
}

async function readForm(req: Request): Promise<Record<string, string>> {
  const text = await readTextLimited(req, MAX_BYTES);
  if (text === null) throw new HttpError(413, "too_large", "the body is too large");
  try {
    return formDecode(text);
  } catch {
    throw new HttpError(400, "invalid_body", "the form is malformed");
  }
}

/** The client's Twilio connection, checked against the AccountSid and the signature. */
async function verified(
  tx: Tx,
  c: Context<AppEnv>,
  tenantId: string,
  form: Record<string, string>,
  which: "messages" | "status",
) {
  const services = c.get("req").services();
  const [row] = await tx
    .select()
    .from(connection)
    .where(
      and(
        eq(connection.tenantId, tenantId),
        eq(connection.connector, TWILIO_CONNECTOR_ID),
        eq(connection.status, "connected"),
        sql`${connection.config}->>'subaccountSid' = ${form.AccountSid ?? ""}`,
      ),
    )
    .limit(1);
  const config = row ? readTwilioConfig(row.config) : null;
  if (!row || !config) throw refuse();
  const auth = twilioCredentialsOf(
    await (await connectionCredentials(tx, services.env, row)).get(),
  );
  if (!auth) throw refuse();
  const ok = await verifyTwilioSignature({
    authToken: auth.authToken,
    // DECISION: the signature is checked over the URL we gave Twilio (stored with the connection),
    // not the URL this request arrived at, which a proxy in front of the Worker may rewrite.
    url: config.webhooks[which],
    params: form,
    signature: c.req.header("x-twilio-signature"),
  });
  if (!ok) throw refuse();
  return { row, config };
}

export function twilioHookRoutes(app: Hono<AppEnv>): void {
  app.post(routes.twilioInboundMessage.path, async (c) => {
    try {
      const params = Params.safeParse(c.req.param());
      if (!params.success) throw refuse();
      const { tenantId } = params.data;
      const form = await readForm(c.req.raw);
      const services = c.get("req").services();
      const now = new Date();
      const collect: EventRow[] = [];
      let released: Wake | null = null;
      // v0.12 W2-E
      let replies: InboundReply[] = [];
      // v0.14 capture: the attachments to fetch once this transaction commits.
      let capture: CaptureParams | null = null;
      // P-3: a reach-out reply's files, fetched after the commit as their own job.
      let replyMedia: CaptureParams | null = null;
      // Owner, 2026-11-30: a held text's files and release, as its own job after the commit.
      let heldJob: CaptureParams | null = null;
      // P-7: a new message to translate once this transaction commits (docs/plan.md §1.69).
      let translate = false;
      await withTenant(services.db, tenantId, async (tx) => {
        const { row, config } = await verified(tx, c, tenantId, form, "messages");
        // A card number in a text is never stored (PCI DSS 3.3, docs/plan.md §1.35).
        const parsed = parseInbound(form);
        if (!parsed) throw new HttpError(400, "invalid_body", "not a Twilio message");
        const msg = { ...parsed, text: redactCardNumbers(parsed.text) };
        if (!config.numbers.some((n) => n.phoneNumber === msg.to)) throw refuse();
        // A code for a pending human release is consumed before anything is stored: no raw
        // record of its text, no thread line, no event, so no agent or person reads it there
        // (docs/plan.md §1.26). A marker without the text keeps Twilio's retries from reading it
        // as a new message.
        const [seen] = await tx
          .select({ id: rawRecord.id })
          .from(rawRecord)
          .where(
            and(
              eq(rawRecord.tenantId, tenantId),
              eq(rawRecord.connectionId, row.id),
              inArray(rawRecord.entityType, [TWILIO_MESSAGE_ENTITY, RELEASE_REPLY_ENTITY]),
              eq(rawRecord.externalId, msg.sid),
            ),
          )
          .limit(1);
        if (seen) return;
        // Owner, 2026-11-30: a text to the Sandbox's real persona (the channel test) is kept as
        // theirs, never read as a message to the Sandbox's agents.
        const [owner] = await tx
          .select({ settings: tenant.settings })
          .from(tenant)
          .where(eq(tenant.id, tenantId));
        if (isPersonaNumber(owner?.settings, msg.to)) {
          await keepPersonaText(tx, {
            tenantId,
            connectionId: row.id,
            sid: msg.sid,
            channel: msg.channel,
            from: msg.from,
            to: msg.to,
            text: msg.text,
            media: msg.media,
          });
          return;
        }
        // §1.210: Twilio charges for a text received too: the client's own usage, once per SID.
        await meter(tx, {
          tenantId,
          measure: "messages",
          source: "inbound",
          key: `twilio:${msg.sid}`,
        });
        if (msg.channel === "sms") {
          const reply = await consumeTextReply(
            tx,
            { secrets: services.env },
            {
              tenantId,
              from: msg.from,
              text: msg.text,
              now,
            },
          );
          if (reply.consumed) {
            await tx.insert(rawRecord).values({
              tenantId,
              connectionId: row.id,
              connector: TWILIO_CONNECTOR_ID,
              entityType: RELEASE_REPLY_ENTITY,
              externalId: msg.sid,
              externalVersion: null,
              payload: { direction: "in", channel: msg.channel, from: msg.from, to: msg.to },
              syncedAt: now,
            });
            released = reply.wake;
            return;
          }
        }
        // v0.14 capture: a WhatsApp message belongs to its contact's conversation, made on the
        // first message (the contact too, as below), whose setting decides what the record keeps:
        // the text or not, and which attachments to fetch (docs/plan.md §1.55).
        let conv: ConversationRow | null = null;
        let knownBefore: boolean | null = null;
        if (msg.channel === "whatsapp") {
          let who = await findContactByNumber(tx, tenantId, "whatsapp", msg.from);
          knownBefore = who !== null;
          who ??= await createContact(
            tx,
            tenantId,
            { name: msg.profileName?.trim() || msg.from, whatsapp: msg.from },
            null,
            now,
          );
          conv = await ensureDirectConversation(tx, {
            tenantId,
            connectionId: row.id,
            channel: "whatsapp",
            contactId: who.id,
            title: who.name,
            knownContact: knownBefore,
          });
        }
        const setting = conv ? (conv.capture as ConversationCapture) : null;
        const archive = setting?.archive ?? true;
        const kept: StoredCapture | null =
          conv && setting
            ? {
                conversationId: conv.id,
                archive,
                wanted: msg.media
                  .filter((m) => m.mediaSid && captureAllows(setting, m.contentType))
                  .map((m) => m.index),
              }
            : null;
        const [stored] = await tx
          .insert(rawRecord)
          .values({
            tenantId,
            connectionId: row.id,
            connector: TWILIO_CONNECTOR_ID,
            entityType: TWILIO_MESSAGE_ENTITY,
            externalId: msg.sid,
            externalVersion: null,
            payload: {
              direction: "in",
              channel: msg.channel,
              from: msg.from,
              to: msg.to,
              // v0.14 capture: with archiving off, only the envelope is kept.
              text: archive ? msg.text : "",
              numMedia: msg.numMedia,
              // Index, declared type and media SID: never Twilio's link.
              media: msg.media,
              profileName: msg.profileName,
              ...(kept ? { capture: kept } : {}),
            },
            syncedAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: rawRecord.id });
        // Delivered before (Twilio retries, or a replay): acknowledged, nothing more.
        if (!stored) return;
        // P-7: translated after the commit, beside the record, when the client has it on.
        translate = archive;
        if (kept && kept.wanted.length > 0) {
          capture = {
            tenantId,
            connectionId: row.id,
            rawRecordId: stored.id,
            messageSid: msg.sid,
            indexes: kept.wanted,
            reason: "inbound",
          };
        }

        let contactRow = await findContactByNumber(tx, tenantId, msg.channel, msg.from);
        // v0.14 capture: a WhatsApp contact made above for this message is still a stranger.
        let knownContact = knownBefore ?? contactRow !== null;
        if (!contactRow) {
          // DECISION: someone not yet a contact becomes one, with no consent, so their thread and
          // any STOP are kept; consent still has to be given before anyone texts them.
          contactRow = await createContact(
            tx,
            tenantId,
            {
              name: msg.profileName?.trim() || msg.from,
              ...(msg.channel === "sms" ? { phone: msg.from } : { whatsapp: msg.from }),
            },
            null,
            now,
          );
        }
        const keyword = keywordOfInbound(msg);
        if (keyword) contactRow = await applyKeyword(tx, contactRow, keyword, msg.channel, now);
        // Owner, 2026-11-29: in the Sandbox, a text from where a plain send was redirected is the
        // contact's it was for (the operator plays them), unless a redirected reach-out claims it.
        // A keyword (STOP, START, HELP) stays the sender's own.
        const playing = keyword
          ? null
          : await redirectedTextContact(tx, tenantId, { from: msg.from, channel: msg.channel });
        if (playing) {
          contactRow = playing;
          knownContact = true;
        }
        // P-3: a reply to an open reach-out keeps its PDFs and images (docs/plan.md §1.65).
        replyMedia = await replyMediaJob(tx, {
          tenantId,
          connectionId: row.id,
          rawRecordId: stored.id,
          messageSid: msg.sid,
          contactId: contactRow.id,
          channel: msg.channel,
          media: msg.media,
          keyword,
        });

        const threadId = await contactThread(tx, contactRow);
        const body: ThreadMessageBody = {
          direction: "in",
          channel: msg.channel,
          // v0.14 capture: not kept when the conversation keeps no text.
          text: archive ? msg.text : "",
          sid: msg.sid,
          rawRecordId: stored.id,
          status: null,
        };
        await tx.insert(message).values({
          tenantId,
          threadId,
          senderType: "contact",
          senderId: contactRow.id,
          body: body as unknown as Record<string, unknown>,
          sources: [stored.id],
        });
        const payload: MessageReceivedPayload = {
          connectionId: row.id,
          channel: msg.channel,
          messageSid: msg.sid,
          rawRecordId: stored.id,
          contactId: contactRow.id,
          knownContact,
          from: msg.from,
          to: msg.to,
          keyword,
          numMedia: msg.numMedia,
          receivedAt: now.toISOString(),
        };
        const ev = await emit(
          tx,
          {
            tenantId,
            type: MESSAGE_RECEIVED_EVENT,
            subjectType: "raw_record",
            subjectId: stored.id,
            payload,
          },
          { registry: services.platform.events },
        );
        if (ev) collect.push(ev);
        // v0.12 W2-E: a message to a number bound to an agent's channel starts its message
        // triggers (`inbound.message`), or gets the polite reply (docs/plan.md §1.48). Keywords
        // (STOP, START, HELP) are never requests.
        if (!keyword) {
          // §1.150: a text to the account's number from one of the client's people, signed up
          // for texts, that no agent takes and no agent waits on, is theirs to Sloan.
          const sloanPerson =
            msg.channel === "sms" &&
            knownContact &&
            archive &&
            msg.text.trim() !== "" &&
            (await isAccountTextLine(tx, tenantId, row.id, msg.to)) &&
            !(await waitedOnByAnAgent(tx, tenantId, contactRow.id)) &&
            (await sloanIsOn(tx, tenantId))
              ? await sloanTextSender(tx, tenantId, contactRow)
              : null;
          const taken = { value: false };
          // Owner, 2026-11-30: a text an agent takes is held a moment, its files filed meanwhile.
          const hold =
            msg.channel === "sms"
              ? { wanted: heldMediaIndexes(msg.media), held: [] as string[] }
              : null;
          replies = await routeInboundText(tx, {
            tenantId,
            connectionId: row.id,
            channel: msg.channel,
            sid: msg.sid,
            contact: contactRow,
            knownContact,
            rawRecordId: stored.id,
            from: msg.from,
            to: msg.to,
            now,
            registry: services.platform.events,
            collect,
            // v0.14 capture: the conversation's agent hears of the message after its downloads.
            skipAgentId: setting && kept ? captureAgentOf(setting, kept.wanted) : null,
            sloanTakesTheRest: sloanPerson !== null,
            taken,
            ...(hold ? { hold } : {}),
          });
          if (hold && hold.held.length > 0) {
            heldJob = {
              tenantId,
              connectionId: row.id,
              rawRecordId: stored.id,
              messageSid: msg.sid,
              indexes: hold.wanted,
              reason: "held",
              contactId: contactRow.id,
              channel: "sms",
            };
          }
          if (sloanPerson && !taken.value) {
            await postToSloan(tx, {
              tenantId,
              person: sloanPerson,
              channel: "sms",
              // Card numbers redacted, as an agent's inbound text is read.
              text: inboundText(msg.text),
              // The number written to: Sloan's answer goes back from it.
              extra: { sms: { connectionId: row.id, to: msg.to } },
              registry: services.platform.events,
              collect,
            });
          }
        }
      });
      if (collect.length > 0) {
        c.get("req").deferred.push(() =>
          dispatchEvents({ db: services.db, instances: services.instances }, collect),
        );
      }
      // v0.14 capture: the attachments are fetched after the commit, as a durable job.
      if (capture) {
        const params: CaptureParams = capture;
        c.get("req").deferred.push(() =>
          captureJobsFor(
            services.env,
            captureDepsFor({
              db: services.db,
              env: services.env,
              deps: services.deps,
              platform: services.platform,
            }),
          ).start(params),
        );
      }
      // P-3: a reach-out reply's PDFs and images, after the reply is matched (docs/plan.md §1.65).
      if (replyMedia) {
        const params: CaptureParams = replyMedia;
        c.get("req").deferred.push(() =>
          captureJobsFor(
            services.env,
            captureDepsFor({
              db: services.db,
              env: services.env,
              deps: services.deps,
              platform: services.platform,
            }),
          ).start(params),
        );
      }
      // Owner, 2026-11-30: a held text's files, then its release (../triggers/text-hold.ts).
      if (heldJob) {
        const params: CaptureParams = heldJob;
        c.get("req").deferred.push(() =>
          captureJobsFor(
            services.env,
            captureDepsFor({
              db: services.db,
              env: services.env,
              deps: services.deps,
              platform: services.platform,
            }),
          ).start(params),
        );
      }
      // P-7: the client's new messages, translated beside their originals (docs/plan.md §1.69).
      if (translate) {
        const deps = translationDepsFor(services);
        c.get("req").deferred.push(() => translateLater(deps, tenantId));
      }
      // v0.12 W2-E: the fixed replies go after the commit.
      if (replies.length > 0) {
        const sendNow = replies;
        c.get("req").deferred.push(() =>
          sendReplies(
            services.db,
            tenantId,
            replyDepsFromEnv(services.env, services.deps.fetch?.(services.env)),
            sendNow,
          ),
        );
      }
      const wake = released;
      if (wake) await wakeRelease(services.instances, wake);
      return twiml(c);
    } catch (error) {
      return errorResponse(c, error);
    }
  });

  app.post(routes.twilioMessageStatus.path, async (c) => {
    try {
      const params = Params.safeParse(c.req.param());
      if (!params.success) throw refuse();
      const { tenantId } = params.data;
      const form = await readForm(c.req.raw);
      const services = c.get("req").services();
      const now = new Date();
      const collect: EventRow[] = [];
      await withTenant(services.db, tenantId, async (tx) => {
        const { row } = await verified(tx, c, tenantId, form, "status");
        const st = parseStatus(form);
        if (!st) throw new HttpError(400, "invalid_body", "not a Twilio status callback");
        const [stored] = await tx
          .insert(rawRecord)
          .values({
            tenantId,
            connectionId: row.id,
            connector: TWILIO_CONNECTOR_ID,
            entityType: TWILIO_STATUS_ENTITY,
            externalId: `${st.sid}:${st.status}`,
            externalVersion: null,
            payload: {
              sid: st.sid,
              status: st.status,
              errorCode: st.errorCode,
              to: st.to,
              channel: st.channel,
            },
            syncedAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: rawRecord.id });
        if (!stored) return;
        await markThreadStatus(tx, tenantId, st.sid, st.status);
        const payload: MessageStatusPayload = {
          connectionId: row.id,
          channel: st.channel,
          messageSid: st.sid,
          rawRecordId: stored.id,
          status: st.status,
          errorCode: st.errorCode,
          to: st.to,
          at: now.toISOString(),
        };
        const ev = await emit(
          tx,
          {
            tenantId,
            type: MESSAGE_STATUS_EVENT,
            subjectType: "raw_record",
            subjectId: stored.id,
            payload,
          },
          { registry: services.platform.events },
        );
        if (ev) collect.push(ev);
      });
      if (collect.length > 0) {
        c.get("req").deferred.push(() =>
          dispatchEvents({ db: services.db, instances: services.instances }, collect),
        );
      }
      return twiml(c);
    } catch (error) {
      return errorResponse(c, error);
    }
  });
}
