# Materials pack: notes

## Prices from QuickBooks bills (`materials.backfill-from-bills`, P-5)

Written 2026-11-08. The tool reads what the QuickBooks sync already stored: each bill's latest
raw record (`raw_record`, entity `Bill`, the QBO payload as sent) through the transaction mapped
from it (`transaction.source_raw_record_id`, connector `qbo`, kind `bill`). Nothing is called live.
Like the connector's own notes (`packages/connectors/src/qbo/NOTES.md`), the bill shape comes from
what we knew of the QBO v3 API and the connector's fake.

What it uses:

| Bill part | Used for |
|---|---|
| `Line[]` with `DetailType: ItemBasedExpenseLineDetail` | One price each: `Qty`, `UnitPrice`; the line's `Description` (else the item's name, `ItemRef.name`) only to name a listed line or a new vendor item |
| `Line[].ItemBasedExpenseLineDetail.ItemRef.value` | The line's unique id (DQ-003): it matches the vendor's item tied to that QuickBooks item (`vendor_item.ext.qbo`), and nothing else |
| `Line[].Id` | The line's key across the bill's versions, so a re-run or an edited bill adds nothing twice (its position when QBO gives no id) |
| `TxnDate` | The price's date |
| `CurrencyRef.value` | The price's currency (USD when absent) |
| The transaction's vendor | The vendor the price is for, and whose vendor items are matched |

What it can't use, and leaves:

- **Account lines** (`AccountBasedExpenseLineDetail`): an amount on an expense account, with no
  item, quantity or unit price. Owner, 2026-12-01: every bill line goes to the master data, so
  overall spend can be analyzed. Each is counted (`accountLines`) and listed in `newItemLines`
  with its amount and account; once the Master item manager answers, it is recorded against that
  master item with no vendor item, as one of its standard unit at the line's amount, marked
  `amountOnly` (and its account) on the observation, so a price analysis can tell it from a unit
  price. Priced once, like any line.
- **Units.** QBO bill lines carry no unit of measure. The price is taken to be per the catalog
  item's standard unit (a sheet, a board foot, each, ...), as a document line without a unit is,
  and marked `uomAssumed` on the observation. A bill that prices oak per thousand board feet, or
  hardware per box, records a wrong unit price for that line: check the shop's bills before
  backfilling a long range.
- **Item lines without a quantity or unit price** (QBO allows an item line with only an amount):
  skipped and counted.
- **Lines no vendor item has by their QuickBooks item** (DQ-003, owner 2026-12-01: a vendor item
  matches on its unique id or not at all, never on wording): listed in `newItemLines`, at most 50
  a call, for the Master item manager, and left unpriced. Its answers (`answers`: each line's
  `lineRef` and master item) are recorded against that master item, with the vendor's item tied
  to the line's QuickBooks item (made when the vendor has none in the standard unit), so the
  next line with that item matches. A line with no QuickBooks item is recorded with no vendor
  item. One QuickBooks item tied to two master items for a vendor (a generic "Materials" item)
  is no unique id: its lines are listed again.
- **QBO items themselves** (`Item` raw records: `Sku`, `PurchaseDesc`, `PurchaseCost`) are not read.
  A QBO item is the client's own name for a thing, not the vendor's, so it isn't an alias.
- **Vendor credits and card purchases** (`VendorCredit`, `Purchase`) are not read: bills only.
- **Deleted bills** (their `deleted` raw record version) are skipped; prices already recorded from
  them stay, like any price history.

To verify against a real QuickBooks company, once connected: how the shop enters material bills
(itemized or one account line), whether item lines carry descriptions, and whether quantities are
in the same unit the catalog uses.
