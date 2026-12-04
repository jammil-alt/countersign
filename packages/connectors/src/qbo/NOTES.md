# QuickBooks Online connector: notes

Written 2026-11-05. Intuit's developer docs (`developer.intuit.com`) could not be reached from the
build environment, and nothing has been called live. Everything below comes from what we knew of
the QBO v3 API before. The tests run against a fake QuickBooks (`fake.ts`) shaped the same way, so
**a mistake here is a mistake in the fake too**. Check each item under "To verify" against the docs
and the sandbox company (realm `9341458640918607`) before the shop's production QuickBooks is
connected.

**The self-test (2026-11-28, `apps/api/src/selftest/`, docs/operations.md).** Once a day on staging
the Sandbox's connection to the sandbox company runs these reads against the real API, so each one
below is checked every day and a failure is an `ops_health` finding with Intuit's words: `Account`
by `AccountType in ('Expense', 'Cost of Goods Sold')` (in words, ingredients item 3);
`DisplayName like '%…%'` on Vendor; `VendorRef = '…'` on Bill and the in-code payee filter on
Purchase, each with and without `TxnDate >=` (item 8); `VendorRef` and `POStatus` on PurchaseOrder;
`AttachableRef.EntityRef.Type` / `.value` on Attachable; `Balance > '0'` on Invoice; the
AgedReceivableDetail report's shape as read; `TxnDate = '…'` on Purchase (B-4 item 1, banking.find);
the GeneralLedger register's shape for a bank account (R-1 item 1); `select * from Vendor where
Active in (true, false) orderby Id` (vendor.create's duplicate read); `Item … Id in (…) and Active in
(true, false)` with a purchase order's item line (sandbox walk 9, its first part); the `DocNumber =`
reads of bill.create and purchaseorder.create; and the before reads of the memo, purchase cost and
invoice note writes (`GET /bill/{id}`, `/purchase/{id}`, `/item/{id}`, `/invoice/{id}`). It writes
nothing, so every write's own behaviour (sparse updates, `requestid`, created records) is still
unchecked below.

## What we built on

| Fact | Where in the code |
|---|---|
| Authorize at `https://appcenter.intuit.com/connect/oauth2` with `client_id`, `response_type=code`, `scope`, `redirect_uri`, `state`; the callback carries `code`, `state` and `realmId` | `index.ts` (`authorize`, `handleCallback`) |
| Scope `com.intuit.quickbooks.accounting` only | `api.ts` `QBO_SCOPE` |
| Token endpoint `POST https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer`, Basic auth (`client_id:client_secret`), form body `grant_type=authorization_code&code&redirect_uri` or `grant_type=refresh_token&refresh_token`; answer `access_token`, `refresh_token`, `token_type`, `expires_in` (3600), `x_refresh_token_expires_in` (about 100 days); `{"error":"invalid_grant"}` when the grant is gone (only that asks the client to connect again; `invalid_client` and the rest are our keys or Intuit's trouble, retried) | `api.ts` `qboTokenCall`, `qboRefresher` |
| Every refresh may return a new refresh token; the newest one must be stored every time | `oauth/tokens.ts` stores it; `qboRefresher` shares one refresh per refresh token in an isolate |
| Revoke at `POST https://developer.api.intuit.com/v2/oauth2/tokens/revoke`, Basic auth, JSON `{"token": "<refresh token>"}`; revoking the refresh token ends the grant | `index.ts` `revoke` |
| API base `https://sandbox-quickbooks.api.intuit.com` (sandbox) and `https://quickbooks.api.intuit.com` (production), paths `/v3/company/{realmId}/…`, `Accept: application/json` | `api.ts` |
| `minorversion=75` on every call (75 became the base minor version in 2025) | `api.ts` `QBO_MINOR_VERSION` |
| Query: `GET /query?query=select * from Bill where … orderby … startposition N maxresults M` (at most 1000), answer `QueryResponse.<Entity>[]`; string literals in single quotes, a quote escaped with a backslash | `api.ts` `query`, `qboLiteral` |
| Read: `GET /bill/{id}` → `{ "Bill": {…} }`; an unknown id answers 400 with `Fault.Error[].code` `610` (Object Not Found) | `api.ts` `read` |
| Update: `POST /bill` (`/purchase`, `/item`) with `Id`, `SyncToken`, `sparse: true` and the fields to change; a sparse `Line` replaces the whole line list; the answer is the new record with the next `SyncToken` | `tools.ts` |
| A stale `SyncToken` is refused with 400, `Fault.Error[].code` `5010` (Stale Object Error) | `api.ts` → `QboStaleObjectError` |
| `requestid` query parameter makes a write idempotent: the same id within Intuit's window gets the first answer | `api.ts` `qboRequestId` (from the external action's idempotency key) |
| Errors: `Fault.Error[{Message, Detail, code}]`, auth errors as lower-case `fault.error[]` | `api.ts` `readFault` |
| Every response carries an `intuit_tid` header, Intuit's id for the request, which its support asks for | `api.ts` `intuitTidOf`: kept on `QboApiError.intuitTid` and appended to its message, so it reaches the step's error and the logs |
| 401 means the access token expired: refresh once and retry | `api.ts` via `tokenManager.withAccessToken` |
| Throttling: about 500 requests a minute and 10 at once per company; over it, 429 | `api.ts` `RealmThrottle` (450/min, 10 at once, per isolate), 3 retries at 1 s, 2 s, 4 s or `Retry-After` |
| CDC: `GET /cdc?entities=Bill,Purchase,…&changedSince=<ISO time>` → `CDCResponse[].QueryResponse[]` with one block per entity; deleted records come as `{ "Id", "status": "Deleted", "MetaData.LastUpdatedTime" }`, after the others; at most 30 days back and 1,000 objects per answer, no paging. An answer at 1,000 in all (or one entity at 1,000) is not trusted: each entity is read again on its own by CDC, and one still at 1,000 alone is paged by query (`Metadata.LastUpdatedTime >= …`, 1,000 a page) before the CDC point moves on (audit 2.5) | `sync.ts`; the fake cuts an answer off at 1,000 objects |
| Attachable: `FileName`, `ContentType`, `Size`, `Note`, `AttachableRef[].EntityRef {type, value}`; notes have no file | `@countersign/core` `mapQboAttachable` |
| Download: `GET /download/{attachableId}` answers a short-lived link (text); the link needs no token | `api.ts` `download` |
| Upload: `POST /upload`, `multipart/form-data` with `file_metadata_0` (JSON Attachable with `AttachableRef`, `FileName`, `ContentType`) and `file_content_0` (the file); answer `AttachableResponse[].Attachable` | `api.ts` `upload` |
| List a record's attachments: `select * from Attachable where AttachableRef.EntityRef.Type = 'Bill' and AttachableRef.EntityRef.value = '145'` | `tools.ts` |
| Company name: `GET /companyinfo/{realmId}` → `CompanyInfo.CompanyName`, `Country` | `index.ts` `handleCallback` |
| Webhooks: one endpoint per app; header `intuit-signature` = base64 HMAC-SHA256 of the raw body under the app's verifier token; body `{ eventNotifications: [{ realmId, dataChangeEvent: { entities: [{ name, id, operation, lastUpdated }] } }] }`; Intuit wants a quick 200 | `webhook.ts`; apps/api `routes/qbo.ts` |
| No webhook for Attachable (owner, 2026-11-05: the app subscribes to Account, Bill, Item, Purchase, Vendor) | Attachments are read by query in order of last change (`select * from Attachable where Metadata.LastUpdatedTime >= … orderby Metadata.LastUpdatedTime`, 25 a page) after each CDC read that names one, and through the initial sync's 90 days after the rest of it; a step downloads at most 16 MB of files and the next goes on from there (audit 2.3). CDC still brings their deletions |

