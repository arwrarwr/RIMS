# 7. Testing and reliability

## Testing strategy

```mermaid
flowchart TB
    E2E["Browser tests (Playwright, Edge) — 2 tests<br/>• pages are protected by role<br/>• order → receive → sell → print bill"]
    DOM["Domain tests (Vitest) — 154 tests in 10 files<br/>every business rule, through the real operations,<br/>against a real temporary SQLite database, fixed clock"]
    STATIC["Static checks<br/>svelte-check (types), lint, format"]
    E2E --- DOM --- STATIC
```

| Layer | Tool | Command | What it proves |
| --- | --- | --- | --- |
| Domain (primary seam) | Vitest | `bun run test` | The business rules are right |
| Browser (secondary seam) | Playwright in Microsoft Edge | `bun run test:e2e` | The screens are wired to the rules |
| Types and style | svelte-check, linter | `bun run check`, `bun run lint` | No type errors; consistent code |

### Principles you should be able to state

1. **Test the rule, not the implementation.** A test reads like a business rule: *"takes from the batch expiring first and spans batches"*. It does not check which internal function ran, so the code can be refactored without rewriting tests.
2. **No mocks.** Each test gets a **fresh temporary SQLite database** (`createTestStore()` in `testing.ts`), migrated like the real one. A mocked database would not catch a wrong SQL query, a missing constraint or a transaction that does not roll back.
3. **Fixed clock.** Tests run at `2026-12-10 06:00 UTC`. Because time is passed in through `ctx.now`, "a return on day 8 is refused" and "invoice numbers restart in April" are exact tests, not flaky ones.
4. **Acting user.** Tests run as `owner` or `cashier`, so access rules are tested too: "is for the Owner only".

### What the domain tests cover (by file)

| File | Examples of rules tested |
| --- | --- |
| `core.test.ts` | GST split loses no paisa; weight pricing; exact parsing of typed amounts; Indian day and financial year; FEFO; expired stock not offered; never below zero; PIN lockout after five wrong attempts, also when many arrive at once |
| `catalogue.test.ts` | One code never means two products; price, GST and status changes audited; cannot switch piece/weight once there is stock |
| `inventory.test.ts` | Opening stock needs expiry or "none"; write-off needs a reason; count posts the difference; one quality issue per count; cannot post twice; Cashiers kept out |
| `purchasing.test.ts` | Duplicate-order warning; only accepted goods enter stock; a repeated receipt is saved once, even at the same moment; one quality issue per receipt with rejections; close short but not cancel |
| `sales.test.ts` | Mixed bill with GST and invoice number; refuses inactive, expired, out-of-stock items; **nothing left behind when the sale fails at the last step**; **one sale when the same checkout arrives twice at once**; changed cart refused; payment reversed when the sale cannot complete; discount and void need PIN and reason; invoice numbers restart each April |
| `returns.test.ts` | Never more than bought across returns; repeated request refunds once, even at the same moment; day 7 allowed; refunds add up after discount; expired batch counted as damaged |
| `day-closing.test.ts` | Variance formula; today needs confirmation; no quality issue when cash matches; no business after closing; one closing per day |
| `quality.test.ts` | p-chart limits and edge cases; Pareto order and drill-down; scorecard rules (late cancellation, excess not hiding shortage, grams vs pieces); every KPI; PDCA rules; audit filter |
| `reports.test.ts` | Margin = taxable value − batch cost; voids ignored; returns subtracted; loose goods costed per kg |
| `dashboard.test.ts` | Graphs per day and payment method; empty store |

Last full run: **10 files, 154 tests, all passing**.

## The hard problems, and how they were solved

These are the parts most likely to impress an examiner, so be able to explain each in a minute.

### 1. Double billing (idempotency)

**Problem:** the Cashier clicks Pay twice, or the network drops the answer and the till retries. A naive server creates two bills and charges twice.

**Solution:** the till makes one random **checkout key** per cart. `sale.checkout_key` is **UNIQUE** in the database.

