// The API's route list, published as a plain file for the AI pentest (docs/pentest-plan.md §11).
// The pentest keeps no code link to the product: it reads `apps/api/route-list.json`, never
// `@countersign/core`. This writes the file, and runs only when asked (UPDATE_ROUTE_LIST=1): the
// pentest's run does that first, so the file is never a check on other pull requests (owner,
// 2026-11-30: no new per-merge checks).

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

describe.skipIf(process.env.UPDATE_ROUTE_LIST !== "1")("the published route list", () => {
  it("is written from the route contract", () => {
    writeFileSync(FILE, routeList());
    expect(readFileSync(FILE, "utf8")).toBe(routeList());
  });
});
