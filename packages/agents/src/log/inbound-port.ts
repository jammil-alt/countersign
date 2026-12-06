// v0.12 W2-E: the message behind `inbound.get` (InboundPort), read from the run's own trigger in
// one client-scoped transaction (invariant 1): an email to the agent (raw record `InboundMessage`,
// kept for this agent), a text or WhatsApp (Twilio's raw record `Message`), or a thread message (a
// command or a request Sloan passed). Only what the run's trigger points at is read.

import { INBOUND_MESSAGE_ENTITY, isUuid } from "@countersign/core";
import {
  agent,
  appUser,
  contact,
  type Db,
  message,
  rawRecord,
  run,
  withTenant,
} from "@countersign/db";
import { and, eq } from "drizzle-orm";
import type { InboundMessageForTool, InboundPort } from "../tools/inbound";

/** Twilio's raw record of a message in or out (connectors' TWILIO_MESSAGE_ENTITY). */
const TWILIO_MESSAGE_ENTITY = "Message";
const CHANNELS = new Set(["email", "sms", "whatsapp", "command", "sloan"]);

interface TriggerPayload {
  channel?: unknown;
  contactId?: unknown;
  userId?: unknown;
  rawRecordId?: unknown;
  threadId?: unknown;
  messageId?: unknown;
  documents?: unknown;
  testMessage?: unknown;
}

// DECISION (AP agents, 2026-12-01): a test case's payload can't point at a kept email (its raw
// record is the client's, not the Sandbox's), so a test run's payload may carry the message
// itself as `testMessage: { subject?, text, receivedAt? }`, with `channel` and the sender's
// `contactId` beside it as a real trigger's are. Only a test run reads it (`run.mode`), so a live
// run never takes a message from its payload; it stays data for `inbound.get` (invariant 9).
/** The message a test run's payload carries in place of a kept one; null when it carries none. */
function testMessageOf(
  p: TriggerPayload,
): { subject: string | null; text: string; receivedAt: string | null } | null {
  const m = p.testMessage;
  if (!m || typeof m !== "object" || Array.isArray(m)) return null;
  const t = m as Record<string, unknown>;
  if (typeof t.text !== "string") return null;
  return {
    subject: typeof t.subject === "string" ? t.subject.slice(0, 1000) : null,
    text: t.text.slice(0, 100_000),
    receivedAt: typeof t.receivedAt === "string" ? t.receivedAt.slice(0, 40) : null,
  };
}

