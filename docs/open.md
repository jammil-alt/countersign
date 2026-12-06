# What's open

The one forward plan: everything still to do, by area, with the **To do** list on top in priority
order. Updated 2026-11-26, after a scrub of every plan document against the code (`docs/README.md`
lists each document and its status). The plan documents and `docs/plan.md` stay the record of what
was built and why; this page says only what is left.

How to keep it (CLAUDE.md, "Nothing left for later goes unrecorded"): each PR adds a line here for
what it leaves for later and ticks or removes what it finishes. Item ids (P1, K1, S1, M2, D4, A2…)
are kept because other documents cite them.

Marks: **[code]** a PR, **[owner]** a step only the owner can take (an account, a key, a
setting), **[decision]** the owner's call, **[check]** a look on staging or against a live service.

## To do

Now:

- [ ] **A full-access Resend key on staging** [owner]. Staging's `RESEND_API_KEY` can only send,
  so setting up a client's email (a domain and its own sending key) is refused (Sentry
  MEZONAS-API-Q). Make a Full access key in Resend, put it in the `staging` GitHub environment as
  `RESEND_API_KEY`, and redeploy; production needs the same kind of key.
- [ ] **Why production's second step fails to set up** [check]. Since 2026-11-26 every try at
  `POST /api/auth/second-factor/setup` on app.mezonas.com answered 502 `code_service_failed`
  (Sentry MEZONAS-WEB-B). Production's build (`269a3b70`) hides the cause; `main` reports Twilio's
  status and code (or the exception) to Sentry, so the next production deploy shows it. Likely the
  production Twilio Verify keys (`TWILIO_VERIFY_API_KEY_SID`, `_SECRET`) or the codes subaccount.
