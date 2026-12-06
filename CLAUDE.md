# Mezonas: working rules

The product is **Mezonas** (mezonas.com; a Twelve Thirty-Four company). `countersign` is the code name: the repo,
the `@countersign/*` packages, the database and its roles keep it. Everything a person sees, and every public
cloud resource, is named Mezonas.

A **managed-agents service suite** for back-office work. The operator (the owner and their team) builds and
runs agents for client businesses from a **back office** that reaches into every client. Agents are built
**per client**: reusable ones are **templates**, forked into a client as that client's own agent,
customized (data, settings, drag-and-drop step workflows) and versioned per client, with lineage so template
updates can be merged in and client improvements promoted back. Agents do the work and update the
client's tools (QuickBooks Online and Gmail) within each connection's permissions. Each client gets a
**portal** for reports, runs, approvals, requests and connections (clients sign in to their own tools); clients never change how an agent is built (they may rename an area owner, adjust its light settings and, as a client admin, publish a draft once a test of it passed, in the portal's Sandbox). Use cases
are built only from platform parts. The data they share is organised by **business area** (purchasing,
sales, receivables), each a pack used by many agents through its tools; agents never map to tables
(ARCHITECTURE §12.0, v0.15). The **Purchasing area** (the Materials pack: master list, cross-vendor
matching, prices, alerts) is in v1.

- What to build: `docs/ARCHITECTURE.md` (v0.15). Do not add features outside its §1 v1 scope.
  v0.12 (the owner's prototype) and v0.13 (run oversight and a model per step) are built API first in
  streams: `docs/plan.md` §8. Before adding a table for a use case, read §12.0: most need none, and
  shared data belongs to a business area (a pack), never to one agent.
- How and in what order: `docs/plan.md`. Follow its milestones in order. Each one ends green.
- Where the architecture says "open", pick the simplest option, record it in `docs/plan.md` §1, and
  leave a `// DECISION:` comment in the code.

**Build small** (owner, 2026-11-30):
- Build the smallest version that works. No extra abstraction, config options, retries or controls
  unless asked. The invariants still hold: validating at boundaries is not extra.
- Size a plan at 5 to 10 items: what changes, which files, how it's tested. Go past 10 only when
  more is needed to reach a working first version.
- Anything beyond that first version goes under "For later" in the PR description: what to consider
  in the future, one line each, with why it might matter. The PR adds each to `docs/open.md` §17
  (For later) with the date and PR. It is not built and not committed until the owner moves it to To do.
- No new dependency without asking.
- Edit existing code before adding files, modules or packages.

Status (2026-11-08): everything in ARCHITECTURE v0.15's v1 scope is built and on staging, through M50 (`docs/plan.md` §4): the foundation and Track B, M5–M12, the owner's prototype (Waves 1–4, M13–M29), run oversight and a model per step (M30–M32), WhatsApp capture (M33), the Purchasing area and the P-streams (P-1–P-9, M34–M42, with purchasing end to end by email), the Marketing area (M43–M50) and the Bookkeeping area (M51–M57, with reconciliation), both outside v0.15 until ARCHITECTURE v0.16 is written; migrations through 0040. QuickBooks, Gmail and every provider are built against fakes. The UI is the owner's prototype (`docs/design/prototype.html`, `docs/ui-plan.md`). Production (`app.mezonas.com`) runs a hand-run deploy of `269a3b70` (2026-11-26, migrations through 0102) and has had no `v*` tag yet (`docs/operations.md`, "The first production release"). **The step model** (owner, 2026-11-25; `docs/step-model-plan.md`, ARCHITECTURE v0.24 §10.0) is built and released (#707): workflows stored as `schemaVersion: 5` in eight step kinds, Do steps run by done by and uses, connectors and areas, Match profiles, read-only Loops; v3 and v4 are gone, staging and production were purged once (`db:purge-agents`, 2026-11-25 and 26), and every pack's templates are to be rebuilt in v5. **What's still open** is one list, its To do on top in the owner's order: `docs/open.md`. **The platform is the product.** UI: the **Mezonas design system** in `packages/design-system` (tokens, component classes, logos, icons, Geist fonts; brand book in its README). Groundwork is retired. Stack matches Plenary Labs: Hono Worker + React/Vite app on Cloudflare, Cloudflare Workflows, Neon via Hyperdrive, R2, WorkOS.

**Separate from Plenary Labs.** Mezonas follows Plenary Labs' stack, conventions and patterns for
consistency, and code may be copied from it, but nothing is shared: no runtime dependency, package,
database, Worker, bucket, WorkOS application, key or secret. Never point anything here at Plenary Labs'
resources.

Other docs (`docs/README.md` lists every document and its status): `docs/open.md` (everything still open, in priority order), `docs/local-development.md` (running it), `docs/operations.md` (environments, secrets, CI, deploys),
`docs/security.md` (the security controls and settings), `docs/hipaa-plan.md` (what's open for HIPAA, SOC 2 and PCI).

## Layout

| Path | What |
|---|---|
| `apps/api` | Hono Worker: `/api` routes, auth, static assets, Workflow classes, cron. The only place that wires packages together, and the only Worker with the platform's bindings (`apps/mfa` and `apps/browser` have their own). |
| `apps/web` | React + Vite app: back office (`/ops`, incl. the workflow builder) and client portal; pack reports under `src/packs/<id>/`; typed API client. Imports `@countersign/core` and the design system's CSS and assets. |
| `apps/mfa` | The code service (ARCHITECTURE §6.9): a separate Worker with its own key and Durable Object storage for second-factor codes; `apps/api` reaches it only by service binding. Imports `@countersign/core` only. |
| `apps/browser` | The browser service (`docs/plan.md` §1.92): a separate Worker with Browser Run and Playwright for website logins and browser tool calls; `apps/api` reaches it only by service binding and keeps every decision. No secrets; imports connectors' and core's types only. |
| `apps/site` | The public site at `mezonas.com`: What we do (`/`), Hire, don't build (`/hire`), Security (`/security`), terms, privacy policy, subprocessors. Static HTML and CSS built from the design system's files, with the demos rendered at build from `src/content` and one small script (`src/site.js`) that only switches them, a small Worker that serves guides from R2 (off unless `SITE_GUIDES=on`), and the measuring script only in a build with `MEZONAS_MEASURE_URL`; imports nothing from the platform. |
| `apps/mobile` | The Mezonas phone app (`docs/plan.md` §1.116): Expo (iOS and Android) for client users: the Desk, signing with Face ID, phone notifications, settings. Talks to `apps/api` over HTTP with its session in a header; imports `@countersign/core` and the design system's tokens; built with EAS, not `deploy.yml`. Merged unfinished: no store build yet, push off until `MOBILE_PUSH=on` (`docs/open.md`). |
| `apps/desktop` | The Mezonas desktop app (`docs/plan.md` §1.151): Electron (Mac and Windows) for client businesses: folders a client admin gives Mezonas, jobs on those files (reads, rows added to closed .xlsx workbooks, new files) run on the computer and answered to the API, new documents sent, the Desk and notifications. Signs its own requests with a key kept by the OS; imports `@countersign/core` and the design system only; built with `electron-builder`, not `deploy.yml`. Its API is `apps/api/src/desktop` (`docs/plan.md` §1.204); not yet run on a Mac or a PC (`docs/open.md`). |
| `packages/design-system` | The Mezonas design system as delivered: `tokens.json` (source of truth) and `tokens.css`, component CSS (`ds-*`, `dt-*`, `mz-*`), logos, icons, Geist fonts, brand book. Plain CSS; don't edit it here, replace it with the owner's next delivery. |
| `packages/core` | Domain types and Zod schemas (agent bundle, skill, workflow steps and rules, tool, connector, pack), the step model (`src/steps`: the v5 format, publish checks, engine boundary, action catalog, match profiles, translation), workflow validation and template typing, bundle diff and three-way merge (shared with the builder and merge view), API route contract, units, money, mappers. |
| `packages/db` | Drizzle schema, migrations (generated plus custom SQL), seed (agent/workflow definitions as JSON), `withTenant()`. |
| `packages/llm` | Model client: Anthropic, and OpenAI for `openai:` model ids (one request shape, translated); record/replay, cost tracking. |
| `packages/auth` | Session, active tenant, roles; `workos` and `dev` adapters. |
| `packages/senses` | Event outbox (`emit`, `undispatched`, `markDispatched`); `apps/api` dispatches. |
| `packages/connectors` | Connector framework (manifest with tools), object storage, and one folder per connector: `qbo/`, `upload/` (with email forwarding), `gmail/` (send only), `twilio/`, `resend/`, `outlook/`, `gdrive/`, `gsheets/`, `slack/`, `browser/` and the rest; what is unchecked about a provider is in its folder's `NOTES.md`. |
| `packages/documents` | Documents capability: store, locate, extract, validate, link. |
| `packages/threads` | Threads, messages, `/command` parsing. |
| `packages/agents` | Tool, skill and agent registries; bundle versions, fork, update and promote; runtime; permission gate; external actions; Builder. |
| `packages/workflows` | Workflow (step list) executor against a `StepRunner` interface (a v5 workflow runs on its engines, `src/step-model.ts`), trigger router. No Workers types; `apps/api` adapts Cloudflare Workflows to it. |
| `packs/materials` | Materials pack: catalog, matching, pricing, alerts, vendor contracts (`docs/plan.md` §1.104); its tools, skills, tables, routes, reports and screens. It ships one agent template, "Vendor contracts and invoice review". |
| `packs/bookkeeping` | Bookkeeping pack (the Bookkeeping area, `docs/plan.md` §1.79): bank and card transactions from the bank feed, matched with QuickBooks, ruled or proposed from the client's chart of accounts (platform `ledger_account` and its notes), the review cards, reconciliation (`src/reconcile/`, §1.80) and the Bookkeeper template. |
| `packs/marketing` | Marketing pack (the Marketing area, `docs/marketing-plan.md`): a client's measured websites, the collector's handler, the nightly build and retention, the overview report; search, content and the agent set come next. Mezonas is its first client. |
| `tools/pentest` | The AI pentest's tester (`docs/pentest-plan.md`), a security control, not product code: the catalog of cases mapped to the OWASP lists (`src/standards.ts`), the route sweeps, the guarded request tool (one host, the pentest clients' ids only, production read only), the runner and the report; started with `pnpm run pentest` in its folder; and the first version of its agents (Claude SDK, in this folder only). The app and calibration come next. **Outside the pnpm workspace**, with its own `package.json`, lockfile and tsconfig, and no code link to the product: it imports no `@countersign/*` package, nothing imports it, and it reads the routes from `apps/api/route-list.json` (written by `apps/api/src/route-list.test.ts` only when run with `UPDATE_ROUTE_LIST=1`, which a pentest run does first; never a check on other PRs). Its checks: `pnpm install --ignore-workspace && pnpm run check` in its folder. Ready to move to its own repository as it is. |
| `fixtures/` | Invoices + expected JSON, QBO payloads, matching pairs, recorded LLM responses. |
| `scripts/check-deps.mjs` | Enforces package layering (`docs/plan.md` §2). |
| `scripts/setup-postgres.sh` | Gives a plain Postgres Neon's roles (CI and local). |
| `.github/workflows/` | `ci.yml` (non-draft PRs) → `checks.yml`; `draft-pr.yml` (a draft PR for any pushed branch without one); `deploy.yml` (main → staging, `v*` tag → production) → `deploy-app.yml`; `quick-deploy.yml` (run from a branch, by hand or by a session: that branch → staging in about 2 minutes, no tests, no new migrations); `bootstrap.yml` (by hand: Neon project, roles, Hyperdrive, R2); `add-operator.yml`, `remove-operator.yml`, `purge-client.yml` and `purge-agents.yml` (by hand; the last is the step model's one-off release). |

## Commands

```sh
pnpm install
pnpm db:up            # Postgres 16 + pgvector in Docker; then scripts/setup-postgres.sh (docs/local-development.md)
pnpm dev              # build web, then wrangler dev on :8787 (Worker, Workflows, cron), from M0
pnpm dev:web          # Vite with /api proxied, for UI work
pnpm check            # lint + lint:deps + typecheck + test: what CI runs
pnpm format           # Biome (pinned to Plenary Labs' version; it leaves Markdown alone)
```

## Branches, PRs and deploys

- `main` deploys to staging on every push; production deploys from a `v*` tag or by hand.
- Work happens on a branch with its PR open as a **draft** (CI skips drafts). Mark it ready when it should
  be checked and merged; push fixes together after that, since each push to a ready PR runs CI.
- **Open the draft PR with the branch's first push, every time, without being asked.** This file is
  the standing request for it. A pushed branch with no PR is work nobody sees: it never reaches
  staging (owner, 2026-11-15; `docs/merge-backlog.md`). `draft-pr.yml` opens one if a push finds
  none, but don't rely on it. More work on a branch after its PR merged goes in a new PR. Before a
  session ends, say which PR holds its work.
- **To show a change on staging, quick-deploy the branch yourself** after pushing it: start
  `quick-deploy.yml` on the branch (GitHub's workflow dispatch), without asking the person to, and
  give them the run's link and the commit; about 2 minutes later staging runs it. Staging shows
  whatever was deployed last, and the next merge to `main` puts it back. A branch with a new
  migration is refused: the migration merges first (`docs/operations.md`, "Quick deploy to staging").
- Migrations, CI/deploy workflows and sign-in changes get their own PR so they can be reverted alone.
- Never edit a migration that has reached `staging` or `main`; add a new one. Migrations must keep the
  previous Worker working, because they apply before the new Worker deploys.
- **When several sessions build in parallel**, workers don't edit `docs/plan.md`, `docs/open.md` or
  `docs/work-plan.md`. Each puts its plan entry in its PR description, and the coordinator lands one
  docs PR per wave.
- **Nothing left for later goes unrecorded** (owner, 2026-11-26). `docs/open.md`'s **To do** list
  is the one place for work we don't finish. In the same PR as the work: add an unticked item for
  anything left out of the agreed work, cut, built against a fake only, or waiting on a key, an
  account or an owner decision (ideas beyond the first version go to §17, For later, instead);
  tick or remove each item the PR finishes; and drop any item the change makes moot. One line each, saying what is left and where the detail is. A worker in a
  parallel wave puts these lines under "For open.md" in its PR description instead, and the
  coordinator adds them. A session's closing summary names the items it added.
- **The board follows `docs/open.md`** (owner, 2026-11-30). Each To do and §17 item has an issue on
  the Mezonas GitHub Project, kept by `tracking.yml`, never by hand. A PR that works on an item says
  "Part of #n" in its description (the issue labelled `open.md` with the item's title); its card
  moves to In progress, and to Done once a PR removes the item from `open.md`.
- **A migration merges only if** its number is higher than every migration on `main` and its journal
  `when` is newer than `main`'s latest. Otherwise renumber it and regenerate its snapshot and journal
  entry from `main`'s latest. Numbers are confirmed at merge time, not reserved ahead.

## Invariants: do not break these

1. **Client isolation.** Every tenant (client) table has `tenant_id` and RLS (`force`d) on `app.tenant_ids`. The
   Worker connects as `cs_worker` (member of `cs_runtime` only, created with SQL, never a Neon-managed role)
   and touches client data only inside `withTenant()` / `withTenants()`. Runs and portal sessions set exactly
   one client; operator sessions only the clients they serve. Queries also filter by `tenant_id`. What an
   agent learns (memory, aliases, catalogs) is per client and never used for another client.
2. **Layering.** Packages depend downward only (`docs/plan.md` §2). **The platform never imports a pack**;
   packs never import `agents` or `workflows`; nothing in `packages/*` special-cases a pack. Agent reasoning
   reaches business data only through registered tools; in `packages/agents`, only `src/registry/` and
   `src/log/` import `db`.
3. **Immutable history.** `agent_version` (whole bundles, templates and client agents), `skill_version`, `raw_record`
   and `doc_extraction` are never updated (status columns excepted) or deleted. Edits, merges, promotions
   and rollbacks insert new versions; re-extraction inserts new rows. Step and fork-path ids are never
   regenerated: merges depend on them. The single exception is the one-off agent purge for the step
   model (`db:purge-agents`, `docs/step-model-plan.md` §12): run by hand as `cs_owner`, once per
   environment, confirmed by typing the database's name, with a dry run first, and audited. It deletes every
   agent, version, run, build, skill and template, and clears the links to them on rows that stay.
4. **No settings in code.** The runtime reads agent, skill and workflow definitions only from version rows.
   Platform agents are seeded from `packages/db/seed/`; pack templates are installed when a pack is enabled.
   The builder and the executor share one workflow schema and one validator (`packages/core`).
5. **Validate at every boundary.** Zod for definitions, tool inputs/outputs, API bodies, model output.
6. **Money is decimal.** `numeric(14,4)` + currency; `decimal.js` in code; never JS floats.
7. **Deterministic first, model second, human last.** Hard matching rules veto the model. Never compare prices
   across different `standard_uom` without a conversion rule.
8. **Approval is on by default.** Writes to a client's tools happen only through `external` tools, each an
   `external_action` executed once (idempotency key) with its before state. Every step that changes a
   client's tool or sends (a Change or a Send) defaults to `approval: 'required'`; a Save to our own
   records needs no client approval (an approver may be added). A Change or a Send runs without
   approval only if the operator set that step to `not_required`, the client's connection matrix
   allows `auto` for the verb, and the agent's mode is `act`. New steps, Builder drafts and pack templates always start with approval on. The client may
   set a write between Off and Ask me first; only we propose On its own; we never loosen a client's
   connection by ourselves except under their authorization (Connectors C4). Clients can tighten their
   matrix, which overrides steps at once. Delete is off. Clients sign in
   to their own tools, or, for a browser connection on a site the operator allows or one the client
   adds itself (owner, 2026-12-01), the client admin enters the login into the vault; the operator never sees a client's
   credentials. Test runs never write, with one exception (AS8, owner 2026-11-30, extended
   2026-12-04): any client's test run, on staging and production, sends its email, text or call,
   with nobody's click, only when code finds as it is sent that every recipient is one of the
   run's test people (the client's people or one-off testers picked for that run, an external
   person only with the operator's explicit tick; in the Sandbox, its personas too); any other
   recipient is held and shown as before. An agent in
   its trial or sign-off stage has every write signed; an undo window or a person's edit before signing never writes outside the external-action path.
9. **Untrusted text stays data.** Document text and vendor descriptions go in tool results, never in
   instructions. Agents cannot change their own permissions. During a run an agent may retry a step or
   correct its input, never change its plan, approvals or permissions; a corrected write is decided
   again by the gate (ARCHITECTURE §10.11). Where a step lets it, it may pick one of the paths the
   operator built or say a `repeat` is done; that is not a change to the plan (§10.14, v0.17).
   Its area owner may, in its loop, read with the agent's own actions, talk with the agent's
   human owner, ask the client's other agents and owners, call a process of the client's that
   accepts the call (run under its own rules), and make a change outside the plan only through an
   external action that person approves, to let a plan step finish (§10.26, v0.25). It may
   correct the data a step handed on for the rest of the run, and, when the plan can't reach the
   run's goal, draft a fix through the Builder that passes the agent's charter check, continue
   the run on that draft with every write signed by a person, and only the operator's approval
   makes it the agent's version (§10.26, v0.26).
   A Loop reads only, and is used only after its test set passes; what it decides is saved or sent
   by a step after it (§10.0, v0.24).
   Between runs, an area owner may draft a new version of a process it oversees; it is applied
   only once approved, and an owner never drafts one that loosens (§10.15, v0.19).
10. **Evidence.** Alerts and agent outputs carry `sources` (record ids); alert-producing commands without
    sources are rejected. Every agent-made decision records `agent_version_id`.
11. **The operator builds; clients use.** The client's team runs its agents day to day; the operator
    oversees and can step into anything, but is never the default step. Only `operator` reaches
    `/api/ops` (templates, client agents, runs across clients, usage). Publishing a template changes
    no client agent; a client agent changes only by its own new version, including a reviewed update
    merge. Forks and promotions never carry one client's memory, records or connections anywhere else.
    No portal route returns agent bundles, instructions, prompts or cost. Sloan, the client's account
    agent, sees only what the portal shows, writes only internal records for the person asking, and
    never loosens a rule. Clients may rename their area owners and talk to them; an owner in chat
    keeps Sloan's rules for its own area (§10.15, v0.19). Contract tests enforce these.
    In the portal's Sandbox a client admin publishes a draft the operator made, only once a test
    run of that exact version passed; clients change only light settings (approvers, logins,
    recipients, wording, schedules, limits), never steps, and never loosen an approval
    (`docs/plan.md` §1.259).
12. **Email stays narrow.** Gmail sync stores only messages matching the connection's query (headers,
    snippet, attachments); bodies are fetched on demand; email text reaches models only in tool results.
13. **Access is explicit and secrets stay apart.** An agent reaches a connection only through its binding,
    within its grant (the strictest of the connection's matrix, the grant, the step and the mode wins).
    It reaches our own records only through the record-type grants pinned in its version (read,
    create, update; delete never), and the strictest of the grant, the record type and the mode wins.
    Secrets are encrypted with the client's own key, write-only, and never reach a model, a log, a step
    output or a screen; tool code gets them for one step. Second factors live only in `apps/mfa`, handed
    once to a login in progress. Browser sign-in is code on pinned origins, never the model; agents never
    sign in to blocked-tier sites (banks, payments, email accounts, identity providers).
14. **Audited and held to its compliance mode** (`docs/plan.md` §1.35). Session routes go through
    `mount()`, which writes the audit row; anything else that reads or changes client data on a
    person's behalf writes its own (`auditAlone`). `audit_event` is never updated or deleted, the
    one-off agent purge (invariant 3) included: it leaves the audit log as it is and adds its own row. A new
    feature that sends client data to a vendor of ours names it in `packages/core/src/compliance`,
    so HIPAA mode can refuse it. Card numbers are never stored. CI never copies client data.

## UI and copy

- Build screens with the design system's tokens and component classes; no new colours, fonts, radii or
  shadows. Light and dark themes both work.
- Colour meanings (brand book): slate = brand, actions, selection; copper = people (the Mezonas lead,
  human sign-offs, person steps); signal (gold) = waiting on you, always with a word; risk = errors;
  positive = done. Agents' work stays ink. Borders, not shadows.
- Voice: plain words, short sentences, sentence case, "we" for Mezonas and "you" for the client; lead with
  the result and its number; no exclamation marks, emoji, hype or "AI-powered".

## Testing

- Unit tests next to the code (`*.test.ts`, Vitest). DB tests use a throwaway database on local Postgres.
- Goldens: `fixtures/invoices` (extraction), `fixtures/matching` (≥ 95% precision on "same").
- Tests never call the live model: `LLM_MODE=replay`. Record new fixtures with `LLM_MODE=record`.
- **Every connector can be seeded** (owner, 2026-12-04; `docs/test-data-plan.md`). The PR that adds a
  connector, or a read to one, adds or extends its seed driver (`packages/connectors/src/<id>/seed.ts`:
  the kinds it reads, scenarios, a simulator) with tests, or a `SEED_EXEMPT` line saying why not;
  `apps/api/src/seeding-coverage.test.ts` checks it. Seeding is staging only (`docs/operations.md`).
