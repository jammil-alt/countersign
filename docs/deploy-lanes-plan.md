# Deploy lanes and send-up code checks: plan

Status: proposed, waiting on the owner (Jammil asked for it, 2026-12-03). Nothing here is built.

Three changes, sized to the smallest version that works:

1. **Send-up says when production needs a deploy.** When an agent needs code that production doesn't run yet, the import says so in words. It names the commits between the two, and the agent can't be promoted until production is deployed.
2. **Deploy lanes.** A production deploy is sorted by what it changes into one of three lanes:
   - Hotfix: fast.
   - Standard: as today.
   - Careful: extra gates.
3. **A gate on publishing over a live agent.** A send-up that changes an agent already live in production needs a passing test run there before it publishes.

## 1. Send-up: "production needs a deploy first"

**Today.**
- The import already refuses an agent that needs something production doesn't have (`checkNeeds`: a tool, skill, connector, pack or step kind). It names each missing piece.
- It doesn't say that the cause is code staging has and production doesn't yet. It also doesn't say what to deploy.

**Change.**
- The export file records the commit staging runs. That's the Worker's `DEPLOYED_SHA`, which `/api/ready` already reports.
- When production's import refuses for a missing piece, and the two commits differ, the answer adds a line. It says: "Production runs `abc1234`, the file came from `def5678`: deploy production first."
- It gives a link to GitHub's comparison of the two commits, which lists the PRs between them.
- The Bring in screen and the `agent_import` tool show that line.
- With the same commit, or no missing piece, nothing changes.

**Not built.**
- The Worker won't call GitHub to name the exact PR that adds a missing tool. The comparison link lists them, and calling GitHub would add a token and a dependency to the Worker.

**Tested.**
- A unit test for the message with different, equal and unknown commits.
- On staging: an export with a made-up older commit, imported staging to staging.

**Files.** `packages/core/src/agent-copy` (the file's `sourceCommit`), `apps/api/src/routes/ops-agent-export.ts` and `ops-agent-import.ts`, `apps/web/src/ops/agents/BringIn.tsx`.

## 2. Deploy lanes

**Today.** Every production deploy does three things:
- reruns the full checks, about 21 minutes;
- needs staging to have run the commit with a passing smoke test (`staged`);
- waits for the owner's approval click.

No deploy is told apart from another by what it changes.

**Change.** The `tested` job compares the commit production runs (`DEPLOYED_SHA`, from `app.mezonas.com/api/ready`) with the commit being deployed. It picks the lane by the riskiest file changed and writes the lane, and why, to the run's summary. A lane can be raised by hand (`lane: careful`), never lowered.

### The three lanes

**Careful**

It applies when any changed file is one of these:
- a migration (`packages/db/migrations/**`);
- sign-in and sessions (`packages/auth/**`, `apps/mfa/**`, WorkOS);
- tenant isolation (`withTenant`, RLS, `packages/db/src/tenant*`);
- the permission gate, approvals or external actions (`packages/agents/src/gate*`, `external*`, `packages/core/src/steps/publish*`);
- secrets and the vault;
- compliance (`packages/core/src/compliance/**`);
- the CI and deploy workflows (`.github/workflows/**`);
- Worker config (`apps/*/wrangler.jsonc`, e.g. the flow lock);
- a new dependency (`pnpm-lock.yaml`).

What it needs:
- everything Standard needs;
- the PR carries an Opus review;
- staging has run the commit for at least 1 hour;
- the staging self-test (`selftest_run`) passes on it;
- the approval click says "careful" in the run's title, so it isn't clicked by habit.

**Standard**

It applies to any other change to the API, packages or packs. It needs what's needed today: the full checks, `staged`, and the approval click.

**Hotfix**

It applies when every change is in the web app or site screens (`apps/web/**`, `apps/site/**`) or in docs, or it's a small change elsewhere: at most 5 files and 150 lines, with nothing from the Careful list.

What it needs:
- `staged` and the approval click.
- The full checks don't rerun if main's own checks passed on that commit. Staging already uses this rule: the merged PR's CI.

It takes about 4 minutes instead of about 25.

**Why these lines.**
- Careful is the list of things CLAUDE.md's invariants protect, plus what can't be rolled back by redeploying: migrations, and the secrets a deploy copies.
- Hotfix keeps the two gates that catch a broken deploy (staging's smoke test and the click). It drops only the rerun of tests the PR already passed.

**Tested.**
- The lane picker is a script with a test table of file lists and the lane each should give.
- One real deploy in each lane: this send-up fix is a hotfix, the flow lock (#1001) is careful.

**Files.** `.github/workflows/deploy.yml` (the `tested` job and a `soak` step for careful), `scripts/deploy-lane.mjs` and its test, `docs/operations.md`. This is a CI and deploy change, so it gets its own PR.

## 3. Publishing over a live agent

**Today.** A send-up that merges into a production agent already at the live stage publishes at once, on the operator's confirm. A new agent lands at the bench stage, so it still goes through trial and sign-off.

**Change.** For an agent at the live stage, the group publish refuses unless a test run of the imported draft passed on production after the import. That's the agent's own Try it, or its test set if it has one. The refusal names the agent to test.
- Bench, trial and sign-off agents publish as now.
- No second-operator rule: there is one operator today.

**Tested.** Route tests for each case: live agent untested (refused), tested (published), and a bench agent (published).

**Files.** `apps/api/src/routes/ops-agent-import.ts` (`publishGroup`), and its test.

## Order

1. Send-up says when a deploy is needed (small, API and screen).
2. Publishing over a live agent (small, API).
3. Deploy lanes (its own PR: CI and deploy).

## For later

- Name the exact PR that adds a missing piece. This would mean calling GitHub from the back office. It matters if the comparison link proves too long to read.
- Roll a hotfix back by itself. A redeploy of the previous commit already does this.
- The send-up file reads strictly, so a new field breaks the older side (2026-12-03: production refused `sourceCommit` before its deploy). Either ship a new field to production before staging writes it, or let the import ignore unknown top-level fields.
- The API Worker's startup is near Cloudflare's CPU limit: "Script startup exceeded CPU time limit" failed two staging deploys on 2026-12-03 (57e7379, 0c250e8), each passing on a re-run. Trim what runs at module load before it fails a production deploy.
