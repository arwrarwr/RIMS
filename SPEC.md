# Spec: Retail Inventory Management System with built-in TQM

Status: ready-for-agent (test seams in "Testing Decisions" await the author's confirmation)
Course: Total Quality Management. Solo project, due 4 January 2027.
Companion: `traceability.csv` (VOC to TQM KPI table).

## Problem Statement

A supermarket owner runs billing, stock and purchasing with little visibility into where things go wrong. Bills get voided or returned, goods expire on the shelf, suppliers deliver late or damaged stock, and counted stock and cash do not match the records. These errors are rarely recorded, so the owner cannot tell which ones matter most, find their causes, or check that a fix worked.

## Solution

A single-store web application in which everyday billing, stock and purchasing work produces quality data automatically, and a Quality module turns that data into action. The Owner sees KPIs, a Pareto chart of quality issues, a p-chart of the bill error rate and supplier scorecards, investigates causes with a fishbone diagram, and tracks corrective actions through PDCA. Controls built into each workflow (Poka-Yoke) prevent common errors from happening at all.

## User Stories

### Access and users

1. As an Owner, I want to sign in with my own account, so that only I can change store data.
2. As an Owner, I want to create and deactivate Cashier accounts, so that I control who can bill.
3. As an Owner, I want to set a PIN, so that I can approve exceptions at the counter without signing the Cashier out.
4. As a Cashier, I want to sign in and land on the billing screen, so that I can serve customers immediately.
5. As an Owner, I want Cashiers blocked from purchasing, stock, reports and quality screens, so that sensitive data and actions stay restricted.
6. As an Owner, I want to record my store's name, address and GSTIN, so that invoices are correct.

### Catalogue

7. As an Owner, I want to add products with name, category, brand, SKU, barcode, HSN code, GST rate, selling price and reorder level, so that they can be billed and tracked.
8. As an Owner, I want to mark a product as sold per piece or by weight, so that both packaged and loose goods work.
9. As an Owner, I want duplicate SKUs and barcodes rejected, so that one scan never means two products.
10. As an Owner, I want to deactivate a product instead of deleting it, so that old bills stay intact.
11. As a Cashier, I want to search products by name, SKU or barcode and see price and available stock, so that I can answer a customer quickly.

### Suppliers and purchasing

12. As an Owner, I want to keep supplier records with contact details and GSTIN, so that I know whom I buy from.
13. As an Owner, I want to create a purchase order with items, quantities, cost prices and an expected delivery date, so that the order is on record.
14. As an Owner, I want to print a purchase order, so that I can send it to the supplier.
15. As an Owner, I want a warning when an open purchase order already covers the same supplier and products, so that I do not order twice.
16. As an Owner, I want to see each purchase order's status (draft, sent, partially received, received, cancelled), so that I can chase late deliveries.
17. As an Owner, I want to record a goods receipt against a purchase order with accepted and rejected quantities, so that only good stock is added.
18. As an Owner, I want a reason to be mandatory for every rejected quantity, so that supplier defects can be analysed.
19. As an Owner, I want to enter a batch number and expiry date for each accepted item, so that expiry can be tracked.
20. As an Owner, I want short and excess deliveries highlighted against the order, so that I notice them while the supplier is still there.

### Inventory

21. As an Owner, I want current stock per product and per batch, so that I know what I actually have.
22. As an Owner, I want a ledger of every stock movement with its cause, user and time, so that any quantity can be explained.
23. As an Owner, I want stock never to go negative, so that records stay believable.
24. As an Owner, I want a low-stock list based on reorder levels, so that I can reorder before running out.
25. As an Owner, I want a near-expiry list, so that I can clear stock before it is wasted.
26. As an Owner, I want to write off expired or damaged stock with a reason, so that it leaves saleable stock.
27. As an Owner, I want to record a physical stock count and see the difference from the system quantity, so that I can measure inventory accuracy.
28. As an Owner, I want an approved count difference posted as a stock adjustment, so that the system matches the shelf.
29. As an Owner, I want to enter opening stock when I start using the system, so that I do not need purchase orders for goods already on the shelf.

### Billing and payments

30. As a Cashier, I want to scan a barcode to add an item to the cart, so that billing is fast.
31. As a Cashier, I want to type to search for items without a barcode, so that loose goods can be billed.
32. As a Cashier, I want to enter a weight such as 1.250 kg, so that loose goods are priced correctly.
33. As a Cashier, I want prices and GST filled in automatically and locked, so that I cannot charge the wrong amount.
34. As a Cashier, I want inactive, out-of-stock and expired items refused with a clear message, so that they are never sold.
35. As a Cashier, I want to take cash and see the change due, so that I do not miscalculate it.
36. As a Cashier, I want to take UPI or card payment through a demo gateway, so that digital payment can be demonstrated.
37. As a Cashier, I want a failed or timed-out payment to leave the cart intact with no bill created, so that I can retry or switch method.
38. As a Cashier, I want repeated clicks never to create two bills or two payments, so that customers are not charged twice.
39. As a Cashier, I want to print a thermal-style receipt with a sequential invoice number and CGST/SGST breakup, so that the customer gets a proper invoice.
40. As a Cashier, I want to add an optional customer phone number, so that a bill can be found later.
41. As a Cashier, I want to find and reprint a past bill, so that I can help a returning customer.
42. As a Cashier, I want to apply a line discount only with the Owner's PIN and a reason, so that discounts are controlled.
43. As a Cashier, I want to void a same-day bill only with the Owner's PIN and a reason, so that mistakes are fixed traceably.
44. As an Owner, I want bills never to be deleted, so that the record is complete.

### Returns

45. As a Cashier, I want to start a return from the original bill, so that only items really bought here come back.
46. As a Cashier, I want returns older than 7 days refused, so that store policy is applied consistently.
47. As a Cashier, I want to be stopped from returning more than was bought, including across several returns, so that duplicate refunds are impossible.
48. As a Cashier, I want to mark each returned item as resellable or damaged with a reason, so that stock stays accurate.
49. As a Cashier, I want to refund in cash or to the original payment method after the Owner's PIN, so that refunds are authorised.

### Cash closing and reports

50. As an Owner, I want to close the day by entering counted cash against the expected amount, so that shortages are caught.
51. As an Owner, I want cash, UPI and card totals for the day, so that I can reconcile them.
52. As an Owner, I want daily and monthly sales and gross margin, so that I know how the store is doing.
53. As an Owner, I want category-wise sales and fast and slow movers, so that I can plan what to buy.
54. As an Owner, I want the current stock value at cost, so that I know how much money sits on the shelves.

### Quality

55. As an Owner, I want voids, returns, rejected goods, stock count differences and cash differences logged as quality issues automatically, so that nothing depends on staff remembering.
56. As an Owner, I want to record customer complaints by hand, so that problems outside the system are captured too.
57. As an Owner, I want a KPI dashboard with targets, so that I can see at a glance what is off track.
58. As an Owner, I want a Pareto chart of quality issues by category and date range, so that I can work on the vital few.
59. As an Owner, I want a p-chart of the daily bill error rate with control limits, so that I can tell unusual days from normal variation.
60. As an Owner, I want to open the issues behind a Pareto bar or a p-chart point, so that I can see what happened.
61. As an Owner, I want a fishbone diagram for a problem with causes under standard headings, so that I can find root causes.
62. As an Owner, I want to create a corrective action with a responsible person, reason and due date, so that someone owns the fix.
63. As an Owner, I want to move a corrective action through Plan, Do, Check, Act and Closed, so that improvement follows PDCA.
64. As an Owner, I want closure to require a recorded verification of the result, so that actions are not closed on hope.
65. As an Owner, I want a scorecard per supplier with on-time delivery, rejection rate and fill rate, so that I can choose suppliers on evidence.
66. As an Owner, I want an audit log of exceptions and sensitive changes with who, when and why, so that I can investigate theft or misuse.

### Demonstration

67. As an evaluator, I want to open a deployed link and sign in with demo accounts, so that I can try the system without installing it.
68. As an evaluator, I want about three months of realistic sample data, so that every chart and report is meaningful.

## Implementation Decisions

### Stack and deployment

- SvelteKit with shadcn-svelte, Drizzle ORM, libSQL, Better Auth.
- A local libSQL file in development; Turso in production; hosted on Vercel. Only environment variables differ.
- English, desktop-first, online only. Receipts and purchase orders print through the browser.

### Architecture

- All business rules live in a server-side **domain layer** of operations: receive goods, complete sale, void sale, process return, count stock, write off stock, close day, and the quality queries. Pages and form actions only check the session, validate input and call an operation.
- Operations receive the database connection, the acting user and the current time as inputs. This lets tests and the sample-data generator control all three.
- Each operation that changes data runs in one transaction. A sale, its payment record, its stock movements and its audit entries succeed or fail together.
- Roles are enforced on the server, not only hidden in the interface. There is no public sign-up.

### Data representation

- Money is stored as integer paise.
- Quantity is stored as an integer: pieces for packaged goods, grams for loose goods.
- GST rate is a per-product setting. Selling prices include GST; the taxable value and tax are derived from the price, and the tax is split equally into CGST and SGST.
- Bill lines copy the product name, price, GST rate and HSN code at the time of sale, so later catalogue edits do not alter old invoices.

### Schema (main entities)

- **Access:** user (with role), session and auth tables, owner PIN (hashed), store settings.
- **Catalogue:** category, brand, product.
- **Purchasing:** supplier, purchase order and its lines, goods receipt and its lines (accepted, rejected, reason).
- **Inventory:** batch (product, batch number, expiry, cost, remaining quantity), stock movement (batch, signed quantity, type, source record, user, time), stock count and its lines.
- **Sales:** sale, sale line, sale line to batch allocation, payment, return and its lines, day closing.
- **Quality:** quality issue (category, source record, description), corrective action, fishbone and its causes, KPI target, audit log.

### Stock rules

- The stock movement ledger is append-only. A batch's remaining quantity changes only together with a ledger entry.
- Sales draw from the earliest-expiring non-expired batch first; batches without expiry come last, oldest receipt first. One bill line may span several batches.
- Incoming goods need an expiry date or an explicit "No expiry".
- A barcode identifies a product, not a batch. Expired batches do not count as available, so a product with only expired stock cannot be billed.
- Voids and resellable returns restore the original batches. A return into a batch that has since expired is treated as damaged.

### Billing and payment rules

- The cart is not stored and does not reserve stock. Stock is checked again when the sale is completed.
- One payment method per bill.
- The demo gateway is built into the application and offers success, failure and timeout. A bill is created only on success. Each checkout carries a unique key so that repeating a request cannot create a second bill or payment.
- A repeated key returns the existing bill only for the same cart. If products, quantities or discounts have changed, the checkout is refused with the number of that bill, any new payment is reversed, and the Cashier starts a new bill.
- If payment succeeds but the sale cannot be completed for any reason, the payment is recorded as reversed and the Cashier is told why. If the server does not answer, the till keeps the cart and says that the payment is unconfirmed.
- Returns and goods receipts also carry a unique request key, so repeating a request cannot refund or receive twice.
- Invoice numbers are sequential within the April to March financial year.
- The Owner PIN is verified on the server and locks for 5 minutes after 5 wrong attempts. Wrong PINs and locks are audited.
- A closed day is never reopened. Closing the current day stops sales, voids and returns until the next day, so it needs an explicit confirmation.

### Quality rules

- Automatic quality issues are created inside the same transaction as the event that causes them.
- p-chart: for each day, p is the number of bills from that day that were voided or had a return, divided by all bills from that day. The centre line is the overall proportion, and the limits are the centre plus or minus three times sqrt(p̄(1 − p̄) / n), where n is that day's bill count, kept within 0 and 1.
- Supplier scorecard: on-time delivery is the share of orders fully received by the expected date; a sent order cancelled after that date counts as not on time, and other cancelled orders do not count; rejection rate is rejected over delivered quantity; fill rate is accepted over ordered quantity.
- Fishbone headings default to Man, Machine, Method, Material, Measurement and Environment.

### Sample data

- A generator creates about three months of history by calling the domain operations with past dates, so the data obeys the same rules as live use. It runs against a local database, which is then imported into Turso.
- It includes deliberate patterns (a weak supplier, one out-of-control day, a dominant issue category) so the demo has something to find.

### Schedule

| Week   | Dates        | Work                                                              |
| ------ | ------------ | ----------------------------------------------------------------- |
| 1      | 7–13 Dec     | Schema, login, catalogue, suppliers, empty app deployed to Vercel |
| 2      | 14–20 Dec    | Purchase orders, goods receipt, batches, stock ledger, counts     |
| 3      | 21–27 Dec    | Billing, payments, returns, cash closing                          |
| 4      | 28 Dec–3 Jan | Quality module and reports                                        |
| Finish | by 4 Jan     | Sample data run, deployment check, report material                |

The sample-data generator grows with each feature. If week 4 slips, cut the fishbone editor first, then reports.

## Testing Decisions

- A good test states a business rule through inputs and observable results, such as "selling 3 units takes from the batch expiring first". It does not assert which internal functions ran.
- **Primary seam: the domain layer**, tested against a real temporary libSQL database file with a fixed clock. No mocking of the database.
- **Secondary seam: one browser test** of purchase order, goods receipt, sale and receipt, to prove the screens are wired to the domain layer.
- Covered through the primary seam: GST calculation and rounding, batch selection, no negative stock, expired stock blocked, all-or-nothing sales, no duplicate bill on retry, return limits and window, PIN-protected actions, cash closing variance, automatic quality issues, p-chart limits and supplier scorecard figures.
- There is no prior art: the project folder has no code yet.

## Out of Scope

- Promotions, coupons and loyalty (module M07).
- Multi-business platform and subscriptions (module M11).
- Multiple branches, warehouses and stock transfers.
- Customer-facing portal and customer accounts.
- Exchanges (handled as a return plus a new bill).
- Purchase requisitions, quotation comparison and approval limits.
- Split payments, store credit and a real payment gateway.
- IGST and inter-state sales, GST return filing and e-invoicing.
- Camera scanning, weighing-scale barcodes and direct printer integration.
- Offline mode and mobile-first layouts.
- Expense recording, staff attendance and shift scheduling.

## Further Notes

### Assumptions added while writing this spec

These were not discussed and should be confirmed:

- Voids are allowed only on the day of the sale.
- Discounts apply to a single line, not to the whole bill.
- Each product has one selling price, even if batches arrive with different printed MRPs.
- There is one cash closing per day for the whole store, with an opening cash amount.
- Split payments and expense recording are out of scope, although the class example lists them.

### To verify

- GST rates: seed data should use the current slabs (0%, 5%, 18% and 40% since September 2025, to the author's knowledge cutoff). Confirm the rate for each sample product before submission.
- The class spreadsheet is titled as an example. Confirm with the instructor that dropping M07 and M11 is acceptable.
