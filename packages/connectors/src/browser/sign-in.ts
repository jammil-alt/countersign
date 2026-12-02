// Signing in and out by code (ARCHITECTURE §6.10 "Signing in"; invariant 13): our code opens the
// login page, types only on the site's pinned login origins (checked again just before each thing
// it types), gets the second factor from the code service (a wait opened before submitting, then
// one claim with a bounded poll), and checks the signed-in page. The model is never involved and
// none of this reaches a log, a tool result or a screenshot.

import {
  type BrowserLogin,
  type BrowserSiteProfile,
  onLoginOrigin,
  siteDomain,
  urlHost,
  urlMatches,
} from "@countersign/core";
import { ToolRefused } from "../connector";
import type { BrowserTab } from "./driver";
import type { BrowserCodesPort } from "./services";

/**
 * A page that means "stop and ask a person": a CAPTCHA, an unusual-activity or new-device check,
 * or any page the sign-in did not expect. Fails the step with its reason, never retried: the
 * connection's sign-ins stop until someone checks the account.
 */
export class BrowserStop extends Error {
  override name = "BrowserStop";
}

/** A sign-in that did not work (wrong login, no code in time). Counts toward the two-failure stop. */
export class SignInFailed extends Error {
  override name = "SignInFailed";
}

/**
 * Our own code service (apps/mfa) could not give the sign-in its code: it is down, an RPC failed,
 * or it reached its daily cap of code requests. Not the client's failed sign-in, so it never counts
 * toward the two-failure stop; the step may try again (PLATFORM_QA INTEG-1).
 */
export class CodesUnavailable extends Error {
  override name = "CodesUnavailable";
}

/** The code service's own error code on a thrown error (apps/api's CodesServiceError), if any. */
function codesErrorCode(error: unknown): unknown {
  return typeof error === "object" && error !== null
    ? (error as { code?: unknown }).code
    : undefined;
}

function codesUnavailable(error: unknown): CodesUnavailable {
  return new CodesUnavailable(
    codesErrorCode(error) === "daily_cap"
      ? "our code service reached its daily limit of codes for this login; this is not a failed sign-in, and it can try again tomorrow"
      : "our code service did not answer; this is not a failed sign-in, and it can try again",
  );
}

/** Refused before anything was typed or opened (tier, caps, rules, setup). */
export class BrowserRefused extends ToolRefused {
  override name = "BrowserRefused";
}

/**
 * Refused by the connection's sign-in caps (core's `signInAllowed`): stopped, outside its hours or
 * at its daily limit. A browsing skill asks for help on it rather than fail (./scope.ts).
 */
export class BrowserCapReached extends BrowserRefused {
  override name = "BrowserCapReached";
  constructor(
    readonly code: "stopped" | "hours" | "daily_cap",
    message: string,
  ) {
    super(message);
  }
}

