# 4. Business processes

Each process below shows the flow, the rules the system enforces, and the quality data it produces. Poka-Yoke controls are marked 🛡.

## The buy-to-sell cycle

```mermaid
flowchart LR
    PO[Purchase order<br/>draft → sent] --> GR[Goods receipt<br/>accept / reject]
    GR --> B[(Batches<br/>with expiry)]
    B --> SALE[Sale at the till]
    SALE --> RET[Return]
    SALE --> VOID[Void]
    B --> CNT[Stock count]
    B --> WO[Write-off]
    SALE --> DC[Day closing]
    RET --> DC
```

---

## 4.1 Purchase order

```mermaid
stateDiagram-v2
    [*] --> draft: Owner creates
    draft --> draft: edit lines
    draft --> sent: mark sent (expected date not past)
    draft --> cancelled: cancel with reason
    sent --> partially_received: some goods accepted
    sent --> received: every line accepted in full
    partially_received --> received: rest accepted
    partially_received --> received: closed short with reason
    sent --> cancelled: cancel with reason
    received --> [*]
    cancelled --> [*]
```

Rules:
- 🛡 **Duplicate-order warning:** if an open order already covers the same supplier and product, the Owner is warned and must confirm.
- An order can be changed only while it is a draft.
- It cannot be sent with an expected date that has already passed.
- Cancelling needs a reason. An order with receipts cannot be cancelled, only **closed short** with a reason.
- Late orders are flagged in the list.
- The order can be printed and given to the supplier.

## 4.2 Goods receipt (inspection at the door)

```mermaid
flowchart TD
    A[Supplier delivers against a sent PO] --> B[Owner enters, per line:<br/>accepted qty, rejected qty]
    B --> C{Rejected > 0?}
    C -- yes --> D[🛡 Reason required]
    C -- no --> E
    D --> E{Accepted > 0?}
    E -- yes --> F[🛡 Batch number and expiry date<br/>or tick 'No expiry'; past expiry refused]
    E -- no --> G
    F --> G[Short and excess shown against the order]
    G --> H[Save: ONE transaction]
    H --> I[New batch per accepted line<br/>+ 'receipt' stock movement]
    H --> J[PO status updated]
    H --> K{Any rejection?}
    K -- yes --> L[Quality issue 'goods_rejected'<br/>one per receipt]
    H --> M[Audit entry]
```

Rules:
- 🛡 Only **accepted** goods enter stock.
- 🛡 A **request key** per receipt form: pressing Save twice, or two tabs saving at once, records the receipt once.
- Goods expiring today can be accepted. Goods already expired can only be rejected.
- An excess delivery can be accepted. The scorecard does not let an excess on one line hide a shortage on another.
- Each receipt feeds the **supplier scorecard**: on-time delivery, rejection rate, fill rate.

## 4.3 Billing at the till

```mermaid
flowchart TD
    S[Scan barcode or type to search] --> L{Lookup}
    L -- inactive --> X1[🛡 Refused: 'not for sale']
    L -- only expired stock --> X2[🛡 Refused: 'expired']
    L -- out of stock --> X3[🛡 Refused: 'out of stock']
    L -- ok, loose goods --> W[Enter weight in kg, 3 decimals]
    L -- ok, packaged --> ADD
    W --> ADD[Line added: price and GST<br/>🛡 from the master, locked]
    ADD --> D{Discount?}
    D -- yes --> PIN1[🛡 Owner PIN + reason<br/>cannot exceed the line]
    D -- no --> PAY
    PIN1 --> PAY[Choose payment: cash / UPI / card]
    PAY --> CASH[Cash: tendered amount<br/>🛡 change due shown, short cash refused]
    PAY --> GW[UPI / card: demo gateway<br/>see 4.4]
    CASH --> COMP[completeSale: ONE transaction]
    GW --> COMP
    COMP --> R[Receipt: invoice number,<br/>CGST/SGST, HSN]
```

What `completeSale` does inside its single transaction:

1. 🛡 Checks the **day is not closed**.
2. Re-reads prices and stock. 🛡 If the total now differs from the one the Cashier showed the customer, the sale is **refused** ("A price has changed").
3. 🛡 Picks batches **earliest expiry first** (FEFO), batches without expiry last, oldest receipt first within a tie. One line may span several batches. 🛡 Expired batches are never used.
4. 🛡 Takes stock with a single update that refuses to take any batch below zero.
5. Gets the next **invoice number** for the financial year (April to March), with no gaps.
6. Writes the sale, lines (with copied product details), batch allocations, ledger movements, the payment, and audit entries for discounts.

If any step fails, **nothing** is saved. There is a test that makes the last step fail and checks that no trace is left.

### FEFO example

Milk has two batches: A (10 left, expires 14 Dec) and B (20 left, expires 18 Dec). A customer buys 12.
- Allocation: **10 from A, 2 from B**, as two `sale_line_batch` rows.
- If today is 15 Dec, A is expired: only B's 20 are available, and all 12 come from B.
- Selling **on** the expiry date is allowed. `expiry_date` is the last day the goods may be sold.

## 4.4 Digital payment (demo gateway)

The gateway is built in for the demo. The Cashier clicks **Success**, **Failure** or **Timeout** to simulate what the bank answers. The UPI option shows a QR code for the amount. Its note says "Demo, do not pay", but the UPI address in it is a real one, so **do not let anyone scan and pay**.

