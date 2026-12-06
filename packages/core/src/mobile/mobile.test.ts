import { describe, expect, it } from "vitest";
import { ResolveBody } from "../api/routes";
import {
  personNotifications,
  personPush,
  withPersonNotifications,
  withPersonPush,
} from "../notify/notify";
import { renderPush } from "../notify/render";
import {
  appSchemeForEnvironment,
  appSchemeForOrigin,
  DevicePublicKey,
  deviceSignedText,
  itemFingerprintText,
  PkceChallenge,
  PkceVerifier,
  PushToken,
  signedInUrl,
} from "./mobile";

describe("the phone app's contract", () => {
  it("signs fixed lines, so the decision and item are part of what is signed", () => {
    const base = {
      deviceId: "0190a1b2-0000-7000-8000-000000000001",
      itemId: "0190a1b2-0000-7000-8000-000000000002",
      fingerprint: "a".repeat(64),
      at: "2026-11-13T15:00:00.000Z",
    };
    const approve = deviceSignedText({ ...base, decision: "approve" });
    expect(approve).toBe(
      ["mezonas-sign:v1", base.deviceId, base.itemId, "approve", base.fingerprint, base.at].join(
        "\n",
      ),
    );
    expect(deviceSignedText({ ...base, decision: "reject" })).not.toBe(approve);
  });

  it("signs v2 with the answer and the note as one line each (§1.203)", () => {
    const base = {
      deviceId: "0190a1b2-0000-7000-8000-000000000001",
      itemId: "0190a1b2-0000-7000-8000-000000000002",
      decision: "approve" as const,
      fingerprint: "a".repeat(64),
      at: "2026-11-13T15:00:00.000Z",
    };
    const v2 = deviceSignedText({
      ...base,
      version: "v2",
      answer: "Tuesday\nor Friday",
      note: "ok",
    });
    expect(v2.split("\n")).toEqual([
      "mezonas-sign:v2",
      base.deviceId,
      base.itemId,
      "approve",
      base.fingerprint,
      base.at,
      '"Tuesday\\nor Friday"',
      '"ok"',
    ]);
    // None is null; absent and null are the same; an object answer is canonical.
    expect(deviceSignedText({ ...base, version: "v2" }).endsWith("\nnull\nnull")).toBe(true);
    expect(deviceSignedText({ ...base, version: "v2", answer: null, note: null })).toBe(
      deviceSignedText({ ...base, version: "v2" }),
    );
    expect(deviceSignedText({ ...base, version: "v2", answer: { b: 1, a: 2 } })).toBe(
      deviceSignedText({ ...base, version: "v2", answer: { a: 2, b: 1 } }),
    );
    // A changed answer or note is a different text; v1 ignores both.
    expect(deviceSignedText({ ...base, version: "v2", answer: "Friday" })).not.toBe(
      deviceSignedText({ ...base, version: "v2", answer: "Tuesday" }),
    );
    expect(deviceSignedText({ ...base, version: "v2", note: "a" })).not.toBe(
      deviceSignedText({ ...base, version: "v2", note: "b" }),
    );
    expect(deviceSignedText({ ...base, answer: "x", note: "y" })).toBe(deviceSignedText(base));
  });

  it("fingerprints what the person reads, whatever the key order", () => {
    const a = itemFingerprintText({ id: "i", title: "Send PO", display: { b: 1, a: [2, 3] } });
    const b = itemFingerprintText({ display: { a: [2, 3], b: 1 }, title: "Send PO", id: "i" });
    expect(a).toBe(b);
    expect(itemFingerprintText({ id: "i", title: "Send PO" })).toBe(
      '{"display":null,"id":"i","payload":null,"title":"Send PO"}',
    );
    // The amounts live in the payload: a changed total is a different fingerprint.
    const lines = (total: string) => ({ id: "i", title: "Send PO", payload: { input: { total } } });
    expect(itemFingerprintText(lines("4820.00"))).not.toBe(itemFingerprintText(lines("5820.00")));
    expect(itemFingerprintText({ id: "i", title: "Send PO", display: { b: 2 } })).not.toBe(a);
    // Names looked up for bare ids are help text: named or not, the same card.
    const tool = { name: { en: "Bill" }, fields: [] };
    expect(
      itemFingerprintText({
        id: "i",
        title: "Send PO",
        display: { connectorName: "QuickBooks", tool, names: { accounts: { "20": "Supplies" } } },
      }),
    ).toBe(
      itemFingerprintText({
        id: "i",
        title: "Send PO",
        display: { connectorName: "QuickBooks", tool },
      }),
    );
    // The tool's display itself still counts.
    expect(
      itemFingerprintText({ id: "i", title: "Send PO", display: { connectorName: "Gmail", tool } }),
    ).not.toBe(
      itemFingerprintText({
        id: "i",
        title: "Send PO",
        display: { connectorName: "QuickBooks", tool },
      }),
    );
  });

  it("accepts Expo push tokens and P-256 public keys only", () => {
    expect(PushToken.safeParse("ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]").success).toBe(true);
    expect(PushToken.safeParse("ExpoPushToken[abc-DEF_123]").success).toBe(true);
    expect(PushToken.safeParse("fcm:abc").success).toBe(false);
    const key = { kty: "EC", crv: "P-256", x: "A".repeat(43), y: "B".repeat(43) };
    expect(DevicePublicKey.safeParse(key).success).toBe(true);
    expect(DevicePublicKey.safeParse({ ...key, d: "C".repeat(43) }).success).toBe(false);
    expect(DevicePublicKey.safeParse({ ...key, crv: "P-384" }).success).toBe(false);
  });

  it("checks PKCE shapes", () => {
    expect(PkceVerifier.safeParse("a".repeat(43)).success).toBe(true);
    expect(PkceVerifier.safeParse("a".repeat(42)).success).toBe(false);
    expect(PkceChallenge.safeParse("b".repeat(43)).success).toBe(true);
    expect(PkceChallenge.safeParse("b+".repeat(22)).success).toBe(false);
  });

  it("lets a resolve carry a phone's signature, and nothing else new", () => {
    const deviceSignature = {
      deviceId: "0190a1b2-0000-7000-8000-000000000001",
      at: "2026-11-13T15:00:00.000Z",
      fingerprint: "f".repeat(64),
      signature: "s".repeat(86),
    };
    expect(ResolveBody.safeParse({ decision: "approve", deviceSignature }).success).toBe(true);
    expect(
      ResolveBody.safeParse({ decision: "approve", deviceSignature: { ...deviceSignature, x: 1 } })
        .success,
    ).toBe(false);
  });
});

