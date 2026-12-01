// Work tracking (scripts/tracking.mjs): open.md's items, which issues open, change and close, and
// the weekly review.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  areaOfFiles,
  boardPlan,
  orphansOf,
  parse,
  plan,
  reviewBody,
  summaryIn,
} from "./tracking.mjs";

const MD = `# What's open

## To do

Now:

- [ ] **Every key in production** [owner]. Copy them (§1).
  - For clients now: one, two.
- [ ] **Phone app, code** [code]: \`deploy.yml\` copies flags.

Next:

- [ ] **The Bookkeeper**: K1–K2 [owner] (§4).
- [x] **Done already** [code].

## Where things stand

- **Built:** everything.

## 17. For later (not committed)

Ideas to consider.

- **The FP&A pack** (\`docs/fpa-plan.md\`): not yet; see §1.118.

## 18. Docs housekeeping

- \`docs/ARCHITECTURE.md\`: fold in.
`;

test("parse: To do (Now, Next) and §17, with marks and areas; ticked items and other sections left out", () => {
  const items = parse(MD);
  assert.deepEqual(
    items.map((i) => [i.group, i.key, i.labels]),
    [
      ["now", "Every key in production", ["open.md", "now", "kind: owner", "area: ops"]],
      ["now", "Phone app, code", ["open.md", "now", "kind: code", "area: mobile"]],
      ["next", "The Bookkeeper", ["open.md", "next", "kind: owner", "area: bookkeeping"]],
      ["later", "The FP&A pack", ["open.md", "later"]],
    ],
  );
  assert.match(items[0].text, /For clients now/);
});

const issue = (number, key, labels, extra = {}) => ({
  number,
  state: "open",
  body: `old\n<!-- open.md:${key} -->`,
  labels: labels.map((name) => ({ name })),
  ...extra,
});

test("plan: new items open, changed ones update and keep hand-added labels, gone ones close", () => {
  const items = parse(MD);
  const p = plan({
    items,
    issues: [
      issue(1, "Every key in production", ["open.md", "next", "area: platform", "urgent"]),
      issue(2, "The FP&A pack", ["open.md", "later"], { state: "closed" }),
      issue(3, "Removed from To do", ["open.md", "now"]),
      issue(4, "Dropped idea", ["open.md", "later"]),
    ],
  });
  assert.deepEqual(
    p.open.map((o) => o.title),
    ["Phone app, code", "The Bookkeeper"],
  );
  const one = p.update.find((u) => u.number === 1);
  assert.deepEqual(one.labels.sort(), [
    "area: ops",
    "area: platform",
    "kind: owner",
    "now",
    "open.md",
    "urgent",
  ]);
  assert.equal(p.update.find((u) => u.number === 2).reopen, true);
  assert.deepEqual(p.close, [
    { number: 3, reason: "completed" },
    { number: 4, reason: "not_planned" },
  ]);
});

test("plan: an issue already matching its item is left alone", () => {
  const [item] = parse(MD);
  const first = plan({ items: [item], issues: [] }).open[0];
  const p = plan({
    items: [item],
    issues: [
      {
        number: 9,
        state: "open",
        body: first.body,
        labels: first.labels.map((name) => ({ name })),
      },
    ],
  });
  assert.deepEqual(p, { open: [], update: [], close: [] });
});

