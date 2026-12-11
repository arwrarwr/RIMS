# 9. Likely viva questions, with model answers

Answer in two or three sentences, then offer to show it in the app or the code.

## A. TQM concepts

**Q1. What is TQM, and where is it in your project?**
TQM is an organisation-wide approach to continuous improvement built on customer focus, management by fact, process thinking, employee involvement and prevention. In my project, everyday work produces quality data automatically (management by fact), Poka-Yoke prevents errors (prevention), PDCA drives improvement (continuous improvement), and requirements are traced from the voice of the customer to KPIs (customer focus).

**Q2. What is PDCA? Show it in your system.**
Plan–Do–Check–Act, Deming's cycle. Corrective actions move through those stages one at a time; Check can send an action back to Plan; closing needs a recorded verification. Example: the packet-handling checklist went through all four stages, and the return rate halved.

**Q3. What is Poka-Yoke? Give three examples.**
Mistake-proofing: designing the process so an error cannot happen or is caught at once. Examples: the price is locked at the till, expired stock cannot be billed, and a unique checkout key makes double charging impossible. Most of mine are *control* type (blocking); the duplicate-order warning is a *warning* type.

**Q4. Explain the Pareto principle with your data.**
About 80% of the problems come from about 20% of the causes. In my sample data, 2 of the 6 categories (returns and voids, 33%) cause 83% of the issues. So effort goes to returns first.

**Q5. Why a p-chart? Why not an X̄-R chart?**
The data is attribute data: a bill is either a problem bill or not. Daily subgroup sizes vary, so I need p (proportion) rather than np. It counts defective units, not defects per unit, so not c or u. X̄-R is for measurements like weight or time.

**Q6. How are the control limits calculated?**
p̄ = total problem bills ÷ total bills. For each day, UCL = p̄ + 3√(p̄(1−p̄)/n) and LCL = p̄ − 3√(p̄(1−p̄)/n), where n is that day's bill count, kept between 0 and 1. With p̄ = 5.15% and n = 48, UCL ≈ 14.7%.

**Q7. What is the difference between common-cause and special-cause variation?**
Common cause is the process's built-in noise: points inside the limits. Special cause is something unusual: a point outside the limits, like the day the shelf labels were wrong. React only to special causes; adjusting for common-cause noise (tampering) makes the process worse.

**Q8. Why are the limits different each day?**
Because n differs. Fewer bills means more random variation in the proportion, so the limits widen. The chart also warns when a day has too few bills for the limits to be reliable.

**Q9. What are the 6Ms of a fishbone?**
Man, Machine, Method, Material, Measurement, Environment (Mother Nature). My example: "Too many returns of damaged packets", with causes such as heavy items stacked on soft packets (Man) and no check before shelving (Method).

**Q10. What is the difference between quality control and quality assurance?**
QC inspects the output to find defects (goods-receipt inspection, stock counts). QA designs the process so defects do not occur (Poka-Yoke, transactions, validation). TQM includes both, plus improvement and people.

**Q11. What is cost of quality?**
Prevention + appraisal + internal failure + external failure. Example: the checklist (prevention) halved returns (external failure). Expired write-offs (internal failure) are measured as a KPI.

**Q12. Who are Deming, Juran, Crosby, Ishikawa and Shingo?**
Deming: PDCA, 14 points, variation. Juran: Pareto/vital few, quality trilogy (planning, control, improvement). Crosby: zero defects, "quality is free", cost of quality. Ishikawa: fishbone, quality circles, the 7 QC tools. Shingo: Poka-Yoke.

**Q13. Which of the 7 QC tools did you use?**
Check sheet (the automatic issue log), Pareto chart, fishbone, control chart, histogram-style bar charts, and stratification (by category and supplier). The scatter diagram is not built; I would plot supplier rejection rate against on-time delivery.

**Q14. What is a KPI? Give a few with targets.**
A measurable indicator tied to a goal. Bill error rate (target ≤ 2%), inventory accuracy (≥ 95%), on-time delivery (≥ 90%), cash variance (≤ ₹50 per closing). There are 15, and the Owner can change each target.

**Q15. How do you know your corrective action worked?**
The Check stage compares the KPI before and after; closing requires a written verification. In the data, the return rate dropped from about 4.5% to about 2.2% of bills after the checklist.

## B. FMEA, HOQ, stakeholders

**Q16. What is RPN? What are its limitations?**
Severity × Occurrence × Detection, each 1–10. Limitations: the scales are ordinal; the same RPN can hide very different risks (10×10×1 = 4×5×5); the ratings are subjective. That is why I also flag any severity ≥ 9 with occurrence > 2 as High, and why newer guidance uses Action Priority tables.

**Q17. Why is a high Detection number bad?**
D rates how likely the failure is to go *unnoticed*. 10 means no check exists; 1 means the system makes it impossible to reach the customer.

**Q18. Why does Severity not fall after your controls?**
Controls reduce how often a failure happens or make it easier to catch. If it still happened, the effect would be just as bad. Reducing severity needs a design change to the effect itself.

**Q19. Which risks are still High?**
The Owner password being guessed or shared (RPN 216): the fix is two-factor sign-in. The wrong GST slab chosen for a product (severity 9): the fix is checking each HSN against the GST notification. Both have recommended actions in the sheet.

