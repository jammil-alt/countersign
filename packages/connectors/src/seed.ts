// Test data on staging (docs/test-data-plan.md): the seed driver each connector folder may export
// (`<id>/seed.ts`), and the simulated connection's plumbing. Nothing here runs in production:
// apps/api builds the simulated fetch and mounts the seed routes only where seeding is on
// (staging and development), and refuses any client that isn't a sandbox.
//
// A driver's scenarios build records in the vendor's own format; the platform gives each a
// reference (`MZ-SEED-<ref>-<n>`) the driver writes into a field the vendor shows and searches, so
// a person can tell seeded data apart. Records go in one of two lanes (§5): a vendor sandbox,
// through the connector's own API client (Lane A), or a simulated connection, whose calls the
// simulated fetch answers from its simulator's state (Lane B). Either way an agent's tool call runs
// the unchanged connector code against vendor-shaped answers.

import type { JsonObject } from "@countersign/core";
import type { z } from "zod";
import type { ConnectionContext } from "./connector";
import {
  constantTimeEqual,
  type FetchLike,
  type HttpRequestInit,
  type HttpResponseLike,
  hmacSha256Hex,
} from "./http";
import { fromBase64, fromBase64Url, fromUtf8, utf8 } from "./runtime";

// ── References ───────────────────────────────────────────────────────────────────────────────────

/** `MZ-SEED-4f2a-0007`: the set's ref and the record's place in it. */
export function seedReference(ref: string, n: number): string {
  return `MZ-SEED-${ref}-${String(n).padStart(4, "0")}`;
}

/** Whether a vendor record carries a seed reference anywhere in it. */
export function hasSeedReference(value: unknown, reference: string): boolean {
  return JSON.stringify(value ?? null).includes(reference);
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

/**
 * The made-up business seeded records are about: Ridgeline Builders in a deployed Sandbox
 * (apps/api passes it in, so connectors import no sample data of the platform's).
 */
export interface SampleBusiness {
  name: string;
  domain: string;
  vendors: readonly { name: string; email?: string }[];
  customers: readonly { name: string; email?: string }[];
  items: readonly { name: string; sku?: string; price: string }[];
  people: readonly { first: string; last: string; email: string; phone?: string }[];
}

export interface SeedBuildContext {
  business: SampleBusiness;
  /** Seeded from the scenario's `seed`: the same inputs give the same records. */
  random: () => number;
  /** `yyyy-mm-dd` (UTC). */
  today: string;
}

/** One record to put in, in the vendor's own format, before it has its reference. */
export interface SeedDraft {
  /** The vendor's entity, as the driver names it (`bill`, `transaction`, `Deals`). */
  kind: string;
  data: JsonObject;
}

/** A record with its reference written into it (by the driver's `mark`). */
export interface SeedRecord extends SeedDraft {
  n: number;
  reference: string;
}

export interface SeedScenario {
  /** `<connector>.<name>`, e.g. `qbo.ap_bills`. */
  name: string;
  title: string;
  description: string;
  /** Validates the scenario's own parameters (count, window, options). */
  params: z.ZodType<JsonObject>;
  build(params: JsonObject, ctx: SeedBuildContext): SeedDraft[];
}

/** What cleanup did to one record. */
export type SeedOutcome = "removed" | "voided" | "left";

/** One record a set made, as the ledger keeps it. */
export interface SeedMade {
  kind: string;
  id: string;
  /** Set on cleanup: the record's reference, for a driver to check before it removes anything. */
  reference?: string;
}

/**
 * A simulated vendor (Lane B): it answers the connector's HTTP calls from its state, in the
 * vendor's format, and returns a new state when a call changed it.
 */
export interface Simulator {
  /** The credentials a simulated connection stores: the connector's own shape, with `token`. */
  credentials(token: string): JsonObject | Promise<JsonObject>;
  /** What the connection's `externalAccountId` and `config` are, as a real sign-in would set. */
  account(connectionId: string): {
    externalAccountId: string;
    config: JsonObject;
    /** The connection's starting sync cursor, where its sync waits for one before it announces. */
    syncCursor?: JsonObject;
  };
  /** A new vendor's state: empty, or a few starting records as the vendor has them. */
  initial(): JsonObject;
  // DECISION: the three may answer later (a simulator built on a connector's own fake answers
  // through its async fetch), so each returns the answer or a promise of it.
  handle(state: JsonObject, req: SimulatedRequest): SimulatedAnswer | Promise<SimulatedAnswer>;
  /** Puts records in; ids in order. */
  seed(
    state: JsonObject,
    records: readonly SeedRecord[],
  ): { state: JsonObject; made: SeedMade[] } | Promise<{ state: JsonObject; made: SeedMade[] }>;
  /** Takes the set's records out; each one's outcome, in order. */
  remove(
    state: JsonObject,
    made: readonly SeedMade[],
  ):
    | { state: JsonObject; outcomes: SeedOutcome[] }
    | Promise<{ state: JsonObject; outcomes: SeedOutcome[] }>;
}

export interface SimulatedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  /** The body as text; bytes are left out. */
  body: string | undefined;
  now: Date;
}

