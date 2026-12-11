# 5. TQM in the system

This is the heart of the viva. For each tool, know three things: **what it is**, **how the system computes it**, and **what the sample data shows**.

## 5.1 The improvement loop

```mermaid
flowchart LR
    M["MEASURE<br/>quality issues logged<br/>automatically + complaints"] --> AN["ANALYSE<br/>Pareto: which category?<br/>p-chart: which day?"]
    AN --> RC["FIND CAUSE<br/>fishbone 6M<br/>drill-down to bills"]
    RC --> ACT["ACT<br/>corrective action<br/>Plan → Do → Check → Act"]
    ACT --> PREV["PREVENT<br/>Poka-Yoke in the workflow"]
    PREV --> M
    ACT -- "Check: did the KPI move?" --> M
```

TQM principles this follows:
- **Management by fact:** decisions are taken from data the system collects, not from memory.
- **Continuous improvement (Kaizen / PDCA):** problems are not closed until a check shows the fix worked.
- **Prevention over inspection:** Poka-Yoke stops errors at the source. Inspection (goods receipt, stock counts) catches the rest.
- **Customer focus:** requirements traced from VOC to KPI (`traceability.csv`, the House of Quality).
- **Supplier partnership:** suppliers judged on evidence (scorecards).
- **Process approach:** quality data is a by-product of the process, not extra paperwork.

### The seven basic quality tools: where each one is

| QC tool | In the system |
| --- | --- |
| Check sheet | The quality issue log: each event recorded by category, date and source (automatically, instead of tally marks) |
| Pareto chart | Quality → Pareto chart |
| Cause-and-effect (fishbone) | Quality → Fishbone |
| Control chart | Quality → Control chart (a p-chart) |
| Histogram / bar chart | Dashboard graphs, report bar lists (sales by category, payment mix) |
| Scatter diagram | Not built (could plot rejection rate against on-time delivery per supplier) |
| Stratification | Pareto by category; issues filtered by category and date; scorecards per supplier |

Be honest about the scatter diagram: it is not in the app. Say how you would add it.

## 5.2 Poka-Yoke (mistake-proofing)

Poka-Yoke means designing the process so that a mistake **cannot happen** (prevention) or is **caught at once** (detection). Shigeo Shingo's two types:
- **Control (prevention):** the action is blocked.
- **Warning (detection):** the user is alerted but can continue.

| # | Error prevented | Control in the system | Type |
| --- | --- | --- | --- |
| 1 | Wrong price typed | Price and GST come from the master and are locked; the server refuses a total other than the one shown | Control |
| 2 | Expired goods sold | Expired batches excluded from available stock; the till refuses with a message | Control |
| 3 | Out-of-stock or inactive item billed | Stock checked again inside the sale; inactive items refused | Control |
| 4 | Charged twice by a double click | Unique checkout key; a repeated request returns the same bill | Control |
| 5 | Bill created for a failed payment | Bill only on gateway success; failures kept without a sale | Control |
| 6 | Change miscalculated | Change due calculated; short cash refused | Control |
| 7 | Unauthorised discount, void or refund | Owner PIN and a reason; audited | Control |
| 8 | PIN guessing | Lock for 5 minutes after 5 wrong attempts | Control |
| 9 | Refund for goods not bought here | Return only from the original bill | Control |
| 10 | Refunding more than bought | Quantity ≤ bought − already returned, across returns | Control |
| 11 | Return outside policy | More than 7 days after the sale refused | Control |
| 12 | Damaged return resold | Resellable or damaged per line; an expired batch counts as damaged | Control |
| 13 | Negative stock | Single update refuses below zero, plus a database CHECK | Control |
| 14 | Stock changed without explanation | Append-only ledger; adjustments only through a count with reasons | Control |
| 15 | Expiry not recorded | Expiry date or explicit "No expiry" required | Control |
| 16 | Rejected goods without a reason | Reason mandatory | Control |
| 17 | Defective goods added to stock | Only accepted quantity creates a batch | Control |
| 18 | Duplicate SKU or barcode | Unique constraints, friendly message | Control |
| 19 | Wrong GST rate | Choose only from slabs 0/5/18/40% | Control |
| 20 | Old invoice changed by a price edit | Bill lines copy product details | Control |
| 21 | Duplicate purchase order | Warning when an open order covers the same supplier and product | **Warning** |
| 22 | Short or excess delivery unnoticed | Highlighted against the order | **Warning** |
| 23 | Low stock / near expiry | Lists in Stock alerts | **Warning** |
| 24 | Closing today by mistake | Explicit confirmation | Warning, then control |
| 25 | Business on a closed day | Sales, voids and returns refused after closing | Control |
| 26 | Cashier on Owner pages | Server-side role checks | Control |
| 27 | Corrective action closed on hope | Verification text required to close | Control |