```mermaid
sequenceDiagram
    participant T1 as Request 1
    participant T2 as Request 2 (same key)
    participant DB as Database
    T1->>DB: INSERT sale (key K)
    T2->>DB: INSERT sale (key K)
    DB-->>T1: ok, invoice 000123
    DB-->>T2: UNIQUE constraint failed
    Note over T2: Look up the sale with key K.<br/>Same cart? return invoice 000123<br/>Different cart? refuse, naming 000123
```

The **database** decides, not the application, so even two requests arriving at the same millisecond produce one sale. There is a test that sends both at once. Returns (`request_key`) and goods receipts (`request_key`) use the same pattern.

### 2. All-or-nothing (atomicity)

A sale touches about 8 tables. If the server failed halfway, stock could be gone with no bill. **One transaction per operation** means a crash leaves nothing behind. A test forces a failure at the last step and checks that no row was written. This is the "A" in **ACID**.

### 3. Payment succeeded but the sale failed

The gateway took money but the sale was refused (for example, the last packet was sold at another till a second ago). The payment is recorded as **reversed** with the reason, and the Cashier is told. If the server does not answer at all, the till keeps the cart and says the payment is **unconfirmed**, and a retry with the same key finds the sale if it was in fact saved.

### 4. Negative stock under concurrency

Two tills sell the last packet at once. Stock is taken with **one UPDATE** whose condition is `remaining + change >= 0`. If any batch would go below zero, fewer rows are updated than expected, and the whole transaction is refused. A database **CHECK** constraint (`remaining_quantity >= 0`) is the backstop.

### 5. Money rounding

Integer paise throughout. GST is split so that CGST = SGST and the odd paisa goes to the taxable value. Refunds follow the running total, so partial returns add up exactly. Tests check "loses no paise" and "refunds without drift across partial returns".

### 6. Gap-free invoice numbers

The `counter` row is incremented **inside the sale's transaction**. If the sale fails, the increment is rolled back too, so numbers have no gaps. The series restarts each financial year (April): `26-27/000001`.

### 7. PIN lockout under concurrency

If many wrong PINs arrive at once, they must not all be checked, or an attacker could try hundreds in parallel. The attempt counter and lock are updated in the database with a single statement each, so at most five PINs are checked before the lock applies. A test sends many at once to prove it. `approveWithPin` runs outside the transaction of the action it approves, so a wrong attempt is still counted when the action is cancelled.

### 8. Turso performance

Each statement to Turso is a network round trip, and a transaction must finish in about 5 seconds. Operations therefore use multi-row inserts and single bulk updates. Tests count statements: "sends as many statements for 20 lines as for one" and "bills a very long cart".

## Sample data generator (`scripts/seed.ts`)

- 90 days ending yesterday, about 45 bills a day (more at weekends), 5 suppliers.
- It **calls the real domain operations** with past times in `ctx.now`. So the data obeys every rule; it is not inserted directly into tables.
- It uses a **fixed random seed**, so every run tells the same story.
- **Planted patterns**, so the TQM tools have something to find:

| Pattern | Where it shows |
| --- | --- |
| Returns are the largest issue category, mostly damaged packets | Pareto chart |
| Sharma Dairy: 40% late orders, frequent rejections | Supplier scorecards, rejection-rate KPI |
| One day 20 days ago with a 20% void rate ("Shelf price did not match the bill") | p-chart out-of-control point |
| Returns halve after the first corrective action (day −45) | Return-rate KPI and trend; PDCA example |
| Paneer has only expired stock | The till refuses it (demo of a Poka-Yoke control) |

State clearly in the viva that **the data is generated**, and why: a real store's data was not available, and generated data lets every chart show a known pattern you can explain.

## What is not tested or not built (be honest)

- No load testing; the system targets one store.
- The payment gateway is a demo; a real one would add webhooks and settlement reconciliation.
- No offline mode; a paper fallback is recommended in the FMEA.
- No automated backups beyond the hosted database; recommended in the FMEA.
- Owner sign-in has no two-factor authentication; this is the top remaining FMEA risk.
