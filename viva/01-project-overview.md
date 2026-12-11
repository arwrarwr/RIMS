# 1. Project overview

## The problem

A supermarket owner runs billing, stock and purchasing but cannot see where things go wrong:

- bills are voided or returned,
- goods expire on the shelf,
- suppliers deliver late or send damaged stock,
- counted stock and counted cash do not match the records.

These errors are **rarely written down**. Without records the owner cannot:

1. tell which errors matter most (no Pareto),
2. tell an unusual day from an ordinary one (no control chart),
3. find causes (no root-cause analysis),
4. check whether a fix worked (no PDCA "Check").

That is the TQM angle. **You cannot improve what you do not measure.** The system's main job is to make everyday work produce quality data as a side effect, without staff having to remember to record anything.

## The solution in one picture

```mermaid
flowchart LR
    subgraph Daily work
        A[Purchasing and<br/>goods receipt] --> S[(Stock<br/>batches + ledger)]
        S --> B[Billing at the till]
        B --> R[Returns]
        B --> C[Day closing]
        S --> K[Stock counts<br/>and write-offs]
    end
    A -- rejected goods --> Q[(Quality issues)]
    B -- voided bill --> Q
    R -- return --> Q
    K -- count difference --> Q
    C -- cash difference --> Q
    X[Customer complaint<br/>entered by Owner] --> Q
    Q --> P[Pareto chart]
    Q --> PC[p-chart]
    Q --> KPI[KPI dashboard]
    A --> SC[Supplier scorecards]
    P --> F[Fishbone]
    PC --> F
    F --> CA[Corrective action<br/>Plan, Do, Check, Act]
    CA -. improves .-> A
    CA -. improves .-> B
```

The left side is ordinary store software. The right side is the TQM layer. The arrows into **Quality issues** are created **automatically, inside the same database transaction** as the event. This is the main design idea to explain in the viva.

## Users and roles

| Role | Who | Can do |
| --- | --- | --- |
| **Owner** | Store owner | Everything: catalogue, suppliers, purchase orders, stock, reports, quality module, users, settings. Approves exceptions with a PIN. |
| **Cashier** | Counter staff | Billing, bill search and reprint, returns (with the Owner's PIN), product lookup. Nothing else. |

There is **no public sign-up**. The Owner creates Cashier accounts. A Cashier who opens an Owner page gets a 403. This is checked on the server, not just hidden in the menu (see [02-architecture.md](02-architecture.md)).

The **Owner PIN** lets the Owner approve an exception (a discount, a void, a refund) at the counter without signing the Cashier out.

## Modules

The class template had 11 modules. Nine are built, and each one has a TQM purpose:

| Code | Module | What it does | TQM purpose |
| --- | --- | --- | --- |
| M01 | Product & Catalogue | Products, categories, brands, SKU, barcode, HSN, GST rate, price, reorder level, piece or weight | One correct master record; duplicates refused (Poka-Yoke) |
| M02 | Sales & POS | Till: scan, search, weigh, discount with PIN, void with PIN, thermal receipt | Price locked, expired items refused; voids become quality issues |
| M03 | Payment & Financial | Cash with change due, demo UPI/card gateway, day closing | No double charge; cash variance becomes a quality issue |
| M04 | Returns | Return against the original bill within 7 days, resellable or damaged | Return reasons feed the Pareto chart |
| M05 | Inventory & Stock | Batches with expiry, append-only ledger, low stock, near expiry, write-off, stock count | Inventory accuracy KPI; count differences become quality issues |
| M06 | Procurement & Supplier | Suppliers, purchase orders, goods receipt with accepted and rejected quantities | Rejections become quality issues; supplier scorecard |
| M08 | User & Access | Sign-in, two roles, Cashier accounts, Owner PIN with lockout | Controls against fraud |
| M09 | Reports & Analytics | Daily and monthly sales, margin, categories, fast and slow movers, stock value | Management by facts |
| M10 | Audit & Quality | Quality issues, complaints, KPIs, Pareto, p-chart, fishbone, PDCA, scorecards, audit log | The TQM core |

**Out of scope, and why:**
- **M07 Promotions & Loyalty:** a single small store does not need coupons or points to show TQM. It would add a lot of code and little quality data.
- **M11 Super Admin & Platform:** the system serves one store, not many businesses on subscriptions.

Also out of scope: multiple branches, a real payment gateway, split payments, offline mode, IGST and e-invoicing, and camera or scale barcodes. If asked, the answer is: "I limited scope so that the core is complete and tested, rather than building many half-finished features." The schedule had a cut order ready (fishbone editor first, then reports), but nothing needed cutting.

## Stakeholders (short)

| Stakeholder | What they want from the system |
| --- | --- |
| Owner | Correct records, control over staff, a view of what goes wrong |
| Cashier | Fast billing, no arithmetic, clear refusal messages |
| Customer | Correct bill, short queue, no expired goods, never charged twice, fair returns |
| Supplier | Clear orders, fair evaluation based on evidence |
| GST authority | Correct invoices: CGST/SGST split, HSN, sequential numbers |
| Instructor / evaluator | A working demo with meaningful data and TQM tools applied |

The full register with influence and interest is in the workbook. See [06-fmea-hoq-stakeholders.md](06-fmea-hoq-stakeholders.md).

## The documents in the repository

| File | Role |
| --- | --- |
| `SPEC.md` | What to build: problem, 68 user stories, decisions, rules, testing, scope |
| `PLAN.md` | Build order week by week, report material, demo script |
| `traceability.csv` | Each customer need traced to module, functional requirement, database entities, Poka-Yoke and KPI |
| `CLAUDE.md` | Coding rules for the project (where rules live, how to test) |
| `docs/TQM Review 3-4.xlsx` | Stakeholders, FMEA with RPN, House of Quality |

Traceability, from voice of the customer to KPI, is a QFD idea: every feature exists because a stakeholder needs it, and every need has a measure.

```mermaid
flowchart LR
    VOC["VOC<br/>'Receive a correct bill'"] --> MOD["Module<br/>M02 Sales & POS"]
    MOD --> FR["Requirement<br/>FR-04 Calculate price,<br/>discount and GST"]
    FR --> DB["Entities<br/>Sale, Sale_Line"]
    FR --> PY["Poka-Yoke<br/>Price locked; PIN and<br/>reason for discount or void"]
    PY --> KPI["KPI<br/>Bill error rate"]
```
