# 2. Architecture

## Stack, and why each piece

| Piece | What it is | Why it was chosen |
| --- | --- | --- |
| **SvelteKit** (Svelte 5) | Full-stack web framework: pages, server code and form actions in one project | One codebase for the screens and the server; form actions work without much client code |
| **shadcn-svelte** + Tailwind | Ready-made UI components (buttons, dialogs, tables) | Consistent, accessible screens without designing every widget |
| **Drizzle ORM** | Type-safe SQL in TypeScript | The schema is code, migrations are generated, queries are checked by the compiler |
| **libSQL / SQLite** locally, **Turso** online | SQLite-compatible database; Turso hosts it | One file locally, a hosted copy online; only environment variables differ |
| **Better Auth** | Sign-in and sessions | Secure password hashing and sessions without writing auth by hand |
| **Vitest** | Test runner | Runs the domain tests against a real temporary database |
| **Playwright** | Browser tests | Proves the screens are wired to the rules |
| **Bun** | Package manager and script runner | Fast installs, runs TypeScript scripts directly (seed, upload) |
| **Vercel** | Hosting | Deploys from GitHub; SvelteKit has an adapter for it |

## The layers

The most important architectural decision: **every business rule lives in one place, the domain layer** (`src/lib/server/domain`). Pages only read the form, call an operation and show the result.

```mermaid
flowchart TB
    subgraph Browser
        UI["Svelte pages<br/>src/routes/..."]
    end
    subgraph Server["SvelteKit server"]
        H["hooks.server.ts<br/>who is signed in? may they open this route?"]
        A["Form actions and endpoints<br/>+page.server.ts, +server.ts<br/>read input, build Context, call operation"]
        D["Domain layer<br/>src/lib/server/domain/*.ts<br/>ALL business rules"]
        ST["stock.ts<br/>the only code that changes<br/>batch quantities"]
        DB[(libSQL / Turso)]
    end
    UI -- HTTP request / form post --> H --> A --> D
    D --> ST --> DB
    D --> DB
    D -- result or DomainError --> A -- page data / message --> UI
```

Why this matters, in words you can use:

- **Testability.** The rules can be tested without a browser, by calling the operations directly against a real database.
- **One source of truth.** The till and the sample-data generator call the same `completeSale`, so generated data obeys the same rules as live use.
- **Security.** A rule cannot be bypassed by crafting a request, because the server enforces it, not the screen.

### The Context object

Every operation takes `ctx` first:

```ts
interface Context {
  db: Database;                               // where to read and write
  user: { id: string; role: 'owner' | 'cashier' };  // who is acting
  now: Date;                                  // what time it is
}
```

Operations never call `new Date()` themselves. **Tests and the sample-data script pass a fixed or past time**, so "a return on day 8 is refused" can be tested exactly, and three months of history can be generated with correct dates.

### DomainError

When a rule is broken, an operation throws `DomainError` with a message written for the user, such as "Enter the expiry date of Amul Milk, or tick 'No expiry'." The page shows that message. Any other error is a bug and is not shown to the user.

### One transaction per write

Every operation that changes data runs inside **one database transaction** (`ctx.db.transaction(tx => ...)`). A sale writes the sale, its lines, its batch allocations, stock movements, the payment, audit entries and the invoice number. **Either all of it is saved or none of it is.**

The audit entry and any automatic quality issue are written **in the same transaction** as the event. So there can never be a void without its quality issue, or a quality issue for a void that did not happen.

## Domain files

| File | Holds |
| --- | --- |
| `context.ts` | `Context`, `DomainError`, `requireOwner`, document numbering, `audit()`, `recordQualityIssue()` |
| `users.ts` | Cashier accounts, Owner PIN with lockout (`approveWithPin`), store settings |
| `catalogue.ts` | Products, categories, brands, search; GST slabs `[0, 5, 18, 40]%` |
| `stock.ts` | Adding batches, moving stock, selling order (earliest expiry first), available stock |
| `inventory.ts` | Opening stock, stock list, low stock, near expiry, write-off, ledger, stock counts |
| `purchasing.ts` | Suppliers, purchase orders, goods receipt |
| `sales.ts` | Till lookup, checkout check, complete sale, failed payments, discounts, void, bill search |
| `returns.ts` | Returns and refunds |
| `day-closing.ts` | Day totals, closing with variance, "is the day open?" |
| `quality-issues.ts` | Complaints, issue list, Pareto |
| `bill-errors.ts` | p-chart of the bill error rate |
| `supplier-scorecards.ts` | On-time delivery, rejection rate, fill rate |
| `improvement.ts` | Fishbone and corrective actions (PDCA) |
| `kpis.ts` | The 15 KPIs and their targets |
| `reports.ts`, `dashboard.ts` | Sales, margin, stock value, slow movers, graphs |
| `audit-log.ts` | Reading the audit log |
| `testing.ts` | `createTestStore()` for tests |

