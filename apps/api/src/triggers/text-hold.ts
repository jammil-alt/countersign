// Texts held for a moment before an agent hears of them (owner, 2026-11-30): a phone often sends a
// receipt's photo and the words about it as two texts, and each started its own run with half the
// story (staging, R-2754a4 and R-e357ff). A text an agent's trigger takes is held instead of
// starting the run at once; its PDFs and images are filed as documents meanwhile; about a minute
// after the person's last text, one run starts with all their held texts' words and files.
//
// State is raw records only, never updated (invariant 3): a `TextHold` per text and agent when it
// is held, a `TextHoldReleased` per text and agent when its run starts. The capture job of the
// person's newest held text releases the lot (`./conversations/media.ts`, reason `held`); the
// cron starts it again if that job died.

import { ensureUploadConnection, TWILIO_MESSAGE_ENTITY } from "@countersign/connectors";
import { attachmentKind, type StoredMedia } from "@countersign/core";
import { rawRecord, type Tx } from "@countersign/db";
import type { EventRow, EventTypeRegistry } from "@countersign/senses";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { mediaOutcomes } from "../conversations/capture";
import { emitInboundMessage, storeInboundMessage } from "./inbound-message";

export const TEXT_HOLD_ENTITY = "TextHold";
export const TEXT_HOLD_RELEASED_ENTITY = "TextHoldReleased";

/** How long after a person's last text their texts are held. */
// DECISION (owner, 2026-11-30, "about 60 seconds"): long enough for a photo and its words sent as
// two texts, short enough that a person waiting for the confirmation doesn't notice.
export const TEXT_HOLD_MS = 60 * 1000;
/** How long a release waits for the texts' files to be filed before it starts the run anyway. */
export const TEXT_HOLD_FILES_WAIT_MS = 3 * 60 * 1000;
/** Held texts this far back are grouped with a new one; older ones were released or given up. */
const GROUP_LOOKBACK_MS = 30 * 60 * 1000;
/** The most texts one run gets. */
const GROUP_MAX = 20;

export interface TextHoldPayload {
  agentId: string;
  contactId: string;
  /** Twilio's raw record of the text, and its SID. */
  rawRecordId: string;
  sid: string;
  receivedAt: string;
  /** The attachments filed for the run (PDFs and images), by index. */
  wanted: number[];
}

/** The attachments a held text files for its agent: PDFs and images (`documents`). */
export function heldMediaIndexes(media: readonly StoredMedia[]): number[] {
  return media
    .filter((m) => m.mediaSid && attachmentKind(m.contentType) === "document")
    .map((m) => m.index);
}

/** Holds one text for one agent; false when it was held already (a retried webhook). */
export async function holdText(
  tx: Tx,
  input: {
    tenantId: string;
    connectionId: string;
    agentId: string;
    contactId: string;
    rawRecordId: string;
    sid: string;
    wanted: number[];
    now: Date;
  },
): Promise<boolean> {
  const payload: TextHoldPayload = {
    agentId: input.agentId,
    contactId: input.contactId,
    rawRecordId: input.rawRecordId,
    sid: input.sid,
    receivedAt: input.now.toISOString(),
    wanted: input.wanted,
  };
  const [row] = await tx
    .insert(rawRecord)
    .values({
      tenantId: input.tenantId,
      connectionId: input.connectionId,
      connector: "twilio",
      entityType: TEXT_HOLD_ENTITY,
      externalId: `${input.sid}:${input.agentId}`,
      externalVersion: null,
      payload: payload as unknown as Record<string, unknown>,
      syncedAt: input.now,
    })
    .onConflictDoNothing()
    .returning({ id: rawRecord.id });
  return row !== undefined;
}

interface HeldRow {
  key: string;
  connectionId: string;
  payload: TextHoldPayload;
}

function holdPayloadOf(v: unknown): TextHoldPayload | null {
  const p = v as Partial<TextHoldPayload> | null;
  if (
    !p ||
    typeof p.agentId !== "string" ||
    typeof p.contactId !== "string" ||
    typeof p.rawRecordId !== "string" ||
    typeof p.sid !== "string" ||
    typeof p.receivedAt !== "string"
  ) {
    return null;
  }
  return { ...p, wanted: Array.isArray(p.wanted) ? p.wanted : [] } as TextHoldPayload;
}

