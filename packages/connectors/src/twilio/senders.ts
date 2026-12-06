// docs/plan.md §1.262: the client's WhatsApp senders, read from Twilio's Senders API v2 with the
// client's subaccount credentials. We only read: the operator registers the sender in Twilio's
// console (Self Sign-up). What is and isn't checked against Twilio's docs is in NOTES.md,
// "WhatsApp senders (Senders API v2)".

import { z } from "zod";
import type { FetchLike } from "../http";
import { type TwilioAuth, twilioRequest } from "./api";

export const TWILIO_SENDERS_API = "https://messaging.twilio.com/v2/Channels/Senders";

/** A sender's Twilio status that means sends work (docs: ONLINE, and ONLINE:UPDATING). */
export const isSenderOnline = (status: string): boolean =>
  status === "ONLINE" || status === "ONLINE:UPDATING";

const text = z.string().nullish();

// Parsed leniently: a field Twilio adds or leaves out never fails a pass, and a status we don't
// know stays a string.
const Sender = z.looseObject({
  sid: z.string().regex(/^XE[0-9a-fA-F]{32}$/),
  status: z.string(),
  sender_id: z.string().regex(/^whatsapp:\+[1-9]\d{6,14}$/),
  profile: z.looseObject({ name: text }).nullish(),
  pending_display_name: text,
  pending_display_name_status: text,
  properties: z
    .looseObject({
      quality_rating: text,
      messaging_limit: text,
    })
    .nullish(),
  offline_reasons: z
    .array(z.looseObject({ code: z.union([z.string(), z.number()]).nullish(), message: text }))
    .nullish(),
});

// DECISION: the list's key is `senders` (UNCHECKED), with `data` accepted too; paging is not
// followed (one page of 50 covers a client's few numbers).
const Page = z.looseObject({
  senders: z.array(z.unknown()).optional(),
  data: z.array(z.unknown()).optional(),
});

export interface WhatsAppSender {
  sid: string;
  status: string;
  /** E.164, without the `whatsapp:` prefix. */
  phoneNumber: string;
  displayName: string | null;
  pendingDisplayName: string | null;
  pendingDisplayNameStatus: string | null;
  quality: string | null;
  limit: string | null;
  reasons: { code: string | null; message: string }[];
}

function toSender(raw: unknown): WhatsAppSender | null {
  const r = Sender.safeParse(raw);
  if (!r.success) return null;
  const s = r.data;
  return {
    sid: s.sid,
    status: s.status,
    phoneNumber: s.sender_id.slice("whatsapp:".length),
    displayName: s.profile?.name ?? null,
    pendingDisplayName: s.pending_display_name ?? null,
    pendingDisplayNameStatus: s.pending_display_name_status ?? null,
    quality: s.properties?.quality_rating ?? null,
    limit: s.properties?.messaging_limit ?? null,
    reasons: (s.offline_reasons ?? []).map((o) => ({
      code: o.code === null || o.code === undefined ? null : String(o.code),
      message: o.message ?? "",
    })),
  };
}

/** The account's WhatsApp senders (the first page). An entry that doesn't parse is skipped. */
export async function listWhatsAppSenders(
  fetch: FetchLike,
  auth: TwilioAuth,
): Promise<WhatsAppSender[]> {
  const page = Page.parse(
    await twilioRequest(fetch, auth, "GET", TWILIO_SENDERS_API, {
      query: { Channel: "whatsapp", PageSize: "50" },
    }),
  );
  return (page.senders ?? page.data ?? []).flatMap((raw) => toSender(raw) ?? []);
}
