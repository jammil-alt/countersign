# Putting an agent in a client: one setup list, two sides (design, 2026-11-30)

> **Status (2026-11-30, after the build wave): AS1–AS5 and AS8 are built and merged to `main`
> (on staging, not production); AS6 (#770, draft) and AS7 (#768) are built and wait for review.**
> One list per client agent (`GET /api/ops/agents/:id/setup-list`) replaces the back office's
> readiness views; tools link by code where exactly one usable connection exists; "behind" reads
> the newest version and an unchanged copy is re-copied; Test this version and Publish and start
> the trial (Turn on) sit on the list; the client has "Get <agent> ready" in the portal, with
> Ask Sloan (AS6) and Send to someone else (AS7) on each item; the client's own people count as
> agreeing to email, a test run's sends to its test person go without a click, and the Sandbox's
> trials start at 0 days and 1 run. No migration. What's left is in `docs/open.md` ("Agent
> setup"); the record is `docs/plan.md` §1.250 and §12 below. The clickable mock-up is
> `docs/design/agent-setup.html` (serve the repo root over http and open it; made-up data, wired
> to nothing). It continues `docs/setup-plan.md` (the client's Getting started, built as SU1–SU6)
> for one agent added to a client at any time.

## 1. What it fixes

Setting up the receipt coding agent in the Sandbox (staging, 2026-11-30) took about a dozen steps in
eight places: copy the template, link each connection by hand, set the business area, take template
updates, publish, answer setup questions, record consent, mark employees, a passing test of the
published version, start the trial, 14 days and 25 runs, sign-off. About half had only one right
answer. What got in the way:

- **Linking by hand** when the client has one connected QuickBooks; an old disconnected connection
  offered and picked ("Sample books (Ridgeline Builders) · disconnected"), then "not linked".
- **Internal ids in errors**: "Step 01a2185c-…: no qbo connection is bound", "skill
  custom:step-…@2 not found".
- **Order traps**: "behind the template" shows only once a version is live
  (`updateInfo`, `packages/agents/src/registry/lineage.ts`), so you publish, merge, publish and
  test again; the test box offers only the live version.
- **The area falls to General** when a v5 workflow names no area and uses no pack skill
  (`processArea`, `packages/core/src/owners/areas.ts`).
- **The client's side is out of reach**: Getting started opens only while an intake is open and no
  agent is live, so an agent added later has no path in the portal. Its setup questions repeat what
  the platform already decides ("When do we start writing", "Who signs").
- **Consent and test sends**: the client's own employees need consent recorded by hand; changing an
  address drops email consent (Dana's +dana address); test runs ask an approval click for emails
  that go only to the operator.
- **Four readiness views that disagree**: the draft's validation box, "Before it can start", the
  "Getting it live" card and the setup checklist (plus the connector readiness panel).
- **Noise**: an old "Being built" banner; "Your call 53".
- **The trial's 14 days and 25 runs apply in the Sandbox too.**

## 2. The shape

One **setup list per client agent**, held by the server, read by both sides. Each item says what is
needed, why, who it waits on and what holds it. The back office shows the whole list on the agent's
page ("Get it live"); the client sees their items in the portal ("Get Receipt coding ready"); a
colleague sent some items sees only those. Nothing gates the order on the client's side; the trial
waits for the items marked "before the trial".

| Step | Us (operator) | The client | The platform |
|---|---|---|---|
| 1. Put it in the client | Pick the template and the client, confirm the area | | Copy the template's live version; switch on its packs; link each tool where exactly one connection of that kind is connected |
| 2. Make it theirs (if needed) | Edit the steps, or work on it with the Builder | | Offer a newer template version before anything is published |
| 3. The client's part | Nudge; answer on a call for them to confirm | Connect tools, fill seats, say who sends work in, answer real questions, try it, sign the scope | Link a tool when it is connected; keep both views on the same items |
| 4. Test and start the trial | Test this version; Publish and start the trial | Sign every write on their Desk | Hold every write for a signature |
| 5. Sign-off | Watch the trial | The client admin signs off | Make it live |

What never moves: client isolation (everything is the agent's own client), explicit access (a link
made by code is still a binding row, and the grant, the matrix and the step stay the strictest),
approval on by default (nothing here turns one off), immutable versions (updates and answers that
set a value insert a new version), and the portal never shows a bundle, prompt, model or cost.

## 3. The items

### 3.1 One item

| Field | What |
|---|---|
| `id` | Stable across versions (a client's progress survives a new version), as `definition.setup` ids are today. |
| `side` | `ours`, `client` or `auto` (done by the platform, shown with "change"). |
| `holds` | `publish`, `trial` or `live`: what waits on it. |
| `kind` | `copy`, `area`, `link`, `current`, `checks`, `test`, `connect`, `account`, `seat`, `senders`, `inbound`, `consent`, `question`, `try`, `scope`. |
| `words` | What we need and why, one line each, in the client's words (their tools, their people). |
| `state` | `todo`, `waiting` (on a named person, since when), `done` (by whom, when, how: on the item, in a chat with Sloan, from our call, automatically), `not_needed`. |
| `fix` | Where it is fixed: in the item itself, or one link. |

Stored as today: the client's progress in `agent.stage_state.setup` (operational, never in a
version); items that come from the version in `definition.setup`; the rest derived on each read.

### 3.2 The catalog, in order

| # | Item | Side | Holds | Where it comes from | Filled automatically when |
|---|---|---|---|---|---|
| 1 | Copied from the template | auto | — | The fork | Always |
| 2 | Business area | ours | trial | The template's area, else the areas of the actions it uses | Asked at copy, prefilled; never falls to General |
| 3 | Each tool linked | auto / ours | trial | The version's needs (`requiredConnectors`) | Exactly one connection of that kind is connected; two or more ask; none makes a client `connect` item |
| 4 | Up to date with the template | ours | publish | The draft's base vs the template's live version | A copy with no changes of its own since its base is re-copied as a new version; otherwise the merge is offered |
| 5 | The steps check out | ours | publish | The publish check, by step name | — |
| 6 | Tested on this client | ours | trial | A passing test run of this exact version (ours, or the client's own try if the owner agrees, §10) | — |
| 7 | Connect each tool | client | trial | The version's needs | — |
| 8 | Right company | client | trial | The sign-in account check | — |
| 9 | Each seat (signs, answers, told) | client | trial | The bundle's `people` | "We think" from the intake and the team |
| 10 | Who sends work in | client | trial | The triggers' `from` (relationships, tags) | — |
| 11 | Where work comes in | client | trial | The triggers' channels: the address or number | The address exists; the item asks for one test message |
| 12 | Consent for texts | client | trial | People the agent will text | Email: the client's own employees and users count as agreeing |
| 13 | Real questions | client | trial or live | The template's client-specific questions | — |
| 14 | Try it on a real one | client | — | See it work (§6.2 of setup-plan) | — |
| 15 | Read and sign the scope | client | trial | The scope (O5) | — |

Gone: the generic "When do we start writing into …?" and "Who signs …?" items
(`buildSetupItems`, `packages/core/src/setup/checklist.ts`). The trial answers the first (every
write is signed), the seats answer the second. Versions that carry them skip them by id.

Also holding, as today: a pack not switched on, a required seat nobody fills. Both become items, not
strings.

## 4. The back office

### 4.1 Copy into a client

From the Library (or a template's page): **Copy into a client** opens one sheet.

- The client.
- **Business area**, prefilled from the template.
- **What we'll do for you**, in words: "Link Sandbox Company US 4897 (QuickBooks, the only one
  connected)", "Switch on Purchasing". A kind with two connected connections says "You'll pick
  which one".
- **Then**: "Go to its setup list" or "Work on it with the Builder first" (a build from a template,
  the full Builder conversation for this client).

### 4.2 The agent's "Get it live" list

The client agent opens on this list until it is live (Runs takes over after). It replaces the
validation box, "Before it can start", the "Getting it live" card, the setup checklist and the
connector readiness panel.

- **Header**: where it stands in one line ("4 of 11 done · holds the trial: 3 of ours, 4 of the
  client's") and the one button, **Publish and start the trial**, which says what still holds it.
- **Ours**: items 1–6, each with its state and its fix in place (pick a connection, set the area,
  take the update, open the step that fails, test this version).
- **The client's**: items 7–15 as the client sees them, with who it waits on and since when;
  **Nudge** (Reggie drafts), **Answer on a call** (recorded "From our call: please check" for the
  client to confirm), and the client's own answers with who gave them. We never connect a tool, sign
  the scope or fill a seat that signs.
- **Errors by name**: "Record the purchase (step 4): QuickBooks isn't linked", never an id.
- **The template**: "Template v24 is out (2 changes)" sits in the list before Publish, so nothing
  out of date is published.
- **Test this version**: Try it on the client's data; the item says "Tested" or "Changed since its
  test". Emails and texts to the test people go out without a click.
- **Publish and start the trial**: Turn on's one action (`apps/api/src/lifecycle/turn-on.ts`) for
  every client agent, not only builds: publish, link, activate, start the trial. The trial still
  signs every write. Real clients: 14 days and 25 runs; the Sandbox: 0 days and 1 run.

The client page's Setup tab keeps its board across agents, read from the same items.

### 4.3 Working on it (step 2)

Three ways, all on the client's copy, all making a new draft the list then checks:

1. **Edit the steps**: the workflow builder, as in the lab, with Try it on this client's data.
2. **Revise with the Builder**: one instruction, one draft.
3. **A build from a template**: the Builder's conversation (brief, fit-gap, draft, tests) for this
   client. Its draft joins this list instead of a separate bar.

Changes stay with this client; promote one to share it with the template.

## 5. The client

### 5.1 Getting there

- **An Inbox item** for the client admin: "Receipt coding needs 5 things from you", and a card on
  Home in the same words. Both open the agent's setup list. Works for a first agent or a tenth.
- **The lead's email** (drafted by Reggie, sent by the lead) links to the same place.

### 5.2 The list

"Get Receipt coding ready": the lead's note, then the items one under the other like a short
document, each a question with its answer in place.

- **Each item**: what we need, why, the answer (a picker, Connect, a short answer, a file, a
  confirm), then **Done · Ask Sloan · Send to someone else · Later**. A tick box beside each open
  item, for sending several at once.
- **State**: To do, Waiting on Mark (sent today), Done by Dana, Not needed; and "Before the trial"
  or "Before going live".
- **Next** opens the next open item; nothing gates the order.
- **Done first time round**: the platform's own answers show as "We set this: change".
- **The last screen** (owner, 2026-11-30): what happens next only. "We'll start the trial soon. For
  the first two weeks every purchase waits for your signature on your Desk. Expect the first ones
  tomorrow." The trial starts when we press Start, never by itself.

### 5.3 Who may answer what

- The client admin answers anything, and is the only one who fills a seat that signs, invites
  someone new, or signs the scope.
- A client user answers what was sent to them, and reads the rest.
- A viewer reads.

## 6. Sloan on each item

- **Opens with the item.** "Ask Sloan" opens the chat beside the item, told which item and which
  agent. "What does this mean?" is enough.
- **Knows** only what the portal shows this person: the item's words, the agent's SOP (which steps
  use this seat, what it reads and may change), their team and who may sign, their answers so far,
  the counts from the first look at their tools.
- **Explains**: "The approver signs each purchase the agent drafts, on their Desk. During the trial
  that's every one; from your QuickBooks, about 30 a week. They can send one back with a reason. A
  backup covers when they're away."
- **Offers the options as buttons** (owner, 2026-11-30): "Luis Ortega, backup Dana", "Luis Ortega,
  no backup", "Someone else". A click is the person's own answer: recorded on the item as theirs,
  "chosen in a chat with Sloan". For a seat that signs, only a click by the client admin counts.
- **Hands on**: to the lead, tied to the item, when it can't answer; or drafts "send these to Mark"
  with a Send button.
- **Never**: connects a tool, signs, fills an item without the person's click, loosens anything,
  or shows prompts, versions or cost (invariant 11).
- **New in code**: a read-only setup tool for Sloan (the item, its words, the seat's use in the
  SOP), and an option card in the chat whose click calls the item's own route as the person.

## 7. Sending items to a colleague

Built on the intake's Ask someone else (`portalIntakeAsk`, `apps/api/src/routes/intake.ts`): our
branded email, and an invitation when the person is new.

1. **What**: Send to someone else on one item, or tick several and **Send these**.
2. **Who**: the client's people, team first, then employees in the directory, each saying whether
   they can sign in.
   - Can sign in: picked as they are.
   - An employee with no login: sending invites them as a client user (the client admin only; anyone
     else sees "Ask Dana to invite Mark").
   - Not listed: a name and an email adds them as an employee and invites them (the admin only).
   - A seat that signs goes only to a client admin.
3. **The draft**, written by the platform from the items' words, with room for a note; **Send**.
   From Sloan, the same draft with a Send button.

The email:

> **Dana asked you to help set up Receipt coding**
>
> Hi Mark,
>
> Dana asked you to help set up Receipt coding, the Mezonas agent that codes your team's receipts
> into QuickBooks. It needs 3 things from you, about 10 minutes:
>
> - Connect QuickBooks. You sign in to QuickBooks yourself; we never see your password.
> - Confirm it's the right company.
> - Say who on the team sends receipts.
>
> *(Dana's note, if any.)*
>
> **Open your items**
>
> Questions on any item? Ask Sloan there, or reply to reach Ana, your Mezonas lead.

4. **Landing** (owner, 2026-11-30): the link signs Mark in (or finishes his invitation) and opens
   **his items only**: "Help set up Receipt coding · 3 things", on the first one, each with Done,
   Ask Sloan and Later; then "Thanks. Dana can see it's done."
5. **On Dana's list**: "Waiting on Mark · sent today", then "Done by Mark". After two days without
   progress, **Send again**, and the lead's nudge to-do as today.

HIPAA mode: the email names the person and the client to Resend, as the intake's does (§1.35).

## 8. Rules that change

Each goes in its own PR with its words in CLAUDE.md and ARCHITECTURE.

| Rule | Today | New |
|---|---|---|
| Linking | By hand, per agent | Exactly one connected connection of a kind is linked by code at copy and when the client connects; never a disconnected one. `connectionsToBind` (`apps/api/src/runs/bind-connections.ts`) falls back to a disconnected one and takes the oldest of two: both stop. |
| Email consent | Recorded per contact; a new address needs it again | The client's own employees and users count as agreeing to email, and keep it when their address changes. Outside contacts unchanged. Texts keep recorded consent (10DLC, TCPA). |
| Test sends | Every send in a test asks an approval click | A send in a test run goes out unsigned only when code finds, at send time, that every recipient is a test person. Invariant 8's "Test runs never write" gains this exception. |
| Trial minimums | 14 days, 25 runs everywhere | The same for real clients; the Sandbox defaults to 0 days and 1 run. |
| Area | Set by hand, else from packs, else General | Asked at copy from the template's area; a v5 workflow's actions' areas inform it; no fallback to General. |
| Generic setup questions | Made by code for every write | Gone; seats and the trial cover them. |

## 9. What exists and what's new

| Exists | New |
|---|---|
| Fork, packs switched on at fork, `connectionsToBind`, Turn on | Linking at copy and on connect; Copy into a client sheet |
| The setup checklist (`definition.setup`, `stage_state.setup`, `/api/setup`) | One list endpoint for both sides, items with a side, the derived items (3, 4, 6, 10, 11, 12) |
| Getting started's cards: connect, account check, seats, try, scope | The per-agent list in the portal; the Inbox item and Home card |
| Seats, backups, the SOP | "Who sends work in" and "Where work comes in" items |
| Sloan's chat beside any screen, pass to the lead | Sloan opened with an item; its read-only setup tool; option cards |
| Ask someone else, the branded email, invitations, Nudge | Agent setup items sent in one email, the draft shown first, the colleague's own list |
| `updateInfo`, the merge view (#748) | "Behind" read from the draft's base; re-copy when there is nothing of the client's to merge |
| Labels for steps (`bundleLabels`) | Errors and problems by step name, structured |

No migration is expected: progress stays in `stage_state.setup`, bindings and area are columns
already there. Confirm at each step.

## 10. Steps

Each ends green and can ship alone.

| Step | What | Removes |
|---|---|---|
| AS1 | **The list, read-only.** One endpoint merging the publish check, activation, setup items and connector readiness into items with a side, plus items 4, 10 and 11; the agent page's "Get it live" replaces the four views; errors by step name; the stale build banner gone. | Too many places; disagreeing views; ids in errors |
| AS2 | **Filled in by code.** Linking at copy and on connect (exactly one, never disconnected); hide disconnected connections in the pickers; the area asked at copy; the Copy into a client sheet. | Linking by hand; the wrong connection; General |
| AS3 | **Up to date before publishing.** "Behind" from the draft's base; re-copy or merge offered in the list. | Publish, then find it behind |
| AS4 | **One button.** Test this version; Publish and start the trial through Turn on for every client agent; Sandbox trial minimums. | The test-of-live trap; Versions → Start trial |
| AS5 | **The client's list.** The per-agent list in the portal, the Inbox item and Home card, the last screen; the generic questions gone. | No way in for a later agent; repeated questions |
| AS6 | **Sloan on each item**: opened with the item, the setup tool, option cards. | — |
| AS7 | **Send to a colleague**: several items, the draft, the colleague's own list. | — |
| AS8 | **The rules**: email consent for the client's own people; unsigned test sends to test people. Each with its doc change. | Consent by hand; Dana's lost consent; approval clicks in tests |

## 11. Decided and open

Decided by the owner on 2026-11-30: the eight decisions of the Sandbox write-up (§8 and §10 here);
the client's side is a checklist asked item by item, not a gated wizard; Sloan offers the options and
the client clicks one in; the last screen is what happens next only; a colleague sees only their
items; sending drafts the email with the items listed.

Open for the owner, with the defaults the build wave of 2026-11-30 uses (the owner asked for it
to be built that night; each default is a `// DECISION:` in the code and can be changed):

1. Does a client's own passing try count as the test run the trial needs? **Default: yes**, when it
   is a passing test run of the same version at the client.
2. With two connected connections of a kind, who picks: the client (in the account check) or us?
   **Default: we pick, on the "Get it live" list** (as drawn); the client's pick is left for later.
3. Copy into a client: straight to the list, with the Builder as a choice (as drawn), or always
   through a build from a template? **Default: as drawn.**
4. In the Sandbox, who plays the client: the operator signed in as its admin, or Answer on a call?
   **Default: the operator signed in as the Sandbox's client admin** (no code).
5. #748 merges before AS3. **Default: AS3 is built on `main` and rebased if #748 conflicts.**

## 12. The build wave (2026-11-30)

Built by parallel workers, each in its own branch and draft PR, stacked on this plan's PR so the
plan travels with them. Nothing is merged, marked ready or deployed by the wave; the owner reviews.

| Worker | Steps | Branch (prefix `claude/fervent-hamilton-qszvl8-`) | Starts from |
|---|---|---|---|
| A | AS1 | `as1-list` | this plan's branch |
| B | AS2 | `as2-filled` | this plan's branch |
| C | AS3 | `as3-current` | this plan's branch |
| D | AS8 and the Sandbox trial minimums, generic questions dropped (three PRs) | `as8-consent`, `as8-test-sends`, `as8-sandbox` | this plan's branch |
| E | AS4 | `as4-button` | A's branch |
| F | AS5 | `as5-client` | A's branch |
| G | AS6 | `as6-sloan` | F's branch |
| H | AS7 | `as7-send` | F's branch |

Workers don't edit `docs/plan.md` or `docs/open.md`; each PR carries its plan entry and its "For
open.md" lines, and the coordinator adds them to this branch when the wave ends.

### 12.1 What the wave built (2026-11-30)

Every PR was opened as a draft; the owner merged the plan and eight of the wave's PRs on 2026-11-30, each with CI green,
and `main` went to staging. The workers' `pnpm check` runs here failed only on
`apps/browser`'s Chromium test (no Playwright browser on the build machine), which CI passes.

| Step | PR | Status |
|---|---|---|
| The plan | [#751](https://github.com/jammil-alt/countersign/pull/751) | Merged |
| AS1 The list, read only | [#753](https://github.com/jammil-alt/countersign/pull/753) | Merged; CI green |
| AS2 Filled in by code | [#755](https://github.com/jammil-alt/countersign/pull/755) | Merged; CI green. Linking on connect covers OAuth and no-sign-in tools only |
| AS3 Up to date before publishing | [#757](https://github.com/jammil-alt/countersign/pull/757) | Merged; CI green. "Take vN" is on the lineage line; the list's item links to Versions |
| AS8 Email consent for the client's own people | [#761](https://github.com/jammil-alt/countersign/pull/761) | Merged; CI green |
| AS8 Test sends to the test person | [#762](https://github.com/jammil-alt/countersign/pull/762) | Merged; CI green |
| AS8 Sandbox trial at 0 days and 1 run; generic questions gone | [#763](https://github.com/jammil-alt/countersign/pull/763) | Merged; CI green |
| AS4 One button | [#765](https://github.com/jammil-alt/countersign/pull/765) | Merged; CI green |
| AS5 The client's list | [#766](https://github.com/jammil-alt/countersign/pull/766) | Merged; CI green. Consent for texts (item 12) not on the list |
| AS6 Sloan on each item | [#770](https://github.com/jammil-alt/countersign/pull/770) | Draft, open; merges cleanly onto `main`; CI not run (draft) |
| AS7 Send to a colleague | [#768](https://github.com/jammil-alt/countersign/pull/768) | Open, ready; CI check green. Conflicts with AS6 in 13 files: rebase after AS6 merges |
