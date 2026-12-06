// A fake Twilio for tests (re-exported by @countersign/connectors/testing; never imported by the
// Worker): Mezonas' main account, subaccounts, numbers for sale and bought, messages sent and
// received, A2P 10DLC brand and campaign status. Answers are shaped like Twilio's as far as we know
// them (NOTES.md lists what is unverified). Basic auth is checked: an account may act only on itself,
// and the main account on its subaccounts.

import type { FetchLike, HttpRequestInit, HttpResponseLike } from "../http";
import { formDecode, parseUrl } from "../http";
import { fromBase64, fromUtf8 } from "../runtime";
import { TWILIO_TRUSTHUB_API } from "./a2p";
import { TWILIO_API, TWILIO_MESSAGING_API, twilioSignature } from "./api";
import { fakeA2p } from "./fake-a2p";
import { TWILIO_SENDERS_API } from "./senders";

export interface FakeTwilioRequest {
  url: string;
  method: string;
  account: string | null;
  form: Record<string, string>;
  /** Whether the request carried an Authorization header (v0.14 capture). */
  authorized?: boolean;
  /** P-3: the form as sent (a repeated field, such as MediaUrl, appears each time). */
  body?: string;
}

interface FakeMessage {
  sid: string;
  account_sid: string;
  from: string;
  to: string;
  body: string;
  status: string;
  direction: string;
  date_sent: string;
  date_created: string;
  num_segments: string;
  num_media: string;
  error_code: number | null;
  content_sid?: string;
  // P-8
  messaging_service_sid?: string;
}

interface FakeNumber {
  sid: string;
  account_sid: string;
  phone_number: string;
  friendly_name: string;
  sms_url: string;
  voice_url?: string;
  status_callback?: string;
  capabilities: { voice: boolean; sms: boolean; mms: boolean };
}

interface FakeCall {
  sid: string;
  account_sid: string;
  from: string;
  to: string;
  url: string;
  status_callback: string;
  time_limit: string;
  status: string;
  direction: string;
  date_created?: string;
}

const hex32 = (n: number) => n.toString(16).padStart(32, "0");

// v0.14 capture: media on inbound messages (docs/plan.md §1.55).
interface FakeMedia {
  sid: string;
  account: string;
  messageSid: string;
  contentType: string;
  bytes: Uint8Array;
  /** What the signed link answers with, when a test wants it to differ. */
  servedType?: string;
  /** Leave out Content-Length (a chunked answer). */
  noLength?: boolean;
  /** Where Twilio's redirect points; default the fake media host. */
  redirectTo?: string;
  /** Twilio answers this status instead of the redirect. */
  failWith?: number;
}

/** The host the fake's signed media links are on (one of the listed redirect origins). */
export const FAKE_TWILIO_MEDIA_HOST = "https://media.twiliocdn.com";

/** A body served in chunks, as a stream (`HttpResponseLike.body`). */
function bytesResponse(status: number, bytes: Uint8Array, headers: Record<string, string>) {
  const lower = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  let at = 0;
  let cancelled = false;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (n: string) => lower.get(n.toLowerCase()) ?? null },
    text: async () => "",
    arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer,
    body: {
      getReader: () => ({
        async read() {
          if (cancelled || at >= bytes.length) return { done: true };
          const value = bytes.subarray(at, at + 64 * 1024);
          at += value.length;
          return { done: false, value };
        },
        async cancel() {
          cancelled = true;
        },
      }),
    },
  } satisfies HttpResponseLike;
}

function json(status: number, body?: unknown): HttpResponseLike {
  const text = body === undefined ? "" : JSON.stringify(body);
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (n) => (n.toLowerCase() === "content-type" ? "application/json" : null) },
    text: async () => text,
  };
}

/** RFC 2822, as Twilio writes dates. */
function rfc2822(d: Date): string {
  return d.toUTCString().replace("GMT", "+0000");
}

export const FAKE_TWILIO_MAIN = {
  accountSid: `AC${"a".repeat(32)}`,
  authToken: "main-auth-token-0000000000000000",
};

