// How long a sign-in lasts (docs/plan.md §1.35): shared by packages/auth, which enforces it, and
// apps/web, which signs out by itself and marks the requests a person made.
//
// Staging has its own, longer limits (owner, 2026-12-06; docs/security.md §10.1): it holds test
// clients and agent definitions only, never client data, and the one path from it into
// production (the production link) keeps a 12-hour leash (LINK_FRESH_SEC). Everywhere else,
// production included, keeps the limits below. `sessionLimitsFor` picks by the Worker's
// ENVIRONMENT; only the exact value `staging` gets staging's.

/** No input for this long and the session ends (HIPAA §164.312(a)(2)(iii), SOC 2 CC6.1). */
export const SESSION_IDLE_SEC = 30 * 60;

/** The longest a sign-in lasts, active or not. */
export const SESSION_MAX_AGE_SEC = 12 * 60 * 60;

/**
 * Owner, 2026-12-01: an approved Claude connection (the MCP server, docs/plan.md §1.120) is kept
 * on by use: each tool call renews it, and 2 hours with no call ends it, so a test left running
 * unattended keeps going. A new Claude sign-in is approved once; WorkOS's own session length is
 * the outer limit.
 */
export const MCP_APPROVAL_IDLE_SEC = 2 * 60 * 60;

/** How long a two-call write's confirm token lasts (docs/plan.md §1.34). */
export const CONFIRM_TTL_SEC = 5 * 60;

/**
 * Owner, 2026-12-06: a call over the production link (staging's send-up and pull by id) needs a
 * sign-in, second step or Claude approval from the last 12 hours, however long staging's own
 * session lasts.
 */
export const LINK_FRESH_SEC = 12 * 60 * 60;

export interface SessionLimits {
  readonly idleSec: number;
  readonly maxAgeSec: number;
  readonly mcpApprovalIdleSec: number;
  readonly confirmTtlSec: number;
}

/** Production's limits, and local development's and the tests'. */
export const SESSION_LIMITS: SessionLimits = {
  idleSec: SESSION_IDLE_SEC,
  maxAgeSec: SESSION_MAX_AGE_SEC,
  mcpApprovalIdleSec: MCP_APPROVAL_IDLE_SEC,
  confirmTtlSec: CONFIRM_TTL_SEC,
};

const DAY_SEC = 24 * 60 * 60;

/** Staging's (owner, 2026-12-06): 8 hours idle, 7 days at most, Claude 7 days, confirm 30 minutes. */
export const STAGING_SESSION_LIMITS: SessionLimits = {
  idleSec: 8 * 60 * 60,
  maxAgeSec: 7 * DAY_SEC,
  mcpApprovalIdleSec: 7 * DAY_SEC,
  confirmTtlSec: 30 * 60,
};

/** The limits for a Worker's ENVIRONMENT: staging's only for exactly `staging`. */
export function sessionLimitsFor(environment: string | null | undefined): SessionLimits {
  return environment?.trim().toLowerCase() === "staging" ? STAGING_SESSION_LIMITS : SESSION_LIMITS;
}

/**
 * Sent by the app (value `1`) on a request made while the person was using it: a key press, click
 * or touch in the last minute. Only such requests count as activity, so background polling never
 * keeps an unattended session alive.
 */
export const SESSION_ACTIVITY_HEADER = "x-countersign-activity";

/** Input within this long before a request makes it the person's own. */
export const SESSION_ACTIVITY_WINDOW_SEC = 60;
