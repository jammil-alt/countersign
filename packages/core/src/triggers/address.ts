// The agent's own email address (ARCHITECTURE §10.8), received by the Worker's `email()` like
// forwarding. Two forms, both on `<EMAIL_FORWARDING_DOMAIN>`:
//
//   short (owner, 2026-12-06; what we show now)
//     agent   `<name>.<email code>@`                 `mae.a1b2c3@in.mezonas.com`
//     step    `<name>.<code>.<step number>@`         `mae.a1b2c3.1b@`; 2nd+ workflow `mae.a1b2c3.w2.1b@`
//     Sloan   `sloan.<client handle>@`               `sloan.acme@`
//     other   `<name>.<client handle>@`              an area owner's own address (read, not yet answered)
//   The code (migration 0119: the last 6 hex of the agent's id, 8 or 32 on a clash) and the handle
//   are looked up in the database; the name is cosmetic and never routes.
//   long (still accepted, never built for display)
//     `<agent>.<client label>-<client id in base32>[+<step id>]@`: the client id lets the handler
//     open the right client's transaction with no lookup; the agent is found by its command name.
//
// Parsing walks the string with index scans (no regex over the address).

// DECISION: agent addresses are built on the existing forwarding domain (owner default,
// 2026-11-06), not `<agent>@<client>.agents.mezonas.com`, which needs Email Routing per client
// subdomain and a Cloudflare API token (docs/plan.md §7).

const B32 = "abcdefghijklmnopqrstuvwxyz234567";
/** 16 bytes in base32 without padding. */
const ID_CHARS = 26;

