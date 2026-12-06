// The platform services the email connectors (`resend`, `gmail`) call (EmailServices), over the
// client's contacts: may this address be emailed (a contact of this client, with email consent, not
// opted out), was this send already made or started (a re-run after a crash), where replies come
// back (the client's forwarding address), and record the email once in the contact's thread. Each
// call is one short withTenant transaction for the connection's client (invariant 1).

import {
  attachmentLine,
  type ConnectionRef,
  type EmailSendAttempt,
  type EmailServices,
  forwardingOf,
  newReplyTag,
  RESEND_CONNECTOR_ID,
  UPLOAD_CONNECTOR_ID,
} from "@countersign/connectors";
import { consentBlockFor, ownForEmail, TEST_PERSON_CONTACT_ID, uuidv7 } from "@countersign/core";
import {
  areaOwner,
  areaOwnerVersion,
  connection as connectionTable,
  contact,
  type Db,
  externalAction,
  message,
  rawRecord,
  run,
  type Tx,
  tenant,
  withTenant,
} from "@countersign/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  clientMemberEmails,
  contactThread,
  getContact,
  reachContactFor,
  runTestPerson,
  type ThreadMessageBody,
} from "../messaging/contacts";
import { meter } from "../metering";
import { sandboxDeliverTo } from "./sandbox-delivery";

export const EMAIL_MESSAGE_ENTITY = "EmailMessage";
/** A send started and not yet known to be done (Gmail takes no idempotency key). */
export const EMAIL_ATTEMPT_ENTITY = "EmailAttempt";
/** A started send the provider refused: it answered and sent nothing, so it may be tried again. */
export const EMAIL_ATTEMPT_REFUSED_ENTITY = "EmailAttemptRefused";
/** Owner, 2026-11-29: the reply tag a Sandbox-redirected send goes with, kept once per key. */
export const SANDBOX_REPLY_TAG_ENTITY = "SandboxReplyTag";
/** Owner, 2026-12-02: the reply tag a plain send goes with as addressed, kept once per key. */
export const PLAIN_REPLY_TAG_ENTITY = "PlainReplyTag";

// DECISION: the first try keeps the record it always had (external version null), so a send
// started before tries were numbered still stands; try n > 1 has version "n", and a refusal of
// try n is its own record with version "n". Records are only ever added (raw_record is immutable).
const attemptVersion = (attempt: number) => (attempt === 1 ? null : String(attempt));

const BLOCK_WORDS = {
  opted_out: "this contact opted out of messages",
  no_address: "this contact has no email address",
  no_consent: "this contact hasn't agreed to email",
} as const;

/**
 * The reply tag for a send under this key (a Sandbox redirect's, or a plain send's as addressed):
 * made once and kept (a raw record on the connection, its id the tag's), so a retried send goes
 * with the same tag.
 */
// DECISION (owner, 2026-11-29): a plain send has no reach-out to carry its tag, so the tag is kept
// as its own raw record, made before the provider is called (Resend's retries under the same key
// must carry the same Reply-To). The tag names the record by its id, as a reach-out's names the
// reach-out, with 8 random characters a reply must match; no new table or column.
async function keptReplyTag(
  tx: Tx,
  connection: ConnectionRef,
  idempotencyKey: string,
  now: Date,
  entityType: typeof SANDBOX_REPLY_TAG_ENTITY | typeof PLAIN_REPLY_TAG_ENTITY,
): Promise<string | null> {
  const id = uuidv7();
  await tx
    .insert(rawRecord)
    .values({
      id,
      tenantId: connection.tenantId,
      connectionId: connection.id,
      connector: connection.connector,
      entityType,
      externalId: idempotencyKey,
      externalVersion: null,
      payload: { idempotencyKey, replyTag: newReplyTag(id) },
      syncedAt: now,
    })
    .onConflictDoNothing();
  const [kept] = await tx
    .select({ payload: rawRecord.payload })
    .from(rawRecord)
    .where(
      and(
        eq(rawRecord.tenantId, connection.tenantId),
        eq(rawRecord.connectionId, connection.id),
        eq(rawRecord.entityType, entityType),
        eq(rawRecord.externalId, idempotencyKey),
      ),
    );
  const tag = (kept?.payload as { replyTag?: unknown } | undefined)?.replyTag;
  return typeof tag === "string" ? tag : null;
}

