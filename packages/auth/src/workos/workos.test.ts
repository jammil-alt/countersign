import { SESSION_LIMITS, STAGING_SESSION_LIMITS } from "@countersign/core";
import { describe, expect, it, vi } from "vitest";
import { type CarriedAccount, MAX_COOKIE_BYTES } from "../account";
import { readCookie } from "../cookies";
import { getSession } from "../session";
import type { ProvisionInput, ProvisionOutcome } from "../types";
import {
  createWorkOSAdapter,
  parseSignInMethod,
  SECOND_FACTOR_PAGE,
  type SecondFactorPolicy,
  signInHint,
} from "./adapter";
import { createWorkOS, type WorkOSAuthentication, type WorkOSClient, WorkOSError } from "./client";
import { workosStateOf } from "./config";
import { mobileStartCookie } from "./mobile";
import {
  DEVICE_COOKIE,
  deviceCookie,
  IDLE_TIMEOUT_SEC,
  isRestartState,
  newSession,
  OUTAGE_GRACE_SEC,
  openDevice,
  openSession,
  RACE_GRACE_SEC,
  REFRESH_INTERVAL_SEC,
  resolveSession,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SEC,
  STATE_COOKIE,
  STATE_MAX_AGE_SEC,
  safeReturnTo,
  sealSession,
  sessionEnds,
} from "./session";

const PASSWORD = "c".repeat(40);
const ORIGIN = "https://app.countersign.test";
const USER_ID = "00000000-0000-4000-8000-000000000001";
const TENANT = "00000000-0000-4000-8000-0000000000aa";
const T0 = 1_800_000_000;
const at = (sec: number) => new Date(sec * 1000);

function auth(overrides: Partial<WorkOSAuthentication> = {}): WorkOSAuthentication {
  return {
    user: {
      id: "wu_1",
      email: "Admin@Millwork.test",
      firstName: "Ada",
      lastName: "M",
      emailVerified: true,
    },
    organizationId: null,
    refreshToken: "rt_1",
    sessionId: "sess_1",
    ...overrides,
  };
}

function fakeWorkOS(overrides: Partial<WorkOSClient> = {}): WorkOSClient {
  return {
    authorizationUrl: ({ redirectUri, state }) =>
      `https://workos.test/authorize?redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}`,
    authenticateWithCode: vi.fn(async () => auth()),
    refresh: vi.fn(async () => auth({ refreshToken: "rt_2", sessionId: "sess_2" })),
    logoutUrl: (sid, returnTo) =>
      `https://workos.test/logout?session_id=${sid}&return_to=${returnTo}`,
    revokeSession: vi.fn(async () => undefined),
    organizationName: vi.fn(async () => null),
    sendInvitation: vi.fn(async () => ({ id: "inv_1", acceptUrl: null })),
    revokeInvitation: vi.fn(async () => "revoked" as const),
    ...overrides,
  };
}

const config = {
  clientId: "client_1",
  apiKey: "sk_test",
  cookiePassword: PASSWORD,
  appOrigin: ORIGIN,
  callbackPath: "/api/auth/callback",
};

function setup(
  workos = fakeWorkOS(),
  provision: (i: ProvisionInput) => Promise<ProvisionOutcome> = async () => ({
    ok: true,
    userId: USER_ID,
  }),
  secondFactor?: SecondFactorPolicy,
) {
  const provisioned: ProvisionInput[] = [];
  const directory = {
    async provision(input: ProvisionInput) {
      provisioned.push(input);
      return provision(input);
    },
    async user(id: string) {
      return id === USER_ID ? { id, email: "admin@millwork.test", name: "Ada M" } : null;
    },
    async memberships() {
      return [{ tenantId: TENANT, tenantName: "Millwork", role: "client_admin" as const }];
    },
  };
  const adapter = createWorkOSAdapter({
    config,
    directory,
    workos,
    ...(secondFactor ? { secondFactor } : {}),
  });
  return { adapter, directory, workos, provisioned };
}

const cookieValue = (setCookies: readonly string[], name: string) =>
  readCookie(setCookies.map((c) => c.split(";")[0]).join("; "), name);

async function sessionCookieFor(now = T0) {
  const payload = newSession(
    {
      userId: USER_ID,
      workosUserId: "wu_1",
      email: "admin@millwork.test",
      workosOrganizationId: null,
      sessionId: "sess_1",
      refreshToken: "rt_1",
      secondFactor: "exempt",
    },
    now,
  );
  return { payload, sealed: await sealSession(payload, PASSWORD) };
}

const withCookie = (cookie: string, url = `${ORIGIN}/api/session`) =>
  new Request(url, { headers: { cookie } });

describe("sign-in from the welcome page (§1.149)", () => {
  it("passes the method and a plain address on, and drops anything else", async () => {
    const seen: Parameters<WorkOSClient["authorizationUrl"]>[0][] = [];
    const { adapter } = setup(
      fakeWorkOS({
        authorizationUrl: (input) => {
          seen.push(input);
          return "https://workos.test/authorize";
        },
      }),
    );
    await adapter.signIn(
      { returnTo: "/start/abc.def", method: "microsoft", loginHint: " Dana@Acme.test " },
      at(T0),
    );
    await adapter.signIn({ returnTo: "/", method: "email", loginHint: "a b@c" }, at(T0));
    await adapter.signIn({ returnTo: "/" }, at(T0));
    expect(seen[0]).toMatchObject({ provider: "MicrosoftOAuth", loginHint: "dana@acme.test" });
    expect(seen[1]).toMatchObject({ provider: "authkit" });
    expect(seen[1]?.loginHint).toBeUndefined();
    expect(seen[2]?.provider).toBeUndefined();
    expect(parseSignInMethod("google")).toBe("google");
    expect(parseSignInMethod("GoogleOAuth")).toBeNull();
    expect(signInHint(`${"x".repeat(320)}@a.test`)).toBeNull();
  });
});

