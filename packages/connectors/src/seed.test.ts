// The seed framework's plumbing (docs/test-data-plan.md): references, the seeded random, the
// simulated connection's token, and the simulated fetch that answers a simulated connection's calls
// and sends every other call on untouched.

import type { JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { FetchLike } from "./http";
import { toBase64, utf8 } from "./runtime";
import {
  hasSeedReference,
  type SimulatedStore,
  type SimulatedTarget,
  type Simulator,
  seededRandom,
  seedReference,
  simulatedFetch,
  simulatedTarget,
  simulatedToken,
} from "./seed";
import { jsonResponse } from "./testing";

const SECRET = "test-secret-for-simulated-connections";
const T: SimulatedTarget = {
  connector: "notes",
  tenantId: "01a1c313-1035-70e6-893e-4203cffc6d4e",
  connectionId: "01a23de4-8d8b-706b-8ece-59e000704e05",
};

/** A toy vendor: GET /notes lists, POST /notes adds. */
const notes: Simulator = {
  credentials: (token) => ({ access_token: token }),
  account: (id) => ({ externalAccountId: `sim-${id.slice(-6)}`, config: {} }),
  initial: () => ({ notes: [] }),
  handle(state, req) {
    const list = (state.notes as JsonObject[]) ?? [];
    if (req.method === "GET") return { status: 200, body: { notes: list } };
    const note = JSON.parse(req.body ?? "{}") as JsonObject;
    return { status: 201, body: note, state: { notes: [...list, note] } };
  },
  seed: (state, records) => ({
    state: { notes: [...((state.notes as JsonObject[]) ?? []), ...records.map((r) => r.data)] },
    made: records.map((r) => ({ kind: r.kind, id: String(r.n) })),
  }),
  remove: (state, made) => ({ state, outcomes: made.map(() => "removed" as const) }),
};

function memoryStore(): SimulatedStore & { saves: number; raceNext: boolean } {
  const rows = new Map<string, { state: JsonObject; version: string }>();
  let v = 0;
  const store = {
    saves: 0,
    raceNext: false,
    async load(t: SimulatedTarget) {
      return rows.get(t.connectionId) ?? null;
    },
    async save(t: SimulatedTarget, state: JsonObject, version: string | null) {
      if (store.raceNext) {
        store.raceNext = false;
        rows.set(t.connectionId, { state: {}, version: `v${++v}` });
      }
      if ((rows.get(t.connectionId)?.version ?? null) !== version) return false;
      rows.set(t.connectionId, { state, version: `v${++v}` });
      store.saves++;
      return true;
    },
  };
  return store;
}

describe("references and the seeded random", () => {
  it("numbers a set's records and finds them in a record", () => {
    expect(seedReference("4f2a", 7)).toBe("MZ-SEED-4f2a-0007");
    expect(hasSeedReference({ memo: "Bill MZ-SEED-4f2a-0007" }, "MZ-SEED-4f2a-0007")).toBe(true);
    expect(hasSeedReference({ memo: "Bill" }, "MZ-SEED-4f2a-0007")).toBe(false);
  });

  it("gives the same numbers for the same seed", () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const xs = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(seededRandom(43)()).not.toBe(xs[0]);
  });
});

describe("the simulated connection's token", () => {
  it("names its connection, and refuses one changed or signed with another secret", async () => {
    const token = await simulatedToken(SECRET, T);
    expect(await simulatedTarget(SECRET, `Bearer ${token}`)).toEqual(T);
    expect(await simulatedTarget(SECRET, "Bearer real-token")).toBeNull();
    const other = token.replace(T.connectionId, "01a23de4-8d8b-706b-8ece-59e000704e06");
    expect(await simulatedTarget(SECRET, other)).toBe("forged");
    expect(await simulatedTarget("another-secret", token)).toBe("forged");
  });
});

