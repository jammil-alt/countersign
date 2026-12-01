# AP agents: booking, vendors, master items, nightly catch-up

Owner, 2026-12-01. Four Purchasing templates, built through the back office's MCP server on
staging and tested in the Sandbox client. Each is a template (Purchasing area), copied into the
Sandbox as a client agent for its tests. Two code changes come with them (§5).

## 1. How they work together

| From | To | When | Answer back |
|---|---|---|---|
| A. AP booking | B. Vendor manager | The invoice's vendor matches none of ours | The vendor (ours and its QuickBooks id) |
| A. AP booking | C. Master item manager | Invoice lines new to their vendor | The master item for each line |
| D. Nightly catch-up | C. Master item manager | Bill lines new to their vendor | The master item for each line |
| A person (email) | B. Vendor manager | "Set up this vendor" | A reply to that person |
| A person (email) | C. Master item manager | "Add or find this item" | A reply to that person |

A and D wait for the answer with **Hand off and wait** (§5.1). D skips every bill A already
recorded. Everything lands in the Purchasing area: vendors, vendor items, master items and the
price history that a later price-analysis agent reads.

**Already mirrored from QuickBooks** (no flow needed): vendors (each sync upserts our vendor by its
QuickBooks id) and bills (as transactions, every 15 minutes). **Not mirrored:** vendor items and
master items. QuickBooks items are company-wide, not a vendor's, and are kept only as raw records.
Itemizing a bill into vendor items, master items and prices, account lines included, is D's job.

## 2. Rules the owner set

- **Bookkeeping and items are two separate pieces in one flow.** The QuickBooks bill doesn't wait
  for item matching, and item matching doesn't change the bill.
- **A vendor item matches on its unique id or not at all**: the vendor's SKU, or the QuickBooks
  item when a bill line has one. No near match, no matching on wording. A line with neither goes to
  C and is recorded against its master item with no vendor item.
- **Every line goes to the master data**, account lines included (freight, fees, services, rent),
  not only materials, so spend can be analyzed overall (owner, 2026-12-01). Non-material lines
  fall in the catalog's `other` category, which the model or a person decides.
- **The master list is guarded.** Only C creates master items. C matches wherever it can, checks
  for duplicates before it creates, and has every decision confirmed by a second model, with a
  person deciding when the two disagree. Register lines and Backfill from bills are told to list
  new master items rather than create them (§5.2).
- **A vendor waits for its W-9 and COI** before it is created in QuickBooks: 5 business days, two
  reminders, then a person decides.
- Every write to QuickBooks and every first message to someone outside has approval on
  (invariant 8). Saves to our own records need none.

## 3. The four agents

### A. AP invoice booking (`ap-invoice-booking`)

