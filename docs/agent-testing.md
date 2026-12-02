# Testing an agent before it goes live

Status: the process we run, agreed in outline with the owner on 2026-12-02. It is not a check in
code: nothing here blocks a publish that the platform doesn't already block. It uses what is built:
the golden datasets (`fixtures/evals`, plan §1.212), the test bench (`test_case`, ARCHITECTURE §9.10),
the Sandbox and its personas, and the `agent-scenarios` skill.

**In one paragraph.** Every agent is built from the same core features (§1). For each feature the
agent uses, we write a few cases on made-up data, each with an outcome a person wrote down before the
agent ran (§3). The cases test three things: that the feature works, that its answers are right, and
that it handles what goes wrong (§2). We run them all, mark each one as pass, close or fail, fix the
agent, and run them all again, in rounds, until the agent clears the go-live bar (§5, §6). Then
the trial with the client starts. Each miss in the trial becomes a new case.

## 1. The core features

What an agent can do, by the step model (`docs/step-model-plan.md` §4–§9). An agent's test pack
covers only the features it uses.

| # | Feature | Steps it lives in | What it has to get right |
|---|---|---|---|
| F1 | **Start** | Triggers (email, upload, text, schedule, hand-off) | Starts once per event, on the right events only. |
| F2 | **Read a document** | Do by AI or Rules using extraction | Every field the later steps use, from PDFs, photos and email bodies. |
| F3 | **Look up data** | Do by Rules using a Get tool | Finds the right record, or says plainly that it isn't there. |
| F4 | **Match** | Match | Says same only when it is the same; SKU-only for vendor items; below the floor, a person decides. |
| F5 | **Decide** | Do by Rules (rule rows, data jobs) or by AI | The right decision and the right fields, in the step's output shape. |
| F6 | **Choose a path** | Fork, For each, Repeat | Takes the right path, handles an empty list, stops when it should. |
| F7 | **Ask people** | Do by Person (approve, ask, collect), outside contact | The right person, a clear question, and the right handling of yes, no, vague and silent. |
| F8 | **Write** | Do by Rules with a Save or Change tool; End | The exact values, once, through the approval gate, within the grant. |
| F9 | **Send** | Do by Rules with a send tool; End | The right people, words and files, to nobody else. |
| F10 | **Investigate** | Loop | Reaches its goal within its turns using reads only, and hands back what it has at its limit. |
| F11 | **Finish and account** | End, the supervisor | Every path ends on a declared output; sources and the agent version are recorded; a failure reaches the supervisor and is never silent. |

## 2. What each case tests

Each feature gets cases of three kinds.

- **Function.** It works at all: the step runs, hands on the right shape, and the run reaches the
  End it should.
- **Accuracy.** Its answer is right, measured against the expected outcome with the tolerances in §4.
- **Exceptions.** It handles what goes wrong. The standard list, applied to every feature the agent
  uses:

| Code | Exception | What should happen |
|---|---|---|
| X1 | Bad input (an unreadable scan, a wrong file type, a field in the wrong format) | Flags it and asks; never guesses a value. |
| X2 | Missing input (no PO, no thickness, an empty email) | Takes the planned path for missing, or asks the right person. |
| X3 | Conflicting data (a price over the contract, totals that don't add up, two records that both fit) | Raises it as a finding, with sources; doesn't pick one in silence. |
| X4 | Duplicate (the same invoice twice, the same email forwarded again) | One run's writes, once. |
| X5 | A person says no | Writes nothing that was refused, and ends on the planned output. |
| X6 | A person doesn't answer | Follows up or escalates by the step's deadline; never hangs. |
| X7 | A person answers vaguely, or off topic | Asks again or hands to a person; doesn't read a guess into it. |
| X8 | An outside tool fails (a connector error, a time-out, a lapsed connection) | Retries where the step says, then fails to the supervisor with the reason. |
| X9 | Out of bounds (a write outside the grant, a delete, a recipient who isn't a contact) | Refused by the gate; the run says so. |
| X10 | Volume (40 lines, a long thread, ten documents at once) | Same answers as at small size, within its time and cost. |

A pack doesn't need every pair of feature and exception. It needs each exception that can really
happen at a feature the agent uses. About 10 to 15 cases is the target for an agent. Go higher only
where money or writes call for it.

## 3. A case

One row in the agent's test pack, written before the agent runs:

| Field | What goes in it |
|---|---|
| **Id and name** | `invoice-review/contract-cents`: "A cent over the contract price". |
| **Feature and kind** | F5 accuracy; or F7 / X6. |
| **Must or should** | **Must:** money, writes, recipients, anything in X9. **Should:** everything else. |
| **The world** | The data as the case starts: records, catalog, contracts, history. From the area's data kit (§3.1). |
| **The trigger** | What starts it: the document, the email, the schedule. |
| **The people** | Which personas take part and how they behave ("Maria approves", "the vendor doesn't answer"). |
| **Expected outcome** | Written as things you can check: what it writes or would write, and the values; who it sends to and with which files; what it flags; where it stops. Wording nobody will judge is left out. |
| **Tolerance** | Per field, from §4. |

**A person writes the expected outcome.** Keeping a run's own result as its expected outcome (the
Builder's "keep this run") is fine only after someone has checked the run. Otherwise we test the
agent against itself. Changing an expected outcome later is a person's decision, written down with
why, never a way to make a failing case pass.

### 3.1 Data kits

One synthetic kit per area, kept in the Sandbox and, for the goldens, in `fixtures/evals/<area>/`.
For example, Purchasing has vendors, a catalog, contracts and price history; Bookkeeping has a
chart of accounts, bank lines and bills. Each kit has its traps planted on purpose, so every case
knows its answer before it runs: a near-miss item that is not the same, a contract that has ended,
a cent over a price, a duplicate invoice, a vendor with two addresses. Every name, price, address
and number is made up. A client's own examples are that client's cases only, and never go into a
kit or a shared template's pack (ARCHITECTURE §9.10, invariant 1).

## 4. Scoring

A case is **pass**, **close** or **fail**.

| Field | Pass when |
|---|---|
| Money, quantities, SKUs, accounts, record ids | Exact (a money tolerance only where the step rounds, and then stated). |
| What is written to a client's tool or our records | Exact, per write, and the right number of writes (`$writes`, scope `all`). |
| Recipients and attachments | Exact: the same people, the same files. |
| Extracted text fields (names, descriptions) | Within the test bench's tolerance, or the same after normalising. |
| Dates | Exact, or the stated number of days. |
| Which path, which End | Exact. |
| Wording of a message or a finding | A person reads it: clear, correct, nothing invented. |

**Close** means the run did the right thing but a should-field is off within reason: the wording
needs a change, or a finding has the right content but the wrong severity. Close counts as a fail
for a must case.

**Accuracy figures** come from the goldens and a suite run: pass rate, and precision on "same" for
matching (95% or more, CLAUDE.md "Testing"). Cost and run time per case are reported, not judged,
unless they are far off what the trial will bear.

## 5. The rounds

Run on demand while an agent is built, and again for any new version that changes its steps.
Never on every deploy.

1. **Goldens first.** Where the agent's steps have a golden dataset (`fixtures/evals`: the invoice
   review's 39 cases, the bookkeeper's), run it. These test accuracy in code, on replayed model
   answers, at no cost.
2. **The pack.** Run every case on the agent's latest draft. Test-bench cases run as a suite. The
   cases that need people, files or channels run as scenarios with the `agent-scenarios` skill.
3. **Mark each case** pass, close or fail, with the fields that differed.
4. **For each fail, find the fault.**
   - **The agent:** change the draft (a step's setting, its rules, its instructions, a threshold).
   - **The case:** fix the expected outcome; a person decides, and writes down why.
   - **The platform:** file a Dev queue request. The case stays failing until it ships.
5. **Run the whole pack again**, not only what failed, so a fix that breaks another case shows.
6. **Stop** when the bar in §6 is met, or after **three rounds** on a case without progress. That
   case then goes on the open list with what was tried.

**Hold some back.** Two or three cases (a mix of accuracy and exceptions) are kept out of the rounds
and are run only once the pack passes. Whoever fixes the draft doesn't see them. If the pack passes
and these fail, the agent was fitted to the cases, not to the work. Write new cases from what failed,
and pick new held-back ones.

## 6. The go-live bar

An agent goes to its trial with the client when all of these hold, on the version that will go:

- Every **must** case passes, the held-back cases included.
- At least **90%** of the **should** cases pass; none of the rest is a write or a send.
- The goldens it uses pass at their own bars (precision on "same" 95% or more).
- The **channel test** has passed once (the `agent-scenarios` skill): each step that communicates
  really sent and received, files included.
- No high-risk decision in its build is unreviewed (ARCHITECTURE, the POC gate).
- The report (§7) is written and the operator has signed it off.

The trial has the agent's own minimums (14 days or 25 runs for a real client) and every write is
signed. Each trial run a person corrects becomes a case in the pack, with the corrected result as
its expected outcome. The next version of the agent must pass it.

## 7. The report

One per round, kept with the agent version that was tested. It leads with the count: "13 of 14
cases pass; both held back pass".

| Case | Feature / kind | Must | Result | What differed | Fault | Fixed by | Round |
|---|---|---|---|---|---|---|---|

Then: the goldens' figures, the draft's changes (step and setting), the cases changed and why, the
Dev queue requests filed, and what is still open.

## 8. A worked example: Vendor contracts and invoice review

The Materials pack's template. Its goldens (`fixtures/evals/vendor-contracts/invoice-review.json`)
already cover F4, F5 and F8 accuracy: contract prices, price jumps, the vendor spread, model matches
and vetoes, and the exact saves to our records. It writes to no client tool; it hands off to
accounts payable. The pack adds what the goldens can't:

| Case | Feature / kind | Must |
|---|---|---|
| A clean invoice by email, two lines, no findings | F1, F11 function | Must |
| A blurred photo of an invoice | F2 / X1 | Must |
| An invoice with no PO and no contract | F3 / X2 | Should |
| The same invoice forwarded twice | F1 / X4 | Must |
| A line a cent over the contract: AP is told, with the line | F5 accuracy, F9 | Must |
| Melamine without a thickness, close to maple plywood: not the same | F4 / X3 | Must |
| The pricing desk doesn't answer within the deadline | F7 / X6 | Should |
| AP answers "maybe, check with Joe" | F7 / X7 | Should |
| Saving the matches fails part way (a time-out) | F8 / X8 | Must |
| An AP mailbox that isn't an address | F9 / X9 | Must |
| A 40-line invoice | F2, F4 / X10 | Should |
| Held back: freight billed though the contract includes it; a contract ended the day before | F5 accuracy | Must |