## 5.3 Pareto chart

**What:** a bar chart of issue categories sorted from most to least frequent, with a cumulative-percentage line. **Juran's principle:** about 80% of the problems come from about 20% of the causes, the "vital few" against the "useful many". Work on the tallest bars first.

**How the system computes it** (`paretoOfIssues` in `quality-issues.ts`):
1. Count quality issues per category in the chosen date range.
2. Sort by count, largest first.
3. Cumulative share for each bar = (running total ÷ all issues) × 100%.
4. Clicking a bar opens the issues behind it (drill-down, user story S60).

```mermaid
xychart-beta
    title "Pareto of quality issues in the sample data (local.db, 90 days)"
    x-axis ["Customer return", "Billing void", "Goods rejected", "Cash variance", "Complaint", "Stock variance"]
    y-axis "Issues / cumulative %" 0 --> 160
    bar [157, 59, 18, 15, 6, 4]
    line [61, 83, 90, 96, 98, 100]
```

| Category | Issues | Share | Cumulative |
| --- | --- | --- | --- |
| Customer return | 157 | 60.6% | 60.6% |
| Billing void | 59 | 22.8% | 83.4% |
| Goods rejected | 18 | 6.9% | 90.3% |
| Cash variance | 15 | 5.8% | 96.1% |
| Customer complaint | 6 | 2.3% | 98.5% |
| Stock variance | 4 | 1.5% | 100% |
| **Total** | **259** | | |

These counts come from the current `local.db`. Re-seeding changes them slightly, so check the app before the viva. The line is cumulative %, read against the same axis. **Two categories of six (33%) cause 83% of the issues**, which is the Pareto principle in action.

**Planted pattern:** returns are the largest category, mostly damaged packets. The Pareto chart points to returns, which leads to the fishbone below.

## 5.4 p-chart (control chart for proportions)

