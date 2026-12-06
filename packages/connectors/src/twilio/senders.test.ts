// §1.262: the WhatsApp senders read against the fake Twilio. Never the live Twilio.

import { describe, expect, it } from "vitest";
import { TwilioError } from "./api";
import { FAKE_TWILIO_MAIN, fakeTwilio } from "./fake";
import { createSubaccount } from "./index";
import { isSenderOnline, listWhatsAppSenders } from "./senders";

describe("WhatsApp senders (Senders API v2)", () => {
  it("lists a subaccount's senders, parsed", async () => {
    const twilio = fakeTwilio();
    const sub = await createSubaccount(twilio.fetch, FAKE_TWILIO_MAIN, "Acme");
    const other = await createSubaccount(twilio.fetch, FAKE_TWILIO_MAIN, "Other");
    const sid = twilio.setWhatsAppSender({
      account: sub.accountSid,
      phoneNumber: "+15125550101",
      status: "OFFLINE",
      pendingDisplayNameStatus: "REJECTED",
      reasons: [{ code: "63112", message: "Display name rejected" }],
    });
    twilio.setWhatsAppSender({
      account: other.accountSid,
      phoneNumber: "+15125550102",
      status: "ONLINE",
    });
    const list = await listWhatsAppSenders(twilio.fetch, sub);
    expect(list).toEqual([
      {
        sid,
        status: "OFFLINE",
        phoneNumber: "+15125550101",
        displayName: "Acme",
        pendingDisplayName: "New Acme",
        pendingDisplayNameStatus: "REJECTED",
        quality: "GREEN",
        limit: "TIER_1K",
        reasons: [{ code: "63112", message: "Display name rejected" }],
      },
    ]);
    const call = twilio.requests.find((r) => r.url.includes("/v2/Channels/Senders"));
    expect(call?.url).toContain("Channel=whatsapp");
  });

  it("keeps a status it doesn't know, skips an entry it can't read, and reads a `data` list", async () => {
    const entries = [
      { sid: `XE${"1".repeat(32)}`, status: "BRAND_NEW", sender_id: "whatsapp:+15125550101" },
      { sid: "nope", status: "ONLINE", sender_id: "whatsapp:+15125550102" },
    ];
    const fetch = async () => ({
      status: 200,
      ok: true,
      headers: { get: () => "application/json" },
      text: async () => JSON.stringify({ data: entries }),
    });
    const list = await listWhatsAppSenders(fetch, FAKE_TWILIO_MAIN);
    expect(list.map((s) => [s.phoneNumber, s.status])).toEqual([["+15125550101", "BRAND_NEW"]]);
  });

  it("refuses with Twilio's error", async () => {
    const twilio = fakeTwilio();
    await expect(
      listWhatsAppSenders(twilio.fetch, {
        accountSid: FAKE_TWILIO_MAIN.accountSid,
        authToken: "x",
      }),
    ).rejects.toBeInstanceOf(TwilioError);
  });

  it("counts ONLINE and ONLINE:UPDATING as online", () => {
    expect(["ONLINE", "ONLINE:UPDATING", "OFFLINE", "TWILIO_REVIEW"].map(isSenderOnline)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});