```mermaid
sequenceDiagram
    actor C as Cashier
    participant T as Till (browser)
    participant S as /pos/checkout (server)
    participant G as Demo gateway (dialog)

    C->>T: Pay by UPI
    T->>S: step 'check' (checkout key, cart, shown total)
    Note over S: Every rule checked first,<br/>BEFORE money is taken.<br/>Already billed? return that bill
    S-->>T: ok
    T->>G: open with a new gateway reference
    alt Success
        G->>T: success
        T->>S: step 'complete'
        alt Sale saved
            S-->>T: bill → print receipt
        else Sale refused (e.g. stock gone)
            Note over S: payment recorded as REVERSED,<br/>reason shown
            S-->>T: message, cart kept
        end
    else Failure or Timeout
        G->>T: failed / timed out
        T->>S: step 'failed' / 'timed_out'
        Note over S: payment row kept, no sale
        S-->>T: cart kept, try again or switch method
    else Server does not answer
        T-->>C: "Payment unconfirmed, do not take<br/>another payment, try again"
    end
```

Rules (user stories S36–S38):
- 🛡 A bill is created **only on success**.
- 🛡 A failed or timed-out payment leaves the cart intact, so the Cashier can retry or switch method.
- 🛡 The **checkout key** is created once per cart. Pressing Pay twice, or a retry after a lost answer, returns the same bill. It never creates a second one.
- 🛡 If the cart has changed since it was billed, the checkout is refused and names the existing bill. A new payment is reversed.
- 🛡 A gateway reference can be used for only one payment (a unique constraint).

## 4.5 Void (same day only)

```mermaid
flowchart LR
    A[Bill page: Void] --> B[🛡 Owner PIN + reason]
    B --> C{Sale date = today<br/>and day not closed?}
    C -- no --> X[Refused]
    C -- yes --> D[ONE transaction]
    D --> E[Status = voided, reason kept<br/>bill is NOT deleted]
    D --> F[Stock back to the ORIGINAL batches]
    D --> G[Refund payment row]
    D --> H[Audit 'sale.void' with approver]
    D --> I[Quality issue 'billing_void']
```

## 4.6 Return (within 7 days)

```mermaid
flowchart TD
    A[Find the original bill] --> B{Sale was ≤ 7 days ago?}
    B -- no --> X1[🛡 Refused]
    B -- yes --> C[Choose lines and quantities]
    C --> D{Qty ≤ bought − already returned?}
    D -- no --> X2[🛡 Refused: duplicate refund impossible]
    D -- yes --> E[Each line: resellable or damaged + reason]
    E --> F[🛡 Owner PIN]
    F --> G[Refund: cash or original method only]
    G --> H[ONE transaction]
    H --> I[Resellable → back to original batch<br/>🛡 if that batch has expired → damaged]
    H --> J[Damaged → stays out of stock]
    H --> K[Refund payment, audit,<br/>quality issue 'customer_return']
```

Rules:
- 🛡 A return starts from the **original bill**. Lines from other bills are refused.
- 🛡 A **request key** means a repeated request refunds once.
- The refund follows the running total (see `refundFor` in [03](03-data-model.md)), so partial returns add up exactly to what was paid after discount.
- Returns and voids are not mixed: a voided bill cannot be returned.
- An exchange is a return plus a new bill (exchanges are out of scope).

## 4.7 Stock count, write-off and opening stock

```mermaid
flowchart TD
    A[Owner starts a count<br/>chooses batches] --> B[Draft saves the system qty<br/>stock unchanged]
    B --> C[Enter counted qty per batch]
    C --> D{Difference?}
    D -- none --> P1[Post: nothing to adjust]
    D -- yes --> E[🛡 Reason for every difference]
    E --> F[Post: ONE transaction]
    F --> G["'count_adjustment' movements<br/>(difference, not the count itself,<br/>so sales made after counting stay correct)"]
    F --> H[Quality issue 'stock_variance'<br/>one per count]
    F --> I[Audit]
```

- A count cannot be posted twice or after it is cancelled.
- If the missing goods were sold in the meantime and the adjustment would take stock below zero, posting is refused.
- **Inventory accuracy KPI** is calculated from posted counts only.
- **Write-off:** expired or damaged stock leaves with a reason, a ledger movement and an audit entry. Expired write-offs are valued at cost for a KPI.
- **Opening stock:** goods already on the shelf when the store starts using the system. Each needs an expiry date or "No expiry".

## 4.8 Day closing

```mermaid
flowchart LR
    A[Opening cash] --> E
    B[+ cash sales] --> E
    C[− cash refunds] --> E
    E[Expected cash] --> V{Counted − expected}
    V -- 0 --> OK[Closed, no issue]
    V -- ≠ 0 --> Q[Closed + quality issue<br/>'cash_variance']
```

- **Expected cash = opening cash + cash in − cash out.** Variance = counted − expected. Negative means cash is missing.
- UPI and card totals are shown for reconciliation, net of refunds.
- 🛡 A closed day is **never reopened**. Closing **today** needs an explicit confirmation, because it stops sales, voids and returns until tomorrow.
- One closing per day (a unique date). An earlier unclosed day can be closed later; a future day cannot.

## Where each automatic quality issue comes from

| Category | Created by | When |
| --- | --- | --- |
| `billing_void` | `voidSale` | Every void |
| `customer_return` | `processReturn` | Every return |
| `goods_rejected` | `receiveGoods` | A receipt with any rejected quantity (one per receipt) |
| `stock_variance` | `postStockCount` | A posted count with any difference (one per count) |
| `cash_variance` | `closeDay` | A closing whose variance is not zero |
| `customer_complaint` | `recordComplaint` | Entered by hand by the Owner |