test("review: orphaned branches with work, deleted empty ones, idle PRs and old For later items", () => {
  const now = Date.parse("2026-12-07T00:00:00Z");
  const pulls = [
    { number: 5, title: "Fresh", head: { ref: "claude/a" }, updated_at: "2026-12-06T00:00:00Z" },
    { number: 6, title: "Stale", head: { ref: "claude/c" }, updated_at: "2026-11-20T00:00:00Z" },
  ];
  assert.deepEqual(
    orphansOf(["main", "dependabot/npm/x", "claude/a", "claude/b", "claude/d"], pulls),
    ["claude/b", "claude/d"],
  );
  const body = reviewBody({
    now,
    orphans: ["claude/b"],
    deleted: ["claude/d"],
    pulls,
    later: [
      { number: 7, title: "Old idea", created_at: "2026-10-01T00:00:00Z" },
      { number: 8, title: "New idea", created_at: "2026-12-01T00:00:00Z" },
    ],
  });
  assert.match(body, /Branches with no open PR \(1\)\n.*\n- `claude\/b`/);
  assert.match(body, /Deleted, with nothing main lacks: `claude\/d`/);
  assert.match(body, /PRs idle 7 days or more \(1\)\n- #6 Stale/);
  assert.match(body, /older than 30 days \(1\)\n.*\n- #7 Old idea/);
});

test("board: Status from the facts, Area and Kind from labels, only what differs", () => {
  const i = (number, labels, state = "open") => ({
    number,
    state,
    node_id: `I_${number}`,
    labels: labels.map((name) => ({ name })),
  });
  const issues = [
    i(1, ["open.md", "now", "kind: code", "kind: owner", "area: mobile"]),
    i(2, ["open.md", "later"]),
    i(3, ["open.md", "next", "kind: check"]),
    i(4, ["open.md", "now"], "closed"),
    i(5, ["open.md", "now", "area: ops"]),
  ];
  const pulls = [
    { number: 40, title: "Phone app flags", body: "Part of #3. Mentions #5 in passing." },
  ];
  const values = new Map([
    [2, { itemId: "P2", Status: "Later" }],
    [4, { itemId: "P4", Status: "To do" }],
    [5, { itemId: "P5", Status: "To do", Area: "Ops" }],
  ]);
  const changes = boardPlan({ issues, pulls, values });
  assert.deepEqual(
    changes.map((c) => [c.issue.number, c.itemId, Object.fromEntries(c.set)]),
    [
      [1, null, { Status: "To do", Area: "Mobile", Kind: "Owner" }],
      [3, null, { Status: "In progress", Kind: "Check" }],
      [4, "P4", { Status: "Done" }],
      [40, null, { Status: "In progress" }],
    ],
  );
});

test("board: each open PR is In progress, a closed PR's card Done, Dependabot's left out", () => {
  const pulls = [
    {
      number: 30,
      node_id: "PR_30",
      title: "Fix a thing",
      body: "",
      user: { type: "User" },
      area: "Ops",
    },
    { number: 31, node_id: "PR_31", title: "Bump x", body: "", user: { login: "dependabot[bot]" } },
    {
      number: 35,
      node_id: "PR_35",
      title: "Draft",
      body: "",
      user: { login: "github-actions[bot]" },
    },
    { number: 32, node_id: "PR_32", title: "Ongoing", body: "", user: { type: "User" } },
  ];
  const values = new Map([
    [32, { itemId: "P32", pr: true, Status: "In progress" }],
    [33, { itemId: "P33", pr: true, Status: "In progress" }],
    [34, { itemId: "P34", pr: true, Status: "Done" }],
  ]);
  const changes = boardPlan({ issues: [], pulls, values });
  assert.deepEqual(
    changes.map((c) => [c.issue.number, c.itemId, Object.fromEntries(c.set)]),
    [
      [30, null, { Status: "In progress", Area: "Ops" }],
      [35, null, { Status: "In progress" }],
      [33, "P33", { Status: "Done" }],
    ],
  );
});

test("plan: a summary written on the issue is kept when its details change", () => {
  const [item] = parse(MD);
  const first = plan({ items: [item], issues: [] }).open[0];
  const written = first.body.replace(
    "### Details",
    "<!-- summary -->\nCopy every key into production.\n<!-- /summary -->\n### Details",
  );
  const changed = { ...item, text: `${item.text}\n  - One more.` };
  const p = plan({
    items: [changed],
    issues: [
      { number: 9, state: "open", body: written, labels: first.labels.map((name) => ({ name })) },
    ],
  });
  assert.equal(summaryIn(p.update[0].body), "Copy every key into production.");
  assert.match(p.update[0].body, /One more\./);
  assert.equal(summaryIn(first.body), null);
});

test("areaOfFiles: where most files are, else Platform", () => {
  assert.equal(
    areaOfFiles(["packs/materials/src/a.ts", "packs/materials/src/b.ts", "docs/plan.md"]),
    "Purchasing",
  );
  assert.equal(areaOfFiles([".github/workflows/x.yml", "scripts/tracking.mjs"]), "Ops");
  assert.equal(
    areaOfFiles(["tools/pentest/a.ts", "docs/security.md", "apps/api/x.ts"]),
    "Security",
  );
  assert.equal(areaOfFiles(["apps/api/src/x.ts"]), "Platform");
  assert.equal(areaOfFiles([]), null);
});
