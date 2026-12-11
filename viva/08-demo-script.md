# 8. Demo script (about 12 minutes)

## Before the viva

- [ ] Refresh the sample data so it ends yesterday: stop the app, delete `local.db`, run `bun run db:seed` (about a minute). Or use the deployed link.
- [ ] `bun run dev`, open http://localhost:5173.
- [ ] Sign-in details are in the README: Owner `owner@demo.local`, Cashier `cashier@demo.local`, password `demo1234`, Owner PIN `1234`. With `DEMO_PASSWORD` set, the sign-in page has one-click demo buttons.
- [ ] Two browser windows: one signed in as the **Owner**, one as the **Cashier** (use a private window for the second).
- [ ] Have `docs/TQM Review 3-4.xlsx` and this folder open.
- [ ] Run `bun run test` once beforehand so you can show 154 passing tests.
- [ ] Do not let anyone scan the UPI QR code and pay: the UPI address in it is real.

## Story line

```mermaid
journey
    title Demo flow
    section Stock in
      Weak supplier's delivery, part rejected: 4: Owner
      Scorecard shows the supplier: 5: Owner
    section Counter
      Bill scanned, UPI fails, retried: 5: Cashier
      Expired item refused: 5: Cashier
      Void needs Owner PIN: 4: Cashier, Owner
    section Quality
      Pareto shows top problem: 5: Owner
      p-chart shows unusual day: 5: Owner
      Fishbone to PDCA action: 5: Owner
      Audit log shows the void: 4: Owner
```

## Steps and what to say

| # | Do | Say |
| --- | --- | --- |
| 1 | **Owner → Dashboard** | "15 KPIs against targets. Red ones are off track. All of this comes from everyday work; nobody typed it in." |
| 2 | **Purchase orders** → open the delivery due today → **Receive**. Reject some quantity: it asks for a reason. Enter batch and expiry. Save. | "Only accepted goods enter stock. A rejection needs a reason and automatically becomes a quality issue in the same transaction. Expiry is mandatory, or an explicit 'No expiry'." |
| 3 | **Quality → Supplier scorecards** | "Sharma Dairy has the lowest on-time delivery and the highest rejection rate. That is evidence, not opinion. A corrective action is already open for it." |
| 4 | **Cashier → Billing.** Scan or search two products; add a loose item by weight. | "Price and GST come from the master and are locked. The Cashier cannot type a price." |
| 5 | Pay by **UPI** → gateway → **Failure**. Then pay again → **Success**. Print the receipt. | "A failed payment creates no bill and keeps the cart. Each cart has a checkout key, so a double click can never charge twice. The receipt has a sequential invoice number and the CGST/SGST split." |
| 6 | Search **Paneer**. | "Its only stock has expired, so the till refuses it. That is Poka-Yoke: the mistake cannot happen." |
| 7 | **Bills & returns** → open the bill → **Void** → enter the Owner PIN and a reason. Optionally show a wrong PIN first. | "Voids are same-day only, need the Owner's PIN and a reason, put stock back into the original batches, and are logged as a quality issue and in the audit log. Five wrong PINs lock it for five minutes." |
| 8 | **Owner → Quality → Pareto chart** (last 90 days). Click the tallest bar. | "Returns are about 60% of all issues; returns and voids together are over 80%. These are the vital few. Clicking a bar shows the actual issues." |
| 9 | **Control chart.** Point at the day above the upper limit and click it. | "This is a p-chart: the share of bills voided or returned each day, with 3-sigma limits that change with each day's bill count. This one day is out of control. The bills behind it say 'Shelf price did not match the bill': a special cause. The other high days are within the limits, so we leave them alone." |
| 10 | **Fishbone** → "Too many returns of damaged packets" | "Causes under the 6M headings. 'No check before shelving' and 'stacking' led to the action." |
| 11 | **Corrective actions** → the closed packet action, then the open ones. | "Plan, Do, Check, Act. It cannot close without a verification, and the verification here is that the return rate fell and stayed lower. The other two actions are in Do and Plan." |
| 12 | **Dashboard** return-rate KPI | "The return rate halved after the checklist: the Check step in data." |
| 13 | **Audit log**, filtered to `sale.void` | "Who did it, when, why, and which Owner approved it." |
| 14 | *(Optional)* **Cashier** opens `/dashboard` | "403. Roles are checked on the server, for pages and form actions alike." |
| 15 | *(Optional)* **Day closing** | "Expected cash is opening cash plus cash sales minus cash refunds. Any difference becomes a quality issue. A closed day cannot be reopened." |
| 16 | Terminal: `bun run test` | "154 tests of the business rules against a real database." |

## If something goes wrong in the demo

| Problem | Fix |
| --- | --- |
| Charts empty or old | Data ends on the day it was seeded; pick a date range covering it, or re-seed |
| "The day is closed" at the till | The data closes past days. If you closed today during practice, re-seed |
| Sign-in fails | Check `.env`: `ORIGIN=http://localhost:5173`, `BETTER_AUTH_SECRET` set |
| No delivery to receive | The seed makes one due today; re-seed if you already received it |