function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = ((value << 8) | b) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function unbase32(text: string): Uint8Array | null {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of text) {
    const i = B32.indexOf(ch);
    if (i < 0) return null;
    value = ((value << 5) | i) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

function isHex(ch: string): boolean {
  return (ch >= "0" && ch <= "9") || (ch >= "a" && ch <= "f");
}

function uuidBytes(id: string): Uint8Array {
  const hex = id.toLowerCase().split("-").join("");
  if (hex.length !== 32 || ![...hex].every(isHex)) throw new Error(`not a client id: ${id}`);
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesUuid(bytes: Uint8Array): string {
  const h = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function isWordChar(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "-";
}

/** The client's name as the address's readable part: lower case, letters, digits and dashes. */
export function agentAddressLabel(clientName: string): string {
  const folded = clientName.slice(0, 200).normalize("NFKD").toLowerCase();
  let out = "";
  for (const ch of folded) {
    if (out.length >= 16) break;
    // An apostrophe joins the word ("Ana's" → "anas"); accents left by NFKD are dropped.
    if (ch === "'" || ch === "’" || (ch >= "̀" && ch <= "ͯ")) continue;
    if ((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9")) out += ch;
    else if (out.length > 0 && !out.endsWith("-")) out += "-";
  }
  while (out.endsWith("-")) out = out.slice(0, -1);
  return out || "client";
}

/** The long form, `remy.millwork-<id>@in.mezonas.com`: built now only to compare with mail that arrives to it. */
export function agentAddress(input: {
  commandName: string;
  clientName: string;
  tenantId: string;
  domain: string;
}): string {
  const name = input.commandName.toLowerCase();
  if (!name || ![...name].every(isWordChar)) throw new Error("not a command name");
  const domain = input.domain.trim().toLowerCase();
  return `${name}.${agentAddressLabel(input.clientName)}-${base32(uuidBytes(input.tenantId))}@${domain}`;
}

export interface ParsedAgentAddress {
  tenantId: string;
  commandName: string;
  label: string;
  /**
   * Collect reports (owner, 2026-11-24): the `+tag` after the agent's name, lower case, when the
   * mail is for one of its steps (`agentStepAddress`); null without one.
   */
  tag: string | null;
}

/** A step's tag: its id, lower case (a NodeId is letters, digits, `-` and `_`). */
export function stepTag(stepId: string): string {
  return stepId.toLowerCase();
}

/**
 * Collect reports (owner, 2026-11-24): the address of one of an agent's steps, the agent's own
 * address with `+<step id>`: `remy.acme-<id>+c1@in.mezonas.com`. Mail to it goes to that step
 * (a collect step waiting on the sender's report), never to the agent's message triggers.
 */
// DECISION: a plus tag on the agent's address rather than an address of its own: it needs no new
// mail route or record, and the address still names the client and the agent, so the same checks
// hold (the whole address must be the one we compute for that client).
export function agentStepAddress(agentAddr: string, stepId: string): string {
  const a = agentAddr.trim().toLowerCase();
  const at = a.lastIndexOf("@");
  const plus = a.indexOf("+");
  const local = plus >= 0 && plus < at ? a.slice(0, plus) : a.slice(0, at);
  return `${local}+${stepTag(stepId)}${a.slice(at)}`;
}

/**
 * The client and command name an address names, or null when it isn't an agent address on
 * `domain`. The caller still compares the whole address with the one it computes for that client
 * (`sameAgentAddress`), so a label or name that isn't that client's is refused.
 */
export function parseAgentAddress(address: string, domain: string): ParsedAgentAddress | null {
  const a = address.trim().toLowerCase();
  if (a.length > 254) return null;
  const at = a.lastIndexOf("@");
  if (at < 0 || a.slice(at + 1) !== domain.trim().toLowerCase()) return null;
  let local = a.slice(0, at);
  const plus = local.indexOf("+");
  let tag: string | null = null;
  if (plus >= 0) {
    const t = local.slice(plus + 1);
    tag = t && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(t) ? t : null;
    local = local.slice(0, plus);
  }
  const dot = local.indexOf(".");
  const dash = local.lastIndexOf("-");
  if (dot <= 0 || dash <= dot + 1) return null;
  const commandName = local.slice(0, dot);
  const label = local.slice(dot + 1, dash);
  const id = local.slice(dash + 1);
  if (id.length !== ID_CHARS) return null;
  if (![...commandName].every(isWordChar) || ![...label].every(isWordChar)) return null;
  const bytes = unbase32(id);
  if (bytes?.length !== 16) return null;
  return { tenantId: bytesUuid(bytes), commandName, label, tag };
}

/** Constant-time comparison of two addresses, ignoring case and a `+tag`. */
export function sameAgentAddress(a: string, b: string): boolean {
  const strip = (v: string) => {
    const x = v.trim().toLowerCase();
    const at = x.lastIndexOf("@");
    const plus = x.indexOf("+");
    return plus >= 0 && plus < at ? x.slice(0, plus) + x.slice(at) : x;
  };
  const x = strip(a);
  const y = strip(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  }
  return diff === 0;
}

// ── The short form (owner, 2026-12-06) ─────────────────────────────────────────────────────────

// DECISION: the long form was spammy to read. The short form names the agent by a code and the
// client by a handle, both looked up (migration 0119), so the address says nothing the database
// doesn't back up; the word in front is for people and never routes (a renamed owner, or any word,
// still reaches the agent). No `+`: a short address has parts split by `.` only, so it can never
// be read as a long one (which has a `-<26 characters>` in its second part) or as a forwarding or
// reply address.

/** A code is the last 6 hex characters of an agent's id, 8 on a clash, or all 32. */
function isEmailCode(part: string): boolean {
  return (part.length === 6 || part.length === 8 || part.length === 32) && [...part].every(isHex);
}

/** A client handle: 1 to 24 of a-z, 0-9 and dashes, none at either end, never a code (migration 0119). */
function isHandle(part: string): boolean {
  return (
    part.length >= 1 &&
    part.length <= 24 &&
    !part.startsWith("-") &&
    !part.endsWith("-") &&
    [...part].every(isWordChar) &&
    !isEmailCode(part)
  );
}

/** Whether this is a client handle as the database accepts it (`tenant_handle_check`, migration 0119). */
export function isClientHandle(part: string): boolean {
  return isHandle(part) && part !== "r" && part !== "sloan";
}

/** The readable word in front: lower case, letters, digits and dashes, 16 at most; `agent` if none is left. */
export function shortAddressName(name: string): string {
  let out = "";
  for (const ch of name.slice(0, 100).normalize("NFKD").toLowerCase()) {
    if (out.length >= 16) break;
    if ((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9")) out += ch;
    else if (ch === "-" && out.length > 0 && !out.endsWith("-")) out += "-";
  }
  while (out.endsWith("-")) out = out.slice(0, -1);
  return out || "agent";
}

/**
 * A step number as an address writes it: the chart's number ("5 A1", "6.2") lower case with no
 * spaces, and a `.` written as `-` because dots separate the parts ("6.2" → "6-2", "5 A1" → "5a1").
 */
export function stepNumberPart(number: string): string {
  return number.replace(/\s+/g, "").toLowerCase().split(".").join("-");
}

/** `mae.a1b2c3@in.mezonas.com`; with a step, `mae.a1b2c3.1b@…`, and `mae.a1b2c3.w2.1b@…` in the 2nd+ workflow. */
export function shortAgentAddress(input: {
  name: string;
  code: string;
  domain: string;
  /** The step's number as the chart shows it, and its workflow's position from 1 (left out: the first). */
  step?: { number: string; workflow?: number | undefined };
}): string {
  const code = input.code.toLowerCase();
  if (!isEmailCode(code)) throw new Error("not an email code");
  const parts = [shortAddressName(input.name), code];
  if (input.step) {
    if (input.step.workflow && input.step.workflow > 1) parts.push(`w${input.step.workflow}`);
    const n = stepNumberPart(input.step.number);
    if (!n) throw new Error("not a step number");
    parts.push(n);
  }
  return `${parts.join(".")}@${input.domain.trim().toLowerCase()}`;
}

/** A short agent address with a step on it: `mae.a1b2c3@d` + `1b` → `mae.a1b2c3.1b@d` (`.w2.` in the 2nd+ workflow). */
export function shortStepAddress(
  agentAddr: string,
  step: { number: string; workflow?: number | undefined },
): string {
  const a = agentAddr.trim().toLowerCase();
  const at = a.lastIndexOf("@");
  const n = stepNumberPart(step.number);
  if (at < 0 || !n) throw new Error("not a step address");
  const w = step.workflow && step.workflow > 1 ? `.w${step.workflow}` : "";
  return `${a.slice(0, at)}${w}.${n}${a.slice(at)}`;
}

/** `sloan.acme@in.mezonas.com`, or any name over a handle: `mae.acme@…`. */
export function handleAddress(input: { name: string; handle: string; domain: string }): string {
  const handle = input.handle.toLowerCase();
  if (!isHandle(handle)) throw new Error("not a client handle");
  return `${shortAddressName(input.name)}.${handle}@${input.domain.trim().toLowerCase()}`;
}

export type ShortAddress =
  | {
      kind: "agent";
      name: string;
      code: string;
      /** The workflow's position from 1; null when the address has no `.wN`. */
      workflow: number | null;
      /** The step part as written (`1b`, `6-2`), compared with `stepNumberPart` of each step's number. */
      step: string | null;
    }
  | { kind: "handle"; name: string; handle: string };

/**
 * What a short address names, or null when it isn't one on `domain` (a long address, a forwarding
 * or reply address and the rest are not). The caller looks the code or handle up.
 */
export function parseShortAddress(address: string, domain: string): ShortAddress | null {
  const a = address.trim().toLowerCase();
  if (a.length > 254) return null;
  const at = a.lastIndexOf("@");
  if (at < 0 || a.slice(at + 1) !== domain.trim().toLowerCase()) return null;
  const parts = a.slice(0, at).split(".");
  const [name, key, third, fourth] = parts;
  if (parts.length < 2 || parts.length > 4 || !name || !key) return null;
  if (name.length > 24 || ![...name].every(isWordChar)) return null;
  if (!isEmailCode(key)) {
    return parts.length === 2 && isHandle(key) ? { kind: "handle", name, handle: key } : null;
  }
  if (parts.length === 2) return { kind: "agent", name, code: key, workflow: null, step: null };
  let workflow: number | null = null;
  let step = third;
  if (parts.length === 4) {
    if (!third || !/^w[1-9][0-9]{0,2}$/.test(third)) return null;
    workflow = Number(third.slice(1));
    step = fourth;
  }
  // A step's number: digits, letters and dashes, starting with a digit (`1b`, `5a1`, `6-2`).
  const first = step?.[0] ?? "";
  if (!step || step.length > 24 || first < "0" || first > "9") return null;
  if (![...step].every(isWordChar) || step.endsWith("-")) return null;
  return { kind: "agent", name, code: key, workflow, step };
}