export function fakeTwilio(opts: { now?: () => Date } = {}) {
  const now = opts.now ?? (() => new Date());
  let counter = 1;
  const next = () => counter++;
  const accounts = new Map<
    string,
    { token: string; parent: string | null; name: string; status?: "active" | "closed" }
  >([
    [
      FAKE_TWILIO_MAIN.accountSid,
      { token: FAKE_TWILIO_MAIN.authToken, parent: null, name: "Mezonas" },
    ],
  ]);
  const numbers = new Map<string, FakeNumber>();
  const messages = new Map<string, FakeMessage>();
  const calls = new Map<string, FakeCall>();
  // v0.14 capture
  const media = new Map<string, FakeMedia>();
  const brands = new Map<string, string>();
  const campaigns = new Map<string, string>();
  // P-8: Trust Hub, brands, Messaging Services and campaigns by API (docs/plan.md §1.70).
  const a2p = fakeA2p(next);
  // §1.262: WhatsApp senders (Senders API v2), by sid.
  const senders = new Map<string, { account: string; body: Record<string, unknown> }>();
  const requests: FakeTwilioRequest[] = [];
  const forSale = ["+15125550101", "+15125550102", "+17375550103"];

  function authAccount(init: HttpRequestInit): string | null {
    const h = init.headers?.authorization ?? "";
    if (!h.startsWith("Basic ")) return null;
    let decoded = "";
    try {
      decoded = fromUtf8(fromBase64(h.slice(6)));
    } catch {
      return null;
    }
    const [sid, token] = [
      decoded.slice(0, decoded.indexOf(":")),
      decoded.slice(decoded.indexOf(":") + 1),
    ];
    const a = accounts.get(sid);
    // A closed account's credentials no longer work.
    return a?.token === token && a.status !== "closed" ? sid : null;
  }

  const mayActOn = (caller: string, target: string) =>
    caller === target || accounts.get(target)?.parent === caller;

  function addMessage(
    m: Omit<
      FakeMessage,
      "sid" | "date_sent" | "date_created" | "num_media" | "error_code" | "num_segments"
    > &
      Partial<FakeMessage>,
  ) {
    const at = rfc2822(now());
    const msg: FakeMessage = {
      sid: m.sid ?? `SM${hex32(next())}`,
      date_sent: at,
      date_created: at,
      num_media: "0",
      error_code: null,
      num_segments: String(Math.max(1, Math.ceil(m.body.length / 160))),
      ...m,
    } as FakeMessage;
    messages.set(msg.sid, msg);
    return msg;
  }

  const fetch: FetchLike = async (url, init = {}) => {
    const method = (init.method ?? "GET").toUpperCase();
    const caller = authAccount(init);
    const form = init.body ? formDecode(init.body) : {};
    requests.push({
      url,
      method,
      account: caller,
      form,
      // P-3: the raw body, for fields sent more than once (MediaUrl).
      ...(init.body ? { body: init.body } : {}),
      authorized: Boolean(init.headers?.authorization),
    });
    const u = parseUrl(url);
    if (!u) return json(400, { code: 20001, message: "bad url" });
    // v0.14 capture: the signed media link, on its own host, needs no credentials.
    if (u.origin === FAKE_TWILIO_MEDIA_HOST && method === "GET") {
      const sid = u.pathname.split("/").at(-1) ?? "";
      const m = media.get(sid);
      if (!m) return json(404, { code: 20404, message: "not found" });
      return bytesResponse(200, m.bytes, {
        "content-type": m.servedType ?? m.contentType,
        ...(m.noLength ? {} : { "content-length": String(m.bytes.length) }),
      });
    }
    if (!caller) return json(401, { code: 20003, message: "Authenticate", status: 401 });
    const query = Object.fromEntries(
      (url.split("?")[1] ?? "")
        .split("&")
        .filter(Boolean)
        .map(
          (p) =>
            p.split("=").map((s) => decodeURIComponent(s.replace(/\+/g, " "))) as [string, string],
        ),
    );

    // §1.262: the Senders API v2 (a list for a channel, and one sender).
    if (url.startsWith(TWILIO_SENDERS_API)) {
      const one = u.pathname.match(/\/Senders\/(XE[0-9a-fA-F]{32})$/);
      if (method !== "GET") return json(405, { code: 20004, message: "method not allowed" });
      const mine = [...senders.values()].filter((x) => x.account === caller).map((x) => x.body);
      if (one) {
        const found = mine.find((b) => b.sid === one[1]);
        return found ? json(200, found) : json(404, { code: 20404, message: "not found" });
      }
      if (query.Channel !== "whatsapp") {
        return json(400, { code: 20001, message: "Channel is required" });
      }
      return json(200, {
        senders: mine,
        meta: { page: 0, page_size: 50, key: "senders", url: url },
      });
    }

    // P-8: Trust Hub and the A2P resources answer first; anything else falls through.
    if (url.startsWith(TWILIO_TRUSTHUB_API)) {
      return a2p.trustHub(caller, method, u.pathname.replace(/^\/v1/, ""), form);
    }
    if (url.startsWith(TWILIO_MESSAGING_API)) {
      const handled = a2p.messaging(
        caller,
        method,
        u.pathname.replace(/^\/v1/, ""),
        form,
        query,
        init.body ?? "",
        { brands, campaigns, numbers },
      );
      if (handled) return handled;
    }
    if (url.startsWith(TWILIO_MESSAGING_API)) {
      const path = u.pathname.replace(/^\/v1/, "");
      const brand = path.match(/^\/a2p\/BrandRegistrations\/(BN[0-9a-f]{32})$/);
      if (brand?.[1] && method === "GET") {
        const status = brands.get(brand[1]);
        return status
          ? json(200, { sid: brand[1], status })
          : json(404, { code: 20404, message: "not found" });
      }
      const svc = path.match(/^\/Services\/(MG[0-9a-f]{32})\/Compliance\/Usa2p$/);
      if (svc?.[1] && method === "GET") {
        const status = campaigns.get(svc[1]);
        return json(200, {
          compliance: status ? [{ sid: `QE${hex32(1)}`, campaign_status: status }] : [],
        });
      }
      return json(404, { code: 20404, message: "not found" });
    }

    if (!url.startsWith(TWILIO_API)) return json(404, { code: 20404, message: "unknown host" });
    const path = u.pathname.replace(/^\/2010-04-01/, "");
    if (path === "/Accounts.json" && method === "POST") {
      const sid = `AC${hex32(next())}`;
      const token = `sub-token-${hex32(next()).slice(-22)}`;
      accounts.set(sid, { token, parent: caller, name: form.FriendlyName ?? "" });
      return json(201, {
        sid,
        auth_token: token,
        friendly_name: form.FriendlyName,
        status: "active",
        owner_account_sid: caller,
      });
    }
    const acc = path.match(/^\/Accounts\/(AC[0-9a-f]{32})\.json$/);
    if (acc?.[1] && method === "GET") {
      const a = accounts.get(acc[1]);
      if (!a || !mayActOn(caller, acc[1])) return json(404, { code: 20404, message: "not found" });
      return json(200, {
        sid: acc[1],
        auth_token: a.token,
        friendly_name: a.name,
        status: a.status ?? "active",
      });
    }
    // §1.160: closing a subaccount, by its parent only. Closed is final; its numbers go with it.
    if (acc?.[1] && method === "POST") {
      const a = accounts.get(acc[1]);
      if (!a || a.parent !== caller) return json(404, { code: 20404, message: "not found" });
      if (a.status === "closed") {
        return json(400, { code: 20005, message: "a closed account can't be changed" });
      }
      if (form.Status === "closed") {
        a.status = "closed";
        for (const [sid, n] of numbers) if (n.account_sid === acc[1]) numbers.delete(sid);
      }
      return json(200, { sid: acc[1], friendly_name: a.name, status: a.status ?? "active" });
    }
    const m = path.match(/^\/Accounts\/(AC[0-9a-f]{32})(\/.*)$/);
    if (!m?.[1] || !m[2]) return json(404, { code: 20404, message: "not found" });
    const [, account, rest] = m;
    if (!mayActOn(caller, account)) return json(403, { code: 20003, message: "forbidden" });

    // P-8: the business's address (Trust Hub's supporting document points at it).
    const address = a2p.addresses(account, method, rest, form);
    if (address) return address;
    const avail = rest.match(/^\/AvailablePhoneNumbers\/([A-Z]{2})\/Local\.json$/);
    if (avail && method === "GET") {
      const list = forSale
        .filter((n) => !query.AreaCode || n.startsWith(`+1${query.AreaCode}`))
        .map((n) => ({
          phone_number: n,
          friendly_name: `(${n.slice(2, 5)}) ${n.slice(5, 8)}-${n.slice(8)}`,
          locality: "Austin",
          region: "TX",
          iso_country: avail[1],
          capabilities: { voice: true, SMS: true, MMS: true },
        }));
      return json(200, { available_phone_numbers: list });
    }
    if (rest === "/IncomingPhoneNumbers.json" && method === "POST") {
      const phone = form.PhoneNumber ?? "";
      if (!forSale.includes(phone))
        return json(400, { code: 21422, message: "PhoneNumber is not available" });
      forSale.splice(forSale.indexOf(phone), 1);
      const n: FakeNumber = {
        sid: `PN${hex32(next())}`,
        account_sid: account,
        phone_number: phone,
        friendly_name: form.FriendlyName ?? phone,
        sms_url: form.SmsUrl ?? "",
        capabilities: { voice: true, sms: true, mms: true },
      };
      numbers.set(n.sid, n);
      return json(201, n);
    }
    const release = rest.match(/^\/IncomingPhoneNumbers\/(PN[0-9a-f]{32})\.json$/);
    if (release?.[1] && method === "POST") {
      const n = numbers.get(release[1]);
      if (!n || n.account_sid !== account) return json(404, { code: 20404, message: "not found" });
      if (form.VoiceUrl !== undefined) n.voice_url = form.VoiceUrl;
      if (form.StatusCallback !== undefined) n.status_callback = form.StatusCallback;
      return json(200, n);
    }
    if (rest === "/Calls.json" && method === "POST") {
      const to = form.To ?? "";
      if (!/^\+[1-9]\d{6,14}$/.test(to)) {
        return json(400, {
          code: 21211,
          message: `The 'To' number ${to} is not a valid phone number.`,
        });
      }
      const from = [...numbers.values()].find(
        (n) => n.account_sid === account && n.phone_number === form.From,
      );
      if (!from)
        return json(400, { code: 21210, message: "The source phone number is not verified" });
      const call: FakeCall = {
        sid: `CA${hex32(next())}`,
        account_sid: account,
        from: form.From ?? "",
        to,
        url: form.Url ?? "",
        status_callback: form.StatusCallback ?? "",
        time_limit: form.TimeLimit ?? "",
        status: "queued",
        direction: "outbound-api",
        date_created: rfc2822(now()),
      };
      calls.set(call.sid, call);
      return json(201, call);
    }
    if (rest === "/Calls.json" && method === "GET") {
      const list = [...calls.values()]
        .filter((x) => x.account_sid === account)
        .filter((x) => !query.To || x.to === query.To)
        .filter((x) => !query.From || x.from === query.From)
        .reverse()
        .slice(0, Number(query.PageSize ?? 50));
      return json(200, { calls: list, next_page_uri: null });
    }
    if (release?.[1] && method === "DELETE") {
      const n = numbers.get(release[1]);
      if (!n || n.account_sid !== account) return json(404, { code: 20404, message: "not found" });
      numbers.delete(release[1]);
      return json(204);
    }
    if (rest === "/Messages.json" && method === "POST") {
      const to = form.To ?? "";
      if (!/^(whatsapp:)?\+[1-9]\d{6,14}$/.test(to)) {
        return json(400, {
          code: 21211,
          message: `The 'To' number ${to} is not a valid phone number.`,
        });
      }
      // P-8: through a Messaging Service, the sender must be in that service's pool.
      if (form.MessagingServiceSid) {
        const svc = a2p.services.get(form.MessagingServiceSid);
        const pn = [...numbers.values()].find(
          (n) => n.account_sid === account && n.phone_number === form.From,
        );
        if (!svc || svc.account !== account || !pn || !svc.numbers.has(pn.sid)) {
          return json(400, {
            code: 21703,
            message: "The From phone number is not in the Messaging Service's sender pool",
          });
        }
      }
      const msg = addMessage({
        account_sid: account,
        from: form.From ?? "",
        to,
        body: form.Body ?? "",
        status: form.MessagingServiceSid ? "accepted" : "queued",
        direction: "outbound-api",
        ...(form.ContentSid ? { content_sid: form.ContentSid } : {}),
        ...(form.MessagingServiceSid ? { messaging_service_sid: form.MessagingServiceSid } : {}),
      });
      return json(201, msg);
    }
    if (rest === "/Messages.json" && method === "GET") {
      const list = [...messages.values()]
        .filter((x) => x.account_sid === account)
        .filter((x) => !query.To || x.to === query.To)
        .filter((x) => !query.From || x.from === query.From)
        .reverse()
        .slice(0, Number(query.PageSize ?? 50));
      return json(200, { messages: list, next_page_uri: null });
    }
    // v0.14 capture: a message's media answers with a redirect to its signed link.
    const mediaPath = rest.match(/^\/Messages\/((?:SM|MM)[0-9a-f]{32})\/Media\/(ME[0-9a-f]{32})$/);
    if (mediaPath?.[1] && mediaPath[2] && method === "GET") {
      const m = media.get(mediaPath[2]);
      if (!m || m.account !== account || m.messageSid !== mediaPath[1]) {
        return json(404, { code: 20404, message: "not found" });
      }
      if (m.failWith) return json(m.failWith, { code: 20500, message: "failed" });
      const location = m.redirectTo ?? `${FAKE_TWILIO_MEDIA_HOST}/v1/signed/${m.sid}`;
      return {
        status: 307,
        ok: false,
        headers: { get: (n) => (n.toLowerCase() === "location" ? location : null) },
        text: async () => "",
      };
    }
    const one = rest.match(/^\/Messages\/((?:SM|MM)[0-9a-f]{32})\.json$/);
    if (one?.[1] && method === "GET") {
      const msg = messages.get(one[1]);
      return msg && msg.account_sid === account
        ? json(200, msg)
        : json(404, { code: 20404, message: "not found" });
    }
    return json(404, { code: 20404, message: "not found" });
  };

  return {
    fetch,
    requests,
    accounts,
    numbers,
    messages,
    calls,
    // v0.14 capture
    media,
    /** Requests for a message's media (on Twilio's API or the signed link's host). */
    mediaRequests: () =>
      requests.filter((r) => {
        const u = parseUrl(r.url);
        if (!u) return false;
        if (u.origin === FAKE_TWILIO_MEDIA_HOST) return true;
        return (
          u.origin === parseUrl(TWILIO_API)?.origin && u.pathname.split("/").at(-2) === "Media"
        );
      }),
    /** Requests that placed a call. */
    placed: () => requests.filter((r) => r.method === "POST" && r.url.endsWith("/Calls.json")),
    /** Someone calls one of the account's numbers: the form Twilio posts to its VoiceUrl, signed. */
    async voiceIn(input: { account: string; from: string; to: string; url: string; sid?: string }) {
      const sid = input.sid ?? `CA${hex32(next())}`;
      calls.set(sid, {
        sid,
        account_sid: input.account,
        from: input.from,
        to: input.to,
        url: input.url,
        status_callback: "",
        time_limit: "",
        status: "ringing",
        direction: "inbound",
        date_created: rfc2822(now()),
      });
      const params: Record<string, string> = {
        CallSid: sid,
        AccountSid: input.account,
        From: input.from,
        To: input.to,
        Caller: input.from,
        Called: input.to,
        CallStatus: "ringing",
        Direction: "inbound",
        ApiVersion: "2010-04-01",
      };
      const token = accounts.get(input.account)?.token ?? "";
      return { sid, params, signature: await twilioSignature(token, input.url, params) };
    },
    /** A call we placed was picked up: Twilio requests its Url (as given, query and all), signed. */
    async pickUp(sid: string) {
      const call = calls.get(sid);
      if (!call) throw new Error(`no call ${sid}`);
      call.status = "in-progress";
      const params: Record<string, string> = {
        CallSid: sid,
        AccountSid: call.account_sid,
        From: call.from,
        To: call.to,
        CallStatus: "in-progress",
        Direction: "outbound-api",
        ApiVersion: "2010-04-01",
      };
      const token = accounts.get(call.account_sid)?.token ?? "";
      return { url: call.url, params, signature: await twilioSignature(token, call.url, params) };
    },
    /** A call's final status, posted to `url`, signed. */
    async callStatus(input: { sid: string; status: string; durationSecs?: number; url: string }) {
      const call = calls.get(input.sid);
      if (!call) throw new Error(`no call ${input.sid}`);
      call.status = input.status;
      const params: Record<string, string> = {
        CallSid: call.sid,
        AccountSid: call.account_sid,
        From: call.from,
        To: call.to,
        CallStatus: input.status,
        Direction: call.direction,
        ApiVersion: "2010-04-01",
        ...(input.durationSecs === undefined ? {} : { CallDuration: String(input.durationSecs) }),
      };
      const token = accounts.get(call.account_sid)?.token ?? "";
      return { params, signature: await twilioSignature(token, input.url, params) };
    },
    /** A voicemail's recording callback, signed for `url`. */
    async recording(input: { callSid: string; durationSecs: number; url: string }) {
      const call = calls.get(input.callSid);
      if (!call) throw new Error(`no call ${input.callSid}`);
      const rsid = `RE${hex32(next())}`;
      const params: Record<string, string> = {
        AccountSid: call.account_sid,
        CallSid: call.sid,
        RecordingSid: rsid,
        RecordingUrl: `${TWILIO_API}/Accounts/${call.account_sid}/Recordings/${rsid}`,
        RecordingStatus: "completed",
        RecordingDuration: String(input.durationSecs),
        RecordingChannels: "1",
        RecordingSource: "RecordVerb",
      };
      const token = accounts.get(call.account_sid)?.token ?? "";
      return { sid: rsid, params, signature: await twilioSignature(token, input.url, params) };
    },
    /** Calls that sent a message. */
    sends: () => requests.filter((r) => r.method === "POST" && r.url.endsWith("/Messages.json")),
    setBrand(sid: string, status: string) {
      brands.set(sid, status);
    },
    setCampaign(serviceSid: string, status: string, errors?: unknown[]) {
      campaigns.set(serviceSid, status);
      // P-8: a campaign made by API keeps its record and Twilio's reasons.
      const c = a2p.campaignRecords.get(serviceSid);
      if (c) c.errors = errors ?? [];
    },
    // P-8: the A2P resources by API (docs/plan.md §1.70).
    a2p,
    /**
     * §1.262: a WhatsApp sender in `account` for `phoneNumber`; a second call with the same number
     * changes it (status, reasons, display name status). Returns its XE… sid.
     */
    setWhatsAppSender(input: {
      account: string;
      phoneNumber: string;
      status: string;
      name?: string;
      pendingDisplayNameStatus?: string;
      reasons?: { code: string; message: string }[];
    }): string {
      const id = `whatsapp:${input.phoneNumber}`;
      const have = [...senders.values()].find(
        (x) => x.account === input.account && x.body.sender_id === id,
      );
      const sid = (have?.body.sid as string | undefined) ?? `XE${hex32(next())}`;
      senders.set(sid, {
        account: input.account,
        body: {
          sid,
          status: input.status,
          sender_id: id,
          profile: { name: input.name ?? "Acme" },
          pending_display_name: input.pendingDisplayNameStatus ? "New Acme" : null,
          pending_display_name_status: input.pendingDisplayNameStatus ?? null,
          properties: { quality_rating: "GREEN", messaging_limit: "TIER_1K" },
          offline_reasons: input.reasons ?? [],
        },
      });
      return sid;
    },
    /** §1.262: the sender is gone from the list. */
    removeWhatsAppSender(sid: string) {
      senders.delete(sid);
    },
    /** A brand's status, with Twilio's reasons when it failed. */
    setBrandResult(sid: string, status: string, errors: unknown[] = []) {
      brands.set(sid, status);
      const b = a2p.brandRecords.get(sid);
      if (b) b.errors = errors;
    },
    /**
     * A message from `from` to one of the account's numbers, as Twilio would POST it to the
     * number's SmsUrl: the form fields and their X-Twilio-Signature for `url`.
     */
    async inbound(input: {
      account: string;
      from: string;
      to: string;
      body: string;
      url: string;
      channel?: "sms" | "whatsapp";
      sid?: string;
      // v0.14 capture: attachments, as Twilio stores them.
      media?: Omit<FakeMedia, "sid" | "account" | "messageSid">[];
    }) {
      const prefix = input.channel === "whatsapp" ? "whatsapp:" : "";
      const attached = input.media ?? [];
      const msg = addMessage({
        ...(input.sid
          ? { sid: input.sid }
          : attached.length > 0
            ? { sid: `MM${hex32(next())}` }
            : {}),
        account_sid: input.account,
        from: `${prefix}${input.from}`,
        to: `${prefix}${input.to}`,
        body: input.body,
        status: "received",
        direction: "inbound",
      });
      msg.num_media = String(attached.length);
      const mediaSids = attached.map((a) => {
        const sid = `ME${hex32(next())}`;
        media.set(sid, { ...a, sid, account: input.account, messageSid: msg.sid });
        return sid;
      });
      // The form's MediaUrl{i} and MediaContentType{i}, built as entries, never assigned by name.
      const params: Record<string, string> = Object.fromEntries([
        ["MessageSid", msg.sid],
        ["SmsMessageSid", msg.sid],
        ["AccountSid", input.account],
        ["From", msg.from],
        ["To", msg.to],
        ["Body", input.body],
        ["NumMedia", String(attached.length)],
        ["ApiVersion", "2010-04-01"],
        ...attached.flatMap((a, i) => [
          [
            `MediaUrl${i}`,
            `${TWILIO_API}/Accounts/${input.account}/Messages/${msg.sid}/Media/${mediaSids[i]}`,
          ],
          [`MediaContentType${i}`, a.contentType],
        ]),
      ]);
      const token = accounts.get(input.account)?.token ?? "";
      return {
        params,
        signature: await twilioSignature(token, input.url, params),
        sid: msg.sid,
        mediaSids,
      };
    },
    /** A status callback for a message we sent, signed for `url`. */
    async status(input: { sid: string; status: string; url: string; errorCode?: string }) {
      const msg = messages.get(input.sid);
      if (!msg) throw new Error(`no message ${input.sid}`);
      msg.status = input.status;
      const params: Record<string, string> = {
        MessageSid: msg.sid,
        SmsSid: msg.sid,
        AccountSid: msg.account_sid,
        From: msg.from,
        To: msg.to,
        MessageStatus: input.status,
        SmsStatus: input.status,
        ApiVersion: "2010-04-01",
        ...(input.errorCode ? { ErrorCode: input.errorCode } : {}),
      };
      const token = accounts.get(msg.account_sid)?.token ?? "";
      return { params, signature: await twilioSignature(token, input.url, params) };
    },
  };
}
export type FakeTwilio = ReturnType<typeof fakeTwilio>;
