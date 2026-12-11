# Viva preparation

This folder explains the project the way an examiner is likely to probe it: what problem it solves, how it is built, which TQM tools it uses and why, and what the numbers in the FMEA and House of Quality mean. The diagrams are Mermaid, so they render on GitHub and in VS Code's Markdown preview.

## Read in this order

| File | What you will be able to answer |
| --- | --- |
| [01-project-overview.md](01-project-overview.md) | What the system is, for whom, the modules, what is in and out of scope |
| [02-architecture.md](02-architecture.md) | The stack, the layers, how a request travels, security, deployment |
| [03-data-model.md](03-data-model.md) | The tables, how they relate, and why money is in paise and quantities in grams |
| [04-business-processes.md](04-business-processes.md) | Purchasing, goods receipt, billing, payment, returns, stock counts and day closing, step by step |
| [05-tqm-in-the-system.md](05-tqm-in-the-system.md) | Poka-Yoke, Pareto, p-chart, fishbone, PDCA, KPIs and supplier scorecards, with the formulas |
| [06-fmea-hoq-stakeholders.md](06-fmea-hoq-stakeholders.md) | How the Review 3/4 workbook was built and how to defend its numbers |
| [07-testing-and-reliability.md](07-testing-and-reliability.md) | How the rules are tested, and the hard problems (double billing, races, rounding) |
| [08-demo-script.md](08-demo-script.md) | A timed walkthrough of the live demo, with what to say at each step |
| [09-viva-questions.md](09-viva-questions.md) | Likely questions with model answers, from basic to tricky |
| [10-glossary.md](10-glossary.md) | Every term you might be asked to define |

## The 60-second pitch

> A supermarket loses money through errors nobody records: voided bills, returns, rejected deliveries, stock that does not match the shelf, and cash that does not match the bills. My system is a billing, inventory and purchasing application for one store in which every one of those events creates a **quality issue automatically**, in the same database transaction as the event itself. The Owner then uses TQM tools built into the app: a **Pareto chart** to find the vital few problems, a **p-chart** to tell an unusual day from normal variation, a **fishbone** to find causes, and **PDCA corrective actions** that cannot be closed without verified results. **Poka-Yoke** controls stop common errors from happening at all: prices are locked, expired stock cannot be billed, a double click cannot charge twice, and exceptions need the Owner's PIN. I analysed the remaining risks with an **FMEA** and linked customer needs to technical features with a **House of Quality**.

## Numbers worth remembering

| Fact | Value |
| --- | --- |
| User stories in the spec | 68 |
| Modules built | 9 of the class's 11 (M07 promotions and M11 super admin are out of scope) |
| Automated tests | 154 domain tests in 10 files, plus 2 browser tests |
| Sample data | 90 days, about 45 bills a day, 5 suppliers |
| KPIs on the dashboard | 15, each with a target the Owner can change |
| Quality issue categories | 6: billing void, customer return, goods rejected, stock variance, cash variance, customer complaint |
| FMEA | 48 failure modes; total RPN 11,201 before the system, 1,870 after (83% lower); High risks 32 → 2 |
| House of Quality | 12 customer needs × 15 technical characteristics |
| PIN lock | 5 wrong PINs lock it for 5 minutes |
| Return window | 7 days |

## If you are asked something you do not know

Say how you would find out from the system: "the rule lives in the domain layer, in `sales.ts`; the test that proves it is in `sales.test.ts`". Every business rule has a place in the code and a test, and the files in this folder tell you where.
