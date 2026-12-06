// §1.262: a client's WhatsApp sender, followed. The operator registers it in Twilio's console (Self
// Sign-up, with the client's Meta business); Mezonas reads the subaccount's senders from the
// Senders API v2 and keeps each number's status. When Twilio says ONLINE the number's `whatsapp`
// switch turns on; when a sender that was online goes OFFLINE or is gone it turns off, since sends
// would fail. The operator's manual switch still works, and a number we never found a sender for
// is left as it is (whether console sign-ups appear in the list is unchecked: connectors'
// twilio/NOTES.md). Facts and sources are there too.

import {
  type FetchLike,
  isSenderOnline,
  listWhatsAppSenders,
  type TwilioAuth,
  type TwilioConfig,
  type WhatsAppSender,
} from "@countersign/connectors";
import type { WhatsAppSenderState } from "@countersign/core";
import { connection, connectionChange, inboxItem, type Tx } from "@countersign/db";
import { and, eq, sql } from "drizzle-orm";

type ConnectionRow = typeof connection.$inferSelect;
type Number_ = TwilioConfig["numbers"][number];

/** `inbox_item.subject_type` of a WhatsApp notice; `subject_id` is the connection. */
export const WHATSAPP_SUBJECT = "whatsapp_sender";

type Told = "ready" | "off" | "name_rejected";

// DECISION: Twilio's own words for a rejected name aren't documented; Meta's are DECLINED or
// REJECTED, so either (any case) reads as rejected.
const rejected = (status: string | null | undefined) => /reject|declin|denied/i.test(status ?? "");

/** The state to tell people about, or null when nothing is worth a word yet. */
// DECISION: an OFFLINE sender that was never online is normal for a few minutes after sign-up, so
// it raises nothing; only online -> OFFLINE (or gone) does.
function toldState(s: WhatsAppSenderState, online: boolean): Told | null {
  if (s.wasOnline && !online) return "off";
  if (rejected(s.displayNameStatus)) return "name_rejected";
  return online ? "ready" : null;
}

const NOTICES: Record<
  Told,
  (
    number: string,
    s: WhatsAppSenderState,
  ) => { title: string; explanation: string; needs: string[] }
> = {
  ready: (number) => ({
    title: `WhatsApp is ready on ${number}`,
    explanation:
      "Twilio says your WhatsApp sender is online. Your agents can now send WhatsApp messages from this number.",
    needs: [],
  }),
  off: (number, s) => ({
    title: `WhatsApp is off on ${number}`,
    explanation:
      s.status === "GONE"
        ? "Twilio no longer lists your WhatsApp sender, so WhatsApp messages from this number can't go. We switched WhatsApp off for it. We are looking into it."
        : "Twilio took your WhatsApp sender offline, so WhatsApp messages from this number can't go. We switched WhatsApp off for it. It comes back on its own once Twilio says it is online.",
    needs: s.reasons.map((r) => r.message).filter((m) => m !== ""),
  }),
  name_rejected: (number, s) => ({
    title: `Meta turned down the WhatsApp display name for ${number}`,
    explanation: `Meta didn't approve the name${s.displayName ? ` for ${s.displayName}` : ""}. Pick a name that matches your business and tell us; we send it to Meta again.`,
    needs: [],
  }),
};

/** Raises one item each for the operator and the client admin, superseding this number's older ones. */
async function tell(tx: Tx, row: ConnectionRow, n: Number_, s: WhatsAppSenderState, state: Told) {
  const notice = NOTICES[state](n.phoneNumber, s);
  await tx
    .update(inboxItem)
    .set({ status: "resolved", resolvedAt: new Date(), resolution: { superseded: true } })
    .where(
      and(
        eq(inboxItem.tenantId, row.tenantId),
        eq(inboxItem.subjectType, WHATSAPP_SUBJECT),
        eq(inboxItem.subjectId, row.id),
        eq(inboxItem.status, "open"),
        sql`${inboxItem.payload}->>'number' = ${n.phoneNumber}`,
      ),
    );
  for (const role of ["operator", "client_admin"] as const) {
    await tx.insert(inboxItem).values({
      tenantId: row.tenantId,
      kind: "review",
      subjectType: WHATSAPP_SUBJECT,
      subjectId: row.id,
      assigneeRole: role,
      title: notice.title,
      payload: {
        kind: WHATSAPP_SUBJECT,
        state,
        number: n.phoneNumber,
        explanation: notice.explanation,
        needs: notice.needs,
      },
    });
  }
}