const idOrNull = (v: unknown) => (typeof v === "string" && isUuid(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" ? v : null);

type Tx = Parameters<Parameters<typeof withTenant>[2]>[0];

/** Whether `agentId` is the Sandbox test copy of the template `templateId`. */
async function testCopyOf(
  tx: Tx,
  tenantId: string,
  agentId: string,
  templateId: unknown,
): Promise<boolean> {
  if (typeof templateId !== "string" || !isUuid(templateId)) return false;
  const [a] = await tx
    .select({ testCopy: agent.testCopy, templateId: agent.templateId })
    .from(agent)
    .where(and(eq(agent.id, agentId), eq(agent.tenantId, tenantId)));
  return a?.testCopy === true && a.templateId === templateId;
}

export function dbInboundPort(db: Db): InboundPort {
  return {
    get(tenantId, input) {
      return withTenant(db, tenantId, async (tx) => {
        const [r] = await tx
          .select({ trigger: run.trigger, agentId: run.agentId, mode: run.mode })
          .from(run)
          .where(and(eq(run.id, input.runId), eq(run.tenantId, tenantId)));
        if (!r || r.agentId !== input.agentId) return null;
        const p = ((r.trigger as { payload?: unknown } | null)?.payload ??
          null) as TriggerPayload | null;
        const channel = str(p?.channel);
        if (!p || !channel || !CHANNELS.has(channel)) return null;
        const contactId = idOrNull(p.contactId);
        const userId = idOrNull(p.userId);
        const documents = Array.isArray(p.documents)
          ? p.documents.filter((d): d is string => typeof d === "string" && isUuid(d))
          : [];
        let name: string | null = null;
        if (contactId) {
          const [c] = await tx
            .select({ name: contact.name })
            .from(contact)
            .where(and(eq(contact.tenantId, tenantId), eq(contact.id, contactId)));
          name = c?.name ?? null;
        } else if (userId) {
          const [u] = await tx
            .select({ name: appUser.name })
            .from(appUser)
            .where(eq(appUser.id, userId));
          name = u?.name ?? null;
        }
        const from = { contactId, userId, name };

        const made = r.mode === "test" ? testMessageOf(p) : null;
        if (made) {
          return {
            channel: channel as InboundMessageForTool["channel"],
            from,
            ...made,
            documents,
            sources: documents,
          };
        }

        const rawRecordId = idOrNull(p.rawRecordId);
        if (rawRecordId) {
          const [rec] = await tx
            .select({
              id: rawRecord.id,
              entityType: rawRecord.entityType,
              payload: rawRecord.payload,
              syncedAt: rawRecord.syncedAt,
            })
            .from(rawRecord)
            .where(and(eq(rawRecord.tenantId, tenantId), eq(rawRecord.id, rawRecordId)));
          if (!rec) return null;
          const body = (rec.payload ?? {}) as Record<string, unknown>;
          if (rec.entityType === INBOUND_MESSAGE_ENTITY) {
            // An email kept for another agent is not this one's to read, save one Try it made up
            // for a template, read by that template's test copy (what its test runs run).
            if (
              body.agentId !== input.agentId &&
              !(await testCopyOf(tx, tenantId, input.agentId, body.agentId))
            ) {
              return null;
            }
          } else if (rec.entityType !== TWILIO_MESSAGE_ENTITY || body.direction !== "in") {
            return null;
          }
          const out: InboundMessageForTool = {
            channel: channel as InboundMessageForTool["channel"],
            from,
            subject: str(body.subject),
            text: str(body.text) ?? "",
            receivedAt: rec.syncedAt ? new Date(rec.syncedAt).toISOString() : null,
            documents,
            sources: [rec.id, ...documents],
          };
          return out;
        }

        const messageId = idOrNull(p.messageId);
        const threadId = idOrNull(p.threadId);
        if (messageId && threadId) {
          const [m] = await tx
            .select({ id: message.id, body: message.body, createdAt: message.createdAt })
            .from(message)
            .where(
              and(
                eq(message.tenantId, tenantId),
                eq(message.id, messageId),
                eq(message.threadId, threadId),
              ),
            );
          if (!m) return null;
          const body = (m.body ?? {}) as Record<string, unknown>;
          // §1.110: the files are the message's own, whatever the trigger says.
          const attached = Array.isArray(body.documents)
            ? body.documents.filter((d): d is string => typeof d === "string" && isUuid(d))
            : documents;
          return {
            channel: channel as InboundMessageForTool["channel"],
            from,
            subject: null,
            // A command's words after `/name`; any other message's text.
            text: str(body.args) ?? str(body.text) ?? "",
            receivedAt: new Date(m.createdAt).toISOString(),
            documents: attached,
            sources: [m.id, ...attached],
          };
        }
        // DECISION (staging, 2026-12-01: test runs started by hand with only an invoice attached
        // failed at "Read the message"): a test run's payload with files and no words is a
        // message of those files.
        if (r.mode === "test" && documents.length > 0) {
          return {
            channel: channel as InboundMessageForTool["channel"],
            from,
            subject: null,
            text: "",
            receivedAt: null,
            documents,
            sources: documents,
          };
        }
        return null;
      });
    },
  };
}

/**
 * A run's trigger payload with the email or text it points at (`rawRecordId`, a kept message)
 * copied in as `testMessage`, so a test case saved from that run reads the same words in a test
 * run. Unchanged when it points at none or already carries one. The case stays in the client
 * the message is kept in (its scope is the run's), so the words go nowhere else (invariant 1).
 */
export async function withTestMessage(
  tx: Tx,
  tenantId: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const id = idOrNull(payload.rawRecordId);
  if (payload.testMessage !== undefined || !id) return payload;
  const [rec] = await tx
    .select({ entityType: rawRecord.entityType, payload: rawRecord.payload })
    .from(rawRecord)
    .where(and(eq(rawRecord.tenantId, tenantId), eq(rawRecord.id, id)));
  if (
    !rec ||
    (rec.entityType !== INBOUND_MESSAGE_ENTITY && rec.entityType !== TWILIO_MESSAGE_ENTITY)
  ) {
    return payload;
  }
  const body = (rec.payload ?? {}) as Record<string, unknown>;
  const text = str(body.text);
  if (text === null) return payload;
  const subject = str(body.subject);
  return { ...payload, testMessage: { text, ...(subject !== null ? { subject } : {}) } };
}
