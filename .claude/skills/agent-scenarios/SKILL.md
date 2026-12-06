---
name: agent-scenarios
description: Test a Mezonas agent in the Sandbox through the back-office MCP server. Run a handful of scenarios end to end, playing the agent's people by email and text (the Sandbox's personas), answering its approvals as the person, reading each run, fixing the draft and running again, then reporting; or run the channel test, where the real persona sends and receives real email and texts with files at every step that communicates. Use when asked to test, try, exercise or check an agent, or to run its scenarios or channel test.
---

# Agent scenarios and the channel test

Everything goes through the Mezonas MCP server (staging unless told otherwise): its own tools
(`agent_steps`, `agent_edit`, `agent_step_update`, `agent_publish`, `run_get`, `runs_list`,
`inbox_list`, `sandbox_upload`) and the back office's routes through `ops_routes` and `ops_call`.
Work in the **Sandbox** client only. Never answer, approve or message anything in a real client.

## Before you start

1. `whoami`, then find the Sandbox: `clients_list`; it is the client named Sandbox (its routes
   answer `not_sandbox` anywhere else).
2. The agent: `agents_list` with the Sandbox's id. If the agent is a template, fork it into the
   Sandbox first (`ops_call` `opsFork`, previewed with `opsForkPreview`).
3. Read it whole: `agent_steps`. Note every step that waits on a person, sends, or changes a tool.
4. The personas: `ops_call` `opsPersonas` with `params.id` = the Sandbox. Each has a made-up email
   and number and a line on who they are (`whoTheyAre`). Add one the scenario needs with
   `opsCreateContact` (an `example.com` address, a 555-01xx number, `notes` saying who they are
   and how they behave, and consent for the channels), or change one with `opsUpdateContact`.
5. Where messages go: `opsPersonas` answers `delivery`. Both null: messages are **kept** (nothing
   leaves Mezonas), which is what scenarios use. Set: they go to the **real persona** (the channel
   test). Change it with `opsSetSandboxDelivery`.

## Scenarios

**Testing for go-live** follows `docs/agent-testing.md`: the scenarios are the cases in the agent's
test pack that need people, files or channels, each with its feature, exception code, must or
should, and an expected outcome a person wrote before the run. Run the goldens first, keep the
held-back cases out of the rounds, rerun the whole pack after each fix, and report against its
go-live bar (§6).

Otherwise, agree the scenarios with the user first: 3 to 6, each one line saying who starts it, what
happens, and what should come out. Cover the plain case, a missing or wrong input, a person who
says no or doesn't answer, and anything with a file. Then for each:

1. **Set up the data.** A document: `sandbox_upload`. A record: the client's own data routes.
   Nothing invented outside the Sandbox.
2. **Start it** the way the scenario says: a persona writes first (`opsPersonaReply` with `to` =
   the agent's own address or number, or `opsSandboxTestMessage`), or a manual run
   (`opsRunAgent`). Note the run id (`runs_list` if the start doesn't say).
3. **Follow the run.** `run_get` every 30 seconds until it ends or waits (owner, 2026-12-01: 30
   seconds is plenty). A step that waits for hours (a timed wait, a reach-out's escalation): report
   the scenario as waiting at that step instead of polling on.
4. **Play the people.** When it waits:
   - on a persona's reply: `opsPersonaInbox` (`query.contact` = the persona) shows what they got;
     answer in character with `opsPersonaReply` (`answers` = the inbox message's id; files as
     base64 by email; a kept text carries no file);
   - on an approval or a person step: `inbox_list`, then `opsResolveInbox` as the person the
     scenario says (approve, reject, or the answer asked for), with the item's `fingerprint` as
     the list gave it (`ops_routes` with the route shows the body).
5. **Judge the result** against the scenario: the run's end, each step's output and error, what
   was sent to whom (the inbox), and what it would have written (the run's external actions).
6. **Fix and run again.** If a step is wrong, change the draft (`agent_edit` or
   `agent_step_update`; never publish without the user's confirm), then rerun the scenario. At
   most three tries per scenario; then stop and report it as open.
7. **Keep it.** Once a scenario passes, save it as a test case (`ops_call` `opsCreateTest`
   with the Sandbox as `clientId`), so the next round reruns it.

## The channel test

Checks that every step that communicates really sends and receives, files included, both ways,
through our own Resend and Twilio.

1. Set the delivery to the real persona (`opsSetSandboxDelivery`): an address on our inbound
   domain (`in.staging.mezonas.com` on staging) and one of the Sandbox's own Twilio numbers, both
   on a Sandbox contact. Every message to a made-up person then really goes there.
2. Run the agent so each communicating step fires (a scenario that reaches each one).
3. At each such step:
   - **Out:** within a minute or two, `opsPersonaInbox` shows the message with `via: "real"`:
     sent, delivered and received. Check its words, and that each file the step sends is there
     (email: name, type, size and sha256; text: count and type).
   - **In:** answer it with `opsPersonaReply` (`answers` = that message) **with a file**. It goes
     out for real from the persona's address or number. Check the run took the reply and the file
     (`run_get`, and the run's documents).
4. Set the delivery back to what it was.

## The report

One table per run of scenarios, then what changed:

| Scenario | Result | Where it went wrong | Fixed by | Tries |
|---|---|---|---|---|

For a go-live round, use the report in `docs/agent-testing.md` §7 instead (feature, must, fault).

For the channel test, one row per step and direction: sent, delivered, received, parsed, file
intact, and the time each took. Then the draft's changes (step and setting), what is still open,
and anything that needs a person (an account, a key, a decision). Lead with the count: "4 of 5
scenarios pass".