/** The holds on this text (one per agent that took it). */
export async function holdsOfText(tx: Tx, tenantId: string, sid: string): Promise<HeldRow[]> {
  const rows = await tx
    .select({
      key: rawRecord.externalId,
      connectionId: rawRecord.connectionId,
      payload: rawRecord.payload,
    })
    .from(rawRecord)
    .where(
      and(
        eq(rawRecord.tenantId, tenantId),
        eq(rawRecord.entityType, TEXT_HOLD_ENTITY),
        sql`split_part(${rawRecord.externalId}, ':', 1) = ${sid}`,
      ),
    );
  return rows.flatMap((r) => {
    const payload = holdPayloadOf(r.payload);
    return payload ? [{ key: r.key, connectionId: r.connectionId, payload }] : [];
  });
}

/** The person's texts still held for this agent, oldest first. */
export async function unreleasedHolds(
  tx: Tx,
  tenantId: string,
  filter: { agentId?: string; contactId?: string },
  now: Date,
): Promise<HeldRow[]> {
  const conds = [
    eq(rawRecord.tenantId, tenantId),
    eq(rawRecord.entityType, TEXT_HOLD_ENTITY),
    gte(rawRecord.syncedAt, new Date(now.getTime() - GROUP_LOOKBACK_MS)),
  ];
  if (filter.agentId) conds.push(sql`${rawRecord.payload}->>'agentId' = ${filter.agentId}`);
  if (filter.contactId) conds.push(sql`${rawRecord.payload}->>'contactId' = ${filter.contactId}`);
  const held = await tx
    .select({
      key: rawRecord.externalId,
      connectionId: rawRecord.connectionId,
      payload: rawRecord.payload,
    })
    .from(rawRecord)
    .where(and(...conds))
    .limit(500);
  if (held.length === 0) return [];
  const released = await tx
    .select({ key: rawRecord.externalId })
    .from(rawRecord)
    .where(
      and(
        eq(rawRecord.tenantId, tenantId),
        eq(rawRecord.entityType, TEXT_HOLD_RELEASED_ENTITY),
        inArray(
          rawRecord.externalId,
          held.map((h) => h.key),
        ),
      ),
    );
  const done = new Set(released.map((r) => r.key));
  return held
    .filter((h) => !done.has(h.key))
    .flatMap((h) => {
      const payload = holdPayloadOf(h.payload);
      return payload ? [{ key: h.key, connectionId: h.connectionId, payload }] : [];
    })
    .sort((a, b) => a.payload.receivedAt.localeCompare(b.payload.receivedAt));
}

export type ReleaseOutcome =
  /** The run was started (`events` to dispatch), or there was nothing left to release. */
  | { status: "released"; events: EventRow[] }
  | { status: "nothing" }
  /** A newer text is held: its own job releases the lot. */
  | { status: "newer" }
  /** Too soon after the person's last text, or files still being filed: try again in `waitMs`. */
  | { status: "wait"; waitMs: number };

/**
 * Releases the texts held for each agent that took this text, when this text is the person's
 * newest held one and the hold is over: one InboundMessage with all their words (oldest first)
 * and one `inbound.message` with every file filed, in this transaction. A release made already
 * (another job, a retry) makes nothing; one that races another rolls back.
 */
