# 6. Review 3/4 workbook: stakeholders, FMEA, House of Quality

File: `docs/TQM Review 3-4.xlsx`. Blue numbers are judgements you may change; everything black is a formula.

| Sheet | Purpose |
| --- | --- |
| Cover | Index, links, colour key |
| Review Log | Suggestions from Reviews 1 and 2 and how each was handled (**fill this in**) |
| Stakeholder Register | Stakeholders, influence × interest, engagement strategy |
| Stakeholder Requirements | VOC → module → FR → entities → Poka-Yoke → KPI (class format, from `traceability.csv`) |
| FMEA Scales | S, O, D rating tables and risk thresholds |
| FMEA | 48 failure modes with RPN before and after the system |
| FMEA Summary | RPN by module, module × process matrices, top 10 remaining risks, chart |
| House of Quality | QFD matrix: needs vs technical characteristics |

---

## 6.1 Stakeholder analysis

**Power–interest grid (Mendelow).** Each stakeholder is rated on **influence** (power over the project) and **interest** (how much it affects them). The strategy follows:

```mermaid
quadrantChart
    title Stakeholders by influence and interest
    x-axis Low interest --> High interest
    y-axis Low influence --> High influence
    quadrant-1 Manage closely
    quadrant-2 Keep satisfied
    quadrant-3 Monitor
    quadrant-4 Keep informed
    Owner: [0.9, 0.9]
    Instructor: [0.85, 0.85]
    Developer: [0.8, 0.8]
    GST authority: [0.2, 0.85]
    Customer: [0.85, 0.4]
    Cashier: [0.8, 0.25]
    Supplier: [0.5, 0.45]
    Payment provider: [0.25, 0.45]
    Hosting: [0.2, 0.2]
```

| Strategy | Who | Meaning |
| --- | --- | --- |
| Manage closely | Owner, instructor, developer | Involve fully; their sign-off matters |
| Keep satisfied | GST authority | Rarely involved, but must be satisfied (correct invoices) |
| Keep informed | Cashier, customer | Affected daily; keep them informed and design for them |
| Monitor | Supplier, payment provider, hosting | Watch; low effort |

The workbook formula is: High influence with High or Medium interest → Manage closely; High influence otherwise → Keep satisfied; High interest → Keep informed; otherwise Monitor. A supplier rated Medium on both falls in "Monitor".

Possible question: *"Why is the customer only Medium influence?"* One customer cannot change the system. Customers as a group drive the requirements, though, which is why most VOC rows come from them.

---

## 6.2 FMEA (Failure Mode and Effects Analysis)

### What FMEA is

A **proactive** risk tool: list how each process step could fail, rate each failure, and act on the worst ones **before** they happen. This one is a **Process FMEA** of the store's processes as the system runs them.

For each failure mode:

| Rating | Question | Scale |
| --- | --- | --- |
| **S**everity | How bad is the effect if it happens? | 1 none … 10 hazardous / legal breach |
| **O**ccurrence | How often is the cause likely to happen? | 1 prevented by design … 10 several times a day |
| **D**etection | How likely is it that the failure goes **unnoticed** before it reaches the customer? | 1 cannot reach the customer … 10 no check exists |

**RPN = S × O × D**, from 1 to 1000.

Note that detection is **inverted**: a high D means poor detection. This is the most common viva trap.

### How this FMEA is structured

```mermaid
flowchart LR
    ID[ID, Module, Process,<br/>Process step] --> FM[Failure mode<br/>Effect → S<br/>Cause → O]
    FM --> B["BEFORE the system<br/>Manual control → D<br/>RPN₀ = S×O×D"]
    B --> AT[Action taken in the system<br/>Poka-Yoke / control<br/>+ evidence: the test that proves it]
    AT --> AF["AFTER<br/>S′, O′, D′<br/>RPN₁ = S′×O′×D′"]
    AF --> N[Reduction %<br/>Further recommended action<br/>Owner]
```

