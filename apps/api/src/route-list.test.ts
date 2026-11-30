// The API's route list, published as a plain file for the AI pentest (docs/pentest-plan.md §11).
// The pentest keeps no code link to the product: it reads `apps/api/route-list.json`, never
// `@countersign/core`. This test keeps the file in step with the contract; after a change to the
// routes, run it with UPDATE_ROUTE_LIST=1 to write the file again, and commit it.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { routes } from "@countersign/core";
import { describe, expect, it } from "vitest";

const FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "route-list.json");

/** Each route's key, method, path, whether it needs a session, and its roles; nothing else. */
function routeList(): string {
  const list = Object.entries(routes)
    .map(([key, r]) => ({ key, method: r.method, path: r.path, auth: r.auth, roles: [...r.roles] }))
    .sort((a, b) => a.key.localeCompare(b.key));
  return `${JSON.stringify({ routes: list }, null, 2)}\n`;
}

describe("the published route list", () => {
  it("matches the route contract", () => {
    const current = routeList();
    if (process.env.UPDATE_ROUTE_LIST === "1") writeFileSync(FILE, current);
    expect(
      readFileSync(FILE, "utf8"),
      "apps/api/route-list.json is out of date: run this test with UPDATE_ROUTE_LIST=1 and commit it",
    ).toBe(current);
  });
});