describe("simulatedFetch", () => {
  const realCalls: string[] = [];
  const real: FetchLike = async (url) => {
    realCalls.push(url);
    return jsonResponse(200, { real: true });
  };

  it("answers a simulated connection's calls from its state and saves what they change", async () => {
    const store = memoryStore();
    const f = simulatedFetch({ real, secret: SECRET, store, simulators: { notes } });
    const auth = { authorization: `Bearer ${await simulatedToken(SECRET, T)}` };
    const made = await f("https://api.notes.example/notes", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ text: "hello" }),
    });
    expect(made.status).toBe(201);
    const listed = await f("https://api.notes.example/notes", { headers: auth });
    expect(JSON.parse(await listed.text())).toEqual({ notes: [{ text: "hello" }] });
    expect(store.saves).toBe(1);
    expect(realCalls).toEqual([]);
  });

  it("finds the token in a JSON body too (Plaid's access_token)", async () => {
    const f = simulatedFetch({ real, secret: SECRET, store: memoryStore(), simulators: { notes } });
    const token = await simulatedToken(SECRET, T);
    const r = await f("https://sandbox.plaid.example/notes", {
      method: "GET",
      body: JSON.stringify({ access_token: token }),
    });
    expect(JSON.parse(await r.text())).toEqual({ notes: [] });
  });

  it("sends every other call to the real fetch untouched", async () => {
    realCalls.length = 0;
    const f = simulatedFetch({ real, secret: SECRET, store: memoryStore(), simulators: { notes } });
    const r = await f("https://quickbooks.api.intuit.com/v3/company/1/query", {
      headers: { authorization: "Bearer real" },
    });
    expect(JSON.parse(await r.text())).toEqual({ real: true });
    expect(realCalls).toEqual(["https://quickbooks.api.intuit.com/v3/company/1/query"]);
  });

  it("refuses a forged token or a connector without a simulator, and sends neither on", async () => {
    realCalls.length = 0;
    const f = simulatedFetch({ real, secret: SECRET, store: memoryStore(), simulators: { notes } });
    const forged = (await simulatedToken("another-secret", T)).replace(/^/, "Bearer ");
    expect((await f("https://x.example/", { headers: { authorization: forged } })).status).toBe(
      401,
    );
    const other = await simulatedToken(SECRET, { ...T, connector: "zoho_crm" });
    expect(
      (await f("https://x.example/", { headers: { authorization: `Bearer ${other}` } })).status,
    ).toBe(401);
    expect(realCalls).toEqual([]);
  });

  it("reads a token sent as Basic credentials, and refuses a cut one rather than send it on", async () => {
    realCalls.length = 0;
    const f = simulatedFetch({ real, secret: SECRET, store: memoryStore(), simulators: { notes } });
    const token = await simulatedToken(SECRET, T);
    const basic = await f("https://api.notes.example/notes", {
      headers: { authorization: `Basic ${toBase64(utf8(`${token}:`))}` },
    });
    expect(JSON.parse(await basic.text())).toEqual({ notes: [] });
    const cut = await f("https://api.notes.example/notes", {
      headers: { authorization: `Bearer ${token.slice(0, 40)}` },
    });
    expect(cut.status).toBe(401);
    expect(realCalls).toEqual([]);
  });

  it("reads a token from the claims of a signed assertion (a service account's token request)", async () => {
    realCalls.length = 0;
    const f = simulatedFetch({ real, secret: SECRET, store: memoryStore(), simulators: { notes } });
    const token = await simulatedToken(SECRET, T);
    const part = (v: unknown) =>
      toBase64(utf8(JSON.stringify(v)))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
    const assertion = `${part({ alg: "RS256" })}.${part({ iss: `${token}@sim.example` })}.c2ln`;
    const r = await f("https://oauth2.notes.example/token", {
      method: "GET",
      body: `grant_type=jwt-bearer&assertion=${assertion}`,
    });
    expect(JSON.parse(await r.text())).toEqual({ notes: [] });
    expect(realCalls).toEqual([]);
  });

  it("answers 409 and keeps the other change when the vendor changed meanwhile", async () => {
    const store = memoryStore();
    const f = simulatedFetch({ real, secret: SECRET, store, simulators: { notes } });
    const auth = { authorization: `Bearer ${await simulatedToken(SECRET, T)}` };
    store.raceNext = true;
    const r = await f("https://api.notes.example/notes", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ text: "lost" }),
    });
    expect(r.status).toBe(409);
    expect(store.saves).toBe(0);
  });
});