- [ ] **Every key in production** [owner]. GitHub → Settings → Environments → `production`, then
  Actions → Deploy → production to copy them into the Worker (`docs/operations.md`, "Worker
  secrets"). Which are already there can't be seen from a session; check the list against it.
  - For clients now: `WORKOS_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` (dictation),
    `RESEND_API_KEY` and `RESEND_WEBHOOK_SECRET` with the variables `RESEND_FALLBACK_DOMAIN` and
    `RESEND_FALLBACK_DOMAIN_ID`, `SENTRY_DSN_API` and `SENTRY_DSN_WEB`,
    `TWILIO_VERIFY_API_KEY_SID` and `TWILIO_VERIFY_API_KEY_SECRET` (done 2026-11-18, A2),
    `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
  - As each provider goes live (§9): `QBO_CLIENT_ID`, `QBO_CLIENT_SECRET`,
    `QBO_WEBHOOK_VERIFIER`; `PLAID_CLIENT_ID`, `PLAID_SECRET`; `STRIPE_SECRET_KEY`,
    `STRIPE_WEBHOOK_SECRET`; `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`; `ELEVENLABS_API_KEY`,
    `ELEVENLABS_WEBHOOK_SECRET`; `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID`,
    `META_WEBHOOK_VERIFY_TOKEN`; `OUTLOOK_*`, `RAMP_*`, `HUBSPOT_*`, `ZOHO_*`, `PODIO_*`, `SLACK_*`
    (client id and secret each); `GOOGLE_CHAT_SERVICE_ACCOUNT`, `GOOGLE_CHAT_PROJECT_NUMBER`;
    `GOOGLE_PICKER_API_KEY`, `GOOGLE_PROJECT_NUMBER`; `BILL_DEV_KEY`; `MFA_TWILIO_ACCOUNT_SID`,
    `MFA_TWILIO_AUTH_TOKEN` (the code service, browser logins); optional `XAI_API_KEY`,
    `GEMINI_API_KEY`.
  - Not copied by `deploy.yml` yet [code, one CI PR]: `ONEDRIVE_CLIENT_*`, `EXCEL_CLIENT_*`,
    `OUTLOOK_CALENDAR_CLIENT_*`, `TEAMS_BOT_*`, `LINKEDIN_CLIENT_*`.
  - Never by hand: `ENCRYPTION_KEY`, `WORKOS_COOKIE_PASSWORD`, `OAUTH_STATE_SECRET`,
    `MFA_ENCRYPTION_KEY` (generated in Cloudflare on deploy; never replace `ENCRYPTION_KEY`).
- [ ] **SSO in WorkOS production** [owner]. WorkOS → Production: Google and Microsoft sign-in on
  (Authentication → Social login) with Mezonas' own OAuth clients, not WorkOS's test ones;
  enterprise SSO (SAML or OIDC) set up per client organization when a client asks, in that
  organization's settings. SSO sign-ins skip our second step (`SECOND_FACTOR_EXEMPT_METHODS`);
  Google and Microsoft sign-ins don't. Same pass: session length and idle timeout (the item below),
  branding, and A3 (§1.2).
- [ ] **WorkOS session length for the Claude connector** [owner]: in WorkOS, staging and
  production, a session length long enough for unattended tests (it is the Claude connection's
  outer limit; ours ends it after 2 hours without a call) and an idle timeout of at least 2 hours
  (`docs/plan.md` §1.120, 2026-12-01). Browsers stay at 12 hours and 30 minutes by our own cookie.
- [ ] **Finish production after today's deploy** [owner]: approve the Claude connection to
  production, install the platform templates, each client's Sloan, the Mezonas client, Email
  Routing for `in.mezonas.com`, then the sign-in checks and WorkOS multi-factor off (§1.1).
- [ ] **Apple Developer Program** (organisation, D-U-N-S for Twelve Thirty-Four) [owner]: gates the
  iPhone build and push (M3) and the Mac app's signing (D5). Start first: approval can take days.
- [ ] **Phone app, accounts** [owner]: an Expo account, `eas init`, `EAS_PROJECT_ID` (M2); a
  Firebase project for Android push, its `google-services.json` and FCM key (M4).
- [ ] **Phone app, code** [code]: `deploy.yml` copies `MOBILE_SIGNIN`, `MOBILE_PUSH` and
  `EXPO_ACCESS_TOKEN`, with Expo's enhanced push security on (M6); universal and app links in
  place of `mezonas://` before production (M8); the evidence panel on the phone's Desk (M11).
- [ ] **Phone app, on staging** [check]: development builds on an iPhone and an Android phone,
  then M5's checks and A8's phone approval of a sign-in.
- [ ] **Phone app, decisions and store** [decision]: M7, M9, M10 and A9; the store listing and
  TestFlight testers.
- [ ] **Desktop app, signing** [owner]: the Apple Developer ID (Mac, notarised) and Azure Trusted
  Signing or an OV certificate (Windows) (D5).
- [ ] **Desktop app, updates** [code, own PR]: an R2 bucket behind `downloads.mezonas.com/desktop/`
  (what `electron-builder.yml` already points at) and a release workflow that builds on macOS and
  Windows runners and uploads there (D6).
- [ ] **Desktop app, on a Mac and a PC** [check]: run it against staging with `MOBILE_SIGNIN=on`
  and check `packages/connectors/src/desktop/NOTES.md` (D4).
- [ ] **Desktop app, code and decisions**: removing a phone also ends that person's desktop
  sessions (D7) [code]; a screen listing a client's computers (D9) [code]; the owner's review of
  §1.151's decisions (D1) [decision]. D8 is the next version, not the finish.
- [ ] **The Sandbox texts under Twelve Thirty-Four's approved campaign** [check] (owner, 2026-12-06):
  after the deploy, run `opsTwilioShareTexting` on staging's Sandbox from Twelve Thirty-Four's
  client, then text a test person and reply. The number transfer is unchecked against live Twilio
  (`transferNumber`); staging and development only.

Next:

- [ ] **Short addresses: the address name ignores a pack's or an action's area** [code]
  (`docs/plan.md` §1.260): `agentAddresses` uses the agent's row and its live version's declared
  area only, so an agent whose area comes from a pack can show its name over General's owner. Cosmetic.
- [ ] **The buyer on staging**: P1–P5 [owner], then build it in v5 and run the done-when (§3).
- [ ] **Agents across staging and production** [code, decision] (`docs/environments-plan.md`,
  `docs/plan.md` §1.258; built E1 to E6, #973; the first send-up is still to run). Left, from the
  PRs that built it:
  - [ ] The owner's D1 to D5 [decision].
  - [ ] Turn `AGENT_FLOW_LOCK=on` in production in its own config PR; first finish or stop open
    production builds, and walk `wrangler dev` with the flag and a 15-minute staging window (`agent_edit`
    refused, `agent_step_update` allowed) [code, check] (#990).
  - [ ] Production's MCP instructions still advertise Builder tools; platform seeds and pack template
    installs are code and are not held by the flag [code] (#990).
  - [ ] Send up: a client agent whose shared skill was edited on staging is refused
    (`shared_skill_differs`); the skill goes up through its template first, which is stricter than
    the plan's §6 [decision] (#997).
  - [ ] Send up: a new Loop can't publish in production until its test set exists there; carry a
    Loop's made-up cases in the file [code] (#997, #998).
  - [ ] Send up: a new client agent lands unbound; its connections, channels and grants are set by
    hand before the group publish; bind a connector where the client has exactly one usable
    connection [code] (#997).
  - [ ] Send up: an explicit send-up id grouping an import's drafts, instead of the caller listing
    them for the group publish [code] (#997).
  - [ ] What doesn't travel yet: automations (an agent using one is refused), report template
    assets (R2), browser scripts with a templated site or name or no published version
    [code] (#991, #996).
  - [ ] Export with `only` leaves the rest of the group out of the file, so the importer can't check
    against it [code] (#996). A "live only" notice for a draft-only agent exported without `drafts`
    [code] (#996).
  - [ ] Browser script `{text}` and examples, and `emailIntake.senders` and `permissions.approver` ids,
    can leave in a file; the pull swaps them on staging, the export doesn't strip them [code]
    (#996, #999).
  - [ ] Import by link: a Worker fetching an export's `downloadUrl` gets 522 (staging test,
    2026-12-03, `/mnt/project-files/environments/staging-sendup-test-2026-12-03.md`); pass the
    file inline until the link path works (same-zone fetch, or a service binding) [code] (#997).
  - [ ] Import refusals: no `clientId` answers `import_refused` instead of `client_required`;
    `agent_publish`'s preview of an import draft shows no refusal until the publish itself [code]
    (#997).
  - [ ] Pull: the stand-in is not logged in Sales (not made through `opsCreateClient`) [decision];
    browser scripts for a site with no stand-in browser login are named but not landed; a
    schedule's `off` flag is lost if its trigger is edited in the stand-in; no slow-link test of
    the fetch timeout; pulling a template group, or a version other than live [code] (#999).
  - [ ] Bring in agents shows "Here" and "The file", not the source environment's name; show the
    workflow chart for a landed draft as the template update merge does [code] (#998).
  - [ ] Test case from a run: a document trigger's lookalike has no document file (needs a made-up
    Sandbox document); cross-value consistency is asked for in the prompt, not checked [code]
    (#988).
  - [ ] Check on staging: a Worker fetching its own origin for an import `url` (not tried); a
    send-up and a pull end to end between the two environments [check] (#997, #987).
  - [ ] `clampApprovals` takes a "does this step write" function so a staging approval added to a
    read step isn't dropped [code] (#991).
- [ ] **The pack templates rebuilt in v5** [code]: every pack ships none since #707 (§2).
- [ ] **AP agents** [code]: five Purchasing templates (AP intake, Nightly catch-up, Item pricing
  analyst, Master item manager, Vendor manager), Hand off and wait, and the master-list guard
  (`docs/ap-agents-plan.md`). Built and on staging; what's left:
  - Day, hour, month and load units: a fluent review of their words (#855).
  - Five-agent rebuild on staging (2026-12-01 evening, `docs/ap-agents-plan.md` §0): 4 of 5 scenarios
    pass; new vendor with new items passes in two runs, not one. Left:
  - Item pricing analyst: no path when the invoice's totals don't add up as read (record_purchase
    `not_ready`); check-prices fails the run instead of waiting on the reading's review or skipping.
  - Item pricing analyst: the bill path (no invoice) records amounts only and has no price check.
  - AP intake: asks the vendor again when the vendor answers about project or purpose; that question
    belongs to the client's team or the bookkeeper. Also asks when the message already gives the purpose.
  - Invoice reading: a "Delivery, per load" line is read as freight, so a per-load unit never reaches
    the Master item manager; a pack unit (BX) on an item stocked in "each" has no conversion rule.
  - Nightly catch-up: paused in the Sandbox with a 19-bill backlog until the owner sets how far back
    it reads [decision].
  - DQ-006, rest: a confidence per field, the document's kind, reading once per document and field
    set, and a tax id kept out of logs and summaries (needs a decision on how a step marks a field
    secret) (#841).
  - Catch-all QuickBooks items ("Materials") act as one vendor item once answered [decision]:
    which QuickBooks items count as a unique id (#838).
  - Vendor items made before #838 have no QuickBooks item, so their bill lines are listed for the
    Master item manager once per vendor and QuickBooks item until answered.
  - Staging test, 2026-12-01: 9 of 10 scenarios pass (templates: Vendor manager v9, Master item
    manager v22, AP booking v14, Nightly v7). Left: a night with only already-recorded bills, once the
    Master item manager finishes the first night's 50 lines; scenarios not yet saved as test cases.
  - Master item manager: names hardware by brand and model only ("Hafele 28204712 nickel"), so later
    second opinions point every nickel item at it, and asks a person on most lines with no brand.
  - Master item manager: a billed unit like "per load" becomes "each" on a new `other` item.
  - Master item manager: a refused create ("hardware needs a model") goes through the area owner's
    retry instead of straight to asking for the detail.
  - AP booking: freight, surcharges and tax aren't in the invoice reading's lines, so they never reach
    the master data (the owner wants all spend there).
  - AP booking: a second invoice from the same sender while her first conversation is open can't ask
    her ("already waiting"); it uses its 3 rounds and goes to the bookkeeper.
  - Vendor manager: started by a hand-off, the vendor goes to QuickBooks without its email.
  - Vendor manager: the person-decision title lists every possible reason, not the actual one.
  - Vendor manager: check the W-9 entity type on a real W-9 (an LLC read as C Corporation on a test PDF).
  - Staging test round 3, 2026-12-02 (fixes #932–#938, #940). Left:
    - House-brand hardware with no model number (Keystone bar pulls, cam locks) is refused by
      create_item: let the vendor and its SKU stand in for brand and model [decision].
    - AP intake's fixes (net credits, the "Already booked" check, a cleaner summary) are on the
      Sandbox copy only (v18–v20): publish them to the template [decision].
    - Master item manager's "Ask which it is" without the second opinion's raw id: drafts (template
      v29, Sandbox v16), not published.
    - A stain's colour kept in its item (#935) is checked with a fake model only: confirm on the next
      real run.
    - Contact steps (#923): one that waits its turn behind another conversation should count its
      deadline from when it first waits.
    - An area owner's ask should go to a person, not back to whoever sent the file (#927).
    - The Item pricing analyst ends "succeeded" with lines still waiting on a person (`needsPerson`).
    - `sandbox_upload` once answered "internal: something went wrong" for a 25 KB JPEG; not reproduced.
- [ ] **Contract at vendor onboarding** [code]: the Vendor manager on staging asks for the contract
  (optional) with the W-9 and COI, then Read a vendor contract and Save to records with approval;
  waits on #890 (migration 0110) and #891 reaching staging (`docs/plan.md` §1.253).
- [ ] **Rate rules on flat invoices** [code]: an invoice not read by work order still takes its
  conditions from each line's wording; a premium billed as its own line is checked only on work-order
  invoices (`docs/plan.md` §1.254, §1.255).
- [ ] **The Invoice review and Billing agents** [check]: live in the Sandbox on staging (2026-12-02;
  Invoice review v4 in its trial, Billing v9), run end to end on the owner's six test invoices and
  compared with the answer key. Left: rerun the six after the Cobalt and billing fixes and compare
  again; link Redline's and Cobalt's vendors to an organization with an email contact in the
  Sandbox's directory, so the issues reach the vendor [owner]; Billing's notice names no invoice
  number (`{{trigger.invoiceNumber}}` in its end) (`docs/plan.md` §1.256).
- [ ] **ATMs a vendor's invoice can't tell apart** [decision]: with no serial or asset tag on the
  invoice, a site's same-model ATMs that bill differently go to a person; ask the vendor for the tag
  or serial, or decide a default (§1.256).
- [ ] **Asset lists over 1,000 rows** [code]: Google Sheets reads 1,000 rows a call; a longer list
  needs reading in ranges before Match to a table (§1.256).
- [ ] **A service contract's items need master items** [code]: its prices save only onto master items,
  so the agent hands the unplaced rows to the Master item manager, then saves again (§1.255).
- [ ] **Read a service invoice on the live model** [check]: the 20-page test invoice is about 30,000
  output tokens in one call; try it on staging and split by pages if it runs long (§1.255).
- [ ] **Service lines reach the master list** [check]: the catalog's own rules are for millwork, so a
  service line ("Labor weekend") is placed by a person or the Master item manager the first time; try
  it with the owner's field-service contract on staging (§1.254).
- [ ] **Clickable things look clickable in the phone and desktop apps** [code]: the web app's
  pass is `docs/plan.md` §1.251; `apps/mobile` and `apps/desktop` were not scrubbed, and their
  Desk shows no item summaries yet.
- [ ] **Autonomy sign-off on Go live** [decision]: the owner asked that "the autonomy tab" be signed with the scope;
  no per-agent autonomy setting exists yet (only per contact), so nothing is signed (`docs/plan.md` §1.252).
- [ ] **Builder conversation on a typed list** [code]: on Check the steps for a list typed by hand, Build it drafts from
  the list's words, not the Builder conversation's own draft; the conversation can't take attachments on a turn;
  "Back to the description" drops attached files (§1.252).
- [ ] **New strings need a fluent review** [check]: de, es, fr, it and pt-BR for the go-live checklist and steps,
  area descriptions, the notes hint, Same as phone and the reject reason (§1.252).
- [ ] **Account consistency across bills** (QA2 WR7) [code]: the same items coded to different accounts on two bills.
- [ ] **About tab's skill list** [code]: `skillNamesOf` lists `definition.skills`, more than the steps use and the header counts.
- [ ] **Vendors' clients** [code]: Security > Vendors can't tie our own mail, push or the MCP connector to a client.
- [ ] **Run item summaries in the client's language** [code]: written in English for now
  (`apps/api/src/runs/item-summaries.ts`, `docs/plan.md` §1.251).
- [ ] **Receipts into QuickBooks** (owner, 2026-11-30; the receipt template's first live run on
  staging booked one expense with every receipt line). `qbo.purchase.create` and
  `qbo.bill.create` now take `detail` (`itemized`, `by_category`, `single`;
  `packages/connectors/src/qbo/line-detail.ts`) and a purchase its `docNumber`. What's left:
  - [ ] Ask each client how much detail they want on the setup list ("How much detail on
    receipts in QuickBooks?") and set the booking step from the answer; today the template's step
    sets it [code].
  - [ ] Booking and attaching the receipt are two approvals per receipt; show them on one card
    [code].
  - [ ] A merchant that isn't a QuickBooks vendor is booked with no payee; creating the vendor
    (another approved write) is the owner's call if wanted [decision].
  - [ ] Texted photos are filed and a person's texts are held a minute and released as one run
    (`apps/api/src/triggers/text-hold.ts`); an iPhone's HEIC photo is converted to JPEG only
    with Cloudflare Images bound as `IMAGES` in `apps/api/wrangler.jsonc` (staging and
    production), refused until then: turn Images on for the account, then bind it [owner, then
    code].
  - [ ] Staging's own mail domain, `mezonas-staging.com` (owner buying it, 2026-11-30): once its
    Email Routing catch-all sends to `mezonas-staging`, switch staging's `EMAIL_FORWARDING_DOMAIN`
    and `AGENT_EMAIL_DOMAIN` (and `apps/mfa`'s) to `in.` and `agents.` on it, so no staging
    address needs its own rule (`docs/operations.md`, "A Sandbox agent's address on staging")
    [owner, then code].
- [ ] **Agent setup** (`docs/agent-setup-plan.md` §12.1, `docs/plan.md` §1.250): AS1–AS8 merged
  2026-11-30 (#751, #753, #755, #757, #761, #762, #763, #765, #766, #768, #770). What's left:
  - [ ] An invited colleague (AS7) joins as a client user who signs (a reader can't answer an
    item) and sees only the agent whose items they were sent; whether they should be able to
    approve that agent's writes too (`apps/api/src/setup/send.ts`) [decision].
  - [ ] The Inbox's sidebar count leaves out the "<agent> needs N things from you" item at the
    top of Waiting on you, so it can read 0 while setup waits on the admin [code].
  - [ ] Ask Sloan is hidden for a client user limited to some agents (AS6, §1.122), so a colleague
    invited by AS7, limited to one agent, gets none; give limited users Sloan for their agents [code].
  - [ ] The screen sweep's phone-light walk sometimes times out clicking a template's tabs over the
    workflow builder (`apps/web/e2e/walkthroughs.mjs`, "Agent, …"); seen on #761 and #768 in CI,
    passed on re-run, never locally; find the cause [code].
  - [ ] CLAUDE.md invariant 8 says the unsigned test send is a Sandbox test run's; the code allows
    any test run with test people (only Sandbox runs have them today); align the two [check].
  - [ ] A template's test copy still links the oldest of two connected connections
    (`connectionsToBind`'s rebind rule); plan §8 said that should stop [decision].
  - [ ] May a client user sent "Connect QuickBooks" connect it? Today only an admin connects a
    tool other than Gmail, so it goes only to an admin (`askToolOf`, `apps/api/src/setup/send.ts`) [decision].
  - [ ] With two connected connections of a kind, the client's own pick in the account check
    (plan §11 question 2); we pick on the list today [decision].
  - [ ] Email consent for contractors and people filed only under the client's own organization:
    widen `ownForEmail` if wanted (`packages/core/src/reach/rules.ts`) [decision].
  - [ ] Consent for texts (item 12) on both lists, listing only texts and outside contacts' email
    now that the client's own people agree to email (`packages/core/src/setup/agent-list.ts`) [code].
  - [ ] The test message (item 11) holds nothing, since a bench agent takes no messages; make it
    hold the trial once a bench agent accepts test messages [code].
  - [ ] Test sends: only Sandbox test runs started with Ask me have test people, so Test this
    version at a real client sends nothing; say so on the item or give it a test person [code].
  - [ ] A Send step's email to the test person isn't relabelled `[Test · For …]` as a Contact
    step's is (`testPersonSubject`, `apps/api/src/reach/service.ts`) [code].
  - [ ] Test this version opens Try it, which makes up the data (a receipt, a message); let it
    also pick one of the client's real documents, as the portal's try does [code].
  - [ ] Item 4 offers "Take the update" as a link to Versions; put Take vN in place on the list [code].
  - [ ] The template's "Used by" (`apps/api/src/routes/ops-lineage.ts`) and the Lab's behind
    count (`apps/api/src/routes/lab.ts`) still read the live version; read the newest, as
    `updateInfo` does [code].
  - [ ] A problem's fix opens the workflow builder, not the failing step [code].
  - [ ] Fold the connector readiness panel (Settings > Access) into the list [code].
  - [ ] Start trial on Versions doesn't check the scope or the account check that hold the trial
    on the list; make the list the one gate [code].
  - [ ] Once the trial runs, a newer draft is published from Versions; the list has no button for
    it [code].
  - [ ] Nudge and Answer on a call work only for setup checklist questions; the lead's email and
    Nudge still link to Getting started, not the per-agent list [code].
  - [ ] "We set this: change" shows only for where work comes in; the client can't change an
    automatic link from the item [code].
  - [ ] "Copied into" says when, not by whom; the agent row doesn't record who copied it [code].
  - [ ] Copy into a client is on a template's page only; no Library card entry [code].
  - [ ] Linking on connect skips Twilio and Resend provisioning and website logins
    (`<connector>:<site>`): those still link by hand (`bindOnConnect`) [code].
  - [ ] The billing work statement's area per agent doesn't read the actions' areas
    (`apps/api/src/billing/work-statement.ts`) [code].
  - [ ] The Turn on sheet says "14 days or 25 runs" in the Sandbox too (`TurnOnSheet.tsx`) [code].
  - [ ] Sandbox agents whose trial minimums were stored before AS8 keep 14 and 25 until lowered
    (`PUT /api/ops/agents/:id/trial`) [check].
  - [ ] Delete the Sandbox's old disconnected QuickBooks connection [owner].
  - [ ] Sloan (AS6): hand an item to the lead with the item linked, and draft "Send these to
    Mark" with a Send button calling `POST /api/getting-started/agents/:id/send` [code].
  - [ ] Sloan's setup tool lacks the counts from the first look at the client's tools (plan §6) [code].
  - [ ] Record a model run of Sloan choosing `account.setup_item` and `account.setup_reply`
    (`LLM_MODE=record`, needs a key); today only the fake model is tested [code].
  - [ ] Ask Sloan is on the per-agent list and the colleague's list, not Getting started's
    chapters [code].
  - [ ] AS7's "Do it yourself" (take a sent item back) isn't built [code].
  - [ ] The colleague's email and the item words are English only [code].
  - [ ] The agentSetup words in de, es, fr, it and pt-BR (AS5–AS7) need a fluent review [check].
  - [ ] Send to a colleague's email has run only against the Resend fake; send one on staging [check].
- [ ] **Search Console** (S6) [owner]: start now, it collects from the day it is verified.
- [ ] **The site live**: S1–S4 (§8).
- [ ] **The Bookkeeper**: K1–K2 [owner], then K4–K8 once its template is rebuilt (§4).
- [ ] **The AI pentest, CHG-9** [decision, then code]: adopt `docs/policies/security-testing.md`,
  decide `docs/pentest-plan.md` §14, then build PT-1–PT-12 (§14.2).
- [ ] **Plaid attestation** by 2027-04-10 (Plaid's deadline 2027-05-10) [owner] (§14.3).
- [ ] **A takeoff attached to a request to buy** (run R-ce676d, 2026-11-30): Read a request to
  buy now takes an attachment's lines from its saved reading (`docs.get`).
  - [ ] A takeoff that arrives by email is saved and shown as an invoice (vendor = the requester,
    its number as the invoice number) [code].
  - [ ] The request's notes repeat the read step's "No purchase request was opened" after the
    request is opened [code].
- [ ] **Production on a retired model** (2026-11-30): Anthropic retired `claude-sonnet-4-5`;
  calls to it run on `claude-sonnet-5-5` once a release carries `currentModel`
  (`packages/llm/src/models.ts`). Until then any production agent saved on it fails [owner].
- [ ] **The Worker near its startup limit**: a staging quick deploy (2026-11-30, `abf72c1a`) was
  refused for exceeding Cloudflare's startup limits (10021) and passed when run again; measure the
  Worker's startup time before it fails a production deploy [check].
- [ ] **The daily limit's RESET notice** (2026-11-30): a message the daily cap alone stops waits
  until midnight UTC or the contact's RESET reply (`apps/api/src/reach/service.ts`
  `sendLimitNotice`).
  - [ ] The notice is English only (`limitNotice` in `packages/core/src/reach/rules.ts`) [code].
  - [ ] A contact with no email, no email consent or an agent with no email channel gets no
    notice: their held message just goes at midnight UTC [decision].
  - [ ] Messages held overnight count toward the day they were made, not the day they go [decision].
  - [ ] Send one notice and a RESET on staging; built against the Gmail fake only [check].
- [ ] **The portal's Sandbox as an agent list** (owner, 2026-12-04; `docs/plan.md` §1.259). Left:
  - [ ] A failed Sandbox test doesn't call the supervisor yet; it waits on "The supervisor as the
    first pass on any failure" [code].
  - [ ] Agents started by a schedule or an event can't be tested from the portal (`canStart`
    false) [code].
  - [ ] A client's light settings still apply at once to the live agent, not to the draft [decision].
  - [ ] An import group (handoffs) publishes from the back office only [code].
  - [ ] Test-case variations aren't offered in the portal: their labels are English only [code].
  - [ ] A test waiting on an approval shows as Running and keeps the page polling [code].
  - [ ] A one-off tester's phone isn't turned into E.164 before sending; a typed format fails
    with a plain 400 [code].
  - [ ] Try it on staging with a client admin in the Sandbox client [check].
- [ ] **The supervisor as the first pass on any failure** (owner, 2026-12-01): a Contact step
  that stops part-way (R-ee2b35) now goes to the owner's review before the run fails, and a retry
  takes the same conversation up where it stopped. Still failing without a review:
  - [ ] A Match step whose engine fails: a retry is read-only and safe, but the review can't
    describe a match profile (it reads as a skill it can't load) and would offer `retry_with`
    [code].
  - [ ] A Tell that fails to send, a Repeat whose agent couldn't be asked, a refused hand-off, and
    errors thrown by any other step (`runStep`'s catch): a retry runs again a step whose durable
    parts (a send, a loop's items) may have run [decision].
  - [ ] A conversation that ended short (`not_found`, nothing could be sent) or succeeded under
    `checkpoints` or `all` isn't reviewed; a retry can't change an ended one [decision].
  - [ ] Run a failing Contact step's retry on staging [check].
- [ ] **Report templates** (owner, 2026-12-01; `docs/report-templates-plan.md`, decisions agreed):
  a designed Excel, HTML/PDF or Google Sheets report filled at the end of a run. RT1 is built
  (`docs/plan.md` §1.254); RT2–RT8 to build, in order [code]. Whether Browser Run is covered for
  a HIPAA client, before RT5 [check].

- [ ] **Material quotes agent, what's left after the staging scenarios** (2026-12-02, #910, #931;
  the agent is v33 in the Sandbox):
  - [ ] Delivery charges show in the recommendation but not in the web compare table
    (`apps/web/src/packs/materials/CompareTable.tsx`); decide whether the purchase order carries
    the chosen vendor's charge [code, decision].
  - [ ] "Later file wins" for a revised quote has no recorded-model test (fixture) [code].
  - [ ] A request with no address ("at the shop") makes the RFQ ask the vendor for one; use the
    client's shop address or ask the requester first [agent].
  - [ ] Ridgeway Hardware and Bluebonnet in the Sandbox have no directory contact, so they are
    never asked [owner].
  - [ ] In the channel test, files a real persona texts show in the run but not on the reply in the
    persona inbox (#931) [code].
  - [ ] Staging is replaced by any `main` deploy or another branch's quick deploy mid-test; agree
    how long a branch holds staging during a scenario test [decision].
  - [ ] Glue is keyed by kind and type only, so a cross-link PVA and a plain PVA (Gorilla) are one
    master item; decide whether cross-link (or Type I/II) is its own type (`catalog/parsers.ts`
    `FINISH_TYPE`; 2026-12-03 edge-case round) [decision].
  - [ ] A substitute the requester okays ("any wood glue is fine") isn't put in the RFQ, and a
    vendor's substitute is only words on its offer (`vendorNote`), never priced or in a total
    (2026-12-03) [agent, decision].
  - [ ] A vendor email the requester gives ("ask Pecan Grove, hank@...") isn't saved to the
    directory, so that vendor can't be emailed and the run asks again; decide whether the agent
    may add the contact and on what consent (2026-12-03, scenario A) [code, decision].
  - [ ] A vendor the requester named but nobody can be emailed at still gets a drafted RFQ, and
    its reach-out fails with "settings don't fit (to.role)" instead of saying why [code].

- [ ] **Test data seeding: what is left** [code, check] (`docs/test-data-plan.md`, §9.1; built
  #1019 to #1025). Each simulator checked against its real vendor, Lane A where a vendor sandbox
  can be proven, a simulated computer for desktop, an on-demand bank feed sync.

- [ ] **Model calls still not fully counted** (usage audit, 2026-12-02; the PR that records the
  test bench, interviews and failed Reggie turns) [code]:
  - [ ] Sloan's hand-over reads (`log/account-port.ts` `passToAgent`) record nothing when a read
    fails or is cut off.
  - [ ] Translation: a call that loses the race to another job's (`log/translations.ts`, the
    `onConflictDoNothing`), or whose run write fails, keeps no cost.
  - [ ] OpenAI, Gemini and xAI keep no usage of a call cut off mid-answer (recorded at $0), and
    dictation records nothing for a 200 with no text (`transcribe.ts`).
  - [ ] The Builder's shortlist drops a failed call's record (`builder/shortlist.ts`).
  - [ ] Run calls, document reads and translations fold the cache into `tokens_in`; splitting it
    out needs a migration (its own PR). Embeddings in a run show as `unrecorded` with no model.

## Where things stand

- **Built:** everything through M69 (`docs/plan.md` §4), the work recorded through §1.244 and the
  step model (`docs/step-model-plan.md` §13d), migrations through 0102. Every provider is built
  against a fake: nothing has run against live QuickBooks, Gmail, Resend, Twilio, Meta,
  ElevenLabs, Stripe, Plaid, Search Console or the others.
- **Production** (`app.mezonas.com`): purged for the step model on 2026-11-26 (Purge agents run 4,
  06:23 UTC) and deployed by hand from `269a3b70` the same day (Deploy run 606, 13:32 UTC:
  migrations through 0102, #707 included, sign-in codes on). No `v*` tag yet.
- **Staging** (`staging.mezonas.com`): purged and seeded in v5 on 2026-11-25. `main` is at
  `bb05507a` (#711), which isn't on staging: its deploys failed (§2).
- **Agents:** the platform's (the Builder, Sloan, the Coordinator, the Document clerk, the Bill
  clerk) are seeded in v5. **No pack ships a template** until each is rebuilt in v5.
- **Agents across staging and production** (`docs/environments-plan.md`, `docs/plan.md` §1.258):
  built E1 to E6, in review E7 (docs); how to use it: `docs/operations.md`, "Agents between staging and
  production". Agents are built on staging and run in production; one copy tool moves them both
  ways as drafts. It replaces §1.118.

## 1. Production, sign-in and deploys

### 1.1 Production after today's deploy

| # | Step | Kind |
|---|---|---|
| R1 | Approve this Claude connection to production (the link the MCP shows), so sessions can read it. | owner |
| R2 | Install the platform templates (`docs/operations.md`, "The first production release", step 5) and check each client's Sloan. | owner |
| R3 | The Mezonas client (`docs/operations.md`, "Mezonas, our own client") and the first real client. | owner |
| R4 | Email Routing: `in.mezonas.com` and `agents.mezonas.com`, staging's addresses first, then the catch-all to `mezonas` (`docs/operations.md`, "The first production release", step 3). | owner |
| R5 | Sign-in codes are on in production: sign in, set up a method, save the recovery codes, approve one Claude connection, then WorkOS → Production → Multi-factor auth **off** (A5). Everyone sets up once; WorkOS's enrolments don't carry over. | owner |
| R6 | The external checks: `/api/health`, `/api/ready` with the commit, the QBO webhook's 401 once its verifier is set. | check |
| R7 | Tag `v0.1.0` on `main` at the next deploy, so production has a tag to roll back to. | owner |
| R8 | A written production rollback (only staging's smoke-test rollback is written down; E15). | code, docs |
| R9 | Sentry: point `mezonas-web`'s GitHub code mapping at `jammil-alt/countersign` (it points at Plenary Labs'); cancel the stuck staging run behind MEZONAS-API-1; check that Sentry's alerts reach the phone. | owner |
| R10 | H3: caching off on the two Hyperdrive configs; let `staging` deploy the `claude/*` branches that quick-deploy. | owner |

### 1.2 Sign-in (`docs/operations.md`, "Sign-in codes" and "By hand")

| # | Step | Kind |
|---|---|---|
| A3 | WorkOS production: Dynamic Client Registration and Client ID Metadata Documents on (Applications → Configuration). Check: `curl https://app.mezonas.com/.well-known/oauth-authorization-server` lists `registration_endpoint`. Without it Claude stops at "application not found". | owner |
| A4 | Staging: finish the switch-over (set up a method with a fresh key, recovery codes, one Claude connection), then WorkOS → Staging → Multi-factor auth off. | owner |
| A6 | WhatsApp codes for clients: a WhatsApp sender of our own on the Verify service (Meta Business verification is the slow part), then `TWILIO_VERIFY_WHATSAPP: on` (a one-line PR). | owner, code |
| A7 | Check Twilio Verify for real: `packages/connectors/src/twilio/VERIFY_NOTES.md`, "To verify". | check |
| A8 | Approving a sign-in on the phone: check once the app is live (§6). | check |
| A9 | Not built: an email when a sign-in request is turned down; a phone approving a Claude connection; the desktop app approving. | decision |
| A10 | WorkOS on both environments: branding (logo, colours, favicon; `docs/operations.md`, "By hand"), `auth.mezonas.com` if the plan allows; then `packages/auth/NOTES.md`'s unchecked list, first whether a new address can sign up without a WorkOS invitation. | owner, check |
| A11 | Confirm the approval link also applies to clients' Claude connections (`docs/plan.md` §1.120, "Who"). | decision |

## 2. The step model: follow-ups (`docs/step-model-plan.md` §13d)

- **The pack templates, rebuilt one by one in v5** [code]: the Bookkeeper, Close, Bills to pay
  (AP), Vendor contracts and invoice review (Materials), Spreadsheet to Zoho (Sales), and the
  Marketing set. Each `templates` list is empty since #707.
- **The Invoice item matcher** (§11), built in the new builder: the model's acceptance test [code].
- **Promotion scrubs for v5** (invariant 11) [code]: a loosened `contact.messages`, `rules.values`,
  `ai.values` and `rules.rows` with record literals aren't scrubbed on promotion; a loosened
  `contact.messages` isn't held to act mode at publish (the gate still checks each send).
- **Coverage to rebuild on v5 agents** [code]: Bookkeeping write-once, close, reconcile, `expand`
  and the Builder suite and evals (their subjects were deleted with v4).
- **"Test some of the steps"** refuses every workflow: it was v4 only [code].
- **The rest of §12** [code]: the skill's `mode` (R4; v5 Loops still use it), duplicate settings
  (R5), the old "how it ends" code (R8), vendor-item embeddings (R10, its own migration). R1, R6,
  R7 and R9 went in #729, with what it left and why (§13d).
- **The engine taking v5 shapes directly**; today `step-model.ts` loads each as an engine step [code].
- **v5 automations**: still version 2; no Builder chat or Try of their own; renaming an input
  doesn't rewrite the steps that read it [code].
- **Turn on** is only on a client's Progress tab; the v5 builder has Publish only [decision].
- **One main workflow at publish**: `oneProcessProblems` went with v4; rebuild the rule in v5 or
  drop it (Sloan keeps four workflows as the owner's exception) [decision].
- **Lanes**: ways in drawn as lanes into the main workflow on one chart [code, if wanted].
- **Try the v5 builder on staging**: a template from Describe it, a try, Turn
  on at a test client, then a client's agent customised and its template updated [check].
- A native read of the run timeline's output wording in five languages [owner].

## 3. Purchasing: the buyer on staging

Goal: M42's done-when on staging. A person emails the buyer; it opens a purchase request and
matches the lines; an unsure line is answered on a card; two vendors get an RFQ by email; one
replies with a PDF, one goes silent and expires; the vendor is picked on a card; the PO PDF is
emailed and the QuickBooks purchase order is created; every write is approved once.

| # | Step | Kind |
|---|---|---|
| P1 | Email Routing for `in.staging.mezonas.com`: the subdomain, then one custom address rule per staging address in use (the buyer's address, each forwarding address) → Send to a Worker → `mezonas-staging`. Without it nothing reaches the agent. | owner |
| P2 | An email channel for RFQs and POs: Resend (`RESEND_API_KEY`, `RESEND_FALLBACK_DOMAIN`, `RESEND_FALLBACK_DOMAIN_ID`, the domain verified) or Gmail (a test user on the consent screen; its token ends after 7 days until Google's verification). Resend is the quicker. | owner |
| P3 | Intuit sandbox keys: `QBO_CLIENT_ID`, `QBO_CLIENT_SECRET` in the staging environment, redirect URI `https://staging.mezonas.com/api/connections/qbo/callback`, webhook at staging. | owner |
| P4 | Confirm `ANTHROPIC_API_KEY` in the staging environment (`LLM_MODE` is `live` there). | owner |
| P5 | The real-mail check before production's purchasing: `packages/connectors/src/upload/NOTES.md` on `in.staging.mezonas.com` (genuine, forged top header, spoofed envelope, Microsoft 365 sender, out-of-office then the real quote). Inbound mail trusts only Cloudflare's own verdict, so genuine mail could fail closed. | check |
| P6 | In the app: the Sandbox client, the Materials pack on, QuickBooks connected to the sandbox company (`9341458640918607`) and synced, bill prices imported, the vendors' contacts in the Directory (consent, role, email). | owner |
| P7 | Build the buyer in v5: `apps/api/src/purchasing-email.test.ts` is the working recipe (a v5 workflow); set `qbo_account_id`; bind the email channel and QuickBooks. | owner, code |
| P8 | Run the done-when with real email from a test inbox; walk `qbo/NOTES.md`, "Against the sandbox company" 1 to 9. | check |
| P9 | Before the first purchasing client: a staging run with real invoices (the goldens don't cover how real vendors word their packs). | check |

Decisions [decision]: the RFQ email's wording and language (English only today; C2.5); whether a
vendor with nobody who agreed to email is asked once the client says so; the default wait for
quotes (we suggest 2 days); the PO lines' expense account when an item has none.

Gaps, only if the test shows they matter [code]: a reply from a colleague's address isn't shown
on the thread line or addable as a contact; a line with no pack size and no SKU gets no automatic
match, and earlier wrongly filed price observations aren't re-filed; no screen shows or changes a
catalog item's QuickBooks item; the portal channel for conversations (§1.66); a request line
doesn't keep the vendor item it matched, so quotes in boxes aren't sized by that vendor's box.

## 4. Bookkeeping: bank transactions into QuickBooks

Built against the fakes (`docs/plan.md` §1.79, M51–M57, the double-write fixes of §1.187).
**Off for clients** until the steps below. The Bookkeeper template is gone with v4: rebuild it in
v5 first (§2).

| # | Step | Kind |
|---|---|---|
| K1 | Plaid sandbox keys in staging; redirect URIs for staging, production and localhost in Plaid's dashboard; Link's name "Mezonas". | owner |
| K2 | Walk `packages/connectors/src/bankfeed/NOTES.md` in Plaid's sandbox. | check |
| K3 | Plaid production: the review and the OAuth banks' registration (weeks). Start early. | owner |
| K4 | QuickBooks' checks (P3's keys): `qbo/NOTES.md`, "The chart of accounts" and "Booking bank transactions", check 6 (the same-day query by the transaction's mark) before any client. | check |
| K5 | Run the rebuilt Bookkeeper on the Sandbox (`docs/operations.md`, "Switching on the Bookkeeping area"). | check |
| K6 | Plaid's price per bank (absorbed or credits); `book_confidence_auto` (0.85); whether learned rules need a person's yes first. | decision |
| K7 | Fluent review of the Bookkeeping portal words. | owner |
| K8 | QuickBooks' register and Plaid's balances in their sandboxes, then one Sandbox month reconciled by the rebuilt Bookkeeper. | check |
| K9 | The Close pack: `qbo.journal.create` on the QuickBooks sandbox (`qbo/NOTES.md`, "Journal entries"). | check |
| K10 | Books health: the sign of a liability's `CurrentBalance` and Undeposited Funds' `AccountSubType` on the sandbox. | check |
| K11 | Matching: a back-office screen for saved rules and "save as rule" on the reconciliation card; a pack tool running the ROMCO configuration. | code |

## 5. Messaging: Sloan, Reggie and agents' own lines

- **Sloan by email and text** is built (§1.150). On staging it needs P1, P2, and for texts the
  client's Twilio number with its texting registration and the person signed up [owner].
  Whether Sloan may pause a service on a text (Twilio doesn't prove the sender) [decision].
- **Reggie by email and text** [code, own PR]: needs Mezonas' own number and campaign.
- **An agent's own line** (§1.160) is built. Whether the account's own number is billed too
  [decision]; the by-hand checks against a real subaccount (`twilio/NOTES.md`, "Calls that carry
  the client's name") before the first client's calls [check].
- **Spreadsheets and Zoho** (§1.164) is built; its template is to rebuild in v5 (§2). Zoho's field
  list, scope and 50-field limit on the Mezonas Dev org [check]; which client first, the fields
  matched on, and whether unmatched rows make new leads [decision]; the portal's "attach PDFs or
  images" message doesn't name spreadsheets [code].

## 6. The phone app (`docs/plan.md` §1.116, `apps/mobile/README.md`)

Merged unfinished; built and tested against fakes, never run on a phone. Off until
`MOBILE_SIGNIN=on` and `MOBILE_PUSH=on`.

| # | Step | Kind |
|---|---|---|
| M2 | An Expo account; in `apps/mobile`: `npx eas-cli login`, `npx eas-cli init`; the project id in `EAS_PROJECT_ID`. | owner |
| M3 | iPhone: the Apple Developer Program (organisation, $99 a year, D-U-N-S), register the phone (`eas device:create`), `eas build --profile development --platform ios` with EAS making the certificates and APNs key. Bundle id `com.mezonas.app`. | owner |
| M4 | Android: `eas build --profile development --platform android`; for push a Firebase project, `google-services.json` as the EAS file variable `GOOGLE_SERVICES_JSON`, the FCM v1 key via `eas credentials`. The Play Console ($25) only for the store. | owner |
| M5 | Try it on staging: `MOBILE_SIGNIN=on` and `MOBILE_PUSH=on` with `wrangler secret put` (until M6), sign in, set up the phone, a Desk item on the Sandbox; the notification within 5 minutes, Face ID to sign, `inbox.device_signed` in the audit log, Undo within 60 seconds, removing the phone stops notifications. | check |
| M6 | Expo's enhanced push security on; `deploy.yml` copies `MOBILE_SIGNIN`, `MOBILE_PUSH` and `EXPO_ACCESS_TOKEN` (its own PR), before production's `MOBILE_PUSH=on`. | owner, code |
| M7 | A longer session for an unlocked registered phone; whether a remembered browser lets a phone sign-in skip the code; whether operators get the app; the store listing; TestFlight testers. | decision |
| M8 | Universal links (iOS) and app links (Android) in place of `mezonas://`, before production's `MOBILE_SIGNIN=on`. | code |
| M9 | When to refuse a `mezonas-sign:v1` signature that comes with an answer or a note. | decision |
| M10 | Whether a release-code card may be resolved from a phone without a signature; whether a phone may turn human release off; test first whether an admin's phone undoing a rejection lets an `ifNoAnswer: proceed` step go on. | decision, check |
| M11 | The evidence panel on the phone's Desk (the web inboxes have it, §1.211). | code |

## 7. The desktop app (`docs/plan.md` §1.151, `apps/desktop/README.md`)

The app, its API (§1.204) and the `desktop` connector are merged; never run on a Mac or a PC.

| # | Step | Kind |
|---|---|---|
| D1 | Review §1.151's decisions: Electron; closed workbooks only; only files added after a folder is given; drive paths only; a long poll. | decision |
| D4 | A Mac and a PC: `node apps/desktop/node_modules/electron/install.js`, then `MEZONAS_API_URL=https://staging.mezonas.com pnpm --filter @countersign/desktop start`, with `MOBILE_SIGNIN=on` on staging; check each item in `desktop/NOTES.md` (Excel's owner file, a written workbook opens without repair, OneDrive-synced folders, Mac privacy prompts). | check |
| D5 | Signing: the Apple Developer ID (the same account as M3) for signing and notarising; Azure Trusted Signing or an OV certificate for Windows. Without them Gatekeeper and SmartScreen warn. | owner |
| D6 | The update feed: an R2 bucket behind `downloads.mezonas.com/desktop/` and a release workflow on macOS and Windows runners (its own PR). | owner, code |
| D7 | Removing a phone also ends that person's desktop sessions (both are `ph` sessions). | code |
| D9 | A back-office screen listing a client's computers (today they show as Desktop app connections). | code |
| D8 | Next version: signing Desk items in the app (Touch ID, Windows Hello), the Office add-in for open workbooks, Word, QuickBooks Desktop (Web Connector), files already in a folder, network shares, managed installs. | later |

## 8. The marketing site and the Marketing area (`docs/marketing-plan.md`)

The site's job ran in today's deploy; whether `mezonas.com` answers isn't checked from a session.

| # | Step | Kind |
|---|---|---|
| S1 | Delete the three parking records (`A mezonas.com 15.197.148.33`, `A mezonas.com 3.33.130.190`, `CNAME www`); keep the `google-site-verification` TXT. | owner |
| S2 | Check `/`, `/hire`, `/security`, `/terms`, `/privacy`, `/subprocessors`, `/sms-terms` and `www`; re-run the `site` job if needed. | check |
| S3 | The lawyer's read of the terms (notice periods, liability cap, age 16, the AI providers' terms). | owner |
| S4 | Google's OAuth verification once the site is live, with `gmail.send`, `webmasters.readonly`, `calendar.events.owned` and `drive.file`; remove `gmail.readonly`, `gmail.labels`, `gmail.compose` first. | owner |
| S5 | The Mezonas client on staging and production: internal, approvals to us, Marketing pack on, `mezonas.com` and its goals. | owner |
| S6 | Search Console: a service account (no roles), its JSON key, added to the property as Restricted, entered in the Mezonas client's connection. | owner |
| S7 | Bing Webmaster Tools: import from Search Console, an API key. | owner |
| S8 | Measuring: the lawyer reads `docs/marketing/privacy-measurement-draft.md`, the section into `/privacy`, the variable `MEZONAS_MEASURE_URL` and a `deploy.yml` PR passing it to the site build. | owner, code |
| S9 | The collector's host `collect.mezonas.com` (and `collect.staging.`): DNS and its PR (no route in `wrangler.jsonc` yet). D2: point it at production now that production is current, or at staging. | owner, code, decision |
| S10 | Guides: the R2 bucket `mezonas-site-content`, the `SITE_CONTENT` binding (still commented out in `apps/site/wrangler.jsonc`), `SITE_GUIDES=on`, `INDEXNOW_KEY`, `/sitemap.xml` in Search Console. | owner, code |
| S11 | The claims list: read `docs/marketing/claims.md`, load it (`seed-claims`), point the Website connection at mezonas.com. | owner |
| S12 | The marketing agents: rebuild the set in v5 (§2), then fork it into the Mezonas client; `MARKETING_RESEARCH=on` and its search vendor; a LinkedIn developer app on the company page. | code, owner |
| S13 | Before a client gets the area: the lawyer's read of `docs/marketing/processor-terms-draft.md`; a CMS connector only when a client asks. | owner |
| S14 | The site's "Get started" button is a mailto; a form (cases W1) if wanted. The site still calls Sloan "your manager agent". | code, decision |

## 9. Connectors and providers

Each is built against a fake. What is unchecked is in its folder's `NOTES.md`
(`packages/connectors/src/<name>/NOTES.md`; the count is its unchecked items). To go live: the
owner's account and keys, then one pass of "To verify" against the real service.

| Connector | Unchecked | What the owner needs |
|---|---|---|
| QuickBooks (`qbo`) | 22 | Sandbox: P3. Production: Intuit's app review and security questionnaire, production keys. Risk: after a long gap, deletions of an entity with 1,000+ changes can be missed (the sync says "qbo CDC cap"). |
| Gmail (`gmail`, send only) | 27 | Google's verification (S4). |
| Resend (`resend`) | 23 | Account, key, domain (P2); the webhook `https://<app host>/api/hooks/resend` for `email.delivered` and `email.bounced`, its secret as `RESEND_WEBHOOK_SECRET`. |
| Outlook (`outlook`) | 17 | Entra app, publisher verification, `OUTLOOK_CLIENT_*`. |
| OneDrive, Excel, Outlook Calendar | 9, 17, 16 | An Entra app each, publisher verification, `deploy.yml` to copy their secrets (its own PR). First checks: `Files.ReadWrite.AppFolder` for work accounts; Excel's quote prefix. |
| Teams (`teams`) | 28 | An Azure Bot (single tenant), `TEAMS_BOT_*`, the endpoint `/api/hooks/teams`, the app package. First: can a single-tenant bot post in another organisation's Teams. |
| Google Calendar (`gcal`) | 14 | `calendar.events.owned` with S4. |
| Google Drive, Sheets | 17, 20 | `drive.file` with S4; `GOOGLE_PICKER_API_KEY`, `GOOGLE_PROJECT_NUMBER`. |
| Google Chat (`gchat`) | 20 | Chat app, service account, `GOOGLE_CHAT_*`. |
| Slack (`slack`) | 18 | Slack app, `SLACK_*`. |
| Twilio (`twilio`) | about 150 | Account and keys; subaccounts per client; which countries first; a US client's A2P registration against the real Trust Hub. |
| WhatsApp through Meta | about 70 | Meta app, Tech Provider, `META_*`. |
| ElevenLabs | about 40 | Account, key, webhook secret; its own workspace (§14.4). |
| Texts and calls, all three | | **Legal review** before any live call or text: consent, calling hours, recording consent, AI disclosure; the relationship basis (§1.97) and the texting sign-up (§1.98) under the TCPA and CTIA. |
| Code service (`apps/mfa`) | | Confirm the domains; Email Routing for `agents.staging.mezonas.com`; the codes Twilio subaccount; email codes on (`apps/mfa/NOTES.md`). |
| Browser logins (`browser`) | | The first real low-tier site (Browser Run is on for staging: the browser service deploys with its binding); legal review of agent accounts; a `person` site's ask text reaching a US mobile from the codes number (A2P, `apps/mfa/NOTES.md`). |
| Plaid (`bankfeed`) | 29 | §4 (K1–K3); BAA (until then not for HIPAA clients). |
| Ramp (`ramp`) | about 19 | Developer app, `RAMP_*`. |
| BILL (`billcom`) | 8 | A developer key (sandbox first), a dedicated BILL user entered by the client admin; production after BILL's review. Decide: our user's BILL role; BILL on the subprocessors page; its BAA; whether payments stay off (`billcom.payment.create` is refused until BILL's trusted session goes through the code service). |
| Odoo (`odoo`) | about 14 | An Odoo 17 trial on the Custom plan; per client an internal user and API key. |
| Stripe (billing) | about 9 | Account and keys; the prices (§15). |
| Zoho CRM (`zoho_crm`) | about 35 | `ZOHO_CLIENT_*` in both environments, the first connection to the Mezonas Dev org. |
| HubSpot, Podio | about 9, 11 | A developer app each. |
| Marketing: Search Console, Bing, Website, LinkedIn, Hacker News | 14, 9, 8, 7, 5 | §8 (S6, S7, S10, S12). |
| Webhooks (Zapier) | 0 | Works; the published Zapier app is later. |

Also open: new connections are bound with the agent's grants, not narrowed to what it needs
(`docs/connectors-plan.md` §5.5) [decision]. Not planned until the owner picks one: Zoho Books,
Inventory and Expense; SharePoint.

Sales matching for UCC filings (Jammil, 2026-12-04; D-U-N-S and address keys, migration 0117):
- [ ] Zoho connections synced before addresses were read keep their records' addresses empty until
  each record next changes in Zoho; a full re-read fills them (the sync reads again only for a
  change of the connection's own fields) [code].
- [ ] A client's D-U-N-S field is found only under the API names `DUNS`, `DUNS_Number`,
  `Duns_Number` or `D_U_N_S_Number` (`packs/sales/src/keys/zoho.ts`); check ROMCO's [check].
- [ ] The UCC agent's manager review is a worksheet uploaded on a form: a form question can't list
  given rows to answer, and holds at most 40 questions [code].
- [ ] Answers can't be written to a custom Zoho module (a UCC module): the connector reaches Leads,
  Contacts, Accounts, Deals, notes and tasks only [code, decision].
- [ ] Write table makes one sheet per file; the UCC report wants tabs [code].

Lead research agent (Jammil, 2026-12-05; web first, then Apollo):
- [ ] An Apollo connector (`apollo`): people search (0 credits), company search, people
  enrichment without phones (1 credit), job postings; later contacts and add to a sequence. The
  client's own master API key in the vault; a seed driver; named in compliance [code, owner].
- [ ] Cold outreach: agent email to an outside contact needs recorded consent
  (`packages/core/src/reach/rules.ts`), so the agent drafts and a person sends; decide whether a
  lawful basis for B2B email (or sending through the client's Apollo sequence) changes that [decision].
- [ ] Web research on production (`MARKETING_RESEARCH`), on for staging only [owner].

### 9.1 Test data seeding (`docs/test-data-plan.md`, `docs/operations.md` "Test data on staging")

Every connector has a seed driver or a `SEED_EXEMPT` line. Built against fakes; left:

- [ ] QuickBooks Lane A unchecked against Intuit's sandbox (reference in `DocNumber`, vendor
  names, delete and inactive) [check].
- [ ] Plaid's `/sandbox/transactions/create` unchecked live; Lane A needs the driver built with
  Plaid's keys in `platform.ts`; the catalog shows a vendor lane for real bank feeds though it
  refuses until then [code, check].
- [ ] A simulated bank feed needs `PLAID_CLIENT_ID` and `PLAID_SECRET` on staging to sync, and
  waits for the hourly sync (:26): no on-demand bank feed sync (`opsConnectionSync` is QuickBooks
  only) [code].
- [ ] Simulated QuickBooks customers show a zero balance though they have open invoices [code].
- [ ] Simulated vendors' state in R2 is never purged; the client purge touches only the database
  [code].
- [ ] Any QuickBooks or Plaid call whose text contains `mzsim` is refused on staging (fail
  closed); matching only the auth slot would be tighter [code].
- [ ] Check the simulators against the real vendors: Zoho CRM (a Developer org; Lane A once a
  `developer.zohoapis.*` api_domain is seen), Podio, HubSpot (Lane A if the token names a test
  portal), Ramp (Lane A needs its demo environment), BILL (Lane A against a sandbox organization),
  Odoo (a client-confirmed test database), Search Console (token signature not verified), Bing
  (error shape for an unseen site); the file, sheet and calendar simulators inherit their fakes'
  `NOTES.md` [check].
- [ ] The simulated fetch passes text bodies only: a file upload to a simulated Drive or OneDrive
  stores no bytes, so seeded files are small text invoices, not `fixtures/invoices` PDFs [code].
- [ ] Desktop needs a simulated computer (takes the job queue, answers from a virtual folder)
  before it can be seeded [code].
- [ ] Zoho activities, Odoo notes and activities, HubSpot notes and tasks get seed kinds when
  their connectors gain reads (D5) [code].
- [ ] Search figures a nightly sync already stored stay after cleanup (raw records are history)
  [decision].

## 10. Back office: onboarding, setup, forms, the Dev queue, area owners

Onboarding (`docs/cases-plan.md` §7, `docs/plan.md` §1.149) [code]:
- O4, talk it through with Sloan, across the setup chapters: designed as a v3 workflow, so
  redesign it on v5 first [decision].
- O5: the scope and signing (`intake_scope`, Turn on checking the scope), facts into the knowledge
  base, fit-gap, the "scope ready" and "what happens next" emails (still `unsupported`).
- Reggie filing facts and suggesting what to cover; Reggie's to-do tools, outbound email for asks,
  chasing missing connections (§1.124.4).
- O6, voice.
- Smaller: a client file's documents (no storage); pack and template questions in English only;
  people added to an existing client still get WorkOS's invitation; first-look lines filed as
  `seen` facts; setup's server-side words in six languages; tries that stop at a person step; a
  browser look at setup in both themes with the v5 Bill clerk's seats [check].
- The owner's to confirm: "lost" for the 12-month deletion; every bounce leaves a to-do; Send it
  again for invites only; whether the deal page's "Set up the account" card stays [decision].
- Unchecked against Resend: its webhook header names and tag shape (`resend/NOTES.md`) [check].

Forms (`docs/forms-plan.md`) [code]: F-4 dictation per question and the one-time code (whether a
code is required [decision]); F-5 talk it through; F-6 saved forms and the editor, Request info by
hand, texts and WhatsApp, passing a form on; the Desk door for client users. Link lifetime and
passing on were never confirmed; saved forms were to be "versioned like automations" [decision].

The Dev queue (§1.125): the daily scheduled task (`docs/operations.md`) [owner]; the seed
requests from the AR aging and management report builds filed on staging [owner]; "In
production" for a request filed on staging needs a cross-environment read [code].

Area owners (§1.117): the name pool of 40 short names [owner].

The walk-through (`STAGING_QA.md`): one way to start a client (New client, Sign up now, New deal
and Invite differ) and the words (Areas or Packs, owners, processes, supervisor, lead, Reggie,
Sloan, Kit) [decision]; schedule wording is 12-hour; deal and contact time zones are free text; a
dependent write inside one skill reads its before state in a test run [code]; the Your call badge
on Library and New client, and why `GET …/skills` hangs on staging [check].

## 11. Builder, SOP and assurance

- Go-live testing (`docs/agent-testing.md`, 2026-12-02): write the first agent's test pack and
  run it, then set the bars (90% of should cases, three rounds) from what it shows [check]; a
  Sandbox data kit per area with its traps, starting with Purchasing [code].
- G6 `manual.read` for every agent (new fixtures with a key) [code]; G7 governance in the other
  model calls (the owner's review, confer, path choice, chat, the Builder) [code]; G8 a run-level
  pin of the governance versions, with the guardrails as seeded rows [code, migration]; G9 the
  guardrails in other languages [owner]; G13 whether a client user may read "What you can adjust"
  [decision].
- SOP (`docs/sop-plan.md` §7): an accountable person per agent, share links outside the client's
  team, the back office's view of the SOP (route built, no screen) [decision]; then S3 (share
  links, the accountable person, packs' own controls) [code, after the owner]; the chart's chip
  still says "code" where the Do form says "Rules" [code]; references (the client's policies, the
  agents it takes over from, its knowledge base) [code]; icons `mz-agent`, `mz-ai`, `mz-rules`
  with the designer [owner]; check whether the v5 Builder writes each step's purpose (SOP-B) and
  look at a revision on staging (SOP-T) [check].
- Assurance (`docs/agent-assurance-plan.md`): A3 attack cases, now on v5 agents, recorded with a
  key [code]; whether an attack check in review holds the trial (recommended) [decision]; read
  each provider's own terms page and set `read: "page"` in `packages/core/src/assurance/terms.ts`
  (until then `no_training` is In review on every AI agent) [code]; confirm our Gemini key is on a
  billed project [owner]; accept that Intuit grants what we ask, or leave K21 open [decision];
  adopt the two retention rows as policy [owner].
- Autonomy and What if (`docs/plan.md` §1.253): on a template too, read against no client
  (each step's own settings, the client's connections only able to tighten) [code]; What if
  reads the SOP's outline, not a step's own rules or a skill's instructions, so a rule-level
  scenario may be answered from the step's purpose alone [decision]; keep a walk-through as a
  test case ("Save as a test case") [code]; the Builder's chat answering "what would happen
  if…" during a build with the same call [code]; look at both on staging [check].
- Sandbox personas and the channel test (`docs/plan.md` §1.34, 2026-11-30): run the channel test
  live on staging once, with the Sandbox's delivery set to a real persona address on
  `in.staging.mezonas.com` and one of its Twilio numbers; it needs P1 (Email Routing) and our
  Resend sending from that domain, else the persona's email answers aren't proven [check]; a
  kept persona's text can't carry files (Twilio hosts them), only the real persona's [decision];
  a kept message from a client's own Gmail or Outlook is refused, as before, not kept [code].
- Step addresses (`docs/plan.md` §1.34, 2026-11-30): the SOP doesn't show each step's address
  yet, only the builder's drawer and the run pages do [code].

## 12. Run quality: the verifier, evals, metering and costs

- The verifier's model (about 1–2 cents a write on the agent's model; a smaller one under 0.2
  cents would be a new `oversight.verifyModel`) [decision]; how often it's wrong (count overruled
  disagreements on staging) [check].
- Re-record with a live key (`LLM_MODE=record`): the eval harness's answers, the verifier's, the
  process interview's [code].
- File and email intake (§1.213): a back-office screen for report profiles; a screen of platform
  alerts so the Desk shows intake's; reports from portal uploads and in an email's body [code].
- Metering: a run view that adds a run's metered rows [code]. Not counted: deal emails, the Dev
  queue's notices, texts to the agents' code numbers, BILL's per-payment fee once payments exist
  [code]. Unit costs are placeholders (`UNIT_COSTS_CHECKED_ON = "unverified"`); model, embedding
  and transcription prices unverified [check]. One live transcription to check OpenAI's `usage`
  shape (H5) [check].
- H1: one live run each of a conversation step, an agent-chosen path, an agent-judged repeat, an
  oversight review of a failed step and an AI second check [check]. H8: LinkedIn's and HubSpot's
  dead-grant codes from a live call [check].
- The process interview (§1.217): sending the link from Mezonas, filing answers into an intake,
  six languages, the reuse check's judge on interviews [code].
- A cap on any tool result's size in the agent runtime, kept out of #1072 because desktop file
  reads (to 1M characters) and `web.fetch` (to 40K) need their whole result; one that keeps
  those working, for tools like Sloan's that return more than an answer needs [code].
- Think harder (2026-12-06): a step's model may name a stronger one (`model.harder`) it switches to
  for questions that need analysis; Sloan's seed answers on Haiku with Sonnet. Left: the step's
  settings in the builder to pick it [code], and Reggie's loop, which doesn't offer it [code].
  Clients' Sloans move to it only once the supervisor template is installed again on staging
  and production and its update is merged into each client's Sloan [ops].

## 13. Performance and code health (`docs/audit-plan.md`)

Open from the 2026-11-11 audit, all [code]: responses that wait on background work (1.7); waiting
runs still poll every 2 s, the portal's Runs list every 5 s (2.2); go-live asked once per agent on
ClientOverview (2.6); lists by the page beyond the back office's Runs (3.1–3.5); per-screen
splitting toward 300 kB first load, core's single export (4.2, 4.6, 10.3; today 301.9 kB of 335);
feedback status on its own route, no ETags (5.4, 5.5); 6.5–6.14 (re-measure 6.10 after the step
model); indexes (7.1–7.7, a migration PR); the cron (8.1–8.5); clean-ups 10.1–10.12 (no shared
OAuth client, 528 `as unknown as`, `log/` not renamed). 5.3: count audit rows per hour on staging
[check].

## 14. Security, compliance and trust

### 14.1 Enterprise readiness (`docs/enterprise-readiness.md`)
Which accounting system or ERP the pilots use [decision]. E2 a closed-period lock (nothing reads
`BookCloseDate`); E3 a signature always on vendor bank and remit-to fields; E4 the kill switch is built
(lockdown, §14.5); E5 a generic stale-write check (some connectors have
their own); E1 a lock around token refresh, only if `invalid_grant` shows [code]. E7 the security
packet, E11 the onboarding checklist, E12 runbooks, E15 the production rollback (R8) [docs].

### 14.2 HIPAA, SOC 2 and PCI (`docs/hipaa-plan.md`)
- T3 a page for the client's audit log (the CSV export exists; LOG-3 in `controls.ts` still says
  not built) [code]; T4 a yearly task for audit retention past 6 years [owner]; T9 Sentry's BAA or
  strict scrubber tests [decision]; T10 a penetration test [owner, later].
- The AI pentest (`docs/pentest-plan.md`): adopt the security testing policy and the change
  management policy's 0.2 [owner]; the open decisions in its §14 (report retention, who gets
  the pentest app, budget, sign-off time, a second staging Worker, how production's pentest
  clients are made, how the pentest accounts sign in, what their connections talk to, the
  agents' models, calibration's thresholds) [decision]; wave 0's setup (`pentest` environment, accounts, its own model
  key) [owner]; PT-1–PT-8, PT-10 (the pentest app, `pentest.mezonas.com`), PT-11 and
  PT-12 (calibration) [code]; PT-1 built (78 cases mapped to the OWASP API, LLM and agentic top
  10s, ASVS and WSTG, `docs/pentest-plan.md` §15) but its CI job for its own checks, which
  `pnpm check` doesn't run (a CI PR); PT-4 built for the code-checked cases and the route sweeps,
  its agents' tools to come with PT-5; PT-6's format built, its upload waiting on PT-10; PT-2 also
  seeds Pentest C (an unserved client) and writes the seed file (`tools/pentest/fixtures/
  seeds.example.json`); PT-5's first version built (one agent per case, the verifier in code), its supervisor, the
  tools that need PT-2 (`plant`, `agent_run`, `actions`, `outbox`, `webhook`, `mcp`) and
  `pentest.yml` to come; PT-3 already there (`/api/ready`); PT-9, the release gate in `deploy.yml`, in its own PR
  [code]. Until PT-9, a full release isn't held by it. Whether v1's scope for `v1.0.0` is ARCHITECTURE §1 as
  it stands, and v2's scope (change management §5, release numbers) [decision].
- Before any BAA is recorded: `BAA_PROCESSORS` empty on both environments and no tenant in HIPAA
  mode [check]. Before the first purge of a retired client: time `purgePlan` on a Neon branch of
  production [check].
- `docs/security.md` §10 "Still to set": passkeys, Intuit's and Plaid's second factors, the scan as
  a required check, `ALERTS_TOKEN`, the bank-feed webhook exclusion [owner].
- Administrative [owner]: a security officer, the risk analysis, vendor BAAs and the client BAA and
  DPA, acceptable use, sanctions, training, background checks; adopt the three draft policies in
  `docs/policies/` and set them to 1.0 there and in `POLICIES`; counsel on the incident response
  notice periods; the information security policy's §3 wording; the first deletion drill on
  staging; 2026-Q4's access review before 31 December; the SOC 2 tool and when Type II starts
  [decision]; confirm PCI SAQ A.
- Not built [code]: a Purge client workflow input for the drill, the S-3 evidence pack, vendor
  reviews and training recorded in the product.

### 14.3 Plaid attestation (`docs/plaid-plan.md`), by 2027-04-10
[owner]: the vendor-console settings (`docs/security.md` §10); Plaid's "Reason for data access";
the accounts inventory (Intuit, Plaid, DNS, Twilio, Resend, ElevenLabs and the model consoles are
blank) and the first access review; the leaver test with a dummy user, logged; written policy
confirmation from everyone with access; the evidence folder, then attest. [decision]: deleting one
bank's transactions on a client's request; staging behind Cloudflare Access.

### 14.4 Trust (`docs/marketing/trust-plan.md`)
- [code]: record operators' model calls (the Builder, ops questions, the test bench; a migration);
  masking (needs an ARCHITECTURE version first); a self-serve full export; vendor deletion on
  retirement (T5); a contract test that no pay verb exists; ElevenLabs retention fields; the site's
  security page still says "Enterprise terms", "enterprise-grade" and "Nothing posts without
  approval".
- [owner]: the model providers' terms on file and which plan the Ops MCP connector runs under; ask
  for zero retention; ElevenLabs in its own workspace; the DPA with counsel.
- [decision]: masked names; documents read as text first; the data receipt in scope; deletion
  timing; the security page's wording.

### 14.5 Lockdown and unusual reads (`docs/lockdown-plan.md`, `docs/plan.md` §1.243 and §1.245)

A kill switch per client and for everything: it stops a client's AI calls, ends its runs in
progress and keeps its people out until the security officer unlocks it, with a Cloudflare edge
rule for when the app itself may be compromised (#668, #666, #705). Every 5 minutes, a person
reading a client far past normal use raises a to-do, an email to the security officer and a
Sentry warning; it locks nothing.
- `SECURITY_OFFICER_EMAILS` on staging and production (`docs/operations.md` §1.4), the edge
  rule's token `CLOUDFLARE_LOCKDOWN_TOKEN`, then `lockdown.yml` with `status` on staging [owner].
- The phone and desktop apps' own locked page [code].
- The read limits tuned on production's real use, and per-person baselines [code].

### 14.6 Registers (`docs/eol-inventory.md`)
Replace the *confirm* dates with checked ones [check]; record work devices (GOV-6) [owner]; the
next quarterly review, about February 2027 [owner].

## 15. Owner decisions not listed above

- **Billing**: the credit allowance per agent; whether allowances pool (built pooled); the
  prices; whether a client agent's test runs, paused days, trial and sign-off days are billed.
- **Wave 2 confirmations** (§7 item 8): Sloan's name and the merge from "Account check"; the agent
  address form; client test cases never gating shared skills; who sets "on its own".
- **Smaller defaults** (§7 item 10): the 60 s undo window; US federal holidays only; notification
  texts only from the client's own number; replay as a test run in the same client.
- **Matching** (§1.215): `invoice_two_systems`' 30-day window and a cent of tolerance; an equal
  amount alone never auto-matches; fuzzy weights; a rule's match stored as `exact`.
- **Books health** (§1.216): only reconciliations signed off in Mezonas count; the thresholds;
  whether to backfill more than 90 days.
- **Packs and areas** (§1.230–§1.235): a HIPAA client and a pack with our vendors; Close's
  accruals on by default or opt-in, and the default accrual account; AP's Bills to pay instead of
  invoice review (with both, each invoice runs twice), and an approved bill final in our records;
  the statement's counters and its audience; "Needs us" rules; usage shown to client admins only;
  deleting a learned note removes its row.
- **Repeat and choices**: whether the portal shows an agent's reason for a choice; `between` in
  business hours; more than 10 passes.
- **Texting**: a forwarded invitation can still learn a number is a client's contact (H10).
- **Reports**: reports by email; filtering by a KPI's value (`docs/reporting-plan.md`).

## 16. Language and legal

- A **fluent speaker's review** of Spanish, French, Portuguese, Italian and German: the portal's
  message files, `TIMELINE_WORDS`, `runAgent`'s language instruction, every `// fluent review`
  (the chart #578, setup #601, Procedures #602), the resume screen (H7), the handoff (§1.219),
  Bookkeeping (K7), the statement (§1.234), the governance copy (G9) and the output wording (§2).
- **Legal**: the site's terms and privacy (S3), measurement wording (S8), processor terms (S13),
  calls and texts (§9), agent accounts on third-party sites, the incident response notice periods
  (§14.2), the DPA (§14.4).

## 17. For later (not committed)

Ideas to consider in the future, not agreed work (CLAUDE.md, "Build small"). Each line: what it is,
why it might matter, the date and the PR or person it came from. The owner promotes one by moving it
to To do, or drops it by deleting the line; items older than 30 days come up in the weekly review.

- **The outcome check reads each change back from the client's tool** (2026-12-06, #1091): today
  "landed" is our action row's `done`; a read-back (the bill in QuickBooks with its amount) would
  catch a provider that answered yes and kept nothing.
- **The content review asks the agent's human owner, and holds a flagged result for them**
  (2026-12-06, #1091): today a flagged result is an item for us only.
- **A `retry_with` that patches fields** (2026-12-06, #1091): on a large input the supervisor's
  whole corrected input can hit its own max tokens.
- **The supervisor may raise a step's max tokens for one run** (2026-12-06, #1091): three staging
  runs failed at 4,096 and it could only propose a change.
- **Retry or draft a fix for a failed step it doesn't watch** (2026-12-06, #1091): a fork's or for
  each's failure is diagnosed only; `fix_flow` there needs the continuation from a non-work step.
- **WhatsApp's status in the Messaging page's section list** (2026-12-06, #1078): conversations
  kept, attachments on or off; the list shows none for it today.
- **Sloan's chat at `low` effort** (2026-12-06, #1072): its thinking is billed as output, about
  40% of a turn's cost; check it against Sloan's test cases first.
- **Sloan reads the last ~10 messages and the conversation's summary** (2026-12-06, #1072), not
  50 messages each turn.
- **A monthly cap for Sloan per client, with a plain "paused until next month" reply**
  (2026-12-06, #1072): Sloan sets no `maxMonthlyCostUsd`; at a cap today it only files a review.
- **Rate-limit the form page's routes per address** (2026-12-06, #1068): a short link's code is
  50 random bits, so guessing is hopeless, but a limit would make someone trying cheaper to notice.
- **Voice per cell and a spreadsheet layout on the filled-in table** (2026-12-06, #1065): answer
  columns stay ordinary column questions on `QuestionInput`, so both can be added cheaply.
- **Save a half-filled form as the person goes** (2026-12-06, #1065): today they press Save.
- **Edit an action step's own values in the builder** (2026-12-05, Bookkeeper): an action Do
  step's `rules.values` now reach its tool's settings (e.g. `book_confidence_auto`), set through
  the MCP or agent_edit only; a builder field would let the operator see and change them.
- **Sandbox: made-up inbound messages in a real client** (2026-12-04, Jammil's Sandbox redesign):
  an email or text made up and fed in, as the lab's personas do, for agents started by a message.
- **Sandbox: an outside test person from the portal** (2026-12-04): today the operator's tick only
  (invariant 8); a client-admin tick with a notice if clients ask for it.
- **Build every CRM key when the Sales area is switched on** (2026-12-05, #1053): today the
  first match after it does the work; only matters for a large CRM.
- **Count a nested for each's inner lists in the step budget** (2026-12-05, #1053): each loop
  is checked alone today.
- **One Zoho catch-up per client at a time** (2026-12-05, #1053): a for each's first wave of
  matches each starts its own catch-up (10 at once took about 7 minutes on a 1,700-record
  Sandbox); a pass under way could make the others wait or skip.
- **A D-U-N-S field named by the client** (2026-12-04, UCC matching): a setting for the Zoho
  field holding it, rather than a fixed list of API names, if a client names it otherwise.
- **Book a vendor's cash refund against its vendor credit** (2026-12-04, Jammil): a check or
  transfer back from a vendor arrives in the bank feed; the Bookkeeper could book it as a deposit
  from that vendor and apply it to the open vendor credit, so A/P stays right.
- **Copy every production agent to staging before each release** (2026-12-03, #973): run their
  scenarios there to catch a code change that breaks a live agent; worth it once many are live.
- **Offer templates in a handoff set to clients as one update** (2026-12-03, #973): today a client
  could take one half of a changed handoff pair.
- **Clear stale stand-in clients on staging** (2026-12-03, #973): pulled copies are scratch.
- **Check warranty repeats in both directions by service date** (2026-12-03, batch 2 tests): an
  older visit that arrives after the newer one is billed isn't caught today; service dates on
  both would let the late one flag the newer.
- **Flag a service date outside the invoice's period** (2026-12-03, batch 2 tests): not in the
  answer key, but a sign of a work order billed on the wrong invoice.
- **HTML email for summaries** (2026-12-03, invoice emails): agents send plain text only; a table
  of bills by customer would read better.
- **Replies to the invoice emails** (2026-12-03, invoice emails): a reply already finds the email it answers (reply tag, Message-ID) but starts nothing; decide what a reply does (review attached files, hand text to the process owner, or the agent answers) and give every email about one invoice a hidden case id, so a reply to the bills email and one to the summary reach the same case. Owner: nothing happens on replies until decided.
- **Act on a requester's reply to a quote recommendation** (2026-12-02, #910): today it goes to
  the client's team; the agent could ask the vendors they name or record the choice.
- **Send the requester's attachments with the RFQ** (2026-12-02, #910): vendors get the lines
  typed out, not the drawing or list the requester sent.
- **Preview a PDF inside a run or the persona inbox** (2026-12-02, #931): saves a click; needs a
  viewer we don't have.
- **Deliver an approval at `deliver_after`, not the next cron tick** (2026-12-02, #910): saves up
  to a minute per signed write.
- **Lazy route contracts in `apps/api`** (2026-12-02, #910): would cut startup work, which is close
  to Cloudflare's limit.
- **Single-use Sandbox upload links** (2026-12-02, #946): the MCP server's upload link works for 15
  minutes, more than once; one use each would narrow it, though it only writes quiet test files.
- **Read a very long service invoice in parts** (2026-12-02, #945): Read a service invoice answers in
  up to 64,000 tokens, about 150 work orders; a longer invoice would need reading by page range and
  joining the readings.
- **Bill a PM beyond the plan's frequency** (2026-12-02, #891): Plus covers quarterly and Essential
  semi-annual PM; an extra PM in the period would be billable, but needs the asset's PM history.
- **Check a contract's lead time against purchase orders** (2026-12-01, contract analysis):
  delivery later than the contract's lead time is a claim, but needs the order and receipt dates.
- **Remind before a contract renews or its notice period starts** (2026-12-01, contract analysis):
  auto-renewing contracts are easy to miss.
- **Hold a price list import to the contract's price hold and yearly increase cap** (2026-12-01,
  contract analysis): an increase past the cap would be caught before it is paid.
- **Check expenses and call-out minimums on labor invoices** (2026-12-01, contract analysis):
  needs invoice lines read as expenses or visits first.
- **Store each RFQ's lines and delivery date as columns** (2026-12-01, #862): today the lines are
  worked out again from vendor history, and a lead time taken from a date drifts if compare runs
  days after the quote.
- **Watch the Worker's startup time** (2026-12-01, #862): one quick deploy was refused for "Script
  startup exceeded CPU time limit" and passed on retry; near the limit, a deploy may fail for real.
- **The FP&A pack** (`docs/fpa-plan.md`): the owner said not yet (2026-11-16); its team design
  predates the step model and needs redoing on v5 first.
- "Ask an agent" and "Report to an agent" step kinds: dropped.
- **The Builder drafts AI steps that read a document**: a prompt line telling it an AI step reads
  the document named `documentId`, so it drafts W-9-style reads itself; left out of #841 because it
  changes recorded Builder fixtures (2026-12-01).
- **A client's own website with more than a username and password**: sign-ins that ask for the
  username on a page of its own, or an extra field (a last name), are sent to us today; finding
  those too would let more clients add sites themselves (2026-12-01, own websites PR).
- **Website logins on the client's own computer**: sites that don't allow agent logins from our
  browser (airlines, big retailers) often let a normal browser on the client's computer in; the
  desktop app could drive one there, from the client's own connection (2026-12-02, agent logins PR).
- **One agent number per client for codes**: each own website with a mobile buys its own codes
  number; one per client would cost less (2026-12-01, own websites PR).
- **The Inbox closes more on its own**: a directory suggestion once that person or company is in
  the directory, an invoice totals check once the invoice is booked; today they stay until someone
  answers (2026-12-02, Inbox tidy PR).
- **A logo for websites added before 2 Dec**: their cards show initials; fetching it on "Check the
  login" would brand them too (2026-12-02, website login cards PR).
- **Watch a browser session live, and hand it to a person**: Browser Run's live view, so the
  client can see the agent's browser and take over for a CAPTCHA or a code; also the way in for
  high-tier sites, whose sign-in by a person is not built (2026-12-01, browser login session).
- **W-9 and COI deadline in business days**: a business-hours clock, so "5 business days" isn't
  7 calendar days (2026-12-01, AP agents session 1).
- **A Sandbox test reply matched by its reference**: a reply without the reply address is matched
  by our Message-ID or `M-…` reference only from the contact's own address, so a test person's
  untagged reply in the Sandbox still isn't (2026-11-30).
- **Read a request to buy waits for an unread attachment**: it could read one with `docs.read`
  instead of naming it in `unreadDocuments`, if attachments often arrive before their reading
  (2026-11-30, R-ce676d).
- **The Builder with a full loop**: let the Builder work as Claude does through the MCP server,
  many turns with read tools (the agent's steps, the catalog on demand, the validator, test runs and
  their results) and small edits instead of one forced answer that rewrites the draft, since
  building through the MCP has been more accurate with the same model (owner, 2026-11-30; after
  `agent_edit` and `ops_call` work smoothly).
- **Cheaper Builder turns**: prompt caching on the Builder's system prompt and catalog (and on
  oversight and Sloan, which also resend large prompts), and medium effort for routine turns; a
  Builder turn cost about $0.68 on staging, Nov 25 to Dec 2 (2026-12-02, usage review).
- **Tests on a fixed clock**: the work statement and token usage tests read the real date, so a new
  month or year can break them again; a clock passed in would make them steady (2026-12-01,
  jammil-alt/countersign#827).
- **Neon scales to zero**: would save most of the remaining compute cost (about $37 a month at
  0.25 CU); needs Hyperdrive to stop holding idle connections and the every-minute cron to touch
  the database only when work is due (2026-12-02, jammil-alt/countersign#873).
- **Seeding: pull real data from a vendor's sandbox into a set** (2026-12-04, #1022; plan §12):
  richer sets than made-up ones.
- **Seeding: a lock or `cleaning` status for concurrent cleanups** (2026-12-04, #1021): two
  cleanups of one set could both call the vendor, if it ever matters.
- **Seeding: keep the QuickBooks and Plaid fakes out of production's bundle** (2026-12-04, #1021):
  the simulators reuse them; a staging-only bundle would leave them out.
- **Seeding: richer simulators** (2026-12-04, #1022, #1023): HubSpot deal-to-company
  associations, Odoo stock quantities, new spreadsheets or workbooks, recurring events; BILL
  payments checked to name a bill in the set.

## 18. Docs housekeeping

- `docs/ARCHITECTURE.md` (v0.24): fold in the Marketing area, the Bookkeeping area, the eval
  harness (§1.212) and metering (§1.210).
- `docs/audit-plan.md`: tick what merged (4.7, 5.1, 5.2, 9.1–9.6).

## Finished ids still cited elsewhere

Code and older documents cite these; they are done and kept here only so the citation resolves.
A1: WorkOS multi-factor required on both environments (owner, 2026-11-16), until A5 turns it off.
A2: our own second step, its Twilio subaccounts, Verify services and keys for both environments
(2026-11-18), on in production since the 2026-11-26 deploy. D2, D3: the desktop API and its
migration 0080 (#546, #548). G3, G4: a try on a Sandbox record, decisions' words changed on the
card (Wave Y, #589, #599).