Trigger: an invoice by email or text (the Sandbox's forwarding address, or an employee).

1. Read the message and each invoice (`inbound.get`, Read a document).
2. Match the vendor (Match: Vendors). No match: hand off to B and wait.
3. Make sure it has what it needs to book: a Repeat (at most 3) of an AI step "what's missing"
   (project, category, anything unclear) and an Outside-contact step asking the submitter on the
   channel they used. Still missing: the bookkeeper decides. The front half of the Sandbox's
   "Employee receipt and invoice coding" agent does this already: reuse it.
4. **Bookkeeping:** the chart of accounts and the projects; AI codes each line to an account,
   project and class; Create bill in QuickBooks (`qbo.bill.create`, approval on).
5. **Items:** for each line, Match: Vendor items (exact, unique id). Hit: its master item. Miss:
   all missed lines in one hand off to C, wait; then a new vendor item for each, mapped to the
   master item C named.
6. Save to records: Register lines (vendor items, master items, prices, the QuickBooks bill id),
   with new master items listed, never created.
7. End: the bill booked and the lines recorded, each a declared output.

### B. Vendor manager (`vendor-manager`)

Triggers: a hand off (from A or D), and an email from the client's team asking to set up a vendor.

1. Match the vendor again (another run may have added it). Found: reply with it.
2. The vendor's email: from the invoice's sender or the request. None: ask the person who asked.
3. Ask the vendor for its W-9 and certificate of insurance by email (Request info or an
   Outside-contact step), with a 5-business-day deadline and two reminders.
4. Read both: legal name, address, tax id (W-9); insurer, limits, expiry (COI).
5. Check: the W-9's name fits the vendor asked for, and the COI hasn't expired. Otherwise, or with
   no answer by the deadline, a person decides (go ahead, wait, or stop).
6. Create the vendor in QuickBooks (`qbo.vendor.create`, approval on); tie it to our vendor
   (`materials.vendor.qbo`; the sync also brings it in within 15 minutes).
7. End: reply to the caller with the vendor, or email the person who asked.

### C. Master item manager (`master-item-manager`)

Triggers: a hand off (from A or D), and an email from the client's team asking for an item.

1. For each line: Match: Master items, semantic. The model sees the shortlist (default 20) and
   decides match or new; a person sees the top 5.
2. Second opinion from a different model on every line (the second-opinion band covers every
   score, not only 70–90%).
3. Both agree: go on. They disagree: a person decides from the top 5 with both picks and reasons.
   A person's answer is learned.
4. New: check for a duplicate first, then create it (`materials.catalog.create_item`, which answers
   the existing item when one has the same key attributes, and refuses a description missing its
   category's required attributes; that goes to a person).
5. End: reply to the caller with each line's master item, or email the person who asked.

### D. Nightly bill catch-up (`nightly-bill-catch-up`)

Trigger: every night (2:00 a.m., the client's time zone).

1. Bills from QuickBooks since the last run that aren't itemized in our records yet (a bill A
   recorded, or one priced before, is skipped). Backfill from bills already does this, priced once,
   with new master items listed (§5.2).
2. The vendor is already ours through the sync: no W-9 run.
3. Lines: as A's step 5 (unique id or nothing; misses to C, wait; new vendor items mapped).
4. Save to records: Register lines; the price history grows.
5. End: a short report of bills read, lines recorded, items added and anything a person must look
   at.

## 4. Who builds what (four sessions, in parallel)

| Session | Builds | Code change | Depends on |
|---|---|---|---|
| 1 | B. Vendor manager | §5.1 Hand off and wait | — |
| 2 | C. Master item manager | §5.2 Guard the master list | §5.1 for its reply |
| 3 | A. AP invoice booking | — | B and C on staging, §5.1 and §5.2 merged |
| 4 | D. Nightly catch-up | — | C on staging, §5.1 and §5.2 merged |

Sessions 3 and 4 build everything else first and wire the hand offs once §5.1 is on staging.
Templates are built through the Mezonas Staging MCP server (`agent_edit`, `agent_step_update`,
`ops_routes` / `ops_call`), then copied into the Sandbox and tested with the `agent-scenarios`
skill. Staging is shared: only session 1 quick-deploys; session 2's change reaches staging when it
merges.

## 5. Code changes

### 5.1 Hand off and wait (session 1)

Today a Hand off starts the other agent's run and the caller moves on; chains stop at three deep.
New: a Hand off can **wait for the reply**. The caller's run pauses at the step (as it does for a
person, with a deadline and what happens with no answer); when the run it started ends, its End's
delivered outputs come back as the step's output, with the run's status, and the caller resumes.
The reply resumes a run, it doesn't start one, so it doesn't count toward the depth limit. The
step's output fields are the target workflow's declared outputs' fields. Files:
`packages/core/src/steps/schema.ts` (HandoffStep), `packages/workflows/src/router.ts`,
`packages/workflows/src/step-model.ts`, `apps/api/src/runs/handoff.ts`, the builder's hand-off
form.

### 5.2 Guard the master list (session 2)

`materials.vendor_items.register` and `materials.backfill-from-bills` create a master item when a
line is new everywhere. Add one input to each to list those lines instead (in `needsPerson` /
`review`), so the caller hands them to C. Default unchanged; A and D set it.