## Security: who may do what

```mermaid
flowchart TD
    R[Request arrives] --> S{Signed in and<br/>account active?}
    S -- "no, and route is in (app)" --> L[Redirect to /login]
    S -- yes --> O{"Route is in<br/>(app)/(owner)?"}
    O -- yes, user is Cashier --> F[403: Only the Owner<br/>can open this page]
    O -- no, or user is Owner --> AC[Page or action runs]
    AC --> D{Owner-only<br/>operation?}
    D -- yes --> RO["requireOwner(ctx)<br/>throws DomainError for a Cashier"]
    D -- no --> OK[Operation runs]
    RO --> OK
```

There are **two layers of defence**:

1. `hooks.server.ts` checks every request, **including form actions and endpoints**, by the route's folder: `(app)` needs a signed-in user and `(app)/(owner)` needs the Owner. Doing it in the hook rather than in a layout matters, because SvelteKit layouts do not run for form actions.
2. Every Owner-only operation starts with `requireOwner(ctx)`, so even a mistake in routing cannot let a Cashier change stock.

Other security points:
- Passwords and the Owner PIN are **hashed** (Better Auth's hashing). They are never stored in plain text.
- **PIN lockout:** after 5 wrong PINs, no PIN is accepted for 5 minutes. Wrong PINs and locks are written to the audit log, and "Failed PIN attempts" is a KPI. `approveWithPin` runs **before** the transaction of the action it approves, so a failed attempt is counted even though the action itself is cancelled.
- A deactivated user's session stops working at once: the hook checks `session.user.active`.
- No public sign-up.

## Request flow example: voiding a bill

```mermaid
sequenceDiagram
    actor C as Cashier
    participant P as Bill page (browser)
    participant H as hooks.server.ts
    participant A as Form action
    participant D as sales.ts voidSale
    participant U as users.ts approveWithPin
    participant DB as Database

    C->>P: Void, enter Owner PIN and reason
    P->>H: POST ?/void
    H->>H: signed in? yes
    H->>A: continue
    A->>D: voidSale(ctx, {saleId, pin, reason})
    D->>U: approveWithPin(ctx, pin)
    U->>DB: check hash, count attempts (own write)
    U-->>D: Owner id (or DomainError)
    D->>DB: BEGIN
    D->>DB: sale.status = voided, reason
    D->>DB: stock back to the original batches + ledger rows
    D->>DB: refund payment row
    D->>DB: audit_log 'sale.void'
    D->>DB: quality_issue 'billing_void'
    D->>DB: COMMIT
    D-->>A: ok
    A-->>P: toast "Bill voided"
```

## Deployment

```mermaid
flowchart LR
    Dev["Laptop<br/>bun run dev<br/>local.db (SQLite file)"] -- git push --> GH[GitHub repository]
    GH -- auto deploy --> V["Vercel<br/>SvelteKit server functions"]
    V -- DATABASE_URL + token --> T[("Turso<br/>hosted libSQL")]
    Seed["bun run db:seed<br/>(local file)"] -- bun run db:upload --> T
    User((Owner / Cashier<br/>browser)) --> V
```

- **Locally:** `bun run dev` with a SQLite file.
- **Online:** Vercel runs the app and Turso holds the database. Only environment variables change: `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `BETTER_AUTH_SECRET`, `ORIGIN`.
- **Sample data** is generated locally, by calling the real operations, and then uploaded to Turso.
- Turso ends a transaction after about 5 seconds and every statement is a network round trip. So operations write many rows with **one statement** (multi-row inserts and one `UPDATE` per batch set). This is why a 20-line bill costs about as many statements as a 1-line bill, and there is a test for it.

## Screens (sidebar)

| Section | Pages |
| --- | --- |
| Counter (all users) | Billing (`/pos`), Bills & returns, Product lookup |
| Quality (Owner) | Dashboard, Pareto chart, Control chart, Issues & complaints, Fishbone, Corrective actions, Supplier scorecards, Audit log |
| Stock (Owner) | Products, Stock, Stock alerts, Stock counts |
| Purchasing (Owner) | Purchase orders, Suppliers |
| Business (Owner) | Reports, Day closing, Users, Settings |

The UI has a Windows-95 style theme (`win95.css`, pixel font, taskbar). If asked: it is purely visual and has no effect on the rules.
