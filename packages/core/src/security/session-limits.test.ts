import { describe, expect, it } from "vitest";
import {
  CONFIRM_TTL_SEC,
  LINK_FRESH_SEC,
  MCP_APPROVAL_IDLE_SEC,
  SESSION_IDLE_SEC,
  SESSION_LIMITS,
  SESSION_MAX_AGE_SEC,
  STAGING_SESSION_LIMITS,
  sessionLimitsFor,
} from "./session-limits";

describe("session limits per environment (owner, 2026-12-06)", () => {
  it("keeps production's limits as they were", () => {
    expect(SESSION_LIMITS).toEqual({
      idleSec: 30 * 60,
      maxAgeSec: 12 * 60 * 60,
      mcpApprovalIdleSec: 2 * 60 * 60,
      confirmTtlSec: 5 * 60,
    });
    expect([SESSION_IDLE_SEC, SESSION_MAX_AGE_SEC, MCP_APPROVAL_IDLE_SEC, CONFIRM_TTL_SEC]).toEqual(
      [30 * 60, 12 * 60 * 60, 2 * 60 * 60, 5 * 60],
    );
    expect(LINK_FRESH_SEC).toBe(12 * 60 * 60);
  });

  it("gives staging's only to staging", () => {
    expect(sessionLimitsFor("staging")).toBe(STAGING_SESSION_LIMITS);
    expect(sessionLimitsFor(" Staging ")).toBe(STAGING_SESSION_LIMITS);
    for (const other of ["production", "development", "", "stage", "staging-2", null, undefined]) {
      expect(sessionLimitsFor(other)).toBe(SESSION_LIMITS);
    }
  });

  it("sets staging's to 8 hours idle, 7 days, Claude 7 days and confirm 30 minutes", () => {
    expect(STAGING_SESSION_LIMITS).toEqual({
      idleSec: 8 * 60 * 60,
      maxAgeSec: 7 * 24 * 60 * 60,
      mcpApprovalIdleSec: 7 * 24 * 60 * 60,
      confirmTtlSec: 30 * 60,
    });
  });
});
