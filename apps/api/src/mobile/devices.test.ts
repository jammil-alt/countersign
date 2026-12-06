// Device signatures (docs/plan.md §1.260): checked by the key's own algorithm, P-256 today, and a
// key of a type we don't verify is refused rather than guessed at.

import type { DevicePublicKey } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { verifySigned } from "./devices";

const b64url = (bytes: ArrayBuffer) => Buffer.from(new Uint8Array(bytes)).toString("base64url");

async function p256() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
  const publicKey: DevicePublicKey = {
    kty: "EC",
    crv: "P-256",
    x: jwk.x as string,
    y: jwk.y as string,
  };
  const sign = async (text: string) =>
    b64url(
      await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        pair.privateKey,
        new TextEncoder().encode(text),
      ),
    );
  return { publicKey, sign };
}

describe("verifySigned", () => {
  it("accepts a P-256 signature of this text and nothing else", async () => {
    const { publicKey, sign } = await p256();
    const signature = await sign("approve item 1");
    expect(await verifySigned(publicKey, "approve item 1", signature)).toBe(true);
    expect(await verifySigned(publicKey, "approve item 2", signature)).toBe(false);
    expect(await verifySigned(publicKey, "approve item 1", "not-a-signature")).toBe(false);
  });

  it("refuses a key of a type it has no verifier for", async () => {
    const { publicKey, sign } = await p256();
    const signature = await sign("approve item 1");
    const other = { ...publicKey, crv: "P-384" } as unknown as DevicePublicKey;
    expect(await verifySigned(other, "approve item 1", signature)).toBe(false);
    const pq = { kty: "AKP", alg: "ML-DSA-65", pub: "A" } as unknown as DevicePublicKey;
    expect(await verifySigned(pq, "approve item 1", signature)).toBe(false);
  });
});
