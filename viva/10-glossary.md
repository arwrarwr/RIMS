# 10. Glossary

## Store and domain terms (as used in SPEC.md)

| Term | Meaning |
| --- | --- |
| **Owner** | The store owner; full access; approves exceptions with a PIN |
| **Cashier** | Counter staff; billing, bill search, returns with the Owner's PIN |
| **Bill** | A completed sale with an invoice number; never deleted |
| **Void** | Cancelling a same-day bill with the Owner's PIN and a reason; stock goes back |
| **Return** | Goods brought back against the original bill within 7 days; resellable or damaged |
| **Batch** | One delivery of a product with its own batch number, expiry date and cost |
| **Stock movement / ledger** | An append-only record of every change to a batch's quantity |
| **Goods receipt (GRN)** | Recording a delivery against a purchase order: accepted and rejected quantities |
| **Purchase order (PO)** | An order to a supplier with quantities, costs and an expected date |
| **Stock count** | A physical count compared with the system quantity |
| **Write-off** | Removing expired or damaged stock with a reason |
| **Opening stock** | Goods already on the shelf when the store starts using the system |
| **Day closing** | Counting cash at the end of the day against the expected amount |
| **Quality issue** | A recorded problem in one of 6 categories, mostly created automatically |
| **Corrective action** | A fix with a responsible person and due date, tracked through PDCA |
| **Checkout key / request key** | A one-time id that makes a repeated request harmless |
| **Business date** | The calendar day in India that a sale belongs to |
| **Financial year** | April to March, written like `26-27`; invoice numbers restart each year |

## Indian tax and retail

| Term | Meaning |
| --- | --- |
| **GST** | Goods and Services Tax; slabs used: 0%, 5%, 18%, 40% |
| **CGST / SGST** | Central and State GST; for sales within one state each is half the GST |
| **IGST** | Integrated GST for inter-state sales (out of scope) |
| **HSN** | Harmonised System of Nomenclature: the product's tax classification code |
| **GSTIN** | A business's 15-character GST registration number |
| **SKU** | Stock Keeping Unit: the store's own product code |
| **MRP** | Maximum Retail Price printed on packs |
| **Paise** | 1/100 of a rupee; the unit money is stored in |
| **UPI** | Unified Payments Interface: India's instant mobile payment system |

## TQM terms

| Term | Meaning |
| --- | --- |
| **TQM** | Total Quality Management: organisation-wide continuous improvement focused on customers |
| **VOC** | Voice of the Customer: needs in the customer's own words |
| **QFD** | Quality Function Deployment: turning VOC into technical requirements |
| **House of Quality** | The first QFD matrix: WHATs × HOWs, roof, competitive and technical assessment |
| **PDCA** | Plan, Do, Check, Act: the Deming/Shewhart improvement cycle |
| **Kaizen** | Continuous, incremental improvement |
| **Poka-Yoke** | Mistake-proofing (Shingo); control (block) or warning (alert) type |
| **Pareto chart** | Bars sorted by frequency with a cumulative line; the vital few vs the useful many |
| **Fishbone / Ishikawa** | Cause-and-effect diagram under headings such as the 6Ms |
| **6M** | Man, Machine, Method, Material, Measurement, Environment (Mother Nature) |
| **5 Whys** | Asking "why?" repeatedly to reach a root cause |
| **Control chart** | A time plot with control limits to separate common and special causes |
| **p-chart** | A control chart for proportion defective with varying subgroup size |
| **np, c, u charts** | Number defective (constant n); defects per unit (constant area); defects per unit (varying) |
| **UCL / LCL / CL** | Upper and lower control limits; centre line (here p̄) |
| **3-sigma** | Limits at ±3 standard deviations; about 99.7% of common-cause points fall inside |
| **Common cause** | Random variation inherent to the process |
| **Special (assignable) cause** | An identifiable, unusual source of variation |
| **Tampering** | Adjusting a stable process in response to common-cause noise, which makes it worse |
| **FMEA** | Failure Mode and Effects Analysis: a proactive risk analysis |
| **S / O / D** | Severity, Occurrence, Detection ratings, 1–10 |
| **RPN** | Risk Priority Number = S × O × D |
| **AP** | Action Priority: the AIAG-VDA (2019) replacement for RPN ranking |
| **KPI** | Key Performance Indicator, with a target |
| **Cost of quality** | Prevention + appraisal + internal failure + external failure costs |
| **Supplier scorecard** | Supplier ratings by on-time delivery, rejection rate and fill rate |
| **Fill rate** | Accepted quantity (capped at ordered) ÷ ordered quantity |
| **OTD** | On-time delivery: orders fully received by the expected date ÷ orders judged |
| **Inventory accuracy** | Counted batches matching the system ÷ batches counted |
| **Stakeholder** | Anyone affected by or able to affect the project |
| **Power–interest grid** | Mendelow's matrix: manage closely, keep satisfied, keep informed, monitor |
| **DMAIC** | Define, Measure, Analyse, Improve, Control (Six Sigma) |
| **Audit trail** | A record of who did what, when and why |

## Software terms

| Term | Meaning |
| --- | --- |
| **Domain layer** | The code holding every business rule (`src/lib/server/domain`) |
| **Transaction** | A group of database writes that succeed or fail together |
| **ACID** | Atomicity, Consistency, Isolation, Durability: transaction guarantees |
| **Idempotency** | Repeating a request has the same effect as doing it once |
| **UNIQUE constraint** | A database rule that refuses duplicate values in a column |
| **CHECK constraint** | A database rule that refuses rows breaking a condition (stock ≥ 0) |
| **ORM** | Object-Relational Mapper (Drizzle): database tables as typed code |
| **Migration** | A versioned change to the database schema |
| **Hashing** | One-way transformation; how passwords and the PIN are stored |
| **Session** | Proof that a user signed in, carried by a cookie |
| **Role-based access control** | Permissions decided by role (Owner, Cashier) |
| **FEFO / FIFO** | First Expired First Out / First In First Out |
| **SvelteKit** | The web framework; pages and server code together |
| **libSQL / Turso** | SQLite-compatible database / its hosted service |
| **Vercel** | The hosting platform the app deploys to |
| **E2E test** | End-to-end browser test (Playwright) |
| **Mock** | A fake replacement for a dependency in tests (deliberately not used here) |
