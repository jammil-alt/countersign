// Work tracking on the GitHub Project (owner, 2026-11-30; docs/open.md, "Work tracking").
// `docs/open.md` stays the one list; this mirrors it to issues so the Project board shows it.
// Run by `.github/workflows/tracking.yml`.
//
//   node scripts/tracking.mjs sync     To do (Now, Next) and §17 (For later) → one issue each, labelled
//                                      `open.md` plus now / next / later and the item's marks. An item
//                                      gone from the file closes its issue. Labels added by hand stay.
//   node scripts/tracking.mjs board    Those issues on the Project (PROJECT_OWNER, PROJECT_NUMBER),
//                                      with Status, Area and Kind set from the facts: closed → Done,
//                                      §17 → Later, named by an open PR ("Part of #12", "Closes #12")
//                                      → In progress, else To do. Each open PR is a card In progress
//                                      too, Done once closed, so work outside open.md shows, with
//                                      the Area most of its files belong to.
//                                      Needs PROJECT_TOKEN (a token with `project`), since
//                                      Projects are GraphQL only and GITHUB_TOKEN can't reach a user's.
//   node scripts/tracking.mjs review   The weekly review, as one issue labelled `weekly-review`:
//                                      deletes branches with nothing main lacks and no PR, then lists
//                                      branches with work and no open PR, PRs idle 7 days, and For
//                                      later items older than 30 days.
//
// `--dry-run` prints what would change. An item is matched to its issue by its bold title, kept in a
// marker in the issue's body: renaming an item in open.md closes the old issue and opens a new one.
// DECISION: matched by title, since open.md's items carry no ids of their own.

import { readFile } from "node:fs/promises";

export const SYNCED = "open.md";
export const REVIEW = "weekly-review";
const GROUPS = ["now", "next", "later"];
const KINDS = ["code", "owner", "decision", "check"];
// open.md's numbered sections, by area. An item citing (§4) gets `area: bookkeeping`.
const AREAS = {
  1: "ops",
  2: "platform",
  3: "purchasing",
  4: "bookkeeping",
  5: "platform",
  6: "mobile",
  7: "desktop",
  8: "marketing",
  9: "platform",
  10: "platform",
  11: "platform",
  12: "platform",
  13: "platform",
  14: "security",
};
const DAY = 86_400_000;

const marker = (key) => `<!-- open.md:${key} -->`;
const keyIn = (body) => /<!-- open\.md:(.+?) -->/.exec(body ?? "")?.[1] ?? null;