describe("push settings", () => {
  const user = "0190a1b2-0000-7000-8000-000000000009";

  it("defaults to on, right away, a count only", () => {
    expect(personPush({}, user)).toEqual({ push: true, pushEvery: "now", pushShowsClient: false });
  });

  it("keeps push settings when email and texts are written, and the other way round", () => {
    let settings: Record<string, unknown> = {};
    settings = withPersonPush(settings, user, {
      push: false,
      pushEvery: "hour",
      pushShowsClient: true,
    });
    settings = withPersonNotifications(settings, user, { email: false, sms: true });
    expect(personPush(settings, user)).toEqual({
      push: false,
      pushEvery: "hour",
      pushShowsClient: true,
    });
    settings = withPersonPush(settings, user, {
      push: true,
      pushEvery: "now",
      pushShowsClient: false,
    });
    expect(personNotifications(settings, user)).toEqual({ email: false, sms: true });
  });

  it("puts a count and the business name at most on the lock screen", () => {
    const plain = renderPush({ kind: "items_waiting", counts: { items: 3 }, locale: "en" });
    expect(plain.title).toBe("Mezonas");
    expect(plain.body).toMatch(/3/);
    expect(plain.body).not.toMatch(/https?:/);
    const named = renderPush({
      kind: "items_waiting",
      counts: { items: 3 },
      locale: "en",
      clientName: "Northside Millwork",
    });
    expect(named.title).toBe("Northside Millwork");
    expect(named.body).toBe(plain.body);
  });
});

describe("the apps' sign-in scheme per environment", () => {
  it("is mezonas:// only for production, else the staging app's", () => {
    expect(appSchemeForEnvironment("production")).toBe("mezonas");
    expect(appSchemeForEnvironment("staging")).toBe("mezonas-staging");
    expect(appSchemeForEnvironment("development")).toBe("mezonas-staging");
    expect(appSchemeForEnvironment(undefined)).toBe("mezonas-staging");
    expect(appSchemeForOrigin("https://app.mezonas.com")).toBe("mezonas");
    expect(appSchemeForOrigin("https://app.mezonas.com/")).toBe("mezonas");
    expect(appSchemeForOrigin("https://staging.mezonas.com")).toBe("mezonas-staging");
    expect(appSchemeForOrigin("http://192.168.1.4:8787")).toBe("mezonas-staging");
    expect(signedInUrl("mezonas-staging")).toBe("mezonas-staging://signed-in");
  });
});