## To verify

Against the docs:

1. The minor version: is 75 still the base, and does anything we read or send change with it?
2. CDC: the 30-day limit, the 1,000-object cap (per answer, as the docs say, or per entity: we
   handle both), whether deleted objects come after all the others in an answer, whether
   `Attachable` and `VendorCredit` are accepted in `entities`, the `changedSince` formats accepted
   (we send UTC with `Z`, floored to whole seconds like a query's times: flooring only reads a
   little more), and the exact shape of a deleted record. Deletions of an entity that
   alone has 1,000 changes since the last read may be missed: queries can't see them (audit 2.5);
   the sync reports it ("qbo CDC cap: deletions may be missed", with the entity and connection).
   Name lists read by query after a capped answer send `and Active in (true, false)` (made inactive
   is how QuickBooks deletes them): check that the filter combines with `Metadata.LastUpdatedTime`.
3. Throttling numbers (500 a minute, 10 at once per realm; separate limits for batch and for
   attachments?) and whether 429 answers carry `Retry-After`.
4. `requestid`: its maximum length (we send 36 hex characters), how long Intuit remembers it, and
   whether `/upload` honours it.
5. Sparse updates: whether a sparse `Purchase` update needs `PaymentType` and `AccountRef` (we send
   them unchanged), whether a sparse `Item` update needs `Name` (we send it unchanged), and that a
   sparse `Line` replaces the whole list (kept lines are sent back with their `Id`).