- **Before** = a manual store (paper bill book, calculator, register). This is the baseline the system replaces.
- **After** = with the controls built into the system. The *Evidence* column names the domain test, for example `sales.test.ts: makes one sale when the same checkout arrives twice at once`. This makes the rating defensible: the control is **proven by a test**, not claimed.
- **Severity usually does not change**: a control makes a failure less likely or easier to catch, but if it still happened, the effect would be as bad. This is standard FMEA practice. Know it.
- Risk bands, editable on the Scales sheet: **High ≥ 200**, **Medium ≥ 100**, **Low** otherwise. Any failure with **S ≥ 9 and O > 2** is also High, whatever its RPN, because RPN alone can hide a severe failure.

### Worked examples

**F11, void a bill to pocket the cash (M02 Sales & POS).**
- Before: S 8 (theft, sales understated), O 4 (a few times a quarter), D 9 (found only by chance) → **RPN 288, High**.
- Action: voids only on the same day, with the Owner PIN and a reason; bills never deleted; audited; quality issue logged.
- After: S 8, O 2, D 2 → **RPN 32, Low**, an 89% reduction.

**F14, double click charges twice (M03 Payment).**
- Before: 8 × 5 × 7 = **280**. After (unique checkout key): 8 × 1 × 2 = **16**.

**F41, errors not recorded because staff forget (M10 Quality).**
- Before: 7 × 8 × 9 = **504**, the highest in the sheet. After (automatic logging in the same transaction): 7 × 1 × 2 = **14**.
- This is the risk the whole project exists to remove.

### Results to quote

| | Before | After |
| --- | --- | --- |
| Total RPN (48 modes) | 11,201 | 1,870 (−83%) |
| High risks | 32 | 2 |
| Highest RPN | 504 (F41) | 216 (F39) |

**The two High risks that remain are honest admissions. Have answers ready:**

| ID | Risk | Why it is still High | Recommended action |
| --- | --- | --- | --- |
| F39 | Owner password guessed or shared | 9 × 3 × 8 = 216. Nothing in the system detects a shared password | Strong password rule, two-factor sign-in for the Owner, alert on a new device |
| F04 | Wrong GST rate set for a product | S 9 with O 3 triggers the severity rule. Slabs are fixed, but picking the wrong slab for an HSN is still possible | Check each HSN against the GST notification before go-live; review yearly |

Others in the top 10: weight typed wrongly (needs scale integration), database loss (needs scheduled backups), and complaints lost outside the system (a QR feedback form).

### The module × process mapping (item 3 of the notice)

The **FMEA Summary** sheet has two matrices with modules as rows and processes as columns:
1. **Count** of failure modes in each cell: shows where risk analysis concentrated.
2. **Highest remaining RPN** in each cell, coloured red/amber/green: a residual-risk heat map.

```mermaid
flowchart LR
    subgraph Modules
        M01[M01 Catalogue]
        M02[M02 Sales]
        M03[M03 Payment]
        M04[M04 Returns]
        M05[M05 Inventory]
        M06[M06 Procurement]
        M08[M08 Access]
        M09[M09 Reports]
        M10[M10 Quality]
        SYS[SYS Platform]
    end
    subgraph Processes
        P1[Master data]
        P2[Purchasing & receiving]
        P3[Stock control]
        P4[Billing]
        P5[Payment]
        P6[Returns]
        P7[Cash closing]
        P8[Access control]
        P9[Reporting]
        P10[Quality improvement]
        P11[Data & hosting]
    end
    M01 -->|5 modes, max 162| P1
    M06 -->|6 modes, max 72| P2
    M05 -->|5 modes, max 100| P3
    M02 -->|8 modes, max 140| P4
    M03 -->|4 modes, max 42| P5
    M03 -->|2 modes, max 42| P7
    M04 -->|5 modes, max 42| P6
    M08 -->|4 modes, max 216| P8
    M09 -->|1 mode, max 18| P9
    M10 -->|5 modes, max 120| P10
    SYS -->|3 modes, max 120| P11
```

M03 (Payment & Financial) is the only module that spans two processes, payment and cash closing.