describe("sign-in flow", () => {
  it("signs in through state, callback and provisioning, and the cookie identifies the user", async () => {
    const { adapter, directory, provisioned } = setup();
    const start = await adapter.signIn({ returnTo: "/ops/clients?x=1" }, at(T0));
    if (!start.ok) throw new Error(start.code);
    const state = new URL(start.redirectTo).searchParams.get("state") ?? "";
    expect(start.redirectTo).toContain(encodeURIComponent(`${ORIGIN}/api/auth/callback`));
    const stateCookie = cookieValue(start.setCookies, STATE_COOKIE);
    expect(stateCookie).toBeTruthy();

    const done = await adapter.callback(
      withCookie(
        `${STATE_COOKIE}=${stateCookie}`,
        `${ORIGIN}/api/auth/callback?code=c1&state=${state}`,
      ),
      at(T0 + 5),
    );
    if (!done.ok) throw new Error(done.code);
    expect(done.redirectTo).toBe("/ops/clients?x=1");
    expect(provisioned[0]).toMatchObject({
      workosUserId: "wu_1",
      email: "admin@millwork.test",
      name: "Ada M",
      emailVerified: true,
    });
    const session = cookieValue(done.setCookies, SESSION_COOKIE);
    expect(session).toBeTruthy();
    expect(done.setCookies.some((c) => c.startsWith(`${STATE_COOKIE}=;`))).toBe(true);

    const result = await getSession(withCookie(`${SESSION_COOKIE}=${session}`), {
      adapter,
      directory,
      now: at(T0 + 10),
    });
    expect(result).toMatchObject({ ok: true, setCookies: [] });
    if (result.ok) expect(result.session.activeTenantId).toBe(TENANT);
  });

  it("refuses a callback whose state does not match, or that has no state cookie", async () => {
    const { adapter } = setup();
    const start = await adapter.signIn({}, at(T0));
    if (!start.ok) throw new Error(start.code);
    const stateCookie = cookieValue(start.setCookies, STATE_COOKIE);
    const wrong = await adapter.callback(
      withCookie(
        `${STATE_COOKIE}=${stateCookie}`,
        `${ORIGIN}/api/auth/callback?code=c&state=forged-state-value`,
      ),
      at(T0),
    );
    expect(wrong).toMatchObject({ ok: false, code: "unauthenticated" });
    const none = await adapter.callback(
      new Request(`${ORIGIN}/api/auth/callback?code=c&state=x`),
      at(T0),
    );
    expect(none).toMatchObject({ ok: false, code: "unauthenticated" });
  });

  describe("refused callbacks say why", () => {
    async function started(adapter = setup().adapter, restart = false) {
      const start = await adapter.signIn({ returnTo: "/ops/runs", restart }, at(T0));
      if (!start.ok) throw new Error(start.code);
      return {
        state: new URL(start.redirectTo).searchParams.get("state") ?? "",
        cookie: `${STATE_COOKIE}=${cookieValue(start.setCookies, STATE_COOKIE)}`,
      };
    }
    const callbackUrl = (state: string, code = "c1") =>
      `${ORIGIN}/api/auth/callback?code=${code}&state=${encodeURIComponent(state)}`;

    it("callback_incomplete: no code or no state on the URL, and it never restarts", async () => {
      const { adapter } = setup();
      const { state, cookie } = await started(adapter);
      for (const url of [
        `${ORIGIN}/api/auth/callback?state=${state}`,
        `${ORIGIN}/api/auth/callback?code=c1`,
        `${ORIGIN}/api/auth/callback?error=access_denied&state=${state}`,
      ]) {
        expect(await adapter.callback(withCookie(cookie, url), at(T0 + 5))).toMatchObject({
          ok: false,
          code: "unauthenticated",
          failure: { reason: "callback_incomplete", restart: false },
        });
      }
    });

    it("state_missing: no state cookie, or one that does not open", async () => {
      const { adapter } = setup();
      const { state } = await started(adapter);
      const none = await adapter.callback(new Request(callbackUrl(state)), at(T0 + 5));
      expect(none).toMatchObject({
        ok: false,
        code: "unauthenticated",
        failure: { reason: "state_missing", returnTo: null, restart: true },
      });
      const garbled = await adapter.callback(
        withCookie(`${STATE_COOKIE}=not-a-sealed-state`, callbackUrl(state)),
        at(T0 + 5),
      );
      expect(garbled).toMatchObject({ failure: { reason: "state_missing" } });
    });

    it("state_expired: after 30 minutes, keeping where it meant to land", async () => {
      const workos = fakeWorkOS();
      const { adapter } = setup(workos);
      const { state, cookie } = await started(adapter);
      expect(STATE_MAX_AGE_SEC).toBe(30 * 60);
      const late = await adapter.callback(
        withCookie(cookie, callbackUrl(state)),
        at(T0 + STATE_MAX_AGE_SEC),
      );
      expect(late).toMatchObject({
        ok: false,
        failure: { reason: "state_expired", returnTo: "/ops/runs", restart: true },
      });
      expect(workos.authenticateWithCode).not.toHaveBeenCalled();
      // A slow emailed-code step inside the limit still finishes.
      const slow = await adapter.callback(
        withCookie(cookie, callbackUrl(state)),
        at(T0 + STATE_MAX_AGE_SEC - 1),
      );
      expect(slow).toMatchObject({ ok: true, redirectTo: "/ops/runs" });
    });

    it("state_mismatch: another sign-in's state cookie, and no session is made", async () => {
      const workos = fakeWorkOS();
      const { adapter } = setup(workos);
      const first = await started(adapter);
      const second = await started(adapter);
      // The second tab's start replaced the first's state cookie.
      const r = await adapter.callback(
        withCookie(second.cookie, callbackUrl(first.state)),
        at(T0 + 5),
      );
      expect(r).toMatchObject({
        ok: false,
        failure: { reason: "state_mismatch", returnTo: "/ops/runs", restart: true },
      });
      expect(r.setCookies.some((c) => c.startsWith(`${SESSION_COOKIE}=`))).toBe(false);
      expect(workos.authenticateWithCode).not.toHaveBeenCalled();
    });

    it("code_rejected and workos_unavailable: a used code, or WorkOS down", async () => {
      const used = fakeWorkOS({
        authenticateWithCode: vi.fn(async () => {
          throw new WorkOSError("WorkOS answered 400", 400, "invalid_grant");
        }),
      });
      const a = setup(used).adapter;
      const s1 = await started(a);
      expect(await a.callback(withCookie(s1.cookie, callbackUrl(s1.state)), at(T0))).toMatchObject({
        ok: false,
        failure: { reason: "code_rejected", returnTo: "/ops/runs", restart: true },
      });
      for (const error of [new WorkOSError("down", null), new WorkOSError("5xx", 502)]) {
        const down = setup(
          fakeWorkOS({
            authenticateWithCode: vi.fn(async () => {
              throw error;
            }),
          }),
        ).adapter;
        const s = await started(down);
        expect(
          await down.callback(withCookie(s.cookie, callbackUrl(s.state)), at(T0)),
        ).toMatchObject({ ok: false, failure: { reason: "workos_unavailable", restart: true } });
      }
    });

    it("a restarted sign-in still needs its own state, and does not restart again", async () => {
      const workos = fakeWorkOS();
      const { adapter } = setup(workos);
      const restarted = await started(adapter, true);
      expect(isRestartState(restarted.state)).toBe(true);
      expect(isRestartState((await started(adapter)).state)).toBe(false);
      // A failure of the restarted sign-in is final, even when its state cookie is gone.
      const gone = await adapter.callback(new Request(callbackUrl(restarted.state)), at(T0));
      expect(gone).toMatchObject({ failure: { reason: "state_missing", restart: false } });
      const forged = await adapter.callback(
        withCookie(restarted.cookie, callbackUrl(`2.${"x".repeat(43)}`)),
        at(T0),
      );
      expect(forged).toMatchObject({ failure: { reason: "state_mismatch", restart: false } });
      // With its own state it signs in as any sign-in does.
      const done = await adapter.callback(
        withCookie(restarted.cookie, callbackUrl(restarted.state)),
        at(T0 + 5),
      );
      expect(done).toMatchObject({ ok: true, redirectTo: "/ops/runs" });
    });
  });

  it("refuses an uninvited sign-in and revokes its WorkOS session", async () => {
    const workos = fakeWorkOS();
    const { adapter } = setup(workos, async () => ({ ok: false, reason: "not_invited" }));
    const start = await adapter.signIn({}, at(T0));
    if (!start.ok) throw new Error(start.code);
    const state = new URL(start.redirectTo).searchParams.get("state") ?? "";
    const result = await adapter.callback(
      withCookie(
        `${STATE_COOKIE}=${cookieValue(start.setCookies, STATE_COOKIE)}`,
        `${ORIGIN}/api/auth/callback?code=c&state=${state}`,
      ),
      at(T0),
    );
    expect(result).toMatchObject({ ok: false, status: 403, code: "no_access" });
    expect(workos.revokeSession).toHaveBeenCalledWith("sess_1");
  });

  it("refuses a return_to that leaves the site", async () => {
    const { adapter } = setup();
    expect(await adapter.signIn({ returnTo: "//evil.test" }, at(T0))).toMatchObject({ ok: false });
    expect(safeReturnTo("https://evil.test/x", ORIGIN)).toBeNull();
    expect(safeReturnTo("/\\evil.test", ORIGIN)).toBeNull();
    expect(safeReturnTo(undefined, ORIGIN)).toBe("/");
  });
});

