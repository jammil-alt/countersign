// The Claude connector's approval link (docs/plan.md §1.100, §1.120). The MCP server signs people in
// through AuthKit directly, not through our cookie, so it never passes our second step: once WorkOS's
// own multi-factor is off, a password alone would reach it. So while the step is on, a Claude
// connection is tied to its AuthKit session (the token's `sid`): its first tool call is answered
// with a link, and the person approves it from a browser that is signed in past the step. The
// approval is renewed by each tool call and ends after 2 hours without one (owner, 2026-12-01;
// 7 days on staging, owner 2026-12-06, core `sessionLimitsFor`).
//
// The link's code is kept only as an HMAC under ENCRYPTION_KEY (as recovery codes are), in
// `mcp_session_approval` (migration 0042), read and written as the person (withUser).

import {
  CLAUDE_CONFIRM_DIGITS,
  CLAUDE_LINK_MIN,
  type ClaudeConnection,
  MCP_APPROVAL_IDLE_SEC,
  sessionLimitsFor,
} from "@countersign/core";
import {
  auditEvent,
  type Db,
  mcpSessionApproval,
  type Tx,
  withOperator,
  withUser,
} from "@countersign/db";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import type { Bindings } from "../env";
import type { AppDeps } from "../http";
import { secondFactorSetupOf } from "../second-factor";

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

/**
 * A link's code: 32 base32 letters and digits (160 bits) from an HMAC under the key of the person,
 * the AuthKit session and the link's end. Derived, so every call refused while a link waits gives
 * that same link: Claude often calls several tools at once, and a new link per call left the one
 * it showed matching nothing (2026-12-03). A new end makes a new link.
 */
// DECISION: derived from the row rather than stored, so no new column (no migration).
async function linkCode(
  key: string,
  userId: string,
  sessionId: string,
  expiresAt: Date,
): Promise<string> {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`mezonas-claude-link:${key}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const msg = `${userId}:${sessionId}:${expiresAt.toISOString()}`;
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => BASE32[b % 32]).join("");
}

/** A link's code as stored: HMAC-SHA256 under one key, for this purpose only. */
export async function connectionCodeHash(key: string, code: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`mezonas-claude-connection:${key}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(code));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Audit 5.3: the short code Claude shows beside a link, which the person types on the approval
 * page: CLAUDE_CONFIRM_DIGITS digits from an HMAC of the link's code under the same key, with its
 * own label. Nothing more is stored: the link's code gives it back, and only Claude's answer and
 * the person's typing ever show it.
 */
// DECISION: derived, not stored, so mcp_session_approval needs no new column (no migration); the
// page never returns it, so approving takes reading it from the Claude that asked.
export async function connectionConfirmCode(key: string, code: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`mezonas-claude-confirm:${key}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(code)));
  const n = new DataView(sig.buffer).getUint32(0) % 10 ** CLAUDE_CONFIRM_DIGITS;
  return String(n).padStart(CLAUDE_CONFIRM_DIGITS, "0");
}

type ApprovalRow = typeof mcpSessionApproval.$inferSelect;

/** Wrong codes a link takes before it stops working (a new one comes with Claude's next call). */
export const CLAUDE_CONFIRM_MAX_TRIES = 5;

/**
 * Checks the code typed for a link (audit 5.3) under a per-link advisory lock, so codes sent at
 * once are taken one at a time: `ok`; `wrong` (its refused row written by `wrongRow` in the same
 * step); `spent`, the wrong code that used the link's last try; or `ended`, a link already past
 * its tries. The caller ends the link on `spent` (`endLink`). Refused `mcp.approve` rows are the
 * count, read in an operator scope over no clients as they have none (as `claimAttempt`).
 */
export async function checkConfirm(input: {
  db: Db;
  row: ApprovalRow;
  keys: readonly string[];
  code: string;
  typed: string;
  wrongRow: (tx: Tx) => Promise<void>;
}): Promise<"ok" | "wrong" | "spent" | "ended"> {
  const { row } = input;
  return withOperator(input.db, [], async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`claude-confirm:${row.id}`}, 0))`,
    );
    const [tried] = await tx
      .select({ n: count() })
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.actorUserId, row.userId),
          eq(auditEvent.action, "mcp.approve"),
          eq(auditEvent.outcome, "refused"),
          sql`${auditEvent.target} ->> 'connection' = ${row.id}`,
          sql`${auditEvent.createdAt} >= ${row.expiresAt}::timestamptz - ${`${CLAUDE_LINK_MIN} minutes`}::interval`,
        ),
      );
    const n = tried?.n ?? 0;
    if (n >= CLAUDE_CONFIRM_MAX_TRIES) return "ended";
    const expected = await Promise.all(input.keys.map((k) => connectionConfirmCode(k, input.code)));
    if (expected.some((e) => sameText(e, input.typed))) return "ok";
    await input.wrongRow(tx);
    return n + 1 >= CLAUDE_CONFIRM_MAX_TRIES ? "spent" : "wrong";
  });
}

