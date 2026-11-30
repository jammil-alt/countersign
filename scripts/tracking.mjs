// Work tracking on the GitHub Project (owner, 2026-11-30; docs/open.md, "Work tracking").
// `docs/open.md` stays the one list; this mirrors it to issues so the Project board shows it.
// Run by `.github/workflows/tracking.yml`.
//
//   node scripts/tracking.mjs sync     To do (Now, Next) and §17 (For later) → one issue each, labelled
//                                      `open.md` plus now / next / later and the item's marks. An item
//                                      gone from the file closes its issue. Labels added by hand stay.
//   node scripts/tracking.mjs review   The weekly review, as one issue labelled `weekly-review`:
//                                      branches with no open PR, PRs idle 7 days, For later items
//                                      older than 30 days.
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

const bodyOf = (item) =>
  `${item.text}\n\n---\nFrom \`docs/open.md\` (${item.group === "later" ? "§17, For later: not committed" : `To do, ${item.group}`}). Edit it there; this issue follows.\n${marker(item.key)}`;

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
    const body = bodyOf(item);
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

/** The weekly review's body. Pure. */
export function reviewBody({ branches, pulls, later, now }) {
  const heads = new Set(pulls.map((p) => p.head.ref));
  const orphans = branches.filter(
    (b) => b !== "main" && !b.startsWith("dependabot/") && !heads.has(b),
  );
  const idle = pulls.filter((p) => now - Date.parse(p.updated_at) > 7 * DAY);
  const old = later.filter((i) => now - Date.parse(i.created_at) > 30 * DAY);
  const ymd = new Date(now).toISOString().slice(0, 10);
  const list = (rows, empty) => (rows.length ? rows.join("\n") : empty);
  return [
    `Weekly review, ${ymd}. Updated every Monday by \`scripts/tracking.mjs\`.`,
    "",
    `## Branches with no open PR (${orphans.length})`,
    "Merge, finish or delete each.",
    list(
      orphans.map((b) => `- \`${b}\``),
      "None.",
    ),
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

async function review(token, repo, dry) {
  const branches = (await all(token, `/repos/${repo}/branches`)).map((b) => b.name);
  const pulls = await all(token, `/repos/${repo}/pulls?state=open`);
  const later = (await all(token, `/repos/${repo}/issues?state=open&labels=later`)).filter(
    (i) => !i.pull_request,
  );
  const body = reviewBody({ branches, pulls, later, now: Date.now() });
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
    else if (mode === "review") await review(token, repo, dry);
    else throw new Error("usage: tracking.mjs sync|review|parse [--dry-run]");
  }
}