**What:** a control chart for the **proportion defective** when each subgroup (here, each day) has a different size. It separates **common-cause variation** (the process's normal noise) from **special causes** (something unusual happened). Shewhart's idea: react to points outside the limits and leave the rest alone, because tampering with a stable process makes it worse (Deming's funnel experiment).

**Defective unit:** a bill that was later voided **or** had a return. A bill with several problems still counts once, on its sale date.

**Formulas** (`billErrorChart` in `bill-errors.ts`):

| Symbol | Meaning |
| --- | --- |
| nᵢ | bills on day i |
| dᵢ | problem bills on day i |
| pᵢ = dᵢ / nᵢ | the point plotted for day i |
| p̄ = Σdᵢ / Σnᵢ | centre line: overall proportion over the whole range (not an average of the daily rates) |
| UCLᵢ = min(1, p̄ + 3·√(p̄(1−p̄)/nᵢ)) | upper control limit for day i |
| LCLᵢ = max(0, p̄ − 3·√(p̄(1−p̄)/nᵢ)) | lower control limit for day i |

The limits are **different for each day**, because nᵢ differs. A quiet day with fewer bills gets wider limits.

**Worked example with the sample data** (`local.db`: 4,195 bills from 8 Sep to 11 Dec 2026, 216 of them problem bills).
- Centre line p̄ = 216 / 4195 = **0.0515** (5.15%).
- **Bad day, 17 Nov 2026:** n = 48 bills, 10 problem bills → p = 10/48 = **0.208**.
  - σ = √(0.0515 × 0.9485 / 48) = √0.001018 = 0.0319; 3σ = 0.0957
  - UCL = 0.0515 + 0.0957 = **0.147**; LCL = 0.0515 − 0.0957 < 0 → **0**
  - 0.208 > 0.147 → **out of control**. The void reason on those bills is "Shelf price did not match the bill": the special cause.
- **A high but normal day, 10 Nov 2026:** n = 43, 6 problem bills → p = **0.140**.
  - σ = √(0.0515 × 0.9485 / 43) = 0.0337; UCL = 0.0515 + 0.101 = **0.153**
  - 0.140 < 0.153 → **in control**. It looks high, but it is within common-cause variation, so you should **not** react to it. This is the best example to give of why limits matter.

**Reliability warning:** the normal approximation behind 3-sigma limits needs enough defectives and non-defectives. The chart warns when a day has too few bills (expected count below 5), and says how many bills a day would need.

**Drill-down:** clicking a point lists that day's problem bills with void and return reasons.

```mermaid
xychart-beta
    title "p-chart sketch: daily problem-bill rate (illustrative)"
    x-axis [d1, d2, d3, d4, d5, d6, d7, d8, d9, d10]
    y-axis "Proportion" 0 --> 0.25
    line [0.04, 0.05, 0.14, 0.06, 0.04, 0.21, 0.05, 0.03, 0.04, 0.05]
    line [0.147, 0.150, 0.153, 0.149, 0.147, 0.147, 0.155, 0.150, 0.149, 0.147]
    line [0.0515, 0.0515, 0.0515, 0.0515, 0.0515, 0.0515, 0.0515, 0.0515, 0.0515, 0.0515]
```

Read it as: the top line is the UCL (it moves a little with each day's bill count), the flat line is p̄, d3 is a high-but-normal day like 10 Nov, and d6 is an out-of-control day like 17 Nov.

**Why a p-chart and not an X̄-R or c-chart?**
- The data is **attribute** data (a bill is good or bad), not a measurement, so not X̄-R.
- Subgroup size **varies** by day, so p rather than np.
- It counts defective **units** (bills), not defects per unit, so p rather than c or u.

## 5.5 Fishbone (Ishikawa, cause-and-effect)

**What:** a structured brainstorm of possible causes of one problem (the "head"), grouped under standard headings. The system uses the **6M** headings: Man, Machine, Method, Material, Measurement, Environment (Mother Nature).

The sample data's fishbone, created 60 days before the data ends:

```mermaid
flowchart RL
    P(["PROBLEM:<br/>Too many returns<br/>of damaged packets"])
    MAN["MAN<br/>• Heavy items stacked on soft packets<br/>• New staff not trained in handling"] --> P
    MAC["MACHINE<br/>• Trolley with a broken wheel tips over"] --> P
    MET["METHOD<br/>• Packets not checked before shelving"] --> P
    MAT["MATERIAL<br/>• Thin outer cartons from suppliers"] --> P
    MEA["MEASUREMENT<br/>• Damage in the storeroom is not recorded"] --> P
    ENV["ENVIRONMENT<br/>• Storeroom too crowded"] --> P
```

Use it with **5 Whys** to go deeper: Why damaged? → crushed. Why crushed? → heavy items stacked on top. Why? → no rule on stack height. Why? → no handling checklist. That is the root cause the corrective action addresses.

## 5.6 Corrective action and PDCA

**What:** Deming's (Shewhart's) cycle. **Plan** the change, **Do** it on a small scale, **Check** the results against data, **Act**: standardise if it worked, or go back to Plan if it did not.

```mermaid
stateDiagram-v2
    [*] --> Plan: create (title, reason,<br/>responsible person, due date ≥ today)
    Plan --> Do: notes required
    Do --> Check: notes required
    Check --> Act: check passed
    Check --> Plan: check failed<br/>(first round's notes kept)
    Act --> Closed: VERIFICATION required
    Closed --> [*]
```

Rules (`improvement.ts`):
- 🛡 A responsible person, a reason and a due date that is not in the past are required.
- 🛡 Moves **one stage at a time**. The only backward move is Check → Plan.
- 🛡 Notes are required for the stage being left. A second round is added below the first, so history is kept.
- 🛡 **Closing requires a recorded verification** of the result (user story S64).
- The request carries the stage the user saw, so a double click cannot move an action two stages.
- Overdue actions are listed first. **Corrective action closure rate** is a KPI.

**The worked PDCA example in the sample data:**

| Day | Stage | What happened |
| --- | --- | --- |
| −60 | Plan | Fishbone done. Action: "Check packets before shelving and limit stack height". Responsible: Ravi Patil. |
| −55 | Do | One-page checklist written; maximum stack height four cartons. |
| −45 | Check | Checklist in use at every delivery; staff trained. From this day the return rate in the data **halves** (4.5% → 2.2% of bills). |
| −18 | Act | Return rate compared before and after on the dashboard: it fell. |
| −14 | Closed | Checklist made part of the receiving procedure. Verification: "The return rate fell after the change and stayed lower for four weeks." |

Two more actions start at day −18: "Agree delivery standards with Sharma Dairy" (from the scorecard; moved to Do at day −10, the supplier was asked for insulated crates) and "Check shelf labels every morning after price changes" (from the bad day on the p-chart; still in Plan). So the demo shows actions in three different stages.

This shows the whole loop: **Pareto → fishbone → PDCA → KPI improves**. Say this in the viva.

## 5.7 KPI dashboard

15 KPIs, each with a default target the Owner can change. Each is shown green or red against its target, or "no data" rather than a misleading zero.

| KPI | Better | Default target | How it is measured |
| --- | --- | --- | --- |
| Bill error rate | lower | 2% | Voided or returned bills ÷ bills |
| Return rate | lower | 2% | Bills that had a return ÷ bills |
| Exceptions per 100 bills | lower | 6 | Voids + line discounts + returns, per 100 bills |
| Payment success rate | higher | 95% | UPI/card attempts that paid for a bill ÷ all attempts |
| Complaint rate | lower | 1% | Customer complaints per 100 bills |
| Inventory accuracy | higher | 95% | Counted batches that matched the system exactly ÷ counted batches, posted counts only |
| Stockout rate | lower | 5% | Share of active products with no saleable stock at the end of the period |
| Slow-moving stock % | lower | 25% | Stock value in slow movers ÷ all stock value |
| Expiry write-offs | lower | ₹1,000 per 30 days | Expired goods written off, at cost |
| Supplier rejection rate | lower | 2% | Rejected ÷ delivered quantity |
| On-time delivery rate | higher | 90% | Orders fully accepted by the expected date ÷ orders due, received, or cancelled late |
| Procurement lead time | lower | 4 days | Average days from order date to final receipt, for orders completed in the period |
| Cash variance | lower | ₹50 | Average absolute cash difference per closing (over and short do not cancel out) |
| Failed PIN attempts | lower | 5 per 30 days | Wrong PINs |
| Corrective action closure rate | higher | 90% | Closed actions ÷ actions past their due date or closed before it |

Why "absolute" for cash variance: +₹100 one day and −₹100 the next would average zero, which would hide two problems.

## 5.8 Supplier scorecard

| Measure | Formula | Notes |
| --- | --- | --- |
| On-time delivery | orders fully received by the expected date ÷ orders judged | A sent order cancelled **after** its expected date counts as not on time; other cancelled orders are left out; orders not yet due are left out |
| Rejection rate | rejected qty ÷ delivered qty (accepted + rejected) | Grams are converted to kg so loose goods do not outweigh pieces |
| Fill rate | accepted qty (capped at ordered) ÷ ordered qty | An excess on one line cannot hide a shortage on another |

**Example:** a supplier had 10 orders due; 6 were complete by their expected date → OTD 60%. They delivered 1,000 units and 200 were rejected → rejection rate 20%. They were ordered 1,000, and 780 were accepted within the ordered amounts → fill rate 78%.

**Planted pattern:** Sharma Dairy is late on 40% of orders and has 20% of lines with rejections, against 1–6% for the others. The scorecard makes it stand out, and a corrective action follows.

## 5.9 Audit log

Every exception and sensitive change is recorded with **who, when, why, and which Owner approved it**: voids, discounts, returns, write-offs, count postings, price, GST and status changes, account changes, wrong PINs and locks. It can be filtered by action and date. It supports investigating theft (user story S66) and feeds the "exceptions per 100 bills" KPI.

## 5.10 Cost of quality (if asked)

| Category | Examples in this store | How the system helps |
| --- | --- | --- |
| Prevention | Training, checklists, Poka-Yoke design | Poka-Yoke built in; PDCA actions |
| Appraisal | Goods receipt inspection, stock counts, cash counting | Built into receipts, counts, closing |
| Internal failure | Expired write-offs, rejected goods, count differences | Logged and valued (write-off KPI) |
| External failure | Returns, complaints, overcharging, voided bills at the counter | Logged automatically, Pareto, p-chart |

The aim of TQM is to spend on prevention so that failure costs fall. The returns example shows this: a checklist (prevention) halved returns (external failure).
