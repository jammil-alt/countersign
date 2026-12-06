# Test data on staging: seed every integration, read it back like real life

> **Status (2026-12-04): approved, building.** Asked for by the owner on 2026-12-04; D1 to D6
> answered the same day (§11). Built in sections S1 to S8 (§10).

## 0. What the owner asked

"Build a way to feed test data into each system we integrate to where applicable and be able to
pull sample data or make up sample data in the format of other systems using the bridge or
integrations parts we already have. For example push a series of AP invoices into QBO, create
sample transactions in the format of transactions coming from Plaid, or clients and deals from
Zoho. The point is we can then use that bridge to test the integration and the agents. If we need
to test activities in Zoho, we feed activities in and have an agent fetch them through the
integration like it would in real life. Only for staging. Added to all integrations we have now
and as part of the integration process. Usable from the staging MCP so a test can seed data before
triggering runs."

Read as five requirements:

1. **Two ways in.** Where the vendor has a sandbox or test account, push sample data into it.
   Where it doesn't (or we don't have one yet), make the data up in the vendor's own format.
2. **The real path out.** Agents read seeded data through the same connector, tools, sync and
   webhooks as in production. Nothing in an agent or a workflow knows the data is seeded.
3. **Staging only**, with guards that make it impossible in production.
4. **Every integration**, now and as a required step when adding one.
5. **From the Staging MCP**: list, seed and clean up, so a test seeds, triggers a run and checks it.

## 1. What we have today

- **The Sandbox's sample company** (`apps/api/src/sandbox/sample-company.ts`): Ridgeline Builders
  in Mezonas' own records (vendors, people, customers, chart of accounts, items, ten bills), fixed
  ids, insert-only.
- **Ridgeline in the Sandbox's QuickBooks** (`apps/api/src/sandbox/sample-quickbooks.ts`): preview,
  then apply, into the Intuit sandbox company through QuickBooks' own write tools, signed by the
  operator; refused outside the Sandbox (`not_sandbox`) and outside an Intuit sandbox company
  (`not_intuit_sandbox`). **This is the pattern this plan generalises.**
- **A fake per connector** (`packages/connectors/src/<id>/fake.ts`, `testing.ts` for Zoho and
  Podio): full vendor simulators for tests (the fake Plaid keeps a change log for
  `/transactions/sync` and signs webhooks). Every connector takes an injected `fetch`
  (`http.ts`), so a fake can stand in for the vendor without touching connector code. Today they
  are test-only and never in the Worker.
- **Vendor environments** already switch by var: `QBO_ENV`, `PLAID_ENV`, `BILL_ENV` are `sandbox`
  on staging and `production` in production (`wrangler.jsonc`).
- **Sandbox personas** (inbound email and texts through our own webhooks), `sandbox_upload`
  (documents), and the `testkit` connector (`testOnly`).

What's missing: no common shape for "seed this connector", most vendors have no seeding at all,
nothing tags seeded data so it can be removed, and the MCP can't seed.

## 2. The design in one paragraph

Each connector folder gains a **seed driver** (`seed.ts`): named **scenarios** that build records
in the vendor's own format (deterministic, from a seed number and Ridgeline's names), an **apply**
that puts them in, and a **cleanup** that takes them out. A driver applies in one of two **lanes**,
chosen by the connection: **Lane A, vendor sandbox**, writes into a real sandbox or test account
through the connector's own API client; **Lane B, simulated**, writes into a staging-only
**simulated connection** whose `fetch` is answered by the connector's fake, its state kept in our
database. Either way the agent's tool call runs the unchanged connector code against vendor-shaped
answers. Every apply is a **seed set**: tagged on the vendor side with a mark, listed in a ledger,
removable in one call. The back office and the Staging MCP reach it through one set of ops routes,
refused unless the environment is not production and the client is a sandbox client.

## 3. Staging only: the guards

Four independent checks; any one refuses.

