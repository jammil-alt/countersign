// Sloan's guide (packages/core/src/help/guide.ts) against the portal as it is. Staging, 2026-12-01:
// Accounts had become Connectors, and Sloan still sent people to "Accounts (/accounts)". Every
// guide entry's page must be one of the portal's own (PORTAL_PATHS), and its steps must not name a
// page the portal no longer has. Rename a page, and this fails until the guide follows.
import { PORTAL_GUIDE } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { PORTAL_PATHS } from "./paths";

/** A path without its query or anchor, its ids as `:id`. */
const shape = (path: string) =>
  (path.split(/[?#]/)[0] ?? "")
    .split("/")
    .map((part) => (part.startsWith(":") || part === "ID" ? ":id" : part))
    .join("/");

const portalPages = new Set(
  Object.values(PORTAL_PATHS).map((p) =>
    shape(typeof p === "function" ? (p as (...a: string[]) => string)("ID", "ID") : p),
  ),
);

/** Names of pages the portal had once and has no more. */
const RETIRED = [/\bAccounts\b/, /\/accounts\b/, /\bthe Agents page\b/, /\bAccess tab\b/];

describe("Sloan's guide", () => {
  it.each(PORTAL_GUIDE.map((e) => [e.id, e] as const))(
    "sends %s to a page the portal has",
    (_, e) => {
      expect(portalPages, `${e.id}: ${e.path}`).toContain(shape(e.path));
    },
  );

  it.each(PORTAL_GUIDE.map((e) => [e.id, e] as const))("names no retired page in %s", (_, e) => {
    for (const text of [e.title, ...e.steps]) {
      for (const old of RETIRED) expect(text, `${e.id}: ${text}`).not.toMatch(old);
    }
  });
});
