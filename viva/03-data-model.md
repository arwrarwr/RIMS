# 3. Data model

The schema is in `src/lib/server/db/schema.ts`. Drizzle generates the SQL migrations from it, which are in `drizzle/`.

## Units: the conventions examiners like to ask about

| Kind of value | Stored as | Example | Why |
| --- | --- | --- | --- |
| Money | **integer paise** | ₹118.50 → `11850` | Floating point cannot store 0.1 exactly: `0.1 + 0.2 = 0.30000000000000004`. Integers never drift, so totals always add up to the paisa. |
| Quantity, packaged goods | integer **pieces** | 3 packets → `3` | Pieces are whole |
| Quantity, loose goods | integer **grams** | 1.250 kg → `1250` | Again no fractions; 1 g precision is enough for a shop |
| Price | per piece, or **per kilogram** for loose goods | Rice ₹62/kg → `6200` | Matches the shelf label |
| GST rate | integer **basis points** | 18% → `1800` | 1 basis point = 0.01%, so rates stay integers |
| Calendar date | text `'YYYY-MM-DD'` in **Indian time** | `'2026-12-11'` | A sale at 00:30 IST belongs to the Indian day, not the UTC day |
| Instant | timestamp in milliseconds | `created_at` | Exact moment for the audit trail |

Helpers: `src/lib/money.ts` (paise, GST split, parsing typed amounts without floating point) and `src/lib/dates.ts` (Indian date, financial year).

## Entity-relationship diagram

```mermaid
erDiagram
    USER ||--o| OWNER_PIN : "has (Owner only)"
    CATEGORY ||--o{ PRODUCT : groups
    BRAND |o--o{ PRODUCT : makes

    SUPPLIER ||--o{ PURCHASE_ORDER : receives
    PURCHASE_ORDER ||--|{ PURCHASE_ORDER_LINE : contains
    PRODUCT ||--o{ PURCHASE_ORDER_LINE : "is ordered in"
    PURCHASE_ORDER ||--o{ GOODS_RECEIPT : "is delivered by"
    GOODS_RECEIPT ||--|{ GOODS_RECEIPT_LINE : contains
    PURCHASE_ORDER_LINE ||--o{ GOODS_RECEIPT_LINE : "is received in"
    GOODS_RECEIPT_LINE |o--o| BATCH : creates

    PRODUCT ||--o{ BATCH : "is stocked as"
    BATCH ||--o{ STOCK_MOVEMENT : "is explained by"
    STOCK_COUNT ||--|{ STOCK_COUNT_LINE : contains
    BATCH ||--o{ STOCK_COUNT_LINE : "is counted in"

    SALE ||--|{ SALE_LINE : contains
    PRODUCT ||--o{ SALE_LINE : "is sold in"
    SALE_LINE ||--|{ SALE_LINE_BATCH : "is taken from"
    BATCH ||--o{ SALE_LINE_BATCH : supplies
    SALE ||--o{ PAYMENT : "is paid by"
    SALE ||--o{ SALE_RETURN : "is returned in"
    SALE_RETURN ||--|{ SALE_RETURN_LINE : contains
    SALE_LINE ||--o{ SALE_RETURN_LINE : "is returned in"
    SALE_RETURN ||--o| PAYMENT : "is refunded by"

    FISHBONE ||--o{ FISHBONE_CAUSE : has
    FISHBONE |o--o{ CORRECTIVE_ACTION : "leads to"
    USER ||--o{ AUDIT_LOG : "acts in"
```

Tables with no relationship lines (they stand alone or refer loosely by id): `store_settings`, `counter` (document numbers), `day_closing`, `quality_issue` (its `source_id` points at a sale, return, receipt, count or closing, depending on its category), and `kpi_target`.

## Tables by area

### Access
- **user, session, account, verification**: Better Auth's tables. `user` has `role` (owner or cashier) and `active`.
- **owner_pin**: the hashed PIN, `failed_attempts` and `locked_until`.
- **store_settings**: name, address, phone, GSTIN, printed on the receipt.
- **counter**: one row per document series, such as `PO/26-27`. Incremented inside the transaction that uses the number, so **numbers have no gaps**.

### Catalogue
- **product**: `sku` unique, `barcode` unique (or empty), `hsn`, `gst_rate`, `unit` (piece or weight), `price`, `reorder_level`, `active`. Products are **deactivated, never deleted**, because old bills refer to them.

### Purchasing
- **supplier**: name unique, GSTIN checked for the right format.
- **purchase_order**: number `PO/26-27/0001`, status `draft → sent → partially_received → received`, or `cancelled`; `expected_date`.
- **purchase_order_line**: product, quantity, cost. One line per product per order (a unique constraint).
- **goods_receipt**: number `GRN/26-27/0001`, `request_key` unique (see idempotency in [07](07-testing-and-reliability.md)).
- **goods_receipt_line**: `accepted_quantity`, `rejected_quantity`, `reject_reason`, and the `batch_id` created for accepted goods.