describe("the welcome page's fallback invitation (§1.149, unchecked)", () => {
  it("makes a WorkOS invitation and hands back its accept link, or WorkOS's code", async () => {
    const workos = fakeWorkOS({
      sendInvitation: vi.fn(async () => ({ id: "inv_9", acceptUrl: "https://workos.test/a/9" })),
    });
    const { adapter } = setup(workos);
    expect(await adapter.invitationLink(" Dana@Acme.Test ")).toEqual({
      status: "made",
      invitationId: "inv_9",
      acceptUrl: "https://workos.test/a/9",
    });
    expect(workos.sendInvitation).toHaveBeenCalledWith("dana@acme.test");
    const failing = setup(
      fakeWorkOS({
        sendInvitation: vi.fn(async () => {
          throw new WorkOSError("no", 422, "user_already_exists");
        }),
      }),
    );
    expect(await failing.adapter.invitationLink("x@y.test")).toEqual({
      status: "failed",
      reason: "user_already_exists",
    });
  });
});

describe("invitations", () => {
  it("asks WorkOS to email the invitation, lowercased", async () => {
    const workos = fakeWorkOS();
    const { adapter } = setup(workos);
    expect(await adapter.invite(" New@Millwork.Test ")).toEqual({
      status: "sent",
      invitationId: "inv_1",
    });
    expect(workos.sendInvitation).toHaveBeenCalledWith("new@millwork.test");
  });

  it("makes no WorkOS invitation when Mezonas sends its own invite (§1.149)", async () => {
    const workos = fakeWorkOS();
    const { adapter } = setup(workos);
    expect(await adapter.invite("new@millwork.test", { providerEmail: false })).toEqual({
      status: "not_sent",
      reason: "ours",
    });
    expect(workos.sendInvitation).not.toHaveBeenCalled();
  });

  it("reports a refused or unreachable WorkOS as failed, with the code only", async () => {
    const refused = setup(
      fakeWorkOS({
        sendInvitation: async () => {
          throw new WorkOSError("WorkOS answered 422", 422, "email_already_invited");
        },
      }),
    );
    expect(await refused.adapter.invite("a@b.test")).toEqual({
      status: "failed",
      reason: "email_already_invited",
    });
    const down = setup(
      fakeWorkOS({
        sendInvitation: async () => {
          throw new WorkOSError("WorkOS could not be reached", null);
        },
      }),
    );
    expect(await down.adapter.invite("a@b.test")).toEqual({
      status: "failed",
      reason: "unreachable",
    });
  });
});

describe("session cookie", () => {
  it("rejects a tampered cookie and clears it", async () => {
    const { adapter, directory } = setup();
    const { sealed } = await sessionCookieFor();
    const tampered = `${sealed.slice(0, -3)}${sealed.endsWith("A") ? "B" : "A"}xx`;
    const result = await getSession(withCookie(`${SESSION_COOKIE}=${tampered}`), {
      adapter,
      directory,
      now: at(T0 + 1),
    });
    expect(result).toMatchObject({ ok: false, status: 401, code: "session_invalid" });
    if (!result.ok) expect(result.setCookies[0]).toMatch(/^__Host-cs_session=;/);
  });

  it("does not refresh inside the window and rotates the cookie after it", async () => {
    const workos = fakeWorkOS();
    const { adapter, directory } = setup(workos);
    const { sealed } = await sessionCookieFor();

    const early = await getSession(withCookie(`${SESSION_COOKIE}=${sealed}`), {
      adapter,
      directory,
      now: at(T0 + REFRESH_INTERVAL_SEC - 1),
    });
    expect(early).toMatchObject({ ok: true, setCookies: [] });
    expect(workos.refresh).not.toHaveBeenCalled();

    const due = await getSession(withCookie(`${SESSION_COOKIE}=${sealed}`), {
      adapter,
      directory,
      now: at(T0 + REFRESH_INTERVAL_SEC),
    });
    expect(workos.refresh).toHaveBeenCalledWith("rt_1", null);
    if (!due.ok) throw new Error(due.code);
    const rotated = cookieValue(due.setCookies, SESSION_COOKIE);
    expect(rotated).toBeTruthy();
    expect(rotated).not.toBe(sealed);
  });
});