export interface SimulatedAnswer {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  /** Set when the call changed the vendor. */
  state?: JsonObject;
}

/**
 * A connector's seed driver. `scenarios` and `mark` always; `simulator` for Lane B; `vendor` for
 * Lane A, where the vendor has a sandbox the guard can prove.
 */
export interface SeedDriver {
  connector: string;
  scenarios: readonly SeedScenario[];
  /** Explicit records a test may give instead of a scenario: one schema per kind. */
  kinds: Readonly<Record<string, z.ZodType<JsonObject>>>;
  /** Writes the reference into a field the vendor shows and searches; returns the record. */
  mark(draft: SeedDraft, reference: string): JsonObject;
  simulator?: Simulator;
  vendor?: VendorSeeder;
}

/** Lane A: a vendor's sandbox, through the connector's own API client. */
export interface VendorSeeder {
  /** Whether this connection is to the vendor's sandbox (the third guard). Never assume yes. */
  isSandbox(ctx: ConnectionContext): Promise<boolean>;
  /** Puts one record in; its id. Called in the set's order. */
  put(ctx: ConnectionContext, record: SeedRecord, made: readonly SeedMade[]): Promise<SeedMade>;
  /** Takes one record out (newest first), or voids it where the vendor won't delete. */
  remove(ctx: ConnectionContext, made: SeedMade): Promise<SeedOutcome>;
}

// ── A seeded random ──────────────────────────────────────────────────────────────────────────────

/** mulberry32: small, fast, and the same everywhere. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One of `items`, by the random. */
export function pick<T>(random: () => number, items: readonly T[]): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error("pick from an empty list");
  return item;
}

/** A whole number in [min, max]. */
export function between(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

// ── Simulated connections ────────────────────────────────────────────────────────────────────────

const TOKEN_LABEL = "mezonas/simulated-connection/v1";
const TOKEN_PATTERN = /mzsim\.([a-z][a-z0-9_]*)\.([0-9a-f-]{36})\.([0-9a-f-]{36})\.([0-9a-f]{32})/;

export interface SimulatedTarget {
  connector: string;
  tenantId: string;
  connectionId: string;
}

/**
 * The token a simulated connection's credentials carry, wherever the connector puts its access
 * token (a header, a JSON body). Signed, so a call names only a connection the platform made.
 */
export async function simulatedToken(secret: string, t: SimulatedTarget): Promise<string> {
  const mac = await hmacSha256Hex(
    secret,
    `${TOKEN_LABEL}|${t.connector}|${t.tenantId}|${t.connectionId}`,
  );
  return `mzsim.${t.connector}.${t.tenantId}.${t.connectionId}.${mac.slice(0, 32)}`;
}

/** The connection a request is for, when it carries a valid token; null when it carries none. */
export async function simulatedTarget(
  secret: string,
  text: string,
): Promise<SimulatedTarget | null | "forged"> {
  const m = TOKEN_PATTERN.exec(text);
  if (!m) return null;
  const [, connector, tenantId, connectionId, mac] = m as unknown as [
    string,
    string,
    string,
    string,
    string,
  ];
  const expected = await simulatedToken(secret, { connector, tenantId, connectionId });
  return constantTimeEqual(expected.slice(-32), mac)
    ? { connector, tenantId, connectionId }
    : "forged";
}

/** Where simulators keep their vendors' state (apps/api: R2), with a version for safe saves. */
export interface SimulatedStore {
  load(t: SimulatedTarget): Promise<{ state: JsonObject; version: string | null } | null>;
  /** Saves only if the stored version is still `version` (null: none stored); false if not. */
  save(t: SimulatedTarget, state: JsonObject, version: string | null): Promise<boolean>;
}

function answer(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): HttpResponseLike {
  const text = body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body);
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  if (body !== undefined && typeof body !== "string" && !h["content-type"]) {
    h["content-type"] = "application/json";
  }
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name) => h[name.toLowerCase()] ?? null },
    text: async () => text,
    arrayBuffer: async () => utf8(text).slice().buffer as ArrayBuffer,
  };
}

