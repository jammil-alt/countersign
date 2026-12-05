# Staging to production, directly: plan

Status: proposed, waiting on the owner (Jammil asked, 2026-12-04). Nothing here is built.

**Today**
- Send-up and pull-down move a file. One side exports it, the other downloads it by a 15-minute link or takes an upload.
- That costs:
  - an extra step each way;
  - a 522 that sometimes hits a Worker fetching the link;
  - a version mismatch when one side's file has a field the other doesn't know yet (2026-12-03).

**Change**
- Staging talks to production directly, and the file never leaves Cloudflare.
- What lands, and every check on it, stays the same:
  - drafts only;
  - approvals never looser than production's;
  - handoff and needs checks;
  - HIPAA clients refused;
  - the publish gate, so a live agent needs a test run;
  - audit rows on both sides.

## How it connects

**Production exposes nothing new to the internet.**
- Production's API Worker gets a second entrypoint class, `EnvLink`, with three methods:
  - `clients(operatorEmail)`
  - `import(operatorEmail, file, clientId)`
  - `export(operatorEmail, agentId)`
- An entrypoint like this can only be called through a service binding. That's how `apps/api` already reaches the code and browser services (`CODES`, `BROWSER`).

**Only staging holds the binding.**
- Staging's `wrangler.jsonc` binds `PRODUCTION` to `mezonas` with entrypoint `EnvLink`. Both Workers are on the same Cloudflare account, as those services are.
- Production holds no binding to staging, so production never calls out.
- The binding also removes the 522: no public fetch.

**A shared key as well.**
- `ENV_LINK_KEY` is a GitHub secret copied to both Workers by `scripts/worker-secrets.sh`.
- Every call carries it. Production compares it in constant time and refuses on a mismatch.
- To rotate it, change the GitHub secret and deploy both.
- If it's unset on either side, the link is off.
- This is the key you asked for. The binding already keeps strangers out; the key means a staging Worker deployed without it can't write to production.

**Who production thinks you are.**
- Staging passes the signed-in operator's email. Production looks it up among its own operators.
- It acts as that operator only for clients they serve there, and it records them as the author and in the audit row.
- If the email isn't an operator on production, the call is refused.

## The shape (owner's questions, 2026-12-04)