describe("idle sign-out through the adapter", () => {
  it("refuses an idle session, clears the cookie and ends WorkOS's session too", async () => {
    const workos = fakeWorkOS();
    const { adapter, directory } = setup(workos);
    const { sealed } = await sessionCookieFor();
    const result = await getSession(withCookie(`${SESSION_COOKIE}=${sealed}`), {
      adapter,
      directory,
      now: at(T0 + IDLE_TIMEOUT_SEC),
    });
    expect(result).toMatchObject({ ok: false, status: 401, code: "session_invalid" });
    expect(workos.revokeSession).toHaveBeenCalledWith("sess_1");
  });

  it("reads the activity header: a marked request re-seals the cookie with the new activity", async () => {
    const { adapter, directory } = setup();
    const { sealed } = await sessionCookieFor();
    const request = new Request(`${ORIGIN}/api/session`, {
      headers: { cookie: `${SESSION_COOKIE}=${sealed}`, "x-countersign-activity": "1" },
    });
    const result = await getSession(request, { adapter, directory, now: at(T0 + 120) });
    if (!result.ok) throw new Error(result.code);
    expect(cookieValue(result.setCookies, SESSION_COOKIE)).toBeTruthy();
  });
});

describe("resolveSession", () => {
  const due = T0 + REFRESH_INTERVAL_SEC;

  it("expires at exp whatever WorkOS says", async () => {
    const { payload } = await sessionCookieFor();
    const r = await resolveSession(payload, T0 + SESSION_MAX_AGE_SEC, fakeWorkOS());
    expect(r).toEqual({ status: "invalid", reason: "session expired" });
  });

  it("admits a racing tab within the race grace, then refuses", async () => {
    const { payload } = await sessionCookieFor();
    const refused = fakeWorkOS({
      refresh: async () => {
        throw new WorkOSError("invalid_grant", 400, "invalid_grant");
      },
    });
    expect(await resolveSession(payload, due + RACE_GRACE_SEC - 1, refused)).toMatchObject({
      status: "valid",
      rotated: false,
    });
    expect(await resolveSession(payload, due + RACE_GRACE_SEC, refused)).toMatchObject({
      status: "invalid",
      reason: "WorkOS ended the session",
    });
  });

  it("rides out a WorkOS outage for the outage grace only", async () => {
    const { payload } = await sessionCookieFor();
    const down = fakeWorkOS({
      refresh: async () => {
        throw new WorkOSError("unreachable", null);
      },
    });
    expect(await resolveSession(payload, due + OUTAGE_GRACE_SEC - 1, down)).toMatchObject({
      status: "valid",
    });
    expect(await resolveSession(payload, due + OUTAGE_GRACE_SEC, down)).toMatchObject({
      status: "invalid",
    });
  });

  it("ends after 30 minutes without the person's own requests", async () => {
    const { payload } = await sessionCookieFor();
    expect(await resolveSession(payload, T0 + IDLE_TIMEOUT_SEC - 1, fakeWorkOS())).toMatchObject({
      status: "valid",
    });
    expect(await resolveSession(payload, T0 + IDLE_TIMEOUT_SEC, fakeWorkOS())).toEqual({
      status: "invalid",
      reason: "signed out after 30 minutes without activity",
    });
  });

  it("lasts longer with staging's limits: 8 hours idle and 7 days (owner, 2026-12-06)", async () => {
    const payload = newSession(
      {
        userId: USER_ID,
        workosUserId: "wu_1",
        email: "admin@millwork.test",
        workosOrganizationId: null,
        sessionId: "sess_1",
        refreshToken: "rt_1",
        secondFactor: "exempt",
      },
      T0,
      STAGING_SESSION_LIMITS,
    );
    expect(payload.exp).toBe(T0 + 7 * 24 * 3600);
    const hourIdle = T0 + 3600;
    expect(
      await resolveSession(payload, hourIdle, fakeWorkOS(), false, STAGING_SESSION_LIMITS),
    ).toMatchObject({ status: "valid" });
    expect(
      await resolveSession(payload, T0 + 8 * 3600, fakeWorkOS(), false, STAGING_SESSION_LIMITS),
    ).toEqual({ status: "invalid", reason: "signed out after 480 minutes without activity" });
    // The same cookie under production's limits ends at 30 minutes idle and 12 hours.
    expect(await resolveSession(payload, hourIdle, fakeWorkOS())).toMatchObject({
      status: "invalid",
    });
    expect(sessionEnds(payload)).toBe(T0 + 12 * 3600);
    expect(sessionEnds(payload, STAGING_SESSION_LIMITS)).toBe(T0 + 7 * 24 * 3600);
  });

  it("takes staging's limits only where ENVIRONMENT is staging", () => {
    const env = {
      WORKOS_CLIENT_ID: "client_1",
      WORKOS_API_KEY: "sk_1",
      WORKOS_COOKIE_PASSWORD: PASSWORD,
      APP_ORIGIN: ORIGIN,
    };
    const limitsOf = (ENVIRONMENT?: string) => {
      const state = workosStateOf({ ...env, ...(ENVIRONMENT ? { ENVIRONMENT } : {}) });
      if (state.state !== "on") throw new Error(state.state);
      return state.config.limits;
    };
    expect(limitsOf("staging")).toBe(STAGING_SESSION_LIMITS);
    expect(limitsOf("production")).toBe(SESSION_LIMITS);
    expect(limitsOf()).toBe(SESSION_LIMITS);
  });

  it("moves the last activity only on the person's own requests, at most once a minute", async () => {
    const { payload } = await sessionCookieFor();
    const polled = await resolveSession(payload, T0 + 120, fakeWorkOS(), false);
    expect(polled).toMatchObject({ status: "valid", rotated: false, session: { lat: T0 } });
    const clicked = await resolveSession(payload, T0 + 120, fakeWorkOS(), true);
    expect(clicked).toMatchObject({ status: "valid", rotated: true, session: { lat: T0 + 120 } });
    const soon = await resolveSession(payload, T0 + 30, fakeWorkOS(), true);
    expect(soon).toMatchObject({ rotated: false, session: { lat: T0 } });
    // Active every 20 minutes, the session outlives the idle limit, up to 12 hours.
    let s = payload;
    for (let t = T0 + 20 * 60; t < T0 + SESSION_MAX_AGE_SEC; t += 20 * 60) {
      const r = await resolveSession(s, t, fakeWorkOS(), true);
      if (r.status !== "valid") throw new Error(`ended at ${t - T0}s: ${r.reason}`);
      s = r.session;
    }
    expect(await resolveSession(s, T0 + SESSION_MAX_AGE_SEC, fakeWorkOS(), true)).toMatchObject({
      status: "invalid",
      reason: "session expired",
    });
  });

  it("holds a cookie from before the limits to them: 12 hours from sign-in, idle from its refresh", async () => {
    const { payload } = await sessionCookieFor();
    const { lat: _lat, ...old } = { ...payload, exp: T0 + 30 * 24 * 60 * 60 };
    expect(await resolveSession(old, T0 + SESSION_MAX_AGE_SEC, fakeWorkOS(), true)).toMatchObject({
      status: "invalid",
      reason: "session expired",
    });
    // No `lat`: the last refresh (rat - 5 minutes, here sign-in) counts as the last activity.
    expect(await resolveSession(old, T0 + IDLE_TIMEOUT_SEC, fakeWorkOS())).toMatchObject({
      status: "invalid",
      reason: "signed out after 30 minutes without activity",
    });
  });

  it("refuses a refresh that comes back as another user", async () => {
    const { payload } = await sessionCookieFor();
    const other = fakeWorkOS({
      refresh: async () => auth({ user: { ...auth().user, id: "wu_other" } }),
    });
    expect(await resolveSession(payload, due, other)).toMatchObject({ status: "invalid" });
  });
});

