// A website a client added itself (owner, 2026-12-01): our code finds its sign-in form from any
// address on the site, and a run signs in with the profile kept on the client's own login.

import { type JsonObject, ownSiteProfile } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { ORIGIN, setUp } from "./browser.test-helper";
import type { BrowserControl, BrowserTab } from "./driver";
import { findLoginForm } from "./sign-in";

/** A site of a few pages: what each address has, and its links. */
function siteTab(
  pages: Record<string, { has: string[]; controls?: BrowserControl[]; text?: string }>,
) {
  let at = "";
  const visited: string[] = [];
  const tab = {
    url: () => at,
    goto: async (u: string) => {
      if (!pages[u]) throw new Error("no page");
      at = u;
      visited.push(u);
    },
    has: async (s: string) => pages[at]?.has.includes(s) ?? false,
    controls: async () => pages[at]?.controls ?? [],
    readText: async () => pages[at]?.text ?? "",
    click: async (s: string) => {
      const link = pages[at]?.controls?.find((c) => c.selector === s);
      if (!link) throw new Error("no such element");
      await tab.goto(link.label === "Sign in" ? "https://login.airline.test/signin?state=x1" : at);
    },
  } as unknown as BrowserTab & { goto(u: string): Promise<void> };
  return { tab, visited };
}

const PW = 'input[type="password"]:visible';
const EMAIL = 'input[type="email"]:visible';
const FORM_SUBMIT = 'form:has(input[type="password"]) button[type="submit"]:visible';

describe("finding a site's sign-in form", () => {
  it("finds it on the page given", async () => {
    const { tab } = siteTab({
      "https://www.airline.test/login": { has: [PW, EMAIL, FORM_SUBMIT] },
    });
    expect(await findLoginForm(tab, "https://www.airline.test/login")).toEqual({
      ok: true,
      loginUrl: "https://www.airline.test/login",
      usernameField: EMAIL,
      passwordField: PW,
      submitButton: FORM_SUBMIT,
    });
  });

  it("waits for a form that opens in a panel a moment after its Log in button", async () => {
    let looks = 0;
    const { tab } = siteTab({
      "https://www.airline.test/": {
        has: [],
        controls: [{ selector: "button#login", kind: "button", label: "Log in" }],
      },
    });
    const panel = Object.assign(tab, {
      click: async () => {},
      has: async (s: string) => {
        if (s === PW) looks += 1;
        return looks >= 3 && [PW, EMAIL, FORM_SUBMIT].includes(s);
      },
    });
    const slept: number[] = [];
    const found = await findLoginForm(panel, "https://www.airline.test/", async (ms) => {
      slept.push(ms);
    });
    expect(found).toMatchObject({ ok: true, loginUrl: "https://www.airline.test/" });
    expect(slept).toEqual([1000]);
  });

  it("follows the site's own Sign in link from its home page, keeping no query", async () => {
    const { tab, visited } = siteTab({
      "https://www.airline.test/": {
        has: [],
        controls: [
          { selector: "a#deals", kind: "link", label: "Deals" },
          { selector: "a#signin", kind: "link", label: "Sign in" },
        ],
      },
      "https://login.airline.test/signin?state=x1": { has: [PW, EMAIL, FORM_SUBMIT] },
    });
    const found = await findLoginForm(tab, "https://www.airline.test/");
    expect(found).toMatchObject({ ok: true, loginUrl: "https://login.airline.test/signin" });
    expect(visited).toHaveLength(2);
  });

  it("says why when there is no form, or the username comes on a page of its own", async () => {
    const none = siteTab({ "https://www.airline.test/": { has: [] } });
    // A page with nothing on it, or one that says access is denied: turned away.
    expect(await findLoginForm(none.tab, "https://www.airline.test/")).toEqual({
      ok: false,
      turnedAway: true,
      reason: "www.airline.test turned our browser away",
    });
    const denied = siteTab({
      "https://www.airline.test/": {
        has: [],
        controls: [{ selector: "a#ref", kind: "link", label: "Reference #18.2f" }],
        text: "Access Denied. You don't have permission to access this server.",
      },
    });
    expect(await findLoginForm(denied.tab, "https://www.airline.test/")).toMatchObject({
      turnedAway: true,
    });
    const noLink = siteTab({
      "https://www.airline.test/": {
        has: [],
        controls: [{ selector: "a#deals", kind: "link", label: "Deals" }],
      },
    });
    expect(await findLoginForm(noLink.tab, "https://www.airline.test/")).toMatchObject({
      reason: 'we found no sign-in form or "Log in" link on https://www.airline.test/',
    });
    const twoStep = siteTab({ "https://www.airline.test/": { has: [EMAIL] } });
    expect(await findLoginForm(twoStep.tab, "https://www.airline.test/")).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/username on a page of its own/),
    });
    expect(await findLoginForm(none.tab, "not an address")).toMatchObject({ ok: false });
  });
});

describe("a run on a client's own site", () => {
  it("signs in with the profile kept on the login, and reads an allowed page", async () => {
    const s = setUp();
    s.connection.config = {
      ...s.connection.config,
      site: "supplier-test",
      ownSite: {
        name: "Supplier",
        profile: ownSiteProfile({
          loginUrl: `${ORIGIN}/login`,
          usernameField: "#user",
          passwordField: "#pass",
          submitButton: "#go",
          person: false,
        }),
      } as unknown as JsonObject,
    };
    const r = await s.read(`${ORIGIN}/invoices`, "supplier-test");
    expect(r.output).toMatchObject({ url: `${ORIGIN}/invoices` });
    expect(s.portal.signIns).toBe(1);
  });
});