function stateFrom(
  prev: WhatsAppSenderState | undefined,
  found: WhatsAppSender | undefined,
  at: string,
): WhatsAppSenderState | null {
  if (!found) {
    // Never found: nothing to track. Found before and now gone: kept, as GONE.
    return prev ? { ...prev, status: "GONE", reasons: [], checkedAt: at } : null;
  }
  const online = isSenderOnline(found.status);
  return {
    sid: found.sid,
    status: found.status,
    displayName: found.displayName ?? found.pendingDisplayName,
    displayNameStatus: found.pendingDisplayNameStatus,
    quality: found.quality,
    limit: found.limit,
    reasons: found.reasons.map((r) => ({ code: r.code, message: r.message })),
    wasOnline: online || prev?.wasOnline === true,
    checkedAt: at,
    ...(prev?.notified ? { notified: prev.notified } : {}),
  };
}

/**
 * The hourly pass (and the operator's check): lists the senders, updates each number's status and
 * switch, tells people once per state, and records a change only when something moved. Throws a
 * TwilioError when Twilio refuses the list (the caller decides what to do with it).
 */
export async function followWhatsAppSenders(
  tx: Tx,
  input: {
    row: ConnectionRow;
    config: TwilioConfig;
    auth: TwilioAuth;
    fetch: FetchLike;
    actorId: string | null;
    now: Date;
  },
): Promise<TwilioConfig> {
  const { row, config } = input;
  const senders = await listWhatsAppSenders(input.fetch, input.auth);
  const at = input.now.toISOString();
  const moves: { number: string; status: string | null; whatsapp: boolean }[] = [];
  const toTell: { n: Number_; s: WhatsAppSenderState; state: Told }[] = [];
  const numbers = config.numbers.map((n) => {
    const found = senders.find((s) => s.phoneNumber === n.phoneNumber);
    const next = stateFrom(n.whatsappSender, found, at);
    if (!next) return n;
    const online = found ? isSenderOnline(found.status) : false;
    const wasOnlineLastTime = n.whatsappSender ? isSenderOnline(n.whatsappSender.status) : false;
    // DECISION: the switch follows Twilio's changes only: on when the sender comes online, off when
    // it stops being online (or is gone). Between changes it is left as it is, so an operator who
    // turned WhatsApp off on a working sender isn't overruled by the next hourly pass.
    const whatsapp =
      online && !wasOnlineLastTime ? true : !online && wasOnlineLastTime ? false : n.whatsapp;
    const state = toldState(next, online);
    if (state && state !== next.notified) {
      next.notified = state;
      toTell.push({ n: { ...n, whatsapp }, s: next, state });
    } else if (!state) delete next.notified;
    const prev = n.whatsappSender;
    if (
      n.whatsapp !== whatsapp ||
      prev?.status !== next.status ||
      prev?.displayNameStatus !== next.displayNameStatus
    ) {
      moves.push({ number: n.phoneNumber, status: next.status, whatsapp });
    }
    return { ...n, whatsapp, whatsappSender: next };
  });
  const next = { ...config, numbers };
  await tx
    .update(connection)
    .set({ config: next as unknown as Record<string, unknown> })
    .where(and(eq(connection.id, row.id), eq(connection.tenantId, row.tenantId)));
  for (const m of moves) {
    await tx.insert(connectionChange).values({
      tenantId: row.tenantId,
      connectionId: row.id,
      actorId: input.actorId,
      change: {
        kind: "whatsapp_sender",
        by: input.actorId ? "operator" : "system",
        what: "status",
        number: m.number,
        status: m.status,
        enabled: m.whatsapp,
      },
    });
  }
  for (const t of toTell) await tell(tx, row, t.n, t.s, t.state);
  return next;
}