describe("WorkOS client over fetch", () => {
  it("posts the refresh grant and reads the session id from the access token", async () => {
    const claims = btoa(JSON.stringify({ sid: "sess_9" })).replace(/=+$/, "");
    const fetchStub = vi.fn(async () =>
      Response.json({
        user: { id: "wu_1", email: "a@b.test", email_verified: true },
        refresh_token: "rt_9",
        access_token: `h.${claims}.s`,
      }),
    );
    const client = createWorkOS({ clientId: "client_1", apiKey: "sk", fetch: fetchStub });
    const result = await client.refresh("rt_1", "org_1");
    expect(result).toMatchObject({ refreshToken: "rt_9", sessionId: "sess_9" });
    const [url, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.workos.com/user_management/authenticate");
    expect(JSON.parse(String(init.body))).toMatchObject({
      grant_type: "refresh_token",
      refresh_token: "rt_1",
      organization_id: "org_1",
    });
  });

  it("starts sign-in at AuthKit, or Google's or Microsoft's own, with a login hint (§1.149)", () => {
    const client = createWorkOS({ clientId: "client_1", apiKey: "sk", fetch: vi.fn() });
    const plain = new URL(
      client.authorizationUrl({ redirectUri: "https://x.test/cb", state: "s" }),
    );
    expect(plain.searchParams.get("provider")).toBe("authkit");
    expect(plain.searchParams.has("login_hint")).toBe(false);
    const google = new URL(
      client.authorizationUrl({
        redirectUri: "https://x.test/cb",
        state: "s",
        provider: "GoogleOAuth",
        loginHint: "dana@acme.test",
      }),
    );
    expect(google.searchParams.get("provider")).toBe("GoogleOAuth");
    expect(google.searchParams.get("login_hint")).toBe("dana@acme.test");
  });

  it("turns an error answer into a WorkOSError carrying only the code", async () => {
    const client = createWorkOS({
      clientId: "c",
      apiKey: "k",
      fetch: async () =>
        Response.json({ code: "invalid_grant", message: "a@b.test" }, { status: 400 }),
    });
    await expect(client.authenticateWithCode("x")).rejects.toMatchObject({
      status: 400,
      code: "invalid_grant",
      message: "WorkOS answered 400",
    });
  });
});

describe("workosStateOf", () => {
  it("is off without a client id and misconfigured with a short password", () => {
    expect(workosStateOf({})).toEqual({ state: "off" });
    const bad = workosStateOf({ WORKOS_CLIENT_ID: "c", WORKOS_COOKIE_PASSWORD: "short" });
    expect(bad.state).toBe("misconfigured");
    expect(
      workosStateOf({
        WORKOS_CLIENT_ID: "c",
        WORKOS_API_KEY: "k",
        WORKOS_COOKIE_PASSWORD: PASSWORD,
        APP_ORIGIN: `${ORIGIN}/ignored/path`,
      }),
    ).toMatchObject({ state: "on", config: { appOrigin: ORIGIN } });
  });
});

describe("the second step (docs/plan.md §1.100)", () => {
  const FACTOR = "00000000-0000-4000-8000-0000000000f1";

  async function signInWith(
    policy: SecondFactorPolicy,
    a: Partial<WorkOSAuthentication> = {},
    extraCookie = "",
  ) {
    const workos = fakeWorkOS({ authenticateWithCode: vi.fn(async () => auth(a)) });
    const { adapter } = setup(workos, undefined, policy);
    const start = await adapter.signIn({ returnTo: "/inbox" }, at(T0));
    if (!start.ok) throw new Error(start.code);
    const state = new URL(start.redirectTo).searchParams.get("state") ?? "";
    const stateCookie = cookieValue(start.setCookies, STATE_COOKIE);
    const done = await adapter.callback(
      withCookie(
        [`${STATE_COOKIE}=${stateCookie}`, extraCookie].filter(Boolean).join("; "),
        `${ORIGIN}/api/auth/callback?code=c1&state=${state}`,
      ),
      at(T0 + 5),
    );
    if (!done.ok) throw new Error(done.code);
    const sealed = cookieValue(done.setCookies, SESSION_COOKIE) ?? "";
    return { adapter, done, sealed, workos };
  }

  it("is exempt while the step is off", async () => {
    const { done, sealed, adapter } = await signInWith({ on: false });
    expect(done.redirectTo).toBe("/inbox");
    expect(done.signedIn).toMatchObject({ secondFactor: "exempt", remembered: false });
    const who = await adapter.identify(withCookie(`${SESSION_COOKIE}=${sealed}`), at(T0 + 10));
    expect(who).toMatchObject({ ok: true });
    expect((who as { secondFactor?: string }).secondFactor).toBeUndefined();
  });

  it("starts pending after a password, lands on the step's page, and only its routes are admitted", async () => {
    const { done, sealed, adapter } = await signInWith(
      { on: true },
      { authenticationMethod: "Password" },
    );
    expect(done.signedIn).toMatchObject({ secondFactor: "pending", remembered: false });
    expect(done.redirectTo).toBe(`${SECOND_FACTOR_PAGE}?return_to=%2Finbox`);
    const request = withCookie(`${SESSION_COOKIE}=${sealed}`);
    const directory = setup().directory;
    const refused = await getSession(request, { adapter, directory, now: at(T0 + 10) });
    expect(refused).toMatchObject({ ok: false, status: 401, code: "second_factor_required" });
    const allowed = await getSession(request, {
      adapter,
      directory,
      now: at(T0 + 10),
      allowPendingSecondFactor: true,
    });
    expect(allowed).toMatchObject({ ok: true, session: { secondFactor: "pending" } });
  });

  it("passes the step once: the session becomes done and every route is admitted", async () => {
    const { sealed, adapter } = await signInWith(
      { on: true },
      { authenticationMethod: "Password" },
    );
    const request = withCookie(`${SESSION_COOKIE}=${sealed}`);
    expect(await adapter.passSecondFactor(request, "someone-else", at(T0 + 20))).toMatchObject({
      ok: false,
    });
    const passed = await adapter.passSecondFactor(request, USER_ID, at(T0 + 20));
    if (!passed.ok) throw new Error(passed.code);
    const next = cookieValue(passed.setCookies, SESSION_COOKIE) ?? "";
    expect((await openSession(next, PASSWORD))?.mf).toBe("done");
    const after = await getSession(withCookie(`${SESSION_COOKIE}=${next}`), {
      adapter,
      directory: setup().directory,
      now: at(T0 + 30),
    });
    expect(after).toMatchObject({ ok: true, session: { secondFactor: "done" } });
    // A done session can't be passed again.
    expect(
      await adapter.passSecondFactor(withCookie(`${SESSION_COOKIE}=${next}`), USER_ID, at(T0 + 40)),
    ).toMatchObject({ ok: false });
  });

  it("starts over when the step is left for 10 minutes", async () => {
    const { sealed, adapter, workos } = await signInWith(
      { on: true },
      { authenticationMethod: "Password" },
    );
    const late = await adapter.identify(
      withCookie(`${SESSION_COOKIE}=${sealed}`),
      at(T0 + 5 + 600),
    );
    expect(late).toMatchObject({ ok: false, code: "session_invalid" });
    expect(workos.revokeSession).toHaveBeenCalledWith("sess_1");
    expect(
      await adapter.passSecondFactor(
        withCookie(`${SESSION_COOKIE}=${sealed}`),
        USER_ID,
        at(T0 + 605),
      ),
    ).toMatchObject({ ok: false });
  });

  it("exempts a company SSO sign-in, not a Google one", async () => {
    const sso = await signInWith({ on: true }, { authenticationMethod: "SSO" });
    expect(sso.done.signedIn?.secondFactor).toBe("exempt");
    const google = await signInWith({ on: true }, { authenticationMethod: "GoogleOAuth" });
    expect(google.done.signedIn?.secondFactor).toBe("pending");
  });

  it("skips the code on a remembered browser", async () => {
    const remembered = vi.fn(async () => true);
    const { done } = await signInWith(
      { on: true, remembered },
      { authenticationMethod: "Password" },
    );
    expect(done.signedIn).toMatchObject({ secondFactor: "done", remembered: true });
    expect(done.redirectTo).toBe("/inbox");
    expect(remembered).toHaveBeenCalledWith(expect.objectContaining({ userId: USER_ID }));
    // A check that fails is not a remembered browser.
    const broken = await signInWith(
      { on: true, remembered: async () => Promise.reject(new Error("db down")) },
      { authenticationMethod: "Password" },
    );
    expect(broken.done.signedIn?.secondFactor).toBe("pending");
    // Overnight S1.5: and the sign-in says why, for its audit row.
    expect(broken.done.signedIn?.rememberedMiss).toBe("check_failed");
  });

  it("names why a remembered browser didn't skip the code (overnight S1.5)", async () => {
    const missed = await signInWith(
      { on: true, remembered: async () => ({ remembered: false, reason: "method_gone" }) },
      { authenticationMethod: "Password" },
    );
    expect(missed.done.signedIn).toMatchObject({
      secondFactor: "pending",
      remembered: false,
      rememberedMiss: "method_gone",
    });
    // The step is on but nothing can check: said too.
    const unchecked = await signInWith({ on: true }, { authenticationMethod: "Password" });
    expect(unchecked.done.signedIn?.rememberedMiss).toBe("not_checked");
    // Passed, or not asked at all: nothing to explain.
    const passed = await signInWith(
      { on: true, remembered: async () => true },
      { authenticationMethod: "Password" },
    );
    expect(passed.done.signedIn?.rememberedMiss).toBeUndefined();
    const sso = await signInWith({ on: true }, { authenticationMethod: "SSO" });
    expect(sso.done.signedIn?.rememberedMiss).toBeUndefined();
  });

  it("never skips the code for a sign-in for the phone app (docs/plan.md §1.116)", async () => {
    const remembered = vi.fn(async () => true);
    const start = await mobileStartCookie("c".repeat(43), PASSWORD, at(T0));
    const { done } = await signInWith(
      { on: true, remembered },
      { authenticationMethod: "Password" },
      start.split(";")[0] ?? "",
    );
    expect(done.signedIn).toMatchObject({
      secondFactor: "pending",
      remembered: false,
      rememberedMiss: "phone_sign_in",
      phone: true,
    });
    expect(remembered).not.toHaveBeenCalled();
  });

  it("signs in again a cookie from before the step, once the step is on", async () => {
    const { sealed: old } = await sessionCookieFor();
    // `mf` was exempt; strip it to look like a cookie from before.
    const payload = await openSession(old, PASSWORD);
    if (!payload) throw new Error("no payload");
    const { mf: _mf, ...before } = payload;
    const sealed = await sealSession(before, PASSWORD);
    const { adapter } = setup(fakeWorkOS(), undefined, { on: true });
    const who = await adapter.identify(withCookie(`${SESSION_COOKIE}=${sealed}`), at(T0 + 10));
    expect(who).toMatchObject({ ok: false, code: "session_invalid" });
    const { adapter: off } = setup();
    expect(
      await off.identify(withCookie(`${SESSION_COOKIE}=${sealed}`), at(T0 + 10)),
    ).toMatchObject({
      ok: true,
    });
  });

  it("seals the remembered browser for 30 days, for one person and method", async () => {
    const cookie = await deviceCookie({ userId: USER_ID, factorId: FACTOR }, PASSWORD, T0);
    expect(cookie).toContain(`${DEVICE_COOKIE}=`);
    expect(cookie).toContain(`Max-Age=${30 * 24 * 3600}`);
    const value = readCookie(cookie.split(";")[0], DEVICE_COOKIE) ?? "";
    expect(await openDevice(value, PASSWORD, T0 + 10)).toMatchObject({ uid: USER_ID, fid: FACTOR });
    expect(await openDevice(value, PASSWORD, T0 + 30 * 24 * 3600)).toBeNull();
    expect(await openDevice(value, "d".repeat(40), T0 + 10)).toBeNull();
  });
});

describe("the account carried in the session cookie (docs/plan.md §1.93)", () => {
  const account = (at: number, clients = 1) => ({
    at,
    user: { id: USER_ID, email: "admin@millwork.test", name: "Ada M" },
    memberships: Array.from({ length: clients }, (_, i) => ({
      tenantId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      tenantName: `A client with a long enough name to fill a cookie ${i}`,
      role: "operator" as const,
    })),
  });
  const identify = async (
    adapter: ReturnType<typeof setup>["adapter"],
    sealed: string,
    now: number,
  ) => adapter.identify(withCookie(`${SESSION_COOKIE}=${sealed}`), at(now));
  /** The cookie `carry` sends, sealed again with `next`. */
  async function carried(sealed: string, next: CarriedAccount | null, now = T0 + 1) {
    const { adapter } = setup();
    const id = await identify(adapter, sealed, now);
    if (!id.ok || !id.carry) throw new Error("no carry");
    const cookies = await id.carry(next, at(now));
    return { cookies, value: cookieValue(cookies, SESSION_COOKIE) };
  }

  it("a new sign-in carries none; carry seals the account in, and identify hands it back", async () => {
    const { adapter } = setup();
    const { sealed } = await sessionCookieFor();
    const first = await identify(adapter, sealed, T0 + 1);
    expect(first).toMatchObject({ ok: true, account: null });
    const { cookies, value } = await carried(sealed, account(T0 + 1));
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toMatch(/^__Host-cs_session=.*; HttpOnly; Secure; SameSite=Lax$/);
    const next = await identify(adapter, value ?? "", T0 + 2);
    expect(next).toMatchObject({ ok: true, userId: USER_ID, account: account(T0 + 1) });
  });

  it("is kept when the session refreshes, and goes with the cookie on the idle lock", async () => {
    const workos = fakeWorkOS();
    const { adapter } = setup(workos);
    const { sealed } = await sessionCookieFor();
    const { value } = await carried(sealed, account(T0 + 1));
    const due = await identify(adapter, value ?? "", T0 + REFRESH_INTERVAL_SEC);
    if (!due.ok) throw new Error(due.code);
    expect(workos.refresh).toHaveBeenCalled();
    const rotated = cookieValue(due.setCookies, SESSION_COOKIE) ?? "";
    expect(await identify(adapter, rotated, T0 + REFRESH_INTERVAL_SEC + 1)).toMatchObject({
      ok: true,
      account: account(T0 + 1),
    });
    const idle = await identify(adapter, value ?? "", T0 + IDLE_TIMEOUT_SEC);
    expect(idle).toMatchObject({ ok: false, code: "session_invalid" });
    if (!idle.ok) expect(idle.setCookies[0]).toMatch(/^__Host-cs_session=;/);
  });

  it("goes with the cookie on sign-out", async () => {
    const { adapter } = setup();
    const { sealed } = await sessionCookieFor();
    const { value } = await carried(sealed, account(T0 + 1));
    const out = await adapter.signOut(withCookie(`${SESSION_COOKIE}=${value}`));
    expect(out.setCookies).toEqual([
      expect.stringMatching(/^__Host-cs_session=; Path=\/; Max-Age=0/),
    ]);
  });

  it("ends the WorkOS session on sign-out, and signs out of ours if that fails (S1.6)", async () => {
    const { adapter, workos } = setup();
    const { sealed } = await sessionCookieFor();
    const { value } = await carried(sealed, account(T0 + 1));
    const out = await adapter.signOut(withCookie(`${SESSION_COOKIE}=${value}`));
    expect(workos.revokeSession).toHaveBeenCalledWith("sess_1");
    expect(out.redirectTo).toMatch(/^https:\/\/workos\.test\/logout\?session_id=sess_1/);

    const failing = setup(
      fakeWorkOS({ revokeSession: vi.fn(async () => Promise.reject(new Error("workos down"))) }),
    );
    const after = await failing.adapter.signOut(withCookie(`${SESSION_COOKIE}=${value}`));
    expect(after.setCookies).toEqual([expect.stringMatching(/^__Host-cs_session=;/)]);
    expect(after.redirectTo).toMatch(/session_id=sess_1/);
    // No cookie: nothing to end.
    const none = setup();
    await none.adapter.signOut(new Request(`${ORIGIN}/api/auth/sign-out`, { method: "POST" }));
    expect(none.workos.revokeSession).not.toHaveBeenCalled();
  });

  it("drops a stale account when asked, and a tampered cookie is refused", async () => {
    const { sealed } = await sessionCookieFor();
    const { value } = await carried(sealed, account(T0 + 1));
    const dropped = await carried(value ?? "", null, T0 + 2);
    const { adapter } = setup();
    expect(await identify(adapter, dropped.value ?? "", T0 + 3)).toMatchObject({
      ok: true,
      account: null,
    });
    const v = value ?? "";
    const tampered = `${v.slice(0, -3)}${v.endsWith("A") ? "B" : "A"}xx`;
    expect(await identify(adapter, tampered, T0 + 3)).toMatchObject({
      ok: false,
      code: "session_invalid",
    });
  });

  it("never hands back an account sealed for another user", async () => {
    const { sealed } = await sessionCookieFor();
    const other = {
      ...account(T0 + 1),
      user: { id: "someone-else", email: "x@y.test", name: null },
    };
    const { value } = await carried(sealed, other);
    const { adapter } = setup();
    expect(await identify(adapter, value ?? "", T0 + 2)).toMatchObject({ ok: true, account: null });
  });

  it("never writes a spent refresh token back: parallel requests across a refresh", async () => {
    // WorkOS rotates refresh tokens: a token used once is refused after that.
    const spent = new Set<string>();
    let issued = 1;
    const workos = fakeWorkOS({
      refresh: vi.fn(async (rt: string) => {
        if (spent.has(rt))
          throw new WorkOSError("refresh token already used", 400, "invalid_grant");
        spent.add(rt);
        issued += 1;
        return auth({ refreshToken: `rt_${issued}`, sessionId: "sess_1" });
      }),
    });
    const { adapter } = setup(workos);
    const { sealed } = await sessionCookieFor();
    // The cookie carries an account that went stale before the refresh is due.
    const { value } = await carried(sealed, account(T0 - 10));
    const cookie = value ?? "";
    const tokenIn = async (cookies: readonly string[]) => {
      const v = cookieValue(cookies, SESSION_COOKIE);
      return v ? (await openSession(v, PASSWORD))?.rt : undefined;
    };
    /** One request: identify, read the (stale) account, and carry it. */
    const request = async (now: number) => {
      const id = await identify(adapter, cookie, now);
      if (!id.ok || !id.carry) throw new Error("refused");
      return id.carry(account(now), at(now));
    };

    // Well before the refresh is due, the account is sealed in with the token, which is unspent.
    expect(await tokenIn(await request(T0 + 100))).toBe("rt_1");
    // Within RACE_GRACE_SEC of the refresh: not sealed, nothing written.
    expect(await request(T0 + REFRESH_INTERVAL_SEC - 30)).toEqual([]);
    // Across the refresh: three tabs at once. One refreshes; the others are refused by WorkOS
    // and admitted on the race grace. Only the refreshed token is ever written.
    const due = T0 + REFRESH_INTERVAL_SEC + 1;
    const written = await Promise.all([request(due), request(due), request(due)]);
    expect(workos.refresh).toHaveBeenCalledTimes(3);
    const tokens = await Promise.all(written.map(tokenIn));
    expect(tokens.filter((t) => t !== undefined)).toEqual(["rt_2"]);
    // The outage grace too: WorkOS unreachable, the old token is admitted but never written.
    const down = fakeWorkOS({
      refresh: vi.fn(async () => {
        throw new WorkOSError("unreachable", null);
      }),
    });
    const outage = await setup(down).adapter.identify(
      withCookie(`${SESSION_COOKIE}=${cookie}`),
      at(due + 60),
    );
    if (!outage.ok || !outage.carry) throw new Error("refused");
    expect(await outage.carry(account(due + 60), at(due + 60))).toEqual([]);
  });

  it("admitted on a grace, writes nothing, not even the person's activity", async () => {
    const refused = fakeWorkOS({
      refresh: vi.fn(async () => {
        throw new WorkOSError("refresh token already used", 400, "invalid_grant");
      }),
    });
    const { adapter } = setup(refused);
    const { sealed } = await sessionCookieFor();
    const { value } = await carried(sealed, account(T0 - 10));
    // The person's own request, a minute and more after their last: `lat` would move.
    const request = new Request(`${ORIGIN}/api/session`, {
      headers: { cookie: `${SESSION_COOKIE}=${value}`, "x-countersign-activity": "1" },
    });
    const id = await adapter.identify(request, at(T0 + REFRESH_INTERVAL_SEC + 1));
    if (!id.ok || !id.carry) throw new Error("refused");
    expect(id.setCookies).toEqual([]);
    expect(
      await id.carry(account(T0 + REFRESH_INTERVAL_SEC + 1), at(T0 + REFRESH_INTERVAL_SEC + 1)),
    ).toEqual([]);
  });

  it("judges a slow request when it answers: no write after another tab may have refreshed", async () => {
    const { adapter } = setup();
    const { sealed } = await sessionCookieFor();
    const { value } = await carried(sealed, account(T0 - 10));
    // Started two minutes before the refresh was due, so safe then.
    const id = await identify(adapter, value ?? "", T0 + REFRESH_INTERVAL_SEC - 120);
    if (!id.ok || !id.carry) throw new Error("refused");
    // Answering after the refresh was due: another tab may have spent rt_1 by now.
    expect(await id.carry(account(T0 + 100), at(T0 + REFRESH_INTERVAL_SEC + 1))).toEqual([]);
    // Answering in time, it is written.
    const quick = await id.carry(account(T0 + 100), at(T0 + REFRESH_INTERVAL_SEC - 119));
    expect(quick).toHaveLength(1);
  });

  it("is not carried when the cookie would pass 4 KB: the session is sealed without it", async () => {
    const { sealed } = await sessionCookieFor();
    const { cookies, value } = await carried(sealed, account(T0 + 1, 3));
    expect(cookies[0]?.length).toBeLessThanOrEqual(MAX_COOKIE_BYTES);
    const { adapter } = setup();
    expect(await identify(adapter, value ?? "", T0 + 2)).toMatchObject({
      account: account(T0 + 1, 3),
    });
    // Too many clients: no account in the cookie, and a stale one is taken out.
    const big = await carried(value ?? "", account(T0 + 2, 60), T0 + 2);
    expect(big.cookies).toHaveLength(1);
    expect(big.cookies[0]?.length).toBeLessThanOrEqual(MAX_COOKIE_BYTES);
    expect(await identify(adapter, big.value ?? "", T0 + 3)).toMatchObject({
      ok: true,
      account: null,
    });
    // With none to take out, nothing is sent.
    expect((await carried(sealed, account(T0 + 2, 60))).cookies).toEqual([]);
  });
});