- **Sending up.** Staging asks which production client. The agents land in that client as drafts, never live.
  - A new agent lands at the bench stage, which writes nothing: it is the client's sandbox in production.
  - A change to an agent already there lands as a draft beside its live version, which keeps running.
  - A live agent needs a passing test run there before its draft publishes (#1007).
- **The client's sandbox is the draft and bench stage** (owner, 2026-12-04). There's no separate sandbox client in production.
  - A test run there goes through every step with real or made-up data and shows its results. It never writes to the client's tools.
  - **Emails, texts and calls today:** in a production client they are held and shown, never sent. The only exception is the staging Sandbox: there, a message goes out when every recipient is one of the run's test people (invariant 8, AS8).
  - **Agreed (owner, 2026-12-04):** a test run sends to its test people. An email, text or call goes out only when code finds, as it's sent, that every recipient is one of the run's test people. Any other recipient is held and shown, as now. This extends invariant 8's AS8 rule from the staging Sandbox to every client, with calls added.
  - **Setting up the test people is part of Try it:**
    - add a new contact on the spot, such as your own email and phone;
    - or pick people from the client's list.
  - **Picking someone external** (anyone who isn't the client's own team or ours, such as a vendor or customer) shows a notice naming them. They are added only after a second, explicit tick ("Yes, send test messages to this person"), so nobody is added by mistake.
  - **One-off tester:** a tester just for one try. You type an email, a phone number, or whatever the steps use. They count only for that run, aren't saved to the client's people, and are kept on the run's record for its history.
  - The run's page lists who it may reach before it starts.
  - **Both environments** (owner, 2026-12-04): the same rules hold on staging and production, for every client. On staging, the Sandbox's personas count as test people, as now.
  - **Through MCP:** the try and test-run tools take `testPeople`. Each entry is a person from the client's list, by id, or a one-off tester (name, email, phone). Picking someone external needs `confirmExternal: true`; without it the answer names them and nothing runs. A read tool lists who a run may reach.
- **Pulling down.** It's started on staging, never in production.
  - It lands in staging's stand-in for that client, "<client>, from production", a Sandbox client.
  - It reads production and changes nothing there: no pause, no new version. It writes only an audit row.
  - The staging copy is already held back:
    - schedules off;
    - made-up people;
    - intake senders and approvers cleared;
    - browser scripts as placeholders;
    - approvals as production had them.
  - Test cases made from production runs come along.
  - DECISION: no new restriction.
- **Templates.**
  - The link can carry templates, which are settings, not code. They need a code deploy first only when they use a tool or step production doesn't have yet.
  - Production has no use for templates now. Agents are built on staging and sent up as each client's own agent, and the flow lock keeps building off production.
  - So the link sends client agents only, and the "send the business templates up" step is dropped. File send-up can still carry a template if one is ever needed.

## What you see

**On staging's agent page**
- Send up gets two choices:
  - "Send to production", picking a production client from a list production returns (a client must be picked: templates don't go this way);
  - "Download the file", as today.
- Sending answers the same way the Bring in screen does on production: the drafts, conflicts and refusals.
- You publish in production's back office, as today. The publish stays a production step that a person takes there.

**On staging's stand-in client**
- "Pull from production" takes a production agent's id, or picks from that client's agents.
- It runs the same pull as today, without the link.

**On MCP**
- `agent_send` (staging only): export and import in one call.
- `agent_pull`: takes `agent` (a production agent id) as well as `url` and `file`.

## Not changed
- File download and upload stay, for a fallback or another account.
- Production's back office has no "send" or "pull" of its own.

## Build (8 items)

1. **`EnvLink` entrypoint in `apps/api`.** It's exported beside the default handler, and its three methods reuse the existing import, export and client-list code. The key check and the operator lookup come first. Tests: wrong key refused; unknown or non-serving operator refused; import lands drafts; export returns the file.
2. **`ENV_LINK_KEY`.** It goes in `worker-secrets.sh`, `docs/operations.md` and the security notes. With no key the link is off.
3. **Staging's `PRODUCTION` service binding** in `wrangler.jsonc`. It's staging only, with nothing in local and production.
   - DECISION: local development has no link. It uses files.
4. **Staging API routes:**
   - `POST /api/ops/agents/:id/send` (export, then `PRODUCTION.import`);
   - `GET /api/ops/production/clients`;
   - `POST /api/ops/agents/pull` taking `productionAgentId` (`PRODUCTION.export`, then the existing pull).
   
   All three are audited.
5. **Screens:** "Send to production" with a client picker in the Send up sheet, and "Pull from production" on the stand-in.
6. **MCP:** `agent_send`, and `agent_pull` with `agent`.
7. **Test people on every client, both environments:** the AS8 recipient check for any client's test run, calls included; Try it's setup to add a contact, pick from the client's list, or add a one-off tester for that run, with the external-person notice and tick; the same through MCP (`testPeople`, `confirmExternal`). Its own PR, since it changes invariant 8. Tests: test person sent, anyone else held, external pick refused without the tick. CLAUDE.md invariant 8 updated in the same PR.
8. **Tests and docs:** route tests with a fake binding; `docs/environments-plan.md` and `docs/operations.md` say the link is the default.

Items 2 and 3 are config and CI changes, so they get their own PR (CLAUDE.md). The rest is a second PR.

## Before it works
- You add `ENV_LINK_KEY` as a GitHub secret. I'll generate the value and give you the command; it never goes into chat or a file.
- One production deploy carrying item 1, then staging's.

## For later
- **Production asking staging for a newer version.** Not built: production never calls out, which keeps it simpler to reason about.
- **A per-operator key instead of one shared key.** This would matter once operators outside the owner's team use staging.