/** The items of To do (Now, Next) and §17, each { key, group, text, labels }. Pure. */
export function parse(md) {
  const lines = md.split("\n");
  const items = [];
  let group = null;
  let item = null;
  const close = () => {
    if (item) items.push(finish(item));
    item = null;
  };
  for (const line of lines) {
    if (/^## To do/.test(line)) group = "todo";
    else if (/^## 17\./.test(line)) {
      close();
      group = "later";
    } else if (/^## /.test(line)) {
      close();
      group = null;
    } else if (group && group !== "later" && /^(Now|Next):\s*$/.test(line)) {
      close();
      group = line.startsWith("Now") ? "now" : "next";
    } else if (GROUPS.includes(group) && /^- /.test(line)) {
      close();
      const title = /^- (?:\[[ x]\] )?\*\*(.+?)\*\*/.exec(line)?.[1];
      if (title && !line.startsWith("- [x]")) item = { key: title, group, lines: [line] };
    } else if (item && (/^\s+\S/.test(line) || line === "")) {
      item.lines.push(line);
    } else if (item) close();
  }
  close();
  return items;
}

function finish({ key, group, lines }) {
  const text = lines.join("\n").trim();
  const labels = [SYNCED, group];
  for (const kind of KINDS) {
    if (new RegExp(`\\[${kind}\\b`).test(text)) labels.push(`kind: ${kind}`);
  }
  // `§1.118` and the like are docs/plan.md's sections, not open.md's: skipped.
  const app = /^- (?:\[ \] )?\*\*(Phone|Desktop) app/.exec(text)?.[1];
  const area = app
    ? { Phone: "mobile", Desktop: "desktop" }[app]
    : AREAS[/§(\d+)(?!\.\d{2})/.exec(text)?.[1]];
  if (area) labels.push(`area: ${area}`);
  return { key, group, text, labels };
}

// A plain summary at the top of an issue, written by the daily summary task (`docs/operations.md`,
// "tracking.yml") or a person. The sync keeps it as it is and rewrites only the details below.
const SUMMARY = /<!-- summary -->\n?([\s\S]*?)\n?<!-- \/summary -->/;
export const summaryIn = (body) => SUMMARY.exec(body ?? "")?.[1].trim() || null;

const bodyOf = (item, summary) =>
  [
    summary ? `<!-- summary -->\n${summary}\n<!-- /summary -->\n` : "",
    `### Details from \`docs/open.md\`\n\n${item.text}`,
    `\n---\n${item.group === "later" ? "§17, For later: not committed" : `To do, ${item.group}`}. Edit it in \`docs/open.md\`; this issue follows.\n${marker(item.key)}`,
  ].join("\n");

/** Issues to open, update and close, given the items and every `open.md` issue. Pure. */
export function plan({ items, issues }) {
  const byKey = new Map();
  for (const issue of issues) {
    const key = keyIn(issue.body);
    if (key) byKey.set(key, issue);
  }
  const open = [];
  const update = [];
  const seen = new Set();
  for (const item of items) {
    if (seen.has(item.key)) continue;
    seen.add(item.key);
    const issue = byKey.get(item.key);
    const body = bodyOf(item, summaryIn(issue?.body));
    if (!issue) {
      open.push({ title: item.key, body, labels: item.labels });
      continue;
    }
    const managed = new Set([...GROUPS, ...KINDS.map((k) => `kind: ${k}`)]);
    const kept = issue.labels.map((l) => l.name ?? l).filter((n) => !managed.has(n));
    const labels = [...new Set([...kept, ...item.labels])];
    const had = issue.labels.map((l) => l.name ?? l);
    const changed =
      issue.state !== "open" ||
      issue.body !== body ||
      labels.length !== had.length ||
      labels.some((l) => !had.includes(l));
    if (changed)
      update.push({ number: issue.number, body, labels, reopen: issue.state !== "open" });
  }
  const close = issues
    .filter((i) => i.state === "open" && !seen.has(keyIn(i.body)))
    .map((i) => ({
      number: i.number,
      reason: i.labels.some((l) => (l.name ?? l) === "later") ? "not_planned" : "completed",
    }));
  return { open, update, close };
}

/** Branches the review looks at: not main, not Dependabot's, with no open PR. Pure. */
export function orphansOf(branches, pulls) {
  const heads = new Set(pulls.map((p) => p.head.ref));
  return branches.filter((b) => b !== "main" && !b.startsWith("dependabot/") && !heads.has(b));
}

/** The weekly review's body. `orphans` hold work main lacks; `deleted` held none. Pure. */
export function reviewBody({ orphans, deleted = [], pulls, later, now }) {
  const idle = pulls.filter((p) => now - Date.parse(p.updated_at) > 7 * DAY);
  const old = later.filter((i) => now - Date.parse(i.created_at) > 30 * DAY);
  const ymd = new Date(now).toISOString().slice(0, 10);
  const list = (rows, empty) => (rows.length ? rows.join("\n") : empty);
  return [
    `Weekly review, ${ymd}. Updated every Monday by \`scripts/tracking.mjs\`.`,
    "",
    `## Branches with no open PR (${orphans.length})`,
    "Each holds work main lacks: merge, finish or delete it.",
    list(
      orphans.map((b) => `- \`${b}\``),
      "None.",
    ),
    ...(deleted.length
      ? ["", `Deleted, with nothing main lacks: ${deleted.map((b) => `\`${b}\``).join(", ")}.`]
      : []),
    "",
    `## PRs idle 7 days or more (${idle.length})`,
    list(
      idle.map((p) => `- #${p.number} ${p.title} (last change ${p.updated_at.slice(0, 10)})`),
      "None.",
    ),
    "",
    `## For later, older than 30 days (${old.length})`,
    "Keep, promote to To do, or drop (`docs/open.md` §17).",
    list(
      old.map((i) => `- #${i.number} ${i.title}`),
      "None.",
    ),
  ].join("\n");
}

// ── GitHub ──────────────────────────────────────────────────────────────────────────────────────

async function github(token, path, init = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
  });
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path}: ${res.status}`);
  return { json: res.status === 204 ? null : await res.json(), link: res.headers.get("link") };
}

async function all(token, path) {
  const out = [];
  let next = `${path}${path.includes("?") ? "&" : "?"}per_page=100`;
  while (next) {
    const { json, link } = await github(token, next);
    out.push(...json);
    const m = /<https:\/\/api\.github\.com([^>]+)>;\s*rel="next"/.exec(link ?? "");
    next = m ? m[1] : null;
  }
  return out;
}

const send = (token, path, method, body) =>
  github(token, path, { method, body: JSON.stringify(body) });

async function sync(token, repo, dry) {
  const items = parse(await readFile(new URL("../docs/open.md", import.meta.url), "utf8"));
  const issues = (await all(token, `/repos/${repo}/issues?state=all&labels=${SYNCED}`)).filter(
    (i) => !i.pull_request,
  );
  const p = plan({ items, issues });
  console.log(
    `${items.length} items. Open ${p.open.length}, update ${p.update.length}, close ${p.close.length}${dry ? " (dry run)" : ""}.`,
  );
  for (const o of p.open) console.log(`+ ${o.title} [${o.labels.join(", ")}]`);
  for (const c of p.close) console.log(`- #${c.number} (${c.reason})`);
  if (dry) return;
  for (const o of p.open) await send(token, `/repos/${repo}/issues`, "POST", o);
  for (const u of p.update) {
    await send(token, `/repos/${repo}/issues/${u.number}`, "PATCH", {
      body: u.body,
      labels: u.labels,
      ...(u.reopen ? { state: "open" } : {}),
    });
  }
  for (const c of p.close) {
    await send(token, `/repos/${repo}/issues/${c.number}`, "PATCH", {
      state: "closed",
      state_reason: c.reason,
    });
  }
}