6. Whether QBO checks `Amount = Qty × UnitPrice` on item lines, and its rounding (we refuse lines
   where the amount is not qty × unit price rounded half up to cents). Also that a bill takes a
   negative `AccountBasedExpenseLineDetail` line (a discount or credit) while its total stays above
   zero, as the QuickBooks screen does (`tool-kit.ts` `BillLine`, 2026-12-04). And that a vendor
   credit is created by `POST /vendorcredit` with a bill's body less `DueDate` (`VendorRef`,
   `DocNumber`, `TxnDate`, positive `Line`s) and answers `{ "VendorCredit": {…} }`, and that
   `select * from VendorCredit where DocNumber = '…'` works as it does on Bill (`bill-create.ts`
   `vendorCreditCreateTool`, 2026-12-04).
7. Whether QBO gives new lines the ids of lines they replace (our "already done" check does not
   rely on line ids).
8. Query filters we use: `Metadata.LastUpdatedTime >= '<UTC time, whole seconds, Z>'` with
   `orderby Metadata.LastUpdatedTime` (attachments and a capped CDC's catch-up). We send no
   fractions of a second (the docs list error 300, "Time value is incorrect"; the fake refuses
   them): check that form is accepted. Paging reads the last second it reached again, whole; only a
   second that fills a whole page is paged into by position, so ties within it must come in the
   same order each time, and a row changed between two such pages may be missed (QuickBooks has no
   second sort key we know of). A file that fails to download is tried by later syncs (one failure
   counted in ten minutes, never a 429); after three its attachment is stored without the file,
   reported ("qbo attachment stored without its file") and tried again once a day;
   `VendorRef = '…'` on Bill (a Purchase's `EntityRef` is not queryable, checked on staging
   2026-11-27: its payee is filtered in code), `Id in (…)`,
   `DocNumber`, `TxnDate` ranges, `DisplayName like '%…%'`, `Name like '%…%'`, and
   `AttachableRef.EntityRef.Type` / `.value` on Attachable. Also that `select * from Vendor` returns
   active vendors only.
9. Download: that `/download/{id}` answers the link as plain text, its lifetime, and the hosts it
   points at (we refuse anything that is not public `https`).
10. Upload: the multipart part names, which content types QBO takes, the size limit (we send our
    documents, at most 32 MB), and the answer's shape on a refusal.
11. Webhooks: the header name and encoding (base64, not hex); the classic `eventNotifications`
    body versus the CloudEvents array Intuit announced moving to (we read both: which one does the
    "Mezonas" app get, and from when?); retries and their timing.
12. Refresh tokens: whether an older refresh token keeps working for a while after a newer one is
    issued. If it does not, two isolates refreshing at once race: one isolate shares its refresh;
    across isolates `tokenManager` saves only over the token it started from and, when Intuit
    refuses the spent one (`invalid_grant`), carries on with the newer token another isolate
    stored (docs/enterprise-readiness.md E1). Watch for `invalid_grant` right after a refresh.
13. The current Intuit developer terms and what production keys need (app review, the security
    questionnaire, the EULA and privacy policy links: the public site has them, §1.29).

Against the sandbox company (`9341458640918607`, QBO Plus, US):

1. Sign in from staging's portal: the callback lands on `/api/connections/qbo/callback`, forwards to
   `/connections/qbo/callback`, and the connection shows "Harbor…" (the sandbox's real name).
2. The first sync: vendors, items, 90 days of purchases, bills and vendor credits, attachments as
   documents linked to their transactions, no runs started.
3. Create a bill in the sandbox with a PDF attached: the webhook starts a sync within a minute, the
   bill becomes a transaction and `transaction.created` starts an intake agent. The attachment
   arrives with the next sync whose CDC names it (no webhook for Attachable).
4. Itemize that bill from a run, approved in the portal: lines replaced, `TotalAmt` unchanged,
   `SyncToken` moved on; edit the bill in QuickBooks while an approval waits and check the action
   fails as stale.
5. Attach an uploaded invoice: it shows in the bill's attachments in QuickBooks.
6. Update a memo and an item's purchase cost.
7. Disconnect from the portal: the app disappears from the sandbox company's connected apps.
8. Throttle by running a full sync and an agent at once; look for 429s in the logs.
9. C2.4 (docs/plan.md §1.205): a purchase order with an item line. First the read it makes before
   proposing and again before writing, `select * from Item where Id in ('…') and Active in (true,
   false) maxresults 1000`: that it answers inactive items too, with `Active` and `Type` (an
   inactive item and a `Category` are refused by name). Then create a purchase order with one item
   line (a NonInventory item, `Qty` and `UnitPrice` as quoted) and one account line, and check in
   QuickBooks: both lines kept, the item line's amount `Qty × UnitPrice`, the item's expense
   account used. Also try an item without "I purchase this" (no `ExpenseAccountRef`): refused by
   QuickBooks, or taken? We don't refuse it ourselves.

## Accounts receivable and create bill (v0.12, W1-F, 2026-11-06)

Built the same way: against the fake, from what we knew of the API, nothing called live.

| Fact we built on | Where in the code |
|---|---|
| `Customer`, `Invoice` and `Payment` are queryable (`select * from Invoice where TxnDate >= …`) and accepted in CDC's `entities` | `sync.ts`, `@countersign/core` `QBO_SYNCED_ENTITIES` |
| Invoice: `CustomerRef {value, name}`, `DocNumber`, `TxnDate`, `DueDate`, `TotalAmt`, `Balance`, `PrivateNote`, `EmailStatus`, `Line[]` with `SalesItemLineDetail {ItemRef, Qty, UnitPrice}` and a `SubTotalLineDetail` line | core `QboInvoiceRaw`, `mapQboInvoice` |
| A payment lowers its invoices' `Balance` and moves their `SyncToken`, so CDC brings the invoices again; Payment `Line[].LinkedTxn[{TxnId, TxnType: "Invoice"}]`, `UnappliedAmt`, `PaymentRefNum` | `records.ts` `toPayment`; `fake.ts` `receivePayment` |
| A voided invoice keeps its row with `TotalAmt` 0, `Balance` 0 and a `PrivateNote` starting "Voided"; there is no void flag | core `isVoidedQboInvoice` |
| Report: `GET /reports/AgedReceivableDetail?report_date=YYYY-MM-DD&aging_method=Report_Date[&customer=<id>]`; columns carry `MetaData[{Name: "ColKey", Value}]` with keys `tx_date`, `txn_type`, `doc_num`, `cust_name`, `due_date`, `subt_amount`, `subt_open_bal`; rows are sections titled "Current", "1 - 30 days past due" … "91 or more days past due", data rows' `txn_type` cell has the transaction's `id`, the customer cell the customer's `id`; money as plain strings ("2280.50") | `ar.ts` `readAgingReport`, `fixtures/qbo/report-aged-receivable-detail.json` |
| Invoice filters `CustomerRef = '8'`, `Balance > '0'`, `DueDate < '…'`; Payment filter `CustomerRef = '…'`; `Bill` filter `DocNumber = '…'` matches exactly | `ar.ts`, `bill-create.ts` |
| A sparse Invoice update with only `Id`, `SyncToken`, `sparse` and `PrivateNote` changes the private note alone; `PrivateNote` holds at most 4000 characters | `ar.ts` `addNoteTool`, `QBO_PRIVATE_NOTE_MAX` |
| Create a bill: `POST /bill` with `VendorRef`, `DocNumber`, `TxnDate`, `DueDate`, `CurrencyRef`, `PrivateNote` and `Line[]` (both expense detail types), no `Id`; the answer is the bill with `Id` and `SyncToken` "0"; `requestid` makes it idempotent | `bill-create.ts` |

To verify (docs, then the sandbox company):

1. Every row above, especially the report's name, parameters, column keys, section titles and
   whether `aging_method=Report_Date` is the default; whether the report includes credit memos and
   journal entries (we keep invoices only).
2. How a voided invoice reads in the API and in CDC (our `void` rule), and whether a deleted
   invoice comes through CDC as `status: "Deleted"` like the other entities.
3. The `PrivateNote` limit (4000?) and that a sparse update with only `PrivateNote` leaves lines,
   totals and the email status alone.
4. Whether a new bill in a company with automated sales tax or a home-currency mismatch gets a total
   other than its lines (we fail the action for a person if so).
5. Webhooks: the Intuit app's subscription is Account, Bill, Item, Purchase and Vendor. Add
   Customer, Invoice and Payment so a payment syncs within a minute (CDC every 15 minutes covers it
   meanwhile).
6. Sandbox walk: connect, see invoices and payments sync (365 days), receive a payment and see the
   receivable become paid with `receivable.paid`, read the aging report and compare it with
   QuickBooks' own screen, add a note to an invoice, create a bill from an uploaded invoice.

## QuickBooks ingredients (P-2, 2026-11-07)

Built the same way: against the fake, from what we knew of the API, nothing called live.

| Fact we built on | Where in the code |
|---|---|
| `Account` is queryable with `AccountType in ('Expense', …)`, `Name like '%…%'`, `Active = true` / `Active = false`; it carries `Name`, `FullyQualifiedName` (parents joined by `:`), `AccountType` (words, e.g. "Cost of Goods Sold"), `AccountSubType` (one word, e.g. "SuppliesMaterialsCogs"), `Active`, `CurrencyRef` | `ingredients.ts` `accountQueryTool`, `records.ts` `toAccount` |
| `Class` is queryable the same way and carries `Name`, `FullyQualifiedName`, `Active` (and `SubClass`, `ParentRef`) | `ingredients.ts` `classQueryTool`, `records.ts` `toClass` |
| Name lists answer active records unless asked otherwise, and `Active in (true, false)` brings inactive ones too | `tool-kit.ts` `lineRefsProblem`, `ingredients.ts` `vendorsNamed`; our reads always send `Active = …` |
| Both expense line details (`AccountBasedExpenseLineDetail`, `ItemBasedExpenseLineDetail`) take `ClassRef`, `CustomerRef` and `BillableStatus` (`Billable`, `NotBillable`, `HasBeenBilled`) on bills, purchases and purchase orders | `tool-kit.ts` `lineCoding`, `wireLine` |
| A bill line's class is kept when the company tracks classes per line ("Assign classes: one to each row in transaction"); with classes per transaction or off, QuickBooks ignores or refuses a line's `ClassRef` | not handled: the line's class is sent as given |
| Create a vendor: `POST /vendor` with `DisplayName` (required, at most 500 characters), `CompanyName`, `PrimaryEmailAddr.Address`, `PrimaryPhone.FreeFormNumber`, `BillAddr` (`Line1`, `Line2`, `City`, `CountrySubDivisionCode`, `PostalCode`, `Country`), `TermRef`; the answer is the vendor with `Id` and `SyncToken` "0" | `ingredients.ts` `vendorCreateTool` |
| Display names are unique across vendors, customers and employees, case aside: a taken one answers 400 with code `6240` ("Duplicate Name Exists Error") | `ingredients.ts` (mapped to a duplicate refusal) |
| `GET /term/{id}` reads payment terms (`Name`, `Active`) | `ingredients.ts` `companyTerms` |
| Create a purchase order: `POST /purchaseorder` with `VendorRef`, `APAccountRef`, `DocNumber`, `TxnDate`, `DueDate` (the expected date), `CurrencyRef`, `PrivateNote` (the memo the vendor doesn't see), `ShipAddr`, `Line[]` (both expense detail types); the answer has `POStatus` "Open" and `TotalAmt` | `purchase-order.ts` |
| `APAccountRef` on a purchase order: we send the one active Accounts Payable account in the order's currency, or none | `purchase-order.ts` `payablesAccount` |
| `PurchaseOrder` is queryable by `Id in (…)`, `DocNumber =`, `VendorRef =`, `POStatus =`, `TxnDate` ranges | `purchase-order.ts` |
| Creating a purchase order doesn't email it to the vendor (`EmailStatus` stays "NotSet") | the approval card says we don't send it |
| C2.4: an item line on a purchase order names a QuickBooks item (`ItemRef`); `Item` is queryable by `Id in (…)` with `Active in (true, false)` and carries `Active` and `Type` (`Category` for a product list heading, never on a line) | `purchase-order.ts` `itemRefsProblem`; check 9 under "Against the sandbox company" |

To verify (docs, then the sandbox company):

1. Every row above, first whether `APAccountRef` is required on a new purchase order, and what
   QuickBooks does with a company that has more than one A/P account.
2. The `like` operator on `Account.Name` and `Class.Name`: case, and whether `%` works at both ends.
3. Whether `AccountType in (…)` takes the words ("Cost of Goods Sold") or the enum names
   (`CostOfGoodsSold`) in a query; we send what an agent gives, and the fake keeps the words.
4. Class tracking: which company setting makes a line's `ClassRef` stick, and what the API answers
   when classes are off. We could read `Preferences.AccountingInfoPrefs.ClassTrackingPerLine` and
   refuse early; we don't yet.
5. `BillableStatus` on a purchase order line: kept, ignored or refused? And whether a line with a
   customer and no `BillableStatus` defaults to `NotBillable` (we always send one).
6. Duplicate vendor names: whether `6240` is also the code when the name is an inactive vendor's,
   and the limit on `DisplayName` (500?), `CompanyName` (100?) and `FreeFormNumber` (30?).
7. Whether `requestid` is honoured on `POST /vendor` and `POST /purchaseorder` as on bills.
8. Sandbox walk: list accounts and classes, add a vendor, create a purchase order for it with a
   class and a billable customer on a line, see it open in QuickBooks, then receive it into a bill
   by hand and check the order closes (we don't link bills to orders yet).

## The chart of accounts (B-2, 2026-11-08, docs/plan.md §1.79)

Built against the fake; check against the sandbox company:

1. `Account`, `Class` and `Department` are accepted in CDC's `entities` and come back with
   `Active: false` (or as a deleted row) when made inactive in QuickBooks; `select * from …` returns
   active ones only. Locations are QuickBooks' Department (named Location in some companies).
2. `Classification` is on every Account (we fall back to the account type's classification).
3. A connection already on CDC reads its whole ledger once (the cursor's `ledger` flag), then CDC.
4. The payment account of a Purchase (`AccountRef`) is kept as `ext.qbo.accountId` for matching
   bank transactions.
5. QuickBooks' own bank feed ("For review" in Banking) isn't in the Accounting API, as far as we
   know: confirm, since it decides whether a client keeps QuickBooks' feed for an account.

## Booking bank transactions (B-4, 2026-11-08, docs/plan.md §1.79)

Built against the fake; check against the sandbox company:

1. `select * from Purchase|Deposit|Transfer where TxnDate = '…'` filters by day (the duplicate check).
2. A Purchase with `PaymentType: "Cash"` from a Bank account and `"CreditCard"` from a Credit Card
   account; `Credit: true` for a card refund; `EntityRef` with `type: "Vendor"`.
3. A Deposit's `DepositLineDetail.AccountRef` (an income account) and `ClassRef`; whether QuickBooks
   wants `Entity` on the line.
4. A Transfer between a bank and a card account (a card payment) is accepted, and `Amount` comes back.
5. The private note keeps our `[Mezonas bt-…]` mark as written (length, characters), so a retried
   write finds its own record.
6. `qbo.banking.find` (`docs/plan.md` §1.187): `select * from Deposit where TxnDate = '…'` and the
   same for Transfer and Purchase return `PrivateNote` with the mark as written, and a record
   written a moment before (no lag), so the Bookkeeper finds a deposit or transfer it wrote and
   never recorded instead of writing it again. Also whether more than 1000 records on one day need
   `startposition` (we read the first 1000). Bookkeeping stays off for clients until this passes.

## The ledger's set-up (2026-11-08, docs/plan.md §1.79)

`qbo.account.*`, `qbo.class.*`, `qbo.location.*` create and update, always signed. Built against the
fake; check against the sandbox company:

1. A name's limits (100 characters, no colon or double quote) and an account description's (100).
2. `select * from Account|Class|Department where Name = '…' and Active in (true, false)`.
3. Creating a sub-account (`SubAccount: true`, `ParentRef`) under a parent of the same type, a
   sub-class (`SubClass`) and a sub-location (`SubDepartment`); and making one top level again by
   sending the flag `false` with no `ParentRef` in a sparse update.
4. Whether a sparse update needs `Name` (we send it unchanged) and `AccountType` (we send it only
   when it changes).
5. Changing an account's type once it has transactions: which changes QuickBooks refuses, and its
   error code (we pass its words on).
6. Duplicate names answer 6240; a repeated `requestid` answers the first result again.
7. Departments are named "Location" in some companies' settings; the API entity stays Department.

## The register, for reconciliation (R-1, 2026-11-08, docs/plan.md §1.80)

`qbo.account.register` reads `GET /reports/GeneralLedger?account=<id>&start_date&end_date&columns=tx_date,txn_type,doc_num,name,memo,subt_nat_amount,rbal_nat_amount`.
Built against the fake; check against the sandbox company:

1. The answer's shape: `Columns.Column[].MetaData` with `ColKey`, sections with a "Beginning
   Balance" row, data rows with `txn_type` carrying the transaction's `id`.
2. That `subt_nat_amount` is signed as the account's own balance (a bank deposit positive, a card
   charge positive as it raises what is owed), and `rbal_nat_amount` is the running balance.
3. That `account=` takes the account id (not its name), and sub-accounts' postings: included or not.
4. Accrual versus cash basis (`accounting_method`): we send none; a bank account is the same either way.
5. Report limits (rows per report) for a busy account in one month.


## Reconciling: not possible through the API (Dev queue, docs/plan.md §1.125)

As far as we know, QuickBooks Online's Accounting API has no way to reconcile: no endpoint marks
transactions reconciled or closes a reconciliation, and the `Purchase`, `Deposit` and `JournalEntry`
entities expose no writable cleared or reconciled status. Reconciliation (`packs/bookkeeping/src/
reconcile/`) therefore matches and reports in Mezonas and leaves the reconcile itself to a person in
QuickBooks. A Dev queue request for "mark items reconciled in QuickBooks" closes as `not_possible`.
Unchecked against a sandbox company: confirm with Intuit's API reference and the sandbox before
relying on it for a client.

## Customer and job names (Dev queue, DQ "QuickBooks read: customer parent and is-job")

Whether `qbo.aging_report` (`ar.ts`) returns the full "Parent:Job" name for a sub-customer can't be
told from the code: every connector is built against a fake (`fake.ts`), which returns whatever the
test wrote. It needs the sandbox company: run the aging report for a customer with a job and read
the row's name. If it carries "Parent:Job", the request closes as `config`.

## Books health (docs/plan.md §1.216)

The checks (core `books-health/`) read synced records through `loadQboBooks` (`books.ts`). Built
against the fake (`books-company.ts`); check against the sandbox company:

1. `Account.CurrentBalance`'s sign: an asset positive when the company has it, a liability
   (Accounts Payable, Credit Card, the other liabilities) positive when it owes it, so below zero is
   wrong for both. A card with a credit on it should read negative.
2. Undeposited Funds is `AccountSubType: "UndepositedFunds"`, and a `Payment` with no
   `DepositToAccountRef` lands there. Deposits aren't synced, so which payments are still waiting
   is inferred (the newest that make up the balance).
3. Reconciled status isn't in the API (above), so only reconciliations signed off in Mezonas count;
   one done in QuickBooks alone reads as "never reconciled with us".
4. An initial sync reads 90 days of bills and purchases and a year of invoices and payments, so a
   bill older than 90 days is outside overdue bills until a backfill reads further back.

## Journal entries, for the Close pack (docs/plan.md §1.232)

`qbo.journal.create` writes a `JournalEntry` (`POST /journalentry`): `TxnDate`, `PrivateNote` with
the close entry's mark (`[Mezonas ce-<id>]`), and `Line` rows of `DetailType:
"JournalEntryLineDetail"` with `PostingType` `Debit` or `Credit` and an `AccountRef`. Built against
the fake; to check in the sandbox:

1. UNCHECKED: `select * from JournalEntry where TxnDate = '…'` filters by day, as for Purchase.
2. UNCHECKED: a journal entry whose debits and credits differ is refused (fault 6060 in the fake);
   the tool refuses it before sending in any case.
3. UNCHECKED: a line to Accounts Payable or Receivable needs an `Entity` (vendor or customer);
   accruals credit an Other Current Liability account, so the template's entries need none.
4. UNCHECKED: the `requestid` makes a resent create return the first entry.
5. Journal entries aren't synced (`QBO_SYNCED_ENTITIES`); the close reads what it wrote from its
   own `close_entry` rows.

## Customers, items and invoices, and the sample company (owner, 2026-11-29)

`sales.ts` adds three writes, each an external action behind approval: `qbo.customer.create`
(`POST /customer`, a job with `Job: true`, `ParentRef` and `BillWithParent: false`),
`qbo.item.create` (`POST /item`, `Type` `NonInventory` or `Service`, `IncomeAccountRef`, and
`PurchaseCost`, `PurchaseDesc` and `ExpenseAccountRef` for something bought) and
`qbo.invoice.create` (`POST /invoice`, `SalesItemLineDetail` lines with `ItemRef`, `Qty` and
`UnitPrice`, `CustomerMemo`, `PrivateNote` with the mark `[Mezonas <reference>]`, `EmailStatus:
"NotSet"`). The Sandbox's "Put it in QuickBooks" (apps/api `sandbox/sample-quickbooks.ts`) is their
first user. Built against the fake; nothing has been called live. To check in the sandbox company:

1. UNCHECKED: 6240 ("Duplicate Name Exists") is the answer for a customer's display name already
   used by a customer, vendor or employee, and for an item's name already used by an item.
2. UNCHECKED: a job made with `Job: true` and `ParentRef` shows under its parent as a sub-customer
   (not one of QuickBooks' newer "Projects", which the API doesn't create), with
   `FullyQualifiedName` "Parent:Job". A job's display name must be unique on its own, not only
   under its parent: we compare it with every customer's.
3. UNCHECKED: a `NonInventory` or `Service` item needs `IncomeAccountRef` (we always send one and
   the fake refuses one without), and an item with a `PurchaseCost` needs `ExpenseAccountRef`
   (we refuse one without). Names are at most 100 characters and can't hold a colon; whether a
   double quote is taken (the sample's item names carry none).
4. UNCHECKED: `PurchaseCost` and `UnitPrice` take 4 decimals (we refuse more).
5. UNCHECKED: `select * from Invoice where DocNumber = '…'` matches exactly; we compare the number
   on letters and digits after. Whether a company without custom transaction numbers keeps the
   `DocNumber` we send or numbers the invoice itself (we'd then not find it by number: the mark in
   its private note still names it to the retry, but the sample's second run would make another).
   The sample's preview reads invoices by `select * from Invoice where TxnDate >= '…'` (three
   years, paged by `orderby Id`), as it reads bills and purchases: unchecked on Invoice.
6. UNCHECKED: `EmailStatus: "NotSet"` on a new invoice sends nothing to the customer, and a
   customer's email on the invoice (`BillEmail`, which we don't send) isn't filled in and sent
   from the customer record by itself.
7. UNCHECKED: whether automated sales tax adds tax to an invoice made this way (lines with no
   `TaxCodeRef`). If it does, the total no longer matches and the write fails as `TOTAL_CHANGED`
   for a person to look at, after QuickBooks made the invoice.
8. UNCHECKED: an account's `AcctNum` is kept when the company has account numbers off (the
   sample's accounts carry numbers), and a sub-account named like a top-level account ("Fuel"
   under "Automobile" in Intuit's sample company) doesn't make a top-level "Fuel" a duplicate.
9. ~~There is no `qbo.payment.create` yet~~: there is now (below), and the sample makes its
   payments with it.

### Payments (owner, 2026-11-29)

`qbo.payment.create` (`POST /payment`) records a payment received from a customer: `CustomerRef`,
`TxnDate`, `TotalAmt`, `PaymentMethodRef` (the method's name resolved to its id), `PaymentRefNum`
(a check's number), `DepositToAccountRef` when one is given, `PrivateNote` with the mark
`[Mezonas <reference>]`, and a `Line` per invoice paid with its `Amount` and `LinkedTxn` (`TxnType:
"Invoice"`). What the lines don't take is left on the customer's account as a credit; no lines is a
payment wholly unapplied. We refuse lines that take more than the total or more than an invoice's
open balance, an invoice of another customer, and a payment of the customer's with the same mark or
reference number. The fake makes payments and takes each line off its invoice's balance. Built
against the fake; nothing has been called live. To check in the sandbox company:

1. UNCHECKED: with no `DepositToAccountRef` the payment goes to Undeposited Funds (the card says
   so), and a `DepositToAccountRef` must be a Bank or Other Current Asset account (we refuse any
   other type).
2. UNCHECKED: a payment with no `Line` stays unapplied (`UnappliedAmt` = `TotalAmt`), and
   QuickBooks doesn't apply it to the customer's open invoices by itself, whatever the company's
   "Automatically apply credits" setting. If it does, the write fails as `PAYMENT_CHANGED` for a
   person to look at, after QuickBooks made the payment, and the sample's RB-1002 would be paid.
   Also whether a payment applied on its lines comes back with `UnappliedAmt` (we work it out when
   it doesn't).
3. UNCHECKED: a payment's `CustomerRef` must be the invoice's own customer: a job's invoice is paid
   by a payment to the job, not to its parent (we refuse an invoice of another customer, a parent's
   included).
4. UNCHECKED: the fault QuickBooks answers for a line over the invoice's open balance or lines over
   the total (the fake answers 6000); we refuse both before writing, so only a change between our
   look and the write would meet it.
5. UNCHECKED: `select * from PaymentMethod` lists the company's methods (a new sandbox company has
   Cash, Check and the card brands; the fake has those), and `select * from Payment where
   CustomerRef = '…'` filters on the customer, as on Invoice. `PaymentRefNum` is at most 21
   characters.
6. UNCHECKED: the sample's preview reads payments by `select * from Payment where TxnDate >= '…'`,
   as it reads bills, purchases and invoices.