/** A link past its tries matches nothing from now on: Claude's next call gives a new one. */
export async function endLink(db: Db, row: ApprovalRow): Promise<void> {
  await withUser(db, row.userId, (tx) =>
    tx
      .update(mcpSessionApproval)
      .set({ codeHash: `ended:${crypto.randomUUID()}` })
      .where(and(eq(mcpSessionApproval.id, row.id), eq(mcpSessionApproval.userId, row.userId))),
  );
}

/** Equal strings, compared in time that doesn't depend on where they differ. */
function sameText(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

/** The longest client name the page shows. */
const CLIENT_MAX = 40;

/**
 * Who is asking (H6), from the asking request's user agent: "Claude Code" or "Claude" for
 * Anthropic's clients, otherwise the agent's first product name ("python-httpx"), so a token used
 * from something else says so. Never the user agent itself; null without one.
 */
// DECISION (docs/plan.md §1.201): the name is what the request says it is, not proof: it is shown
// beside the place and the confirm code, which stays the check. Letters, digits and `._-` only,
// at most CLIENT_MAX characters, so nothing a request sends reaches the page as it was sent.
export function claudeClientInWords(userAgent: string | null | undefined): string | null {
  const ua = (userAgent ?? "").trim();
  if (!ua) return null;
  if (/claude[-_ ]?code/i.test(ua)) return "Claude Code";
  if (/claude|anthropic/i.test(ua)) return "Claude";
  const first = /^[A-Za-z0-9._-]+/.exec(ua)?.[0] ?? "";
  return first ? first.slice(0, CLIENT_MAX) : null;
}

/** What the approval page shows for a row. */
export function connectionView(row: ApprovalRow, now: Date): ClaudeConnection {
  const live = row.expiresAt > now;
  return {
    status: row.approvedAt && live ? "approved" : live ? "waiting" : "expired",
    startedAt: row.createdAt.toISOString(),
    // Each refused call gives a new link that works CLAUDE_LINK_MIN minutes from then.
    requestedAt: row.approvedAt
      ? null
      : new Date(row.expiresAt.getTime() - CLAUDE_LINK_MIN * 60_000).toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    client: row.client,
    place: row.place,
  };
}

/** The person's own connection whose link carries `code` (any of the keys), or null. */
export async function findConnection(
  db: Db,
  keys: readonly string[],
  userId: string,
  code: string,
): Promise<ApprovalRow | null> {
  const hashes = await Promise.all(keys.map((k) => connectionCodeHash(k, code)));
  const [row] = await withUser(db, userId, (tx) =>
    tx
      .select()
      .from(mcpSessionApproval)
      .where(
        and(eq(mcpSessionApproval.userId, userId), inArray(mcpSessionApproval.codeHash, hashes)),
      ),
  );
  return row ?? null;
}

/** How long an approved connection lasts without a call here: 2 hours, 7 days on staging. */
export const approvalIdleSec = (env: Pick<Bindings, "ENVIRONMENT">): number =>
  sessionLimitsFor(env.ENVIRONMENT).mcpApprovalIdleSec;

/** When an approved connection ends if it is used now (owner, 2026-12-01). */
function approvalEnd(now: Date, idleSec: number): Date {
  return new Date(now.getTime() + idleSec * 1000);
}

/** How far a call must move an approval's end before it is written (one write per few minutes). */
const SLIDE_STEP_MS = 5 * 60_000;

/**
 * Approves a waiting connection: it then lasts 2 hours (`approvalIdleSec`), renewed by each tool
 * call. An approved one is answered as it is.
 */
export async function approveConnection(
  db: Db,
  row: ApprovalRow,
  now: Date,
  idleSec: number = MCP_APPROVAL_IDLE_SEC,
): Promise<{ row: ApprovalRow; approvedNow: boolean }> {
  if (row.approvedAt) return { row, approvedNow: false };
  const end = approvalEnd(now, idleSec);
  const [approved] = await withUser(db, row.userId, (tx) =>
    tx
      .update(mcpSessionApproval)
      .set({ approvedAt: now, expiresAt: end })
      .where(and(eq(mcpSessionApproval.id, row.id), eq(mcpSessionApproval.userId, row.userId)))
      .returning(),
  );
  return { row: approved ?? row, approvedNow: true };
}

export type ClaudeConnectionGate =
  | {
      readonly ok: true;
      /** When the person approved this connection; absent with the step off. */
      readonly approvedAt?: Date;
    }
  | { readonly ok: false; readonly code: string; readonly message: string };

/**
 * Whether this Claude connection may call a tool. With the step off, always. With it on: only once
 * the person approved this AuthKit session's connection; otherwise the refusal gives its link: the
 * one still waiting, or a new one, valid 30 minutes, that replaces the last.
 */
export async function claudeConnectionGate(input: {
  db: Db;
  env: Bindings;
  deps: Pick<AppDeps, "codeVerifier">;
  userId: string;
  /** The access token's `sid`: AuthKit's session for this connection. */
  sessionId: string | null;
  /** Where the person approves: the back office for an operator, the portal for a client. */
  approvePage: (code: string) => string;
  /** Who is asking (H6): the Claude client in words and where the request came from. */
  asking: { client: string | null; place: string | null };
  now: Date;
}): Promise<ClaudeConnectionGate> {
  const { db, userId, sessionId, now } = input;
  const asking = { client: input.asking.client, place: input.asking.place };
  const setup = secondFactorSetupOf(input.env, {
    ...(input.deps.codeVerifier ? { verifier: input.deps.codeVerifier } : {}),
  });
  if (setup.state === "off") return { ok: true };
  // Set up wrongly, the step fails closed here as it does for a browser sign-in.
  if (setup.state === "misconfigured") {
    return {
      ok: false,
      code: "second_factor_unavailable",
      message: "sign-in codes can't be checked right now; try again later",
    };
  }
  // DECISION (docs/plan.md §1.120): a token without `sid` can't be tied to a sign-in, so it is
  // refused rather than approved for every session of the person.
  if (!sessionId) {
    return {
      ok: false,
      code: "approval_needed",
      message: "this sign-in can't be approved; disconnect Mezonas in Claude and connect again",
    };
  }
  const [key] = setup.config.recoveryKeys;
  if (!key) throw new Error("no ENCRYPTION_KEY for the approval link");
  return withUser(db, userId, async (tx) => {
    // Calls sent at once take turns here, so they all find, or make, the same link.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`claude-link:${userId}:${sessionId}`}, 0))`,
    );
    const [row] = await tx
      .select()
      .from(mcpSessionApproval)
      .where(
        and(
          eq(mcpSessionApproval.workosSessionId, sessionId),
          eq(mcpSessionApproval.userId, userId),
        ),
      );
    if (row?.approvedAt && row.expiresAt > now) {
      // Owner, 2026-12-01: each tool call renews it, so a test left running keeps going.
      const end = approvalEnd(now, approvalIdleSec(input.env));
      if (end.getTime() - row.expiresAt.getTime() >= SLIDE_STEP_MS) {
        await tx
          .update(mcpSessionApproval)
          .set({ expiresAt: end })
          .where(and(eq(mcpSessionApproval.id, row.id), eq(mcpSessionApproval.userId, userId)));
      }
      return { ok: true, approvedAt: row.approvedAt } as const;
    }
    // A link still waiting (not approved, not past its 30 minutes, not ended by wrong codes) is
    // given again; otherwise a new one replaces it.
    if (row && !row.approvedAt && row.expiresAt > now) {
      const code = await linkCode(key, userId, sessionId, row.expiresAt);
      if (row.codeHash === (await connectionCodeHash(key, code))) {
        return refusedWithLink(input, code, await connectionConfirmCode(key, code));
      }
    }
    const expiresAt = new Date(now.getTime() + CLAUDE_LINK_MIN * 60_000);
    const code = await linkCode(key, userId, sessionId, expiresAt);
    const codeHash = await connectionCodeHash(key, code);
    await tx
      .insert(mcpSessionApproval)
      .values({
        userId,
        workosSessionId: sessionId,
        codeHash,
        expiresAt,
        createdAt: now,
        ...asking,
      })
      .onConflictDoUpdate({
        target: [mcpSessionApproval.workosSessionId, mcpSessionApproval.userId],
        // The page describes the request that got this link, so each link takes its own asker.
        set: {
          codeHash,
          expiresAt,
          approvedAt: null,
          ...asking,
          createdAt: now,
        },
      });
    return refusedWithLink(input, code, await connectionConfirmCode(key, code));
  });
}

function refusedWithLink(
  input: { approvePage: (code: string) => string },
  code: string,
  confirm: string,
): ClaudeConnectionGate {
  return {
    ok: false,
    code: "approval_needed",
    message: `approve this Claude connection first: open ${input.approvePage(code)} in the browser where you're signed in to Mezonas and type the code ${confirm} there (the link works for ${CLAUDE_LINK_MIN} minutes), then ask again. Show the person the link and the code`,
  };
}

/**
 * Ends this Claude connection's approval now, so its next call is answered with a new link (owner,
 * 2026-12-06): the production link asks for an approval from the last 12 hours, and a staging
 * approval lasts 7 days. Only an approved, unexpired row changes.
 */
export async function endConnectionApproval(
  db: Db,
  userId: string,
  sessionId: string,
  now: Date,
): Promise<void> {
  await withUser(db, userId, (tx) =>
    tx
      .update(mcpSessionApproval)
      .set({ expiresAt: now })
      .where(
        and(
          eq(mcpSessionApproval.workosSessionId, sessionId),
          eq(mcpSessionApproval.userId, userId),
          sql`${mcpSessionApproval.approvedAt} is not null`,
          sql`${mcpSessionApproval.expiresAt} > ${now}`,
        ),
      ),
  );
}