// ── The Project board ───────────────────────────────────────────────────────────────────────────

const AREA_OPTION = {
  platform: "Platform",
  purchasing: "Purchasing",
  bookkeeping: "Bookkeeping",
  marketing: "Marketing",
  mobile: "Mobile",
  desktop: "Desktop",
  ops: "Ops",
  security: "Security",
};
// A PR's Area: where most of its changed files are. Docs and anything else count as Platform.
const PATH_AREAS = [
  [/^packs\/materials\//, "Purchasing"],
  [/^packs\/bookkeeping\//, "Bookkeeping"],
  [/^(packs\/marketing|apps\/site)\//, "Marketing"],
  [/^apps\/mobile\//, "Mobile"],
  [/^apps\/desktop\//, "Desktop"],
  [
    /^(tools\/pentest|apps\/mfa|docs\/policies)\/|^docs\/(security|hipaa-plan|pentest-plan)\.md$/,
    "Security",
  ],
  [/^(\.github|scripts)\/|^docs\/operations\.md$/, "Ops"],
];

/** The Area most of a PR's files belong to. Pure. */
export function areaOfFiles(files) {
  const count = new Map();
  for (const f of files) {
    const area = PATH_AREAS.find(([re]) => re.test(f))?.[1] ?? "Platform";
    count.set(area, (count.get(area) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// One Kind per card: what waits on the owner first.
const KIND_ORDER = ["decision", "owner", "check", "code"];

/**
 * Status, Area and Kind for each tracked issue, and which differ from the board. `values` maps an
 * issue number to its card { itemId, Status, Area, Kind } (option names); a missing card is added.
 * Area and Kind are only set, never cleared, so a hand-set one stays. Pure.
 */
export function boardPlan({ issues, pulls, values }) {
  const named = new Set();
  for (const p of pulls) {
    const text = `${p.title}\n${p.body ?? ""}`;
    for (const m of text.matchAll(/\b(?:part of|closes|fixes|resolves)\s+#(\d+)\b/gi)) {
      named.add(Number(m[1]));
    }
  }
  const out = [];
  for (const issue of issues) {
    const labels = issue.labels.map((l) => l.name ?? l);
    const want = {
      Status:
        issue.state !== "open"
          ? "Done"
          : labels.includes("later")
            ? "Later"
            : named.has(issue.number)
              ? "In progress"
              : "To do",
    };
    const area = labels.find((l) => l.startsWith("area: "))?.slice(6);
    if (AREA_OPTION[area]) want.Area = AREA_OPTION[area];
    const kind = KIND_ORDER.find((k) => labels.includes(`kind: ${k}`));
    if (kind) want.Kind = kind[0].toUpperCase() + kind.slice(1);
    const card = values.get(issue.number);
    const set = Object.entries(want).filter(([field, option]) => card?.[field] !== option);
    if (!card || set.length) out.push({ issue, itemId: card?.itemId ?? null, set });
  }
  // Work in flight, in open.md or not: each open PR (not Dependabot's) is a card In progress, and a PR
  // card whose PR has closed is Done.
  const open = new Set();
  for (const p of pulls) {
    // draft-pr.yml opens sessions' PRs as github-actions, so only Dependabot's are left out.
    if (p.user?.login?.startsWith("dependabot")) continue;
    open.add(p.number);
    const card = values.get(p.number);
    const want = { Status: "In progress", ...(p.area ? { Area: p.area } : {}) };
    const set = Object.entries(want).filter(([field, option]) => card?.[field] !== option);
    if (!card || set.length) out.push({ issue: p, itemId: card?.itemId ?? null, set });
  }
  for (const [number, card] of values) {
    if (card.pr && !open.has(number) && card.Status !== "Done") {
      out.push({ issue: { number }, itemId: card.itemId, set: [["Status", "Done"]] });
    }
  }
  return out;
}

async function graphql(token, query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors)
    throw new Error(`GraphQL: ${res.status} ${JSON.stringify(json.errors)}`);
  return json.data;
}

const PROJECT = `query($owner: String!, $number: Int!, $after: String) {
  user(login: $owner) { projectV2(number: $number) {
    id
    fields(first: 50) { nodes { ... on ProjectV2SingleSelectField { id name options { id name } } } }
    items(first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { id
        content { __typename
          ... on Issue { number repository { nameWithOwner } }
          ... on PullRequest { number repository { nameWithOwner } } }
        fieldValues(first: 20) { nodes { ... on ProjectV2ItemFieldSingleSelectValue {
          name field { ... on ProjectV2SingleSelectField { name } } } } } } } } } }`;

async function board(token, projectToken, repo, dry) {
  const owner = process.env.PROJECT_OWNER;
  const number = Number(process.env.PROJECT_NUMBER);
  if (!projectToken || !owner || !number) {
    console.log(
      "PROJECT_TOKEN, PROJECT_OWNER or PROJECT_NUMBER missing: the board is left as it is.",
    );
    return;
  }
  let project = null;
  const values = new Map();
  let after = null;
  do {
    const p = (await graphql(projectToken, PROJECT, { owner, number, after })).user.projectV2;
    project ??= p;
    for (const item of p.items.nodes) {
      if (item.content?.repository?.nameWithOwner !== repo) continue;
      const card = { itemId: item.id, pr: item.content.__typename === "PullRequest" };
      for (const v of item.fieldValues.nodes) if (v.field?.name) card[v.field.name] = v.name;
      values.set(item.content.number, card);
    }
    after = p.items.pageInfo.hasNextPage ? p.items.pageInfo.endCursor : null;
  } while (after);
  const fields = new Map(project.fields.nodes.filter((f) => f.options).map((f) => [f.name, f]));

  const issues = [];
  for (const label of [SYNCED, REVIEW]) {
    for (const i of await all(token, `/repos/${repo}/issues?state=all&labels=${label}`)) {
      if (!i.pull_request) issues.push(i);
    }
  }
  const pulls = await all(token, `/repos/${repo}/pulls?state=open`);
  for (const p of pulls) {
    const files = await all(token, `/repos/${repo}/pulls/${p.number}/files`);
    p.area = areaOfFiles(files.map((f) => f.filename));
  }
  const changes = boardPlan({ issues, pulls, values });
  console.log(`Board: ${changes.length} cards to add or change${dry ? " (dry run)" : ""}.`);
  for (const c of changes) {
    console.log(`#${c.issue.number} ${c.set.map(([f, o]) => `${f}=${o}`).join(", ")}`);
    if (dry) continue;
    let itemId = c.itemId;
    if (!itemId) {
      const added = await graphql(
        projectToken,
        `mutation($p: ID!, $c: ID!) { addProjectV2ItemById(input: {projectId: $p, contentId: $c}) { item { id } } }`,
        { p: project.id, c: c.issue.node_id },
      );
      itemId = added.addProjectV2ItemById.item.id;
    }
    for (const [name, option] of c.set) {
      const field = fields.get(name);
      const optionId = field?.options.find((o) => o.name === option)?.id;
      if (!optionId) {
        console.log(`  no ${name} option "${option}" on the board: skipped`);
        continue;
      }
      await graphql(
        projectToken,
        `mutation($p: ID!, $i: ID!, $f: ID!, $o: String!) { updateProjectV2ItemFieldValue(input: {projectId: $p, itemId: $i, fieldId: $f, value: {singleSelectOptionId: $o}}) { projectV2Item { id } } }`,
        { p: project.id, i: itemId, f: field.id, o: optionId },
      );
    }
  }
}

async function review(token, repo, dry) {
  const branches = (await all(token, `/repos/${repo}/branches`)).map((b) => b.name);
  const pulls = await all(token, `/repos/${repo}/pulls?state=open`);
  const later = (await all(token, `/repos/${repo}/issues?state=open&labels=later`)).filter(
    (i) => !i.pull_request,
  );
  const orphans = [];
  const deleted = [];
  for (const b of orphansOf(branches, pulls)) {
    const ref = encodeURIComponent(b);
    const { json } = await github(token, `/repos/${repo}/compare/main...${ref}`);
    if (json.ahead_by > 0) {
      orphans.push(b);
      continue;
    }
    if (!dry) await github(token, `/repos/${repo}/git/refs/heads/${ref}`, { method: "DELETE" });
    deleted.push(b);
  }
  const body = reviewBody({ orphans, deleted, pulls, later, now: Date.now() });
  console.log(body);
  if (dry) return;
  const [issue] = await all(token, `/repos/${repo}/issues?state=open&labels=${REVIEW}`);
  if (issue) await send(token, `/repos/${repo}/issues/${issue.number}`, "PATCH", { body });
  else
    await send(token, `/repos/${repo}/issues`, "POST", {
      title: "Weekly review",
      body,
      labels: [REVIEW],
    });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  const dry = process.argv.includes("--dry-run");
  const mode = process.argv[2];
  if (mode === "parse") {
    const md = await readFile(new URL("../docs/open.md", import.meta.url), "utf8");
    for (const i of parse(md)) console.log(`${i.group}\t${i.key}\t[${i.labels.join(", ")}]`);
  } else {
    if (!repo || !token) throw new Error("GITHUB_REPOSITORY and GITHUB_TOKEN are needed");
    if (mode === "sync") await sync(token, repo, dry);
    else if (mode === "board") await board(token, process.env.PROJECT_TOKEN, repo, dry);
    else if (mode === "review") await review(token, repo, dry);
    else throw new Error("usage: tracking.mjs sync|board|review|parse [--dry-run]");
  }
}