export function dbEmailServices(db: Db, connection: ConnectionRef): EmailServices {
  const tenantId = connection.tenantId;
  return {
    // Owner, 2026-11-29: the Sandbox is sealed (`sandboxDeliverTo`); a redirected send goes with
    // a reply tag, so the operator's reply answers as the contact it was for.
    deliverTo({ to, name, idempotencyKey }) {
      return withTenant(db, tenantId, async (tx) => {
        const delivery = await sandboxDeliverTo(tx, tenantId, { channel: "email", to, name });
        if (!delivery || !("to" in delivery) || !idempotencyKey) return delivery;
        const replyTag = await keptReplyTag(
          tx,
          connection,
          idempotencyKey,
          new Date(),
          SANDBOX_REPLY_TAG_ENTITY,
        );
        return replyTag ? { ...delivery, replyTag } : delivery;
      });
    },
    // Owner, 2026-12-02: a plain send as addressed goes with its own reply tag, so its reply
    // comes back to the agent that sent it (./sandbox-replies.ts) instead of to the sending domain.
    plainReplyTag(idempotencyKey) {
      return withTenant(db, tenantId, (tx) =>
        keptReplyTag(tx, connection, idempotencyKey, new Date(), PLAIN_REPLY_TAG_ENTITY),
      );
    },
    // Owner, 2026-12-03: the sender's name is the run's area owner (its name now) at the client.
    senderOf({ idempotencyKey, to }) {
      // The key starts with the run's id (`<run>:<node>:…`, the executor's idempotency key).
      const runId = idempotencyKey.split(":")[0] ?? "";
      if (!/^[0-9a-f-]{36}$/i.test(runId)) return Promise.resolve(null);
      return withTenant(db, tenantId, async (tx) => {
        const [client] = await tx
          .select({ name: tenant.name })
          .from(tenant)
          .where(eq(tenant.id, tenantId));
        const [owner] = await tx
          .select({ name: areaOwner.name })
          .from(run)
          .innerJoin(
            areaOwnerVersion,
            and(
              eq(areaOwnerVersion.id, run.ownerVersionId),
              eq(areaOwnerVersion.tenantId, run.tenantId),
            ),
          )
          .innerJoin(
            areaOwner,
            and(
              eq(areaOwner.id, areaOwnerVersion.ownerId),
              eq(areaOwner.tenantId, areaOwnerVersion.tenantId),
            ),
          )
          .where(and(eq(run.id, runId), eq(run.tenantId, tenantId)));
        // To the client's own people (an employee or a user) it comes from Mezonas.
        const [c] = await tx
          .select({ relationship: contact.relationship })
          .from(contact)
          .where(and(eq(contact.tenantId, tenantId), eq(contact.email, to.toLowerCase())));
        const internal =
          ownForEmail({ relationship: c?.relationship }) ||
          (await clientMemberEmails(tx, tenantId)).has(to.toLowerCase());
        return { person: owner?.name ?? null, client: client?.name ?? "", internal };
      });
    },
    checkSend({ to, runId }) {
      return withTenant(db, tenantId, async (tx) => {
        const [c] = await tx
          .select()
          .from(contact)
          .where(and(eq(contact.tenantId, tenantId), eq(contact.email, to.toLowerCase())));
        // Owner, 2026-12-04: one of this test run's own test people, for this run only.
        const tester = await runTestPerson(tx, tenantId, runId, "email", to);
        if (!c) {
          return tester
            ? { ok: true, contact: { id: TEST_PERSON_CONTACT_ID, name: tester.name } }
            : { ok: false, message: "that address is not one of this client's contacts" };
        }
        // AS8: the client's own people (employees and users) count as agreeing to email.
        const block = consentBlockFor(await reachContactFor(tx, c), "email");
        if (block && block in BLOCK_WORDS && !(tester && block === "no_consent")) {
          return { ok: false, message: BLOCK_WORDS[block as keyof typeof BLOCK_WORDS] };
        }
        return { ok: true, contact: { id: c.id, name: c.name } };
      });
    },

    startAttempt(a) {
      return withTenant(db, tenantId, async (tx) => {
        // Once per key and try (the raw record's external id and version): a second start keeps
        // the first.
        const attempt = a.attempt ?? 1;
        const { refused: _refused, ...rest } = a;
        await tx
          .insert(rawRecord)
          .values({
            tenantId,
            connectionId: connection.id,
            connector: connection.connector,
            entityType: EMAIL_ATTEMPT_ENTITY,
            externalId: a.idempotencyKey,
            externalVersion: attemptVersion(attempt),
            payload: { ...rest, attempt, startedAt: a.startedAt.toISOString() },
            syncedAt: a.startedAt,
          })
          .onConflictDoNothing();
      });
    },

    attemptFor(idempotencyKey) {
      return withTenant(db, tenantId, async (tx) => {
        const rows = await tx
          .select({
            entityType: rawRecord.entityType,
            version: rawRecord.externalVersion,
            payload: rawRecord.payload,
          })
          .from(rawRecord)
          .where(
            and(
              eq(rawRecord.tenantId, tenantId),
              eq(rawRecord.connectionId, connection.id),
              inArray(rawRecord.entityType, [EMAIL_ATTEMPT_ENTITY, EMAIL_ATTEMPT_REFUSED_ENTITY]),
              eq(rawRecord.externalId, idempotencyKey),
            ),
          );
        const tryOf = (version: string | null) => (version === null ? 1 : Number(version));
        const newest = rows
          .filter((r) => r.entityType === EMAIL_ATTEMPT_ENTITY)
          .sort((x, y) => tryOf(y.version) - tryOf(x.version))[0];
        if (!newest) return null;
        const attempt = tryOf(newest.version);
        const refused = rows.some(
          (r) => r.entityType === EMAIL_ATTEMPT_REFUSED_ENTITY && tryOf(r.version) === attempt,
        );
        const p = newest.payload as Omit<EmailSendAttempt, "startedAt"> & { startedAt: string };
        return { ...p, startedAt: new Date(p.startedAt), attempt, refused };
      });
    },

    refuseAttempt({ idempotencyKey, attempt, reason, at }) {
      return withTenant(db, tenantId, async (tx) => {
        await tx
          .insert(rawRecord)
          .values({
            tenantId,
            connectionId: connection.id,
            connector: connection.connector,
            entityType: EMAIL_ATTEMPT_REFUSED_ENTITY,
            externalId: idempotencyKey,
            externalVersion: attemptVersion(attempt),
            payload: {
              idempotencyKey,
              attempt,
              reason: reason.slice(0, 200),
              at: at.toISOString(),
            },
            syncedAt: at,
          })
          .onConflictDoNothing();
      });
    },

    replyAddress() {
      return withTenant(db, tenantId, async (tx) => {
        const [up] = await tx
          .select()
          .from(connectionTable)
          .where(
            and(
              eq(connectionTable.tenantId, tenantId),
              eq(connectionTable.connector, UPLOAD_CONNECTOR_ID),
            ),
          )
          .orderBy(connectionTable.createdAt)
          .limit(1);
        return up ? (forwardingOf(up).address ?? null) : null;
      });
    },

    sentFor(idempotencyKey) {
      return withTenant(db, tenantId, async (tx) => {
        const [row] = await tx
          .select({ payload: rawRecord.payload })
          .from(rawRecord)
          .where(
            and(
              eq(rawRecord.tenantId, tenantId),
              eq(rawRecord.connectionId, connection.id),
              eq(rawRecord.entityType, EMAIL_MESSAGE_ENTITY),
              sql`${rawRecord.payload}->>'idempotencyKey' = ${idempotencyKey}`,
            ),
          )
          .limit(1);
        const p = row?.payload as { output?: unknown } | undefined;
        return (p?.output as Awaited<ReturnType<EmailServices["sentFor"]>>) ?? null;
      });
    },

    recordOutbound(m) {
      return withTenant(db, tenantId, async (tx) => {
        const [stored] = await tx
          .insert(rawRecord)
          .values({
            tenantId,
            connectionId: m.connectionId,
            connector: connection.connector,
            entityType: EMAIL_MESSAGE_ENTITY,
            externalId: m.output.id,
            externalVersion: null,
            payload: {
              direction: "out",
              output: m.output,
              subject: m.subject,
              text: m.text,
              contactId: m.contactId,
              idempotencyKey: m.idempotencyKey,
              // Owner, 2026-11-29: where the Sandbox sent it, and the tag its reply comes back with.
              ...(m.deliveredTo ? { redirectedTo: m.deliveredTo.toLowerCase() } : {}),
              ...(m.replyTag ? { replyTag: m.replyTag } : {}),
              // Owner, 2026-11-30: kept in the Sandbox (the persona inbox).
              ...(m.kept ? { kept: true } : {}),
            },
            syncedAt: m.sentAt,
          })
          .onConflictDoNothing()
          .returning({ id: rawRecord.id });
        if (!stored) return;
        const [action] = await tx
          .select({
            agentVersionId: externalAction.agentVersionId,
            runId: externalAction.runId,
            agentId: run.agentId,
          })
          .from(externalAction)
          .leftJoin(
            run,
            and(eq(run.id, externalAction.runId), eq(run.tenantId, externalAction.tenantId)),
          )
          .where(
            and(
              eq(externalAction.tenantId, tenantId),
              eq(externalAction.idempotencyKey, m.idempotencyKey),
            ),
          )
          .limit(1);
        // §1.210: an email through Resend is ours to pay for (Gmail and Outlook send from the
        // client's own account), against the run that sent it.
        if (connection.connector === RESEND_CONNECTOR_ID) {
          await meter(tx, {
            tenantId,
            measure: "emails",
            source: "run",
            key: `resend:${m.output.id}`,
            agentId: action?.agentId ?? null,
            runId: action?.runId ?? null,
          });
        }
        // A one-off tester has no contact, so no thread: the record above and the run keep it.
        if (m.contactId === TEST_PERSON_CONTACT_ID) return;
        const c = await getContact(tx, tenantId, m.contactId);
        const threadId = await contactThread(tx, c);
        const body: ThreadMessageBody = {
          direction: "out",
          channel: "email",
          // P-3: the files that went with it, by name and size (docs/plan.md §1.65).
          text: [`${m.subject}\n\n${m.text}`, attachmentLine(m.output.attachments ?? [])]
            .filter(Boolean)
            .join("\n\n"),
          sid: m.output.id,
          rawRecordId: stored.id,
          status: "sent",
        };
        await tx.insert(message).values({
          tenantId,
          threadId,
          senderType: "agent",
          agentVersionId: action?.agentVersionId ?? null,
          body: body as unknown as Record<string, unknown>,
          sources: [stored.id],
        });
      });
    },
  };
}