// DECISION: the platform's own stop checks, on every site beside the profile's `stopSelectors`:
// the common CAPTCHA widgets and the usual words of unusual-activity and new-device pages.
export const PLATFORM_STOP_SELECTORS = [
  'iframe[src*="recaptcha"]',
  'iframe[src*="hcaptcha"]',
  'iframe[src*="challenges.cloudflare.com"]',
  ".g-recaptcha",
  ".h-captcha",
  ".cf-turnstile",
  "[data-sitekey]",
  '[id*="captcha" i]',
  '[class*="captcha" i]',
];
const STOP_WORDS = [
  /unusual (activity|sign[- ]?in)/i,
  /new device/i,
  /verify (that )?(it'?s|it is) (really )?you/i,
  /suspicious/i,
  /(are you|not) a robot/i,
  /captcha/i,
  /account (is |has been )?(locked|suspended)/i,
  /too many (failed )?(attempts|sign[- ]?ins)/i,
];

/** Throws BrowserStop when the page is a CAPTCHA or an account check. */
export async function checkForStops(tab: BrowserTab, login: BrowserLogin): Promise<void> {
  for (const s of [...PLATFORM_STOP_SELECTORS, ...login.stopSelectors]) {
    if (await tab.has(s)) {
      throw new BrowserStop("the site showed a CAPTCHA or an account check; a person must look");
    }
  }
  const text = await tab.readText();
  const word = STOP_WORDS.find((w) => w.test(text));
  if (word) {
    throw new BrowserStop(
      "the site showed an unusual-activity or new-device check; a person must look",
    );
  }
}

function hostOf(url: string): string {
  return urlHost(url) ?? "an unknown address";
}

/**
 * Nothing is typed unless the tab is on one of the login origins, exactly, by the browser's own
 * address now (`where`): a remote tab's `url()` is as of its last call, which can be from before the
 * wait for a code (docs/plan.md §1.26 "Browser driver").
 */
async function requireLoginOrigin(tab: BrowserTab, login: BrowserLogin): Promise<void> {
  const at = tab.where ? await tab.where() : tab.url();
  if (!onLoginOrigin(at, login.origins)) {
    throw new BrowserStop(
      `the sign-in page moved to ${hostOf(at)}, which is not the site's login address; nothing was typed`,
    );
  }
}

/**
 * Types a sign-in value on the login origins only. The tab checks the origin itself as it types
 * (`onlyOn`), so a page that moves between the check above and the typing gets nothing either.
 */
async function fillOnLogin(
  tab: BrowserTab,
  login: BrowserLogin,
  selector: string,
  value: string,
): Promise<void> {
  await requireLoginOrigin(tab, login);
  try {
    await tab.fill(selector, value, { onlyOn: login.origins });
  } catch (error) {
    // Refused because the page moved at the last moment: a stop, as above, not a failed sign-in.
    await requireLoginOrigin(tab, login);
    throw error;
  }
}

export async function isSignedIn(tab: BrowserTab, login: BrowserLogin): Promise<boolean> {
  const { url, selector, gone } = login.signedIn;
  if (url !== undefined && !urlMatches(url, tab.url())) return false;
  if (selector !== undefined && !(await tab.has(selector))) return false;
  if (gone !== undefined) {
    // The password box gone is not enough while the site asks for a code.
    if (await tab.has(gone)) return false;
    const factor = login.secondFactor;
    if (factor.kind !== "none" && (await tab.has(factor.codeField))) return false;
  }
  return true;
}

export interface SignInInput {
  tab: BrowserTab;
  profile: BrowserSiteProfile;
  siteKey: string;
  /** The site's name, in the text that asks a person for a code. */
  siteName: string;
  /** For a `person` second factor: the client's mobile the site texts its code to. */
  personPhone: string | null;
  username: string;
  password: string;
  identityId: string | null;
  codes: BrowserCodesPort | null;
  poll: { intervalMs: number; attempts: number };
  sleep: (ms: number) => Promise<void>;
  /** Told the code once claimed, so everything the tool returns can be checked for it. */
  onCode?: (code: string) => void;
}

/** How long a sign-in's wait for a code stays open at the code service. */
const WAIT_SECONDS = 180;
/** A person reading a text and answering it takes longer: the code service's longest wait. */
const PERSON_WAIT_SECONDS = 300;

async function openWait(input: SignInInput) {
  const factor = input.profile.login.secondFactor;
  if (factor.kind === "none") return null;
  if (!input.codes) {
    throw new BrowserRefused("this site asks for a code, and the code service is not available");
  }
  if (!input.identityId) {
    throw new BrowserRefused("this browser login has no agent identity for its codes");
  }
  if (factor.kind === "person" && !input.personPhone) {
    throw new BrowserRefused("this site texts its code to a person, and no number is set up");
  }
  const base = {
    identityId: input.identityId,
    siteKey: input.siteKey,
    ttlSeconds: factor.kind === "person" ? PERSON_WAIT_SECONDS : WAIT_SECONDS,
  };
  let wait: Awaited<ReturnType<BrowserCodesPort["openWait"]>>;
  try {
    wait = await input.codes.openWait(
      factor.kind === "totp"
        ? { ...base, channel: "totp" }
        : factor.kind === "person"
          ? // The person's reply, or the site's text forwarded, comes from their own number.
            {
              ...base,
              channel: "sms",
              sender: input.personPhone as string,
              pattern: factor.pattern,
            }
          : { ...base, channel: factor.kind, sender: factor.sender, pattern: factor.pattern },
    );
  } catch (error) {
    throw codesUnavailable(error);
  }
  return { waitId: wait.waitId, identityId: input.identityId, codes: input.codes };
}

type OpenWait = { waitId: string; identityId: string; codes: BrowserCodesPort };

/**
 * Claims the wait's code, polling a bounded number of times; null when none came. A claim the code
 * service fails to answer is polled past; if no code came and one did fail, the code service is
 * the trouble (CodesUnavailable), not the site.
 */
async function claimCode(wait: OpenWait, input: SignInInput): Promise<string | null> {
  let failed: unknown = null;
  const factor = input.profile.login.secondFactor;
  // A person has the whole wait to answer; the browser is touched each round so Browser Run
  // doesn't close it as idle meanwhile.
  const person = factor.kind === "person";
  const attempts = person
    ? Math.max(input.poll.attempts, Math.ceil((PERSON_WAIT_SECONDS * 1000) / input.poll.intervalMs))
    : input.poll.attempts;
  for (let i = 0; i < attempts; i++) {
    if (person && i > 0) await input.tab.has(factor.codeField).catch(() => false);
    try {
      const r = await wait.codes.claim({ identityId: wait.identityId, waitId: wait.waitId });
      if (r.status === "code") return r.code;
      if (r.status === "expired") break;
    } catch (error) {
      failed = error;
    }
    await input.sleep(input.poll.intervalMs);
  }
  if (failed !== null) throw codesUnavailable(failed);
  return null;
}

/**
 * Closes a wait the sign-in did not get its code from, so a code the site sends a later sign-in
 * never lands in it (PLATFORM_QA INTEG-2). Best effort: the wait expires on its own anyway.
 */
// DECISION: a cancel at the code service on every way out of a sign-in that didn't claim its code,
// rather than a wait as short as the poll: it also covers the failures before the poll (a refused
// password, a form that couldn't be filled), and concurrent sign-ins keep their own waits.
async function cancelWait(wait: OpenWait): Promise<void> {
  try {
    await wait.codes.cancel({ identityId: wait.identityId, waitId: wait.waitId });
  } catch {
    // An older code service without the call, or one that is down: the wait times out.
  }
}

/**
 * Signs in. Throws BrowserStop (stop and ask a person), SignInFailed (counts as a failed sign-in),
 * CodesUnavailable (our code service's trouble: never counted) or BrowserRefused (nothing was
 * tried). Error messages never carry what was typed. A wait whose code it didn't claim is closed.
 */
export async function signIn(input: SignInInput): Promise<void> {
  const { tab, profile } = input;
  const login = profile.login;
  try {
    await tab.goto(login.url);
  } catch {
    throw new SignInFailed("the sign-in page did not open");
  }
  await checkForStops(tab, login);
  await requireLoginOrigin(tab, login);
  if (!(await tab.has(login.usernameField)) || !(await tab.has(login.passwordField))) {
    throw new BrowserStop("the sign-in page did not look as expected; nothing was typed");
  }
  // The wait opens before anything is submitted, so the code that sign-in triggers has a wait to
  // land in (a code with no wait open is an alert at the code service, never handed out).
  const wait = await openWait(input);
  const got = { code: false };
  try {
    await submitLogin(input, wait, got);
  } finally {
    if (wait && !got.code) await cancelWait(wait);
  }
}

/** Submits the login and, when asked, the code (`got.code` once the wait's code is claimed). */
async function submitLogin(
  input: SignInInput,
  wait: OpenWait | null,
  got: { code: boolean },
): Promise<void> {
  const { tab, profile } = input;
  const login = profile.login;
  try {
    await fillOnLogin(tab, login, login.usernameField, input.username);
    await fillOnLogin(tab, login, login.passwordField, input.password);
    await requireLoginOrigin(tab, login);
    await tab.click(login.submitButton);
  } catch (error) {
    if (error instanceof BrowserStop) throw error;
    throw new SignInFailed("the sign-in form could not be filled in");
  }
  await checkForStops(tab, login);
  if (wait && !(await isSignedIn(tab, login))) {
    if (!onLoginOrigin(tab.url(), login.origins)) {
      throw new BrowserStop(
        `after the password the site went to ${hostOf(tab.url())}, which the sign-in did not expect`,
      );
    }
    const factor = login.secondFactor;
    if (factor.kind === "none") throw new Error("unreachable");
    if (!(await tab.has(factor.codeField))) {
      throw new SignInFailed(
        "the site did not ask for a code and did not sign in; the username or password may be wrong",
      );
    }
    if (factor.kind === "person") {
      // DECISION: a failed ask doesn't stop the sign-in: the person still got the site's own text
      // and may forward it to the agent's number within the wait.
      await wait.codes
        .ask({ identityId: wait.identityId, waitId: wait.waitId, siteName: input.siteName })
        .catch(() => undefined);
    }
    const code = await claimCode(wait, input);
    if (code === null) throw new SignInFailed("no sign-in code arrived in time");
    got.code = true;
    input.onCode?.(code);
    try {
      await fillOnLogin(tab, login, factor.codeField, code);
      await requireLoginOrigin(tab, login);
      await tab.click(factor.codeButton);
    } catch (error) {
      if (error instanceof BrowserStop) throw error;
      throw new SignInFailed("the code could not be entered");
    }
    await checkForStops(tab, login);
  }
  if (!(await isSignedIn(tab, login))) {
    if (!onLoginOrigin(tab.url(), login.origins)) {
      throw new BrowserStop(
        `the sign-in ended on ${hostOf(tab.url())}, which it did not expect; a person must look`,
      );
    }
    throw new SignInFailed(
      "the site did not show the signed-in page; the username, password or code may be wrong",
    );
  }
}

/** Signs out by the profile's page or button. Never throws. */
export async function signOut(tab: BrowserTab, profile: BrowserSiteProfile): Promise<boolean> {
  try {
    if (profile.signOut.selector && (await tab.has(profile.signOut.selector))) {
      await tab.click(profile.signOut.selector);
      return true;
    }
    if (profile.signOut.url) {
      await tab.goto(profile.signOut.url);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// ── Finding a sign-in form on a site a client added (owner, 2026-12-01) ─────────────────────────────

const PASSWORD_BOX = 'input[type="password"]:visible';
/** Where a username is typed, most telling first. */
const USERNAME_BOXES = [
  'input[autocomplete="username"]:visible',
  'input[type="email"]:visible',
  'input[name*="user" i]:visible',
  'input[id*="user" i]:visible',
  'input[name*="email" i]:visible',
  'input[id*="email" i]:visible',
  'input[name*="login" i]:visible',
  'input[id*="login" i]:visible',
  'input[name*="account" i]:visible',
  'form:has(input[type="password"]) input[type="text"]:visible',
  'form:has(input[type="password"]) input[type="tel"]:visible',
  'form:has(input[type="password"]) input:not([type]):visible',
];
/** The button that sends the sign-in, most telling first. */
const SIGN_IN_BUTTONS = [
  'form:has(input[type="password"]) button[type="submit"]:visible',
  'form:has(input[type="password"]) input[type="submit"]:visible',
  'form:has(input[type="password"]) button:visible',
  'button:has-text("Log in"):visible',
  'button:has-text("Sign in"):visible',
  'button[type="submit"]:visible',
  'input[type="submit"]:visible',
];
/** The words of a site's own link or button to its sign-in page. */
const SIGN_IN_WORDS = /\b(log ?in|sign ?in|my account)\b/i;
/** The words of a page a site shows a browser it turns away. */
const TURNED_AWAY_WORDS =
  /\b(access denied|forbidden|not authori[sz]ed to access|request (was )?blocked|unusual (traffic|activity)|pardon our interruption|verify you are (a )?human)\b/i;

/** How many of the site's own sign-in links are followed from the address given. */
const LOGIN_HOPS = 2;
/**
 * A sign-in form often opens in a panel on the same page a moment after its link is clicked: the
 * page is looked at again this many times, this far apart, before the finder gives up on it.
 */
const FORM_LOOKS = 6;
const FORM_LOOK_MS = 1_000;

export type FoundLogin =
  | {
      ok: true;
      /** The sign-in page's address: its origin and path (a query can hold a one-time token). */
      loginUrl: string;
      usernameField: string;
      passwordField: string;
      submitButton: string;
    }
  | {
      ok: false;
      reason: string;
      /** The site turned our browser away (an access-denied page): it doesn't allow agent logins. */
      turnedAway?: true;
    };

async function firstPresent(tab: BrowserTab, selectors: readonly string[]) {
  for (const s of selectors) if (await tab.has(s)) return s;
  return null;
}

/**
 * Finds a site's sign-in form from any address on it: the page itself, else the site's own "Log
 * in" or "Sign in" link, followed at most twice and never off the site's domain. Our code reads the
 * page; nothing is typed. The reasons are the client's to read.
 */
export async function findLoginForm(
  tab: BrowserTab,
  address: string,
  sleep: (ms: number) => Promise<void> = async () => {},
): Promise<FoundLogin> {
  const start = urlHost(address);
  if (!start) return { ok: false, reason: "that isn't a web address" };
  const domain = siteDomain(start);
  const onSite = (url: string) => {
    const host = urlHost(url);
    return host !== null && siteDomain(host) === domain;
  };
  try {
    await tab.goto(address);
  } catch {
    return { ok: false, reason: "the page didn't open" };
  }
  let clicked: string | null = null;
  for (let hop = 0; ; hop++) {
    // After a click, the form may come a moment later, in a panel on the same page.
    let hasPassword = await tab.has(PASSWORD_BOX);
    for (let look = 1; !hasPassword && clicked !== null && look < FORM_LOOKS; look++) {
      await sleep(FORM_LOOK_MS);
      hasPassword = await tab.has(PASSWORD_BOX);
    }
    const here = tab.where ? await tab.where() : tab.url();
    if (!onSite(here)) {
      return { ok: false, reason: `the site sent us to ${urlHost(here) ?? "another site"}` };
    }
    if (hasPassword) {
      const usernameField = await firstPresent(tab, USERNAME_BOXES);
      if (!usernameField) {
        return { ok: false, reason: "we found a password box but no username box" };
      }
      const submitButton = await firstPresent(tab, SIGN_IN_BUTTONS);
      if (!submitButton) return { ok: false, reason: "we found no sign-in button" };
      const u = /^(https?:\/\/[^/?#]+)([^?#]*)/.exec(here);
      return {
        ok: true,
        loginUrl: u ? `${u[1]}${u[2] || "/"}` : here,
        usernameField,
        passwordField: PASSWORD_BOX,
        submitButton,
      };
    }
    if (await firstPresent(tab, USERNAME_BOXES.slice(0, 9))) {
      return {
        ok: false,
        reason: `this site asks for the username on a page of its own, before the password (${here})`,
      };
    }
    // What the finder saw, in the reason, so the client (and we) can tell what went wrong.
    if (clicked !== null && hop >= LOGIN_HOPS) {
      return { ok: false, reason: `after "${clicked}" we found no password box on ${here}` };
    }
    // A page that says access is denied, or still has nothing on it a few seconds later: the
    // site turned our browser away.
    let controls = tab.controls ? await tab.controls() : [];
    for (let look = 1; controls.length === 0 && tab.controls && look < 3; look++) {
      await sleep(FORM_LOOK_MS);
      controls = await tab.controls();
    }
    const text = controls.length < 5 ? await tab.readText().catch(() => "") : "";
    if (controls.length === 0 || TURNED_AWAY_WORDS.test(text.slice(0, 2000))) {
      return {
        ok: false,
        turnedAway: true,
        reason: `${urlHost(here) ?? here} turned our browser away`,
      };
    }
    const next = controls.find(
      (c) => (c.kind === "link" || c.kind === "button") && SIGN_IN_WORDS.test(c.label),
    );
    if (!next) {
      return {
        ok: false,
        reason:
          clicked === null
            ? `we found no sign-in form or "Log in" link on ${here}`
            : `after "${clicked}" we found no password box on ${here}`,
      };
    }
    try {
      await tab.click(next.selector);
      clicked = next.label.trim().slice(0, 40);
    } catch {
      return {
        ok: false,
        reason: `we couldn't click "${next.label.trim().slice(0, 40)}" on ${here}`,
      };
    }
  }
}
