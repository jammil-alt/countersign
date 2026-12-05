#!/usr/bin/env node
// The deploy lane for a production deploy (docs/deploy-lanes-plan.md, section 2): hotfix, standard
// or careful, from the files the deploy changes. The riskiest file wins.
//
// CLI: reads a JSON list of {filename, additions, deletions} on stdin (what GitHub's compare API
// lists) and prints `lane=<lane>` and `reason=<one line>`, ready to append to $GITHUB_OUTPUT.
// Any input it can't read is careful: it fails closed.

import { pathToFileURL } from "node:url";

// DECISION: careful is what CLAUDE.md's invariants protect, plus what a redeploy can't undo
// (migrations, copied secrets). Listed by the real paths: withTenant lives in packages/db/src/client.ts,
// the permission gate in packages/core/src/permissions and packages/agents/src/runtime/call-tool.ts,
// external actions in packages/agents/src/log/external-actions.ts, the vault in apps/api/src/vault
// and packages/connectors/src/credentials*. A test file next to one of them counts too: the rule
// errs towards careful.
export const CAREFUL = [
  [/^packages\/db\/migrations\//, "a migration"],
  // DECISION: RLS and withTenant live in client.ts (the app.tenant_ids settings), schema.ts (the
  // policies' tables) and lockdown.ts; operators.ts holds who may reach which client.
  [/^packages\/db\/src\/(client|lockdown|schema|operators)\.ts$/, "tenant isolation"],
  [/^apps\/api\/src\/(http|audit)\.ts$/, "the route wrapper and the audit log"],
  [
    /^packages\/connectors\/src\/(tenant-keys|permissions)\.ts$/,
    "a client's keys and connection permissions",
  ],
  [/^packages\/connectors\/src\/oauth\//, "connection sign-in"],
  [/^packages\/agents\/src\/registry\/grants\.ts$/, "agent grants"],
  [/^packages\/agents\/src\/runtime\/record-grants\.ts$/, "record grants"],
  [/^apps\/browser\//, "the browser service"],
  [/^apps\/api\/src\/browser\/sites\.ts$/, "the browser sites list"],
  [/^packages\/connectors\/src\/browser\/session\.ts$/, "browser sign-in"],
  [/^apps\/api\/src\/lockdown\//, "lockdown"],
  [
    /^apps\/api\/src\/mcp\/(hipaa|authorization-server|approval)\.ts$/,
    "the MCP sign-in and approval",
  ],
  [/^apps\/api\/src\/routes\/session\.ts$/, "sessions"],
  [/^apps\/api\/src\/mobile\/phone-session\.ts$/, "phone sessions"],
  [/^scripts\/setup-postgres\.sh$/, "the database roles"],
  [/^packages\/auth\//, "sign-in and sessions"],
  [/^apps\/mfa\//, "the code service"],
  [/^apps\/api\/src\/(auth|secrets)(\.ts|\/)/, "sign-in or secrets"],
  [/^apps\/api\/src\/vault\//, "the vault"],
  [/^packages\/connectors\/src\/credentials[^/]*$/, "the vault"],
  [/^packages\/core\/src\/assurance\/secrets[^/]*$/, "secrets"],
  [/^scripts\/worker-secrets\.sh$/, "how secrets are copied"],
  [/^packages\/core\/src\/permissions\//, "the permission gate"],
  [/^packages\/core\/src\/approvals\//, "approvals"],
  [/^packages\/agents\/src\/runtime\/call-tool[^/]*$/, "the permission gate"],
  [/^packages\/agents\/src\/log\/external-actions[^/]*$/, "external actions"],
  [/^packages\/core\/src\/steps\/publish[^/]*$/, "publish checks"],
  [/^packages\/core\/src\/compliance\//, "compliance"],
  [/^apps\/api\/src\/compliance\//, "compliance"],
  [/^\.github\/workflows\//, "the CI and deploy workflows"],
  [/^apps\/[^/]+\/wrangler\.jsonc$/, "Worker config"],
  [/^pnpm-lock\.yaml$/, "a dependency change"],
];

const FREE = /^(apps\/web\/|apps\/site\/|docs\/)|\.md$/;
export const MAX_FILES = 5;
export const MAX_LINES = 150;

/** @param {{filename: string, additions?: number, deletions?: number}[]} files */
export function pickLane(files) {
  if (!Array.isArray(files)) return careful("the change list could not be read");
  for (const f of files) {
    if (!f || typeof f.filename !== "string") return careful("the change list could not be read");
    for (const [re, what] of CAREFUL) {
      if (re.test(f.filename)) return careful(`${f.filename} is ${what}`);
    }
  }
  if (files.length === 0) return { lane: "hotfix", reason: "no files change" };
  if (files.every((f) => FREE.test(f.filename))) {
    return { lane: "hotfix", reason: `only web, site and docs change (${files.length} files)` };
  }
  const lines = files.reduce(
    (n, f) => n + (Number(f.additions) || 0) + (Number(f.deletions) || 0),
    0,
  );
  if (files.length <= MAX_FILES && lines <= MAX_LINES) {
    return {
      lane: "hotfix",
      reason: `a small change: ${files.length} files, ${lines} lines, nothing careful`,
    };
  }
  return {
    lane: "standard",
    reason: `${files.length} files, ${lines} lines: more than a hotfix (${MAX_FILES} files, ${MAX_LINES} lines), nothing careful`,
  };
}

function careful(reason) {
  return { lane: "careful", reason };
}

async function main() {
  let result;
  try {
    let text = "";
    for await (const chunk of process.stdin) text += chunk;
    result = pickLane(JSON.parse(text));
  } catch {
    result = careful("the change list could not be read");
  }
  console.log(`lane=${result.lane}`);
  console.log(`reason=${result.reason.replace(/\s+/g, " ")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