### Inventory
- **batch**: product, batch number, `expiry_date` (null means "does not expire"), `cost`, `remaining_quantity`. A database **CHECK constraint** `remaining_quantity >= 0` is the last line of defence against negative stock.
- **stock_movement**: the **append-only ledger**. Signed `quantity`, `type` (opening, receipt, sale, void, return, write_off, count_adjustment), `source_id`, `reason`, `user_id`, time. Rows are only ever inserted, never changed or deleted.
- **stock_count / stock_count_line**: a count saves the system quantity and the counted quantity per batch, and a reason for any difference.

**Invariant:** for every batch, the sum of its movements = its `remaining_quantity`. Only `stock.ts` changes `remaining_quantity`, and it always writes the matching movement in the same statement batch.

### Sales
- **sale**: `invoice_number` (sequential per financial year), `checkout_key` unique, `status` (completed or voided, **never deleted**), `business_date`, totals in paise (`discount`, `taxable`, `cgst`, `sgst`, `total`).
- **sale_line**: **copies** product name, HSN, unit, price and GST rate at the time of sale. If the Owner later changes the price, old invoices still show what the customer paid.
- **sale_line_batch**: which batches a line was taken from, how much, at what cost (for margin), and how much has been returned. One line can span several batches.
- **payment**: payments and refunds. `status` is succeeded, failed, timed_out or reversed. `gateway_reference` is unique. A failed attempt has no `sale_id`.
- **sale_return / sale_return_line**: `request_key` unique, refund method, `approved_by` (the Owner whose PIN approved it), condition resellable or damaged, reason.
- **day_closing**: one per `business_date` (unique). Opening cash, cash in and out, expected, counted, `variance`, UPI and card totals.

### Quality
- **quality_issue**: `category` (one of 6), `source_id`, description, `occurred_on`.
- **fishbone / fishbone_cause**: problem statement; causes under Man, Machine, Method, Material, Measurement, Environment.
- **corrective_action**: title, reason, category, optional fishbone, `responsible`, `due_date`, `stage` (plan, do, check, act, closed), notes for each stage, `verification` (required to close).
- **kpi_target**: only the targets the Owner has changed; defaults live in code.
- **audit_log**: `action` (such as `sale.void`), entity, summary, reason, user, `approved_by`, time.

## Design decisions to defend

| Question | Answer |
| --- | --- |
| Why batches? | Expiry and cost differ per delivery. Selling the earliest-expiring batch first (FEFO) and blocking expired batches needs stock per batch, not per product. |
| Why a ledger as well as a quantity? | The quantity is fast to read; the ledger **explains** it (who, when, why). Auditors and the inventory-accuracy KPI need the explanation. |
| Why copy product details onto the bill line? | An invoice is a legal document. It must not change when the catalogue does. |
| Why never delete a bill? | Deleting would hide theft and break invoice numbering. A void keeps the bill with a reason, and the void shows up in the audit log and the quality data. |
| Why is the cart not stored? | A cart that reserves stock blocks sales if the customer walks away. Instead stock is checked again at checkout, inside the transaction. |
| Why integers everywhere? | Exact arithmetic. GST and refunds always add up. |
| Why `business_date` as text? | It is a date in India, not a moment. Comparing `'2026-12-01' <= date` works as text because of the YYYY-MM-DD order. |
| Why a unique `checkout_key`? | The database itself refuses a second sale for the same checkout, even if two requests arrive at the same moment. |

## Worked examples with units

**GST split (`splitGst`)**: prices include GST, so tax is taken out of the price.

- ₹118.00 at 18%: `11800 × 10000 / 11800 = 10000` taxable, tax `1800`, CGST `900`, SGST `900`.
- ₹1.00 at 18%: taxable `round(100 × 10000 / 11800) = round(84.75) = 85`, so tax is `15` paise, an odd number. CGST and SGST must be equal, so each is `7`, and the odd paisa goes to the taxable value: **taxable 86, CGST 7, SGST 7**, adding up to exactly 100.

**Weight price (`lineAmount`)**: 1.250 kg of rice at ₹62.00/kg → `round(1250 × 6200 / 1000) = 7750` paise = ₹77.50.

**Refund on partial returns (`refundFor`)**: a line of 3 pieces for ₹100.00 (10000 paise) after discount.
Returning one at a time: `round(10000×1/3) − 0 = 3333`, then `round(10000×2/3) − 3333 = 3334`, then `10000 − 6667 = 3333`. Total: exactly 10000. A naive "3333 each" would lose a paisa.