1. **Environment.** The seed routes and the simulated connection exist only when
   `ENVIRONMENT !== "production"` **and** `TEST_DATA=on` (a new var, set in `wrangler.jsonc` for
   development and staging only). Off: the routes answer 404 and the simulator is never built.
2. **Client.** Only clients marked sandbox (`tenant.settings.sandbox`, `isSandbox`): the Sandbox
   and clients made for a test. Anything else: 403 `not_sandbox`.
3. **Vendor.** Lane A only against a vendor's sandbox endpoint, checked on the connection
   (QuickBooks: an Intuit sandbox company on the sandbox API, as today; Plaid: `PLAID_ENV=sandbox`
   and the sandbox host; BILL: `BILL_ENV=sandbox`; Zoho: a developer or sandbox `api_domain`;
   HubSpot: a developer test account's portal type; others per driver). Not provable: Lane B only.
4. **MCP.** Production's MCP server never lists the seed tools (same switch as check 1).

Tests prove each refusal (production env, non-sandbox client, non-sandbox vendor, prod MCP
listing). // DECISION: runtime guards, not a separate production bundle (D6).

## 4. Seed sets: tag, ledger, cleanup

- **A seed set** is one apply: client, connection, connector, lane, scenario, its parameters, who
  ran it, when, and a short id (`S-4f2a`).
- **A reference number on everything we seed** (owner, 2026-12-04). Every record carries
  `MZ-SEED-4f2a-0007` (the set and the record's place in it) in a field the vendor shows and
  searches: QuickBooks a bill's or invoice's reference number (`DocNumber`) where it has one, and
  its memo or private note otherwise; Plaid a transaction name prefix; Zoho and HubSpot a
  description or tag; BILL the invoice number or description; files and sheets the file name or a
  column. Reuses `referenceMark`'s idea from `sample-quickbooks.ts`. A person in the vendor's
  screens can see and search what is seeded, and a driver test fails if any record lacks it.
- **Ledger.** Each created record's vendor id is kept on the set, so cleanup removes exactly those
  and never searches by name.
- **Kept until we clean it** (owner, 2026-12-04). A set stays in the vendor until someone
  cleans it: nothing expires or cleans itself, so a multi-agent flow can run over days on the same
  data, each agent reading and changing what the one before it left. Several sets (QuickBooks
  bills, Plaid charges, Zoho deals) can sit side by side in one test client, and `seed_sets`
  lists what is there. A set can be marked **keep**, so "clean up everything" in that client
  passes over it.
- **Cleanup**, when asked, removes the set's records from the vendor (Lane A) or the simulator (Lane B), newest
  first, and marks the set cleaned. Twice is a no-op. A record a person changed since is still
  removed only if the driver can tell it is ours (the ledger id); a vendor that refuses deletion
  (QuickBooks voids or inactivates instead) gets that, and the set says so.
- **Never removed:** anything that was there before (existing staging data and agents, Ridgeline,
  other sets), and Mezonas' immutable history (`raw_record`, `doc_extraction`, runs, `audit_event`;
  invariants 3 and 14). Those stay, tied to the set through the connection. A clean slate is a new
  test client (D4).

## 5. The lanes

### 5.1 Lane A: a vendor sandbox

The driver calls the connector's own API client with the connection's credentials (the same client
the tools use), writes in order (parents first: vendors before bills), records ids, and fires the
vendor's own change notice where the sandbox can (Plaid `/sandbox/item/fire_webhook`,
QuickBooks' webhook follows by itself). Plaid's sandbox can also add custom transactions to a
`user_transactions_dynamic` item (`/sandbox/transactions/create`); unchecked live, so it goes in
`bankfeed/NOTES.md` until a run proves it.

### 5.2 Lane B: a simulated connection

A sandbox client connects **"Simulated <vendor>"** from the back office or the MCP (no sign-in).
The connection's stored credentials carry a signed token (`mzsim.<connector>.<client>.<connection>.<mac>`)
wherever the connector puts its access token. Where test data is on, every connector with a
simulator is built with a fetch that answers any call carrying such a token from that
connection's state, and sends every other call on untouched. The state is the connector's own
fake (`fake.ts`), saved as versioned objects in the Worker's R2 bucket
(`simulated/<client>/<connection>/v<n>.json`), not a table: a connector call has no database
handle of its own (one pooled connection per request). So an agent's write to a simulated Zoho
lands in the simulator and a later read sees it, and tools, sync and the gate run unchanged.
Seeding writes the state directly in the vendor's format, validated by the driver's schema.
Inbound events (a Plaid webhook, `zoho_crm.record.changed`, a QuickBooks change) go through the
real webhook route, signed by the fake as today.

### 5.3 Making data up, and pulling it

- **Scenarios** are code: `qbo.ap_bills` (N bills from Ridgeline vendors, optional duplicates,
  overdue, missing PO), `bankfeed.card_month`, `zoho_crm.deals_pipeline`, and so on. Each takes a
  count, a date window and a seed number, and gives the same records for the same inputs. Names
  and amounts come from Ridgeline (passed in by `apps/api`, so connectors import nothing new).
  Money stays decimal until the vendor's own JSON (invariant 6).
- **Custom records:** an apply can take explicit records in the vendor's format instead of a
  scenario, validated by the driver, so a test can build an edge case.
- **Pull (later, §12):** read a Lane A sandbox into a Lane B set, to replay it without the account.

## 6. Every integration we have now

"Agents read" is what the connector's tools or sync fetch today. Lane A needs an account the
owner opens (§10, S0); until then each connector runs on Lane B.

| Connector | Agents read | Lane A (vendor sandbox) | Lane B | First scenarios |
|---|---|---|---|---|
| QuickBooks (`qbo`) | bills, vendors, invoices, payments, accounts, banking, journal | Intuit sandbox company (have) | fake QBO | AP bills, AR invoices and payments, vendor list, bank and card purchases |
| Bank feed (`bankfeed`, Plaid) | accounts, transactions, sync webhook | Plaid sandbox (confirm keys on staging) | fake Plaid | a month of card charges, deposits, pending then posted |
| BILL (`billcom`) | bills, vendors, payments | BILL sandbox org | fake BILL | AP bills with documents, scheduled payments |
| Zoho CRM (`zoho_crm`) | Leads, Contacts, Accounts, Deals, notes; change events | Developer Edition org | `fakeZoho` | clients, accounts and deals, a pipeline |
| HubSpot (`hubspot`) | records, notes, tasks | developer test account | fake HubSpot | contacts, companies, deals |
| Odoo (`odoo`) | partners, leads, orders, invoices, activities | trial or self-hosted db | fake Odoo | sales and purchase orders, activities |
| Podio (`podio`) | apps, items, comments | free org | `fakePodio` | jobs app items |
| Ramp (`ramp`) | card transactions, users | Ramp sandbox, if offered | fake Ramp | card spend with and without receipts |
| Google Drive, OneDrive | files in our folder | test Google and Microsoft accounts | fakes | invoice PDFs from `fixtures/invoices` |
| Google Sheets, Excel | rows of picked sheets | same test accounts | fakes | price lists, job logs |
| Google Calendar, Outlook Calendar | events, free/busy | same test accounts | fakes | a week of appointments |
| Desktop (`desktop`) | files, closed .xlsx | none (a computer) | fake desktop | folder of files, a workbook |
| Upload and email forwarding | documents | our own inbound domain | n/a | AP invoice PDFs as forwarded mail (extends `sandbox_upload`) |
| Texts, WhatsApp, voice (Twilio, Meta, ElevenLabs) | inbound messages and calls | Sandbox personas (have) | fakes | a batch of inbound texts or calls from personas |
| Slack, Teams, Google Chat, Gmail, Outlook, Resend, LinkedIn | nothing (send or post only) | n/a | n/a | exempt: seeding has nothing to feed; delivery tests stay with personas |
| Search Console, Bing Webmaster | search figures | none (Google's data) | fakes | 90 days of queries and pages |
| Webhook (`webhook`) | inbound events | our own endpoint | n/a | signed events from a sample source |
| Hacker News, Website, Browser | public pages, our site, website logins | n/a | n/a | exempt for now: public data or §12 |

## 7. The Staging MCP

Five tools, listed only where seeding is on (§3), over the routes `/api/ops/clients/:id/seed`,
`/seed/simulated`, `/seed/sets` and `/seed/cleanup`:

- `seed_catalog`: per connector, its scenarios, parameters, and which lane each of the client's
  connections offers. Read.
- `seed_simulated`: connects a simulated vendor in a sandbox client.
- `seed_apply`: client, connection, scenario (or records), parameters. Answers the set's id, what
  it made, and the vendor ids. Optional `keep: true` leaves it out of "clean up everything" (§4). Optional `notify: true` fires the vendor's change event, so a
  workflow's trigger starts as it would in real life.
- `seed_sets`: the client's sets, with status and counts. Read.
- `seed_cleanup`: one set, or every open set of a client. Answers what it removed and what it
  could only void.

A test then reads: make a test client, connect "Simulated Zoho", `seed_apply`
`zoho_crm.deals_pipeline`, trigger the agent (or wait for the change event), check the run with
`run_get`, `seed_cleanup`. The same routes are `ops_call`-able and get a small panel on the
Sandbox's connection page (the existing "Fill the sample company" moves there).

## 8. Part of adding an integration

- **The rule** (added to `CLAUDE.md` and `docs/connectors-plan.md` §8): a new connector ships with
  `seed.ts` (at least one scenario per entity its read tools return, apply and cleanup), its fake
  usable as a simulator, and a `NOTES.md` line on its sandbox (has one, how to get it, what the
  guard checks).
- **When a connector changes** (owner, 2026-12-04): a PR that adds a read to a connector adds its
  seed scenario in the same PR, so seeding never falls behind what agents can fetch.
- **Enforced by a test** in `packages/connectors`: every registered connector has a seed driver or
  sits in an exempt list with a reason (send-only, public data). Each driver's scenarios round-trip:
  build, apply to its fake, read back through its own read tools, same records.

## 9. Test approach (to agree with the owner)

- **Unit**, per driver: same inputs give the same records; apply then the connector's read tools
  return them in its format; cleanup leaves the fake as it was before; a mark on every record.
- **Guards**: one test per refusal in §3 (production environment, `TEST_DATA` off, non-sandbox
  client, non-sandbox vendor, production MCP tool list).
- **API**: the ledger, cleanup twice, nothing outside the set touched (a pre-existing record in the
  fake survives).
- **Staging, through the Staging MCP**, per section: a new test client "Seed test <date>"
  (sandbox-marked), simulated connections, seed, run a copy of a Sandbox agent made in that client,
  check the run read the seeded records through its tools, clean up, check the vendor is back as it
  was. Lane A once per vendor on its sandbox account, adding tagged records next to what's there
  and removing only those. **No existing staging client, agent or record is edited or removed.**

## 10. Build order

Sections follow `docs/environments-plan.md`'s shape: one PR each, merged when CI and an Opus review
are green. Model per section: Opus plans and reviews; Opus builds where the guards or a migration
decide safety.

| # | What | Files | Model |
|---|---|---|---|
| S0 | Owner: open the sandbox accounts (Zoho Developer Edition, HubSpot developer test account, BILL sandbox, Podio, Odoo trial, Google and Microsoft test accounts; Ramp if it offers one) and confirm Plaid sandbox keys on staging | none | owner |
| S1 | Migration 0115: `seed_set` (tenant, connection, connector, lane, scenario, params, ref, ledger, status, keep); RLS forced. Own PR (#1019) | `packages/db` | Opus |
| S2 | Framework: `SeedDriver`, references, a seeded random, simulated connections and their fetch; guards and `TEST_DATA` (#1021) | `packages/connectors/src/seed.ts`, `apps/api/src/seeding/`, `apps/api/src/platform.ts`, `wrangler.jsonc` | Opus (safety) |
| S3 | Routes and MCP tools: catalog, apply, sets, cleanup; audit rows | `packages/core/src/api`, `apps/api/src/routes`, `apps/api/src/mcp/ops-tools.ts` | Sonnet |
| S4 | QuickBooks (folds in `sample-quickbooks.ts`) and Plaid, both lanes: proves the design end to end | `qbo/seed.ts`, `bankfeed/seed.ts` | Sonnet, Opus review |
| S5 | Zoho, HubSpot, BILL, Podio, Odoo, Ramp | their `seed.ts` | Sonnet |
| S6 | Files, sheets, calendars, desktop | their `seed.ts` | Haiku |
| S7 | Inbound: forwarded documents, texts and calls from personas, webhook events, search figures | `upload`, `messaging`, `voice`, `webhook`, `gsc`, `bing_webmaster` | Haiku |
| S8 | The rule and its test (§8), back office panel, docs (`operations.md`, `open.md`, `README.md`) | `packages/connectors`, `apps/web`, `docs/` | Sonnet |

S1 and S2 first, then S3 and S4 together, then S5 to S7 in parallel, S8 last. Staging checks
(§9) close each section.

## 11. Decisions for the owner

- **D1. Seeding writes straight to the vendor, not through external actions.** Seed sets write
  and delete in our own sandbox accounts through the connector's API client, audited and
  ledgered, without `external_action` or approvals. Agents still never delete (invariant 8 is
  unchanged for agents). *Recommended:* cleanup needs delete, and these are our own test accounts
  in sandbox clients only. *Instead:* keep `sample-quickbooks.ts`'s way (operator-signed external
  actions, no delete; cleanup voids or inactivates). Either way the data is saved in the vendor's
  sandbox account itself, where agents read it; D1 is only about whether seeding goes through
  approvals. **Agreed** (owner, 2026-12-04): write directly.
- **D2. Where seeding is allowed:** sandbox-marked clients only (the Sandbox and clients made for
  a test). **Agreed** (owner, 2026-12-04), with a reference number on every seeded record (§4).
- **D3. One call on the MCP** for `seed_apply` and `seed_cleanup` in sandbox clients (no two-step
  confirm), so a test can seed unattended. *Recommended:* the guards in §3 already hold it to test
  data, and cleanup only removes its own ledger. **Agreed** (owner, 2026-12-04): a test creates
  data, feeds it and runs without an approval at each step. Seeding needs none; the agent's own
  approvals in the Sandbox are answered by the test as the person (`opsResolveInbox`), as the
  `agent-scenarios` skill does today, so the whole test runs unattended.
- **D4. Cleanup leaves Mezonas' history.** Synced `raw_record`s, runs and audit rows from seeded
  data stay (invariants 3 and 14); a clean slate is a new test client. **Agreed** (owner,
  2026-12-04), and seeded data stays in the vendor until we clean it, so multi-agent flows can be
  tested on it (§4).
- **D5. No connector changes now** (owner, 2026-12-04). Seeding covers what each connector reads
  today; Zoho activities were an example, so Zoho stays on Leads, Contacts, Accounts and Deals.
  Whenever a connector is changed to read something new, the same PR adds its seed scenario (§8).
- **D6. Simulators ship in the Worker.** The fakes move from test-only into the Worker bundle,
  unreachable in production by §3's guards. **Agreed** (owner, 2026-12-04).

## 12. For later

- Pull a Lane A sandbox into a Lane B set, to replay it without the account.
- Scenario packs per business area (a month of purchasing across QuickBooks, Plaid and email) that
  seed several connectors as one set.
- Website-login simulation for the browser connector (fake sites).
- Model-written scenarios from a sentence ("ten bills, two duplicates"), checked by the driver.
