# Agents across staging and production: build on staging, run in production

> **Status (2026-12-03): built (E1 to E6; E7 is the docs).** Agreed with the owner in conversation on 2026-12-02
> and 2026-12-03. Replaces `docs/plan.md` §1.118 (templates from staging to production); the
> entry is §1.258. What's open is in `docs/open.md` and §9 below.

## 1. The rule

- **Staging is where agents are built and changed**: their flow, and any code they need.
- **Production is where they run**, and every setting can be changed there in real time.
- **One copy tool moves agents between the two**, always as drafts:
  - **pull down** (production → staging) to change or debug an agent;
  - **send up** (staging → production) once the change has been tested.
- **Code goes up only by release** (a `v*` tag). Quick deploy stays a staging tool.

It is the same process whether an agent started on staging or in production.

**Why (owner, 2026-12-02).**

- Testing in the agent lab alone says little. The Sandbox, driven through the MCP loop, is where
  agents are really built and tuned.
- Code can't be fixed in production, so a problem in an agent adjusted there has to be reproduced
  on staging anyway.
- Building agents in production would put a release inside every round of changes.

So: one process, not two. §1.118 moved only templates, one way, and kept a parallel lineage. This
plan moves client agents too, both ways, and merges into the agent that's already there.

## 2. What may change where

The line is the flow (owner, 2026-12-03): "Production should give us full flexibility on settings
of the agents but no code level fixes."

| In production, in real time | On staging only |
|---|---|
| Everything operational (not in a version): people and who plays each role, connections and logins, bindings, the agent's channels, approver, grants, stage and trial, pause, hold | Adding, removing or moving steps; a step's kind, or what it uses (an action, a skill, a Match profile) |
| Each step's settings, as `agent_step_update` sets them: input, model, review, settings, name, purpose, approvals, a fork path's rule and name. A draft version, published there. Invariant 8's rules on loosening are unchanged | Where a handoff points: its agent, workflow and step |
| The agent's own settings, such as its mode | Adding or removing workflows and triggers |
| A workflow on or off; a trigger's timing | New templates, shared skills, Loops (the Loop designer), the Builder and its builds |
| A client's own skill | Code |

**How production holds the line.** Production's MCP server already has `agent_step_update` and no
`agent_edit`. The back office gets the same rule where `AGENT_FLOW_LOCK=on` (production, once the
copy tool works):

- the API refuses changes to the flow;
- the workflow chart is read-only, with each step's settings still editable;
- the Builder, the builds board, the Loop designer and the shared skill editor are hidden.

It is the same code as staging, switched by the flag. // DECISION

## 3. The process

1. **Get the agent onto staging.** A new agent is built there. An agent in production is pulled
   down, with the agents it is connected to by handoffs (§4).
2. **Iterate on staging.** Edit the agent, quick-deploy code, and run Sandbox scenarios through the
   MCP loop (the `agent-scenarios` skill). Repeat as often as needed.
3. **Release code first**, if any code changed.
4. **Send up.** Only the agents that changed go, as drafts. The import checks them, the merge view
   shows the change against production's live version, and the group is published together.

An agent-only change skips step 3 and reaches production in minutes.

## 4. Handoff groups

Agents hand off to each other: a handoff step names an agent, a workflow and a step, and may wait
for a reply; a handoff output passes work on to other agents' handoff triggers. So agents move in
groups.

- **The group:** every agent of that client connected to the chosen agent through handoffs, in
  both directions and transitively. For example, B with A (which hands to B) and C (which B hands
  to), and D if C hands to D.
- **Platform agents are left out**: the Bill clerk, the Coordinator, the Document clerk, the
  Builder and Sloan are seeded from code and exist on both sides.
- **A pull brings the whole group**, so a run can start at A and go through B to C, including
  handoffs that wait for a reply.
- **A send-up sends only the agents changed since the pull.** The unchanged ones are checked
  against, not sent.
- **Downstream check:** every agent, workflow and step the draft hands off to exists in production,
  or in the same send-up.
- **Upstream check:** every production agent that hands off to the draft, or picks up its output,
  still finds the step and the fields it expects. If not, the send-up names that agent and stops.
- **Agents sent together are published together**, so no agent is ever live handing off to a step
  its partner doesn't have yet.

## 5. Pulling down (production → staging)