### Limitations of RPN (examiners like this)
- The scales are **ordinal**: an RPN of 200 is not "twice as risky" as 100.
- Different combinations give the same RPN: 10 × 10 × 1 = 100 = 4 × 5 × 5, but the first is far more serious. That is why the sheet also flags high severity separately.
- The ratings are judgement. They were made consistent with the written criteria on the Scales sheet and backed by tests where possible.
- Newer practice (AIAG-VDA 2019) uses **Action Priority (AP)** tables instead of RPN. Mention it if asked what you would improve.

---

## 6.3 House of Quality (QFD)

### What it is

The first matrix of **Quality Function Deployment** (Yoji Akao). It turns the **voice of the customer** ("WHATs") into **technical characteristics** ("HOWs") and shows which HOWs matter most.

```mermaid
flowchart TB
    ROOF["ROOF<br/>correlations between HOWs<br/>++ / + / − / −−"]
    HOWS["TECHNICAL CHARACTERISTICS (HOWs)<br/>+ direction of improvement ▲ ▼ ◎"]
    subgraph Middle[" "]
        direction LR
        WHATS["CUSTOMER NEEDS<br/>(WHATs)<br/>+ importance 1–5"]
        REL["RELATIONSHIP MATRIX<br/>● 9 strong<br/>○ 3 medium<br/>▲ 1 weak"]
        COMP["COMPETITIVE<br/>ASSESSMENT<br/>+ planning matrix"]
    end
    BOT["TECHNICAL PRIORITIES<br/>units, targets, difficulty,<br/>absolute & relative importance, rank"]
    ROOF --> HOWS --> Middle --> BOT
```

### The parts in this workbook

- **12 WHATs**, from the stakeholder requirements. Examples: correct bill (importance 5), never charged twice (5), no expired goods (5), control over staff and theft traceable (5), quick checkout (4).
- **15 HOWs**, the system's design features. Examples: price locked, integer-paise arithmetic, idempotent request keys, one transaction per operation, FEFO with expired stock blocked, append-only ledger, server-side roles with PIN lockout, automatic quality-issue logging, keyboard and barcode-first till.
- **Relationship matrix:** 9 / 3 / 1 for strong / medium / weak, blank for none.
- **Roof:** for example, idempotent keys and one transaction per operation are `++` (they work together against double billing). One transaction per operation and the fast till are `−` (more checks inside a transaction cost a little speed).
- **Competitive assessment (1–5):** our system against a manual register and generic billing software, per need.
- **Planning matrix:** target (5) ÷ our score = improvement ratio; sales point 1, 1.2 or 1.5 for needs that sell the product; raw weight = importance × ratio × sales point; normalised to %.
- **Bottom rows:** unit of measure, target value, technical difficulty, absolute importance, relative importance, rank, weighted importance, and where it is built in the code.

### The key calculation

**Absolute importance of a HOW = Σ (importance of each WHAT × relationship value).**

Example: HOW 4, "one transaction per operation":

| WHAT | Importance | Relationship | Product |
| --- | --- | --- | --- |
| Correct bill | 5 | 3 | 15 |
| Never charged twice | 5 | 9 | 45 |
| No expired goods | 5 | 1 | 5 |
| Simple, fair returns | 3 | 3 | 9 |
| Accurate stock | 4 | 9 | 36 |
| Cash matches records | 4 | 3 | 12 |
| Control and theft traceable | 5 | 1 | 5 |
| Find and fix problems | 4 | 1 | 4 |
| Know performance | 3 | 3 | 9 |
| **Total** | | | **140**, rank 1 |

**Top five technical priorities:**
1. One transaction per operation (140)
2. Idempotent request keys (119)
3. Append-only stock ledger, no negative stock (118)
4. Goods receipt inspection with rejection reason (102)
5. Automatic quality-issue logging (94)

**What to say:** the HOQ shows that **data integrity features** matter more to customers' needs than visible features. That justifies the time spent on transactions, idempotency and the ledger, which are also what the tests concentrate on.

### Limitations
- The importance ratings and competitor scores are the team's judgement, not survey data. A real study would survey customers and the owner (for example, rate each need 1–5).
- The relationship values are subjective, though tied to the code.
