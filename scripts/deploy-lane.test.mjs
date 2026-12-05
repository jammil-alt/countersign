// The deploy lane (scripts/deploy-lane.mjs): which lane each list of changed files gives.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pickLane } from "./deploy-lane.mjs";

const f = (filename, lines = 1) => ({ filename, additions: lines, deletions: 0 });
const many = (n, dir = "apps/api/src/x") =>
  Array.from({ length: n }, (_, i) => f(`${dir}/f${i}.ts`));

const cases = [
  // [name, files, lane]
  [
    "web only, many files and lines",
    [...many(40, "apps/web/src"), f("apps/web/a.tsx", 900)],
    "hotfix",
  ],
  ["site only", [f("apps/site/src/index.html", 400)], "hotfix"],
  [
    "docs and markdown",
    [f("docs/plan.md", 500), f("README.md"), f("packages/core/NOTES.md")],
    "hotfix",
  ],
  ["no files", [], "hotfix"],
  [
    "small api change",
    [f("apps/api/src/routes/a.ts", 100), f("apps/api/src/routes/a.test.ts", 50)],
    "hotfix",
  ],
  ["5 files, 150 lines", [...many(4), f("packages/core/src/x.ts", 146)], "hotfix"],
  ["6 files", many(6), "standard"],
  ["5 files, 151 lines", [...many(4), f("packages/core/src/x.ts", 147)], "standard"],
  ["big api change", [f("apps/api/src/a.ts", 2000)], "standard"],
  ["web plus one big api file", [f("apps/web/a.tsx"), f("apps/api/src/a.ts", 400)], "standard"],
  ["migration", [f("packages/db/migrations/0103_x.sql")], "careful"],
  [
    "migration among web files",
    [...many(30, "apps/web/src"), f("packages/db/migrations/0103_x.sql")],
    "careful",
  ],
  ["withTenant", [f("packages/db/src/client.ts")], "careful"],
  ["auth", [f("packages/auth/src/session.ts")], "careful"],
  ["mfa", [f("apps/mfa/src/index.ts")], "careful"],
  ["permission gate", [f("packages/core/src/permissions/decide.ts")], "careful"],
  ["tool call gate", [f("packages/agents/src/runtime/call-tool.ts")], "careful"],
  ["approvals", [f("packages/core/src/approvals/rules.ts")], "careful"],
  ["external actions", [f("packages/agents/src/log/external-actions.ts")], "careful"],
  ["vault", [f("apps/api/src/vault/upkeep.ts")], "careful"],
  ["credentials", [f("packages/connectors/src/credentials.ts")], "careful"],
  ["secrets", [f("apps/api/src/secrets.ts")], "careful"],
  ["compliance", [f("packages/core/src/compliance/controls.ts")], "careful"],
  ["workflows", [f(".github/workflows/deploy.yml")], "careful"],
  ["wrangler config", [f("apps/api/wrangler.jsonc")], "careful"],
  ["lockfile", [f("pnpm-lock.yaml")], "careful"],
  [
    "lookalike names are not careful",
    [f("packages/auth-docs/x.ts"), f("apps/api/src/authors.ts")],
    "hotfix",
  ],
  ["schema (RLS tables)", [f("packages/db/src/schema.ts")], "careful"],
  ["operators", [f("packages/db/src/operators.ts")], "careful"],
  ["route wrapper", [f("apps/api/src/http.ts")], "careful"],
  ["audit", [f("apps/api/src/audit.ts")], "careful"],
  ["tenant keys", [f("packages/connectors/src/tenant-keys.ts")], "careful"],
  ["oauth", [f("packages/connectors/src/oauth/google.ts")], "careful"],
  ["grants", [f("packages/agents/src/registry/grants.ts")], "careful"],
  ["browser service", [f("apps/browser/src/index.ts")], "careful"],
  ["lockdown", [f("apps/api/src/lockdown/x.ts")], "careful"],
  ["mcp approval", [f("apps/api/src/mcp/approval.ts")], "careful"],
  ["roles script", [f("scripts/setup-postgres.sh")], "careful"],
  ["unreadable list", null, "careful"],
  ["entry without a name", [{ additions: 1 }], "careful"],
];

for (const [name, files, lane] of cases) {
  test(`${name}: ${lane}`, () => {
    const got = pickLane(files);
    assert.equal(got.lane, lane);
    assert.ok(got.reason.length > 0);
  });
}

test("the reason names the careful file", () => {
  assert.match(pickLane([f("apps/web/a.tsx"), f("pnpm-lock.yaml")]).reason, /pnpm-lock\.yaml/);
});