**How.** By default, once it is set up, over the production link (`docs/environment-link-plan.md`):
on staging, Pull from production with the production agent's id (`agent_pull` with `agent`).
Production exports it as the signed-in operator and changes nothing but its audit rows. Otherwise
by file: production's export, pulled on staging by its link or the file itself.

**What comes down.** Each agent's bundle at its live version (or a version chosen), with step ids
kept, plus the shared skills and browser scripts it uses at those versions. These settings are
copied as they are, so the approval gate decides the same way on staging:

- the mode and the stage;
- the client's approval matrix for each verb;
- the shape of the agent's grants;
- the pack settings it reads;
- the names of its people roles;
- its triggers.

**What is swapped.** The group lands in a **stand-in client** on staging, "<client>, from
production", made on the first pull. Slugs are unique only within a client and handoffs find agents
by slug, so each production client gets its own stand-in rather than sharing the one Sandbox
client.

- The stand-in is a Sandbox client (`tenant.settings.sandbox`). The operator connects the testkit,
  messages to personas are kept, and approvals are answered as the person, all as in the Sandbox
  today.
- **Connections:** each connector the agents use binds to the stand-in's connection of that kind.
  The pull names any kind the stand-in doesn't have.
- **People:** each role is played by a persona made for it. Real contacts never come down.
- **Channels:** the agents' own email and text channels become the stand-in's.
- **Triggers:** scheduled triggers are off on staging. Runs are started by hand or through the MCP,
  and handoffs route within the stand-in. // DECISION

**What never comes down:**

- records, documents, runs, memory, aliases, catalogs;
- connections, secrets, contact details, usage and cost;
- anything of a client in HIPAA mode: the pull is refused (D3).

**Data to test with.** The stand-in starts with the Sandbox's fixture data. A problem that depends
on a run's input is rebuilt with **Make a test case from this run** (E6). This runs in production,
reads the run there, and writes a lookalike case: the same document structure, line count and steps
hit, with made-up names and numbers, plus the few records the case needs (a made-up vendor whose
SKU matches, say). Only that case travels with the pull. Whether the real input may ever come down
is D2.

**Pulling again** replaces the stand-in's copies: they are scratch. If the group has changes on
staging that weren't sent up, the pull says so first.

**Lineage.** Each pulled agent keeps its `origin`: the production agent and the version it was
pulled at. That version is the base of the merge when it goes back up.

## 6. Sending up (staging → production)

**The file.** One JSON document:

- the format version, the source environment, and who exported it (operator id);
- each agent: its bundle and `bundle_hash`, its `origin` and base version;
- each shared skill version it uses (definition and hash), and each browser script version;
- **what it needs**: tool ids, connectors, packs, model ids, step kinds, and the release it was
  built on (the Worker's commit).

**How it moves.** By default, once it is set up, over the production link
(`docs/environment-link-plan.md`): staging calls production's `EnvLink` entrypoint through its
`PRODUCTION` service binding with the shared `ENV_LINK_KEY`, as the signed-in operator, whom
production finds by email among its own operators. Send to production (`agent_send`) exports on
staging and imports on production in one step; Pull from production (`agent_pull` with `agent`)
exports on production and pulls on staging. The file never leaves Cloudflare, and the same import,
export and pull run with every check below. The link carries client agents only. Without it, or
between other accounts, an operator signed in to both environments exports on one and imports on
the other, through the back office or the MCP tools `agent_export` and `agent_import`. No signing
key on the file: the import is operator-only, audited, and lands as a draft nobody else can publish.
// DECISION: replaces §1.118's Ed25519 key pair.

**The import refuses, changing nothing, when:**

- the file's format is unknown, or a definition fails core's schemas or the shared validator
  (invariants 4, 5);
- anything it needs isn't here, naming each ("needs the Odoo connector: release it first");
- a handoff check fails (§4);
- the client is in HIPAA mode.

**Where it lands.**

- **An agent with a production counterpart** (by `origin`): a three-way merge, where the base is the
  version pulled, theirs is the staging draft and ours is production's live version.
  - Settings changed in production meanwhile are kept.
  - The same field changed on both sides shows in the merge view (`packages/core/src/bundle/merge.ts`).
- **A new agent:** a new template, or client agent, whose first version is the draft.
- **Versions:** `author_type` `import`.
- **Shared skills:** matched by slug and hash. A version with the same hash is reused; otherwise a
  new version is made. The bundle's `skill@N` references are rewritten to this environment's
  numbers. // DECISION: version numbers differ between environments; the hash says which is the
  same.

**Approvals never loosen on the way up.** A step whose approval is looser than production's live
version is set back to production's setting, and a new step starts with approval required
(invariant 8). Loosening is a setting, done in production.

**Publishing.**

- The operator reviews and publishes; the group is published together, each agent as its own new
  version.
- A Loop's test set (made-up cases only) runs again at publish (invariant 9).
- A template's new version reaches its clients only through the usual reviewed update merge
  (invariant 11).

**Audit.** Every export and import writes an audit row naming the agents, versions and hashes
(invariant 14).

## 7. Streams

| # | What | Files |
|---|---|---|
| E1 | Migration, own PR: `agent.origin` (json, null: environment, agent id, version id). Add `import` to the author types, with a migration only if the database constrains them | `packages/db` |
| E2 | Core: the file's schema; the group walk over handoffs; what an agent needs; the checks (handoffs both ways, approvals never looser, flow-or-settings for E5). Tests for each refusal and each merge case | `packages/core`, `packages/agents` |
| E3 | **Send up**, first, so the agents nearing go-live can use it: export, import into drafts, the merge, publishing a group together. Routes `GET /api/ops/agents/:id/export` and `POST /api/ops/agents/import`, the two MCP tools on both servers, audit rows | `apps/api`, `apps/web` |
| E4 | **Pull down:** production exports a group; staging imports it into the stand-in client (made, connections bound, personas per role, scheduled triggers off) | `apps/api` |
| E5 | **The line in production:** `AGENT_FLOW_LOCK`, the API's refusals, the read-only chart, the hidden build screens. Merged with the flag unset (no change anywhere); production switched on by a config PR once E3 and E4 work | `apps/api`, `apps/web` |
| E6 | **Make a test case from this run** (production), carried by the pull | `apps/api`, `packages/agents` |
| E7 | Docs: an ARCHITECTURE section (D5), `docs/operations.md` ("Changing an agent"), the `agent-scenarios` skill (pull first), §1.118 marked as replaced | `docs`, `.claude` |

**Once, after E3:** send staging's business templates up (AP invoice booking, Employee receipt and
invoice coding, Invoice price review, Master item manager, Nightly bill catch-up, Vendor manager).

## 8. Building it while work goes on

The plan is built as short PRs to `main`, not on one long-lived feature branch.

- **Why not a long-lived branch.** `main` takes many PRs a day, so a long branch drifts. Its
  migration would have to be renumbered at merge (CLAUDE.md). And quick deploy refuses a branch with
  a new migration, so the branch couldn't be tried on staging until its migration was on `main`
  anyway.
- **E1 merges first.** It adds one nullable column, so it keeps the previous Worker working.
- **E2, E3, E4 and E6 only add**: new routes, tools and screens, with nothing existing changed.
  Each stream lands whole in its own PR, so nothing half-built reaches a release.
- **E5 is the only change to how production behaves today.** It merges with `AGENT_FLOW_LOCK`
  unset, which changes nothing; production is locked by a separate config PR once E3 and E4 work.
- **Meanwhile**, work and releases to production go on as today. Until E3 is released, a template
  reaches production only by being built again in production's back office, since the agent lab is
  still on there. Production also needs a release in any case: no `v*` tag yet, and it runs
  `269a3b70` from 2026-11-26 (`docs/open.md` §1.1, R7).

## 9. Open for the owner

| # | Decision | Recommended |
|---|---|---|
| D1 | Release cadence: a code fix waits for it | A tag whenever staging is green after a day's merges |
| D2 | May a run's real input document come down for a bug a lookalike can't reproduce? If so, who may, and when is it deleted? | Not in the first version |
| D3 | Clients in HIPAA mode | Kept out of every copy |
| D4 | Does a pulled agent keep its production stage, or start at bench? | Keep it, so the gate decides as it did |
| D5 | Which ARCHITECTURE version records this | The next one |

## 10. For later

- **A copy of every production agent before each release**, with their scenarios run on staging.
  It would catch a code change that breaks a live agent; worth it once many agents are live.
- **Templates in a handoff set offered to clients as one update.** Today a client could take one
  half of a changed handoff pair.
- **Stand-in clients cleared after a while.** They are scratch, and stale copies confuse.