**Q20. How did you get from 11,201 to 1,870?**
Each failure mode was rated twice: for a manual store and with the system's controls. The *Evidence* column names the test that proves each control. The biggest single drop is "errors not recorded": 504 → 14, because logging is automatic.

**Q21. What is a House of Quality? How do you read it?**
QFD's first matrix: customer needs (rows, with importance) against technical characteristics (columns), with 9/3/1 relationships. Absolute importance of a column = Σ(importance × relationship). The roof shows how technical characteristics help or hurt each other; the right side compares competitors.

**Q22. What came out top in your HOQ, and why does it matter?**
One transaction per operation (140), idempotent request keys (119) and the append-only ledger (118). Data integrity serves the most customer needs, which justifies where I spent the effort and the tests.

**Q23. How did you identify stakeholders and their needs?**
From the class requirement template and the store's roles: Owner, Cashier, customer, supplier, GST authority, payment provider, evaluator. Needs became the VOC column in `traceability.csv`. Each is rated on influence and interest to choose an engagement strategy.

## C. System design

**Q24. Why is all business logic in a domain layer?**
So rules are in one place, can be tested without a browser, cannot be bypassed from the screen, and are shared by the till and the sample-data generator.

**Q25. What happens if the server crashes in the middle of a sale?**
Nothing is saved: the sale is one database transaction. Stock, payment, invoice number and audit entries all roll back together.

**Q26. How do you prevent double billing?**
A unique checkout key per cart, enforced by a UNIQUE constraint in the database. A repeated request returns the same bill; a changed cart is refused. It is tested with two requests at the same moment.

**Q27. Why store money as paise?**
Floating point cannot represent most decimal fractions exactly, so totals drift. Integer paise are exact. GST and refunds always add up to the paisa.

**Q28. How is GST calculated?**
Prices include GST. Taxable value = round(price × 10000 ÷ (10000 + rate in basis points)); tax = price − taxable; CGST = SGST = half the tax, rounded down, with any odd paisa added to the taxable value. Intra-state only (IGST is out of scope).

**Q29. What is FEFO, and why not FIFO?**
First Expired, First Out: sell the batch expiring soonest. For perishables, expiry matters more than arrival order. Batches without expiry go last, and ties are broken by oldest receipt (FIFO).

**Q30. How do you stop a Cashier from reaching Owner functions?**
`hooks.server.ts` checks every request, including form actions, by route group; Owner-only operations also call `requireOwner`. Two layers. Hiding menu items alone would not be security.

**Q31. How is the Owner PIN protected?**
It is hashed and checked on the server. After 5 wrong attempts it locks for 5 minutes. Wrong attempts and locks are audited, and failed PIN attempts is a KPI.

**Q32. Why can a bill not be deleted?**
It is a legal invoice; deleting it would hide theft and break the number sequence. It can only be voided, with a reason, which is itself audited and logged as a quality issue.

**Q33. How do you know stock is right?**
Every change goes through `stock.ts`, which writes a ledger movement with type, source, user and reason. The ledger explains every quantity. Stock counts measure accuracy, and differences need a reason and create a quality issue.

**Q34. How did you get three months of data?**
A generator calls the real operations with past times. So the data obeys every rule. It plants patterns (a weak supplier, one bad day, a dominant category, an improvement) so the charts have something to show. It is clearly labelled as generated.

**Q35. How did you test it?**
154 domain tests against a real temporary database with a fixed clock, no mocks; 2 browser tests; type checks and lint.

**Q36. What would you improve next?**
Two-factor sign-in for the Owner (the top FMEA risk), scheduled backups, weighing-scale integration, a customer feedback QR code, blind stock counts, and reorder suggestions from sales rate. Also a real payment gateway with settlement reconciliation.

## D. Tricky ones

**Q37. Is your data real?** No, it is generated, and I say so. Real store data was not available, and generated data with known patterns shows that the tools find what they should.

**Q38. Your p-chart limits assume a normal approximation. Is that valid?**
Only with enough expected defectives per day. The chart warns when a day's expected count is below 5, and says how many bills a day would need.

**Q39. Could the Owner game the KPIs?**
Partly: targets are editable, and complaints are entered by hand. But voids, returns, rejections and variances are logged automatically and audited, and bills cannot be deleted, so the core figures cannot be quietly changed.

**Q40. Two Cashiers sell the last packet at the same moment. What happens?**
Both transactions try to reduce the batch. The update only applies if the result stays ≥ 0, so one succeeds and the other is refused with "not enough stock". If it was a UPI payment, that payment is recorded as reversed.

**Q41. Why did you leave out promotions and the super-admin module?**
They add complexity without adding quality data for a single store. I chose to finish the core end to end, with tests, rather than spread effort thinly.

**Q42. What is the difference between your FMEA and your Poka-Yoke list?**
FMEA is the analysis: what could fail, how badly and how often. Poka-Yoke is a kind of response: the mistake-proofing controls. Most FMEA "action taken" entries are Poka-Yoke controls.

**Q43. Where would Six Sigma fit?**
DMAIC maps onto the system: Define (fishbone problem), Measure (automatic issues, KPIs), Analyse (Pareto, p-chart), Improve (corrective action), Control (control chart and Poka-Yoke). At p̄ ≈ 5% the process is far from six sigma (3.4 defects per million); the aim is steady improvement.
