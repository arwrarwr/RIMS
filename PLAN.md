# Build plan

What to build is in `SPEC.md`. This file is the order to build it in. Story numbers (S7, S30) refer to the spec.

**Dates:** 7 December 2026 to 4 January 2027.

## Tooling

- **Bun** for packages and scripts (`bun install`, `bun run`, `bunx`). Run tests with `bun run test`, which uses Vitest; `bun test` starts Bun's own runner instead.
- **Vercel** runs the app on its Node runtime. Deploy by connecting a GitHub repository, so no Vercel CLI is needed.
- **Turso** is managed from its web dashboard, so no Turso CLI is needed.
- **uv** is not needed by the app. Use it for any one-off Python, such as preparing report figures.

## Working rules

- Finish one slice end to end (table, domain operation, test, screen) before starting the next.
- Business rules go in the domain layer, never in pages. Write the test with the rule.
- Commit after each task. Keep the deployed app working.
- Extend the sample-data generator whenever a slice adds a new kind of record.

## Week 1 (7–13 Dec): foundation

- [ ] **1.1 Project setup:** `git init`; scaffold with `bunx sv create` (TypeScript, Tailwind, Drizzle with libSQL, Better Auth, Vitest, Playwright, Vercel adapter); add shadcn-svelte.
- [ ] **1.2 Deploy the empty app:** GitHub, Vercel and a Turso database. Run one migration against Turso and check that a local database file can be imported into it.
- [ ] **1.3 Test harness:** a fresh temporary database per test, a fixed clock and an acting user.
- [ ] **1.4 Login and roles (S1–S6):** Owner and Cashier, server-side route protection, Cashier management, Owner PIN with lockout, store settings, app layout.
- [ ] **1.5 Catalogue (S7–S11):** categories, brands, products, search.
- [ ] **1.6 Suppliers (S12).**

**Done when:** you can sign in on the deployed link, add a product and a supplier, and a Cashier is refused the Owner's pages.

## Week 2 (14–20 Dec): stock in

- [ ] **2.1 Money, quantity and clock helpers:** paise, grams, GST split.
- [ ] **2.2 Audit log and quality issue tables.** Build these first, because later operations write to them.
- [ ] **2.3 Batches, stock ledger, opening stock (S21–S23, S29).**
- [ ] **2.4 Purchase orders (S13–S16).**
- [ ] **2.5 Goods receipt (S17–S20):** rejected goods create a quality issue.
- [ ] **2.6 Write-off, stock count and adjustment (S26–S28):** differences create a quality issue.
- [ ] **2.7 Low-stock and near-expiry lists (S24, S25).**

**Done when:** a purchase order can be received partly rejected, stock and ledger agree, and the rejection appears as a quality issue.

## Week 3 (21–27 Dec): stock out

This is the heaviest and riskiest week. Build in this order.

- [ ] **3.1 Complete-sale operation, tests first:** earliest-expiry batches, no negative stock, all-or-nothing, no duplicate on retry, invoice numbering.
- [ ] **3.2 POS screen with cash (S30–S35):** keyboard-first, usable with a scanner.
- [ ] **3.3 Receipt and bill search (S39–S41).**
- [ ] **3.4 Demo gateway (S36–S38):** success, failure, timeout, reversal.
- [ ] **3.5 Discount and void with PIN (S42–S44).**
- [ ] **3.6 Returns (S45–S49).**
- [ ] **3.7 Day closing (S50, S51).**
- [ ] **3.8 Browser test:** purchase order, receipt, sale, printed bill.

**Done when:** the whole buy-to-sell cycle works on the deployed link.

## Week 4 (28 Dec – 3 Jan): quality and reports

- [ ] **4.1 Sample data run:** three months with the deliberate patterns. Do this first, so charts are built against real shapes.
- [ ] **4.2 KPI dashboard and complaints (S56, S57).** Confirm S55 events all appear.
- [ ] **4.3 Pareto and p-chart with drill-down (S58–S60).**
- [ ] **4.4 Supplier scorecards (S65).**
- [ ] **4.5 Corrective actions and PDCA (S62–S64).**
- [ ] **4.6 Audit log screen (S66).**
- [ ] **4.7 Reports (S52–S54).**
- [ ] **4.8 Fishbone (S61).**

**Done when:** each chart shows the planted pattern.

**If behind, cut in this order:** 4.8 fishbone editor (draw it in the report instead), then 4.7 reports.

## Finish (by 4 Jan)

- [ ] Load final sample data into Turso and set up demo accounts (S67, S68).
- [ ] Run all tests and click through the demo script on the deployed link.
- [ ] Assemble the report.

## Report material

Collect it as you go instead of at the end.

| When   | Capture                                                         |
| ------ | --------------------------------------------------------------- |
| Week 1 | Problem statement, traceability table                           |
| Week 2 | Database diagram, purchasing flowchart                          |
| Week 3 | Billing flowchart, list of Poka-Yoke controls with screenshots  |
| Week 4 | Pareto, p-chart, fishbone, one worked PDCA example, screenshots |

State clearly in the report that the data is generated sample data.

## Demo script

1. A weak supplier's delivery is partly rejected, and their scorecard shows the pattern.
2. A bill is scanned and paid; one payment fails and is retried.
3. An expired item is refused.
4. A void needs the Owner's PIN and appears in the audit log.
5. The Pareto chart shows the top problem; the p-chart shows the unusual day.
6. A fishbone leads to a corrective action tracked through PDCA.

## Open items

- [ ] Instructor accepts dropping modules M07 and M11 (ask in week 1).
- [ ] Confirm the test approach and the five assumptions in `SPEC.md`.
- [ ] Confirm GST rates for sample products.
