// A website a client adds itself on Connectors (owner, 2026-12-01; POST /api/access/browser/own):
// our code finds the sign-in form from any address on the site and makes the login with that
// profile, kept on the login alone; a blocked site is refused before a browser opens; when no form
// is found the client reads why. "Check the login" needs the login entered first.

import {
  type BrowserControl,
  type BrowserTab,
  createBrowserConnector,
  FakeCodesService,
  generateEncryptionKey,
} from "@countersign/connectors";
import { BrowserConnectionConfig } from "@countersign/core";
import { connection } from "@countersign/db";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { type ApiHarness, admin, createApiHarness, user } from "./api.test-helper";
import type { Bindings } from "./env";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const PW = 'input[type="password"]:visible';
const EMAIL = 'input[type="email"]:visible';
const SUBMIT = 'form:has(input[type="password"]) button[type="submit"]:visible';

/** A few pages of made-up sites: what each address has, and its links. */
const PAGES: Record<string, { has: string[]; controls?: BrowserControl[]; text?: string }> = {
  "https://www.airline.test/": {
    has: [],
    controls: [{ selector: "a#signin", kind: "link", label: "Log in" }],
  },
  "https://www.airline.test/login": { has: [PW, EMAIL, SUBMIT] },
  "https://www.nologin.test/": {
    has: [],
    controls: [{ selector: "a#about", kind: "link", label: "About us" }],
  },
  "https://www.denied.test/": { has: [], text: "Access Denied" },
};
const opened: { hosts: string[] }[] = [];
let closed = 0;

function fakeTab(): BrowserTab {
  let at = "";
  const tab = {
    url: () => at,
    goto: async (u: string) => {
      if (!PAGES[u]) throw new Error("no page");
      at = u;
    },
    has: async (s: string) => PAGES[at]?.has.includes(s) ?? false,
    controls: async () => PAGES[at]?.controls ?? [],
    readText: async () => PAGES[at]?.text ?? "",
    click: async () => {
      at = "https://www.airline.test/login";
    },
    close: async () => {
      closed += 1;
    },
  };
  return tab as unknown as BrowserTab;
}

const h = await createApiHarness({
  connectors: () => [createBrowserConnector({ codePoll: { intervalMs: 0, attempts: 1 } })],
  env: {
    ENCRYPTION_KEY: generateEncryptionKey(),
    CODES: new FakeCodesService(),
  } as Partial<Bindings>,
  browserOpener: async (options) => {
    opened.push({ hosts: options.hosts });
    return fakeTab();
  },
  // The site's own icon, for its card (owner, 2026-12-02); every other address answers nothing.
  fetch: async (url) => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const page = url === "https://www.airline.test/";
    const icon = url === "https://www.airline.test/touch.png";
    return {
      status: page || icon ? 200 : 404,
      ok: page || icon,
      headers: {
        get: (n: string) => (n === "content-type" ? (icon ? "image/png" : "text/html") : null),
      },
      text: async () => (page ? '<link rel="apple-touch-icon" href="/touch.png">' : ""),
      arrayBuffer: async () =>
        (icon
          ? png
          : new TextEncoder().encode(page ? '<link rel="apple-touch-icon" href="/touch.png">' : "")
        ).slice().buffer,
    };
  },
});
afterAll(() => h?.close());

describe.skipIf(!h)("a website the client adds itself", () => {
  const H = h as ApiHarness;
  const add = (body: unknown, as = admin("a")) =>
    H.call(as, "POST", "/api/access/browser/own", body);

  it("finds the sign-in form from the home page and keeps the profile on the login", async () => {
    expect((await add({ name: "Airline", address: "www.airline.test" }, user("a"))).status).toBe(
      403,
    );
    const res = await add({
      name: "Airline",
      address: "https://www.airline.test/",
      personPhone: "+15125550111",
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(opened.at(-1)?.hosts).toEqual(["airline.test", "*.airline.test"]);
    expect(closed).toBe(opened.length);
    const [row] = await H.t.db
      .select()
      .from(connection)
      .where(
        and(eq(connection.id, j(res.json).connectionId), eq(connection.tenantId, H.A.tenantId)),
      );
    const config = BrowserConnectionConfig.parse(row?.config);
    expect(config.site).toBe("airline-test");
    expect(config.personPhone).toBe("+15125550111");
    expect(config.identity?.phone).toBeTruthy();
    expect(config.ownSite?.name).toBe("Airline");
    // Its logo, fetched from the site for its card.
    expect(config.ownSite?.logo).toBe("data:image/png;base64,iVBORw==");
    expect(config.ownSite?.profile.login).toMatchObject({
      url: "https://www.airline.test/login",
      origins: ["https://www.airline.test"],
      usernameField: EMAIL,
      passwordField: PW,
      submitButton: SUBMIT,
      secondFactor: { kind: "person" },
      signedIn: { gone: PW },
    });
    // The Connectors page names it as the client did.
    const view = await H.call(admin("a"), "GET", "/api/access");
    const item = j(view.json).items.find(
      (i: { connectionId: string }) => i.connectionId === j(res.json).connectionId,
    );
    expect(item).toMatchObject({
      name: "Airline",
      browser: { site: { tier: "low", logo: "data:image/png;base64,iVBORw==" } },
    });
    // One login a site.
    expect((await add({ name: "Again", address: "https://www.airline.test/login" })).status).toBe(
      409,
    );
    // Checking it needs the login entered first.
    const check = await H.call(
      admin("a"),
      "POST",
      `/api/access/browser/${j(res.json).connectionId}/check`,
    );
    expect(check.status).toBe(409);
    expect(j(check.json).error.code).toBe("no_login");
  });

  it("says why when it finds no form, and refuses a blocked site before a browser opens", async () => {
    const none = await add({ name: "No login", address: "https://www.nologin.test/" });
    expect(none.status).toBe(422);
    expect(j(none.json).error).toMatchObject({
      code: "no_login_form",
      message: expect.stringMatching(/no sign-in form or "Log in" link/),
    });
    // A site that turns our browser away is an answer in the client's own words for it.
    const denied = await add({ name: "Denied Air", address: "https://www.denied.test/" });
    expect(denied.status).toBe(422);
    expect(j(denied.json).error).toEqual({
      code: "site_refuses_agents",
      message: "Denied Air doesn't allow agent logins",
    });
    const before = opened.length;
    const bank = await add({ name: "Bank", address: "https://www.chase.com/" });
    expect(bank.status).toBe(409);
    expect(opened.length).toBe(before);
    expect((await add({ name: "Nothing", address: "not an address" })).status).toBe(422);
  });
});