export async function releaseHeldTexts(
  tx: Tx,
  input: {
    tenantId: string;
    sid: string;
    now: Date;
    registry: EventTypeRegistry | undefined;
    /** True once the release has waited its longest for files: start the run without them. */
    giveUpOnFiles?: boolean;
  },
): Promise<ReleaseOutcome> {
  const mine = await holdsOfText(tx, input.tenantId, input.sid);
  if (mine.length === 0) return { status: "nothing" };
  const events: EventRow[] = [];
  let waitMs = 0;
  let newer = false;
  let any = false;
  for (const hold of mine) {
    const group = (
      await unreleasedHolds(
        tx,
        input.tenantId,
        { agentId: hold.payload.agentId, contactId: hold.payload.contactId },
        input.now,
      )
    ).slice(-GROUP_MAX);
    if (!group.some((g) => g.key === hold.key)) continue;
    const last = group[group.length - 1] as HeldRow;
    if (last.key !== hold.key) {
      newer = true;
      continue;
    }
    const lastAt = new Date(last.payload.receivedAt).getTime();
    const left = lastAt + TEXT_HOLD_MS - input.now.getTime();
    if (left > 0) {
      waitMs = Math.max(waitMs, left);
      continue;
    }
    // Every wanted file has an outcome (filed, refused or failed), unless we've waited long enough.
    const documents: string[] = [];
    let pending = false;
    for (const g of group) {
      const outcomes = await mediaOutcomes(tx, input.tenantId, g.connectionId, [g.payload.sid]);
      for (const i of g.payload.wanted) {
        const o = outcomes.get(`${g.payload.sid}:${i}`)?.outcome;
        if (!o) pending = true;
        else if (o.status === "filed" && o.documentId) documents.push(o.documentId);
      }
    }
    if (pending && !input.giveUpOnFiles) {
      waitMs = Math.max(waitMs, 15 * 1000);
      continue;
    }
    any = true;
    const ev = await releaseGroup(tx, {
      tenantId: input.tenantId,
      agentId: hold.payload.agentId,
      contactId: hold.payload.contactId,
      group,
      documents: [...new Set(documents)].slice(0, 20),
      now: input.now,
      registry: input.registry,
    });
    if (ev) events.push(ev);
  }
  if (waitMs > 0) return { status: "wait", waitMs };
  if (any) return { status: "released", events };
  return newer ? { status: "newer" } : { status: "nothing" };
}

class AlreadyReleased extends Error {}

async function releaseGroup(
  tx: Tx,
  input: {
    tenantId: string;
    agentId: string;
    contactId: string;
    group: HeldRow[];
    documents: string[];
    now: Date;
    registry: EventTypeRegistry | undefined;
  },
): Promise<EventRow | null> {
  // Each text released once: a key already released means another release got here first.
  const marks = await tx
    .insert(rawRecord)
    .values(
      input.group.map((g) => ({
        tenantId: input.tenantId,
        connectionId: g.connectionId,
        connector: "twilio",
        entityType: TEXT_HOLD_RELEASED_ENTITY,
        externalId: g.key,
        externalVersion: null,
        payload: { agentId: input.agentId, at: input.now.toISOString() },
        syncedAt: input.now,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: rawRecord.id });
  if (marks.length !== input.group.length) throw new AlreadyReleased();
  // The texts' words, oldest first, as Twilio's records keep them (card numbers redacted there).
  const texts = await tx
    .select({ id: rawRecord.id, payload: rawRecord.payload })
    .from(rawRecord)
    .where(
      and(
        eq(rawRecord.tenantId, input.tenantId),
        eq(rawRecord.entityType, TWILIO_MESSAGE_ENTITY),
        inArray(
          rawRecord.id,
          input.group.map((g) => g.payload.rawRecordId),
        ),
      ),
    );
  const byId = new Map(texts.map((t) => [t.id, t.payload as Record<string, unknown>]));
  const words = input.group
    .map((g) => byId.get(g.payload.rawRecordId)?.text)
    .filter((t): t is string => typeof t === "string" && t.trim() !== "")
    .join("\n\n");
  const first = byId.get(input.group[0]?.payload.rawRecordId ?? "");
  const conn = await ensureUploadConnection(tx, input.tenantId);
  const last = input.group[input.group.length - 1] as HeldRow;
  const recordId = await storeInboundMessage(tx, {
    tenantId: input.tenantId,
    connectionId: conn.id,
    key: `texts:${input.agentId}:${last.payload.sid}`,
    payload: {
      agentId: input.agentId,
      channel: "sms",
      text: words,
      direction: "in",
      from: typeof first?.from === "string" ? first.from : null,
      to: typeof first?.to === "string" ? first.to : null,
      // The texts behind it, by Twilio's record and SID.
      texts: input.group.map((g) => ({ rawRecordId: g.payload.rawRecordId, sid: g.payload.sid })),
      documents: input.documents,
    },
    now: input.now,
  });
  if (!recordId) throw new AlreadyReleased();
  return emitInboundMessage(tx, input.registry, {
    tenantId: input.tenantId,
    agentId: input.agentId,
    channel: "sms",
    contactId: input.contactId,
    rawRecordId: recordId,
    documents: input.documents,
    now: input.now,
  });
}

/** Whether an error is a release another job made first (its transaction rolls back). */
export function isAlreadyReleased(error: unknown): boolean {
  return error instanceof AlreadyReleased;
}