/** A header value, plus its Basic credentials decoded (a token sent as `Basic base64(id:token)`). */
function withDecodedBasic(value: string): string {
  const m = /^\s*basic\s+([A-Za-z0-9+/=_-]+)\s*$/i.exec(value);
  if (!m?.[1]) return value;
  try {
    return `${value}\n${fromUtf8(fromBase64(m[1].replace(/-/g, "+").replace(/_/g, "/")))}`;
  } catch {
    return value;
  }
}

/**
 * The claims of a JWT sent as a form's `assertion` (a service account's token request), decoded:
 * the one place that call can name its simulated connection, in `iss`.
 */
function decodedAssertion(body: string | undefined): string {
  const m = /(?:^|&)assertion=[\w-]+\.([\w-]+)\.[\w-]*/.exec(body ?? "");
  if (!m?.[1]) return "";
  try {
    return fromUtf8(fromBase64Url(m[1]));
  } catch {
    return "";
  }
}

function headersOf(init: HttpRequestInit | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(init?.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]),
  );
}

/**
 * The fetch every connector with a simulator is given where seeding is on: a call carrying a
 * simulated connection's token is answered by that connector's simulator from the connection's
 * state (saved back if the call changed it); any other call goes to `real` untouched. A forged
 * token, or one for another connector, is refused (401), never sent on.
 */
export function simulatedFetch(opts: {
  real: FetchLike;
  secret: string;
  store: SimulatedStore;
  simulators: Readonly<Record<string, Simulator>>;
  now?: () => Date;
}): FetchLike {
  return async (url, init) => {
    const headers = headersOf(init);
    const body = typeof init?.body === "string" ? init.body : undefined;
    const text = `${url}\n${Object.values(headers).map(withDecodedBasic).join("\n")}\n${body ?? ""}\n${decodedAssertion(body)}`;
    const target = await simulatedTarget(opts.secret, text);
    if (target === null) {
      // Fail closed: anything that looks like a simulated token but isn't one we can read (cut,
      // encoded another way) never leaves for a real vendor.
      if (text.includes("mzsim")) return answer(401, { error: "unreadable simulated token" });
      return opts.real(url, init);
    }
    if (target === "forged") return answer(401, { error: "invalid simulated token" });
    // The token's tenant and connection are what we signed; the simulator's state is keyed by
    // them, so a call reaches only the simulated connection whose credentials it was given.
    const sim = opts.simulators[target.connector];
    if (!sim) return answer(401, { error: "no simulator for this connector" });
    const loaded = await opts.store.load(target);
    const state = loaded?.state ?? sim.initial();
    const out = await sim.handle(state, {
      url,
      method: (init?.method ?? "GET").toUpperCase(),
      headers,
      body,
      now: (opts.now ?? (() => new Date()))(),
    });
    if (out.state && !(await opts.store.save(target, out.state, loaded?.version ?? null))) {
      // Another call changed the vendor meanwhile: answer as a busy vendor would.
      return answer(409, { error: "simulated vendor changed meanwhile; try again" });
    }
    return answer(out.status, out.body, out.headers);
  };
}
