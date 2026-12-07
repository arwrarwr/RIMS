# Supermarket inventory, billing and TQM

What to build: `SPEC.md`. Build order: `PLAN.md`. Stack: SvelteKit 3, Svelte 5 runes, shadcn-svelte, Drizzle, libSQL, Better Auth, Bun.

## Commands

- `bun run dev`, `bun run check`, `bun run lint`, `bun run format`
- `bun run test` (Vitest; not `bun test`), `bun run test:e2e` (Playwright in Edge; set `E2E_PORT` to run beside another copy)
- `bun run db:generate --name <change>` after a schema change, then `bun run db:migrate`

## Domain layer: `src/lib/server/domain`

- Every business rule lives here. Pages only read the form, call an operation and show the result.
- Operations take `ctx: Context` (`db`, `user`, `now`) first. Never call `new Date()` or import `$app/*` here: tests and the sample-data script control both.
- Each write is one `ctx.db.transaction`. Use only `tx` inside it. Audit entries and automatic quality issues go in the same transaction.
- Start Owner-only operations, reads included, with `requireOwner(ctx)`.
- Broken rules throw `DomainError` with a message for the user.
- Only `stock.ts` changes batch quantities.
- `approveWithPin` runs before the transaction, so failed attempts are kept.
- Test through the operations with `createTestStore()` from `testing.ts`. No mocks.
- Units are in the header of `db/schema.ts`: paise, pieces or grams, GST basis points, Indian calendar dates. Helpers: `#lib/money.ts`, `#lib/dates.ts`.

## Routes

- `src/routes/(app)` needs a signed-in user; `(app)/(owner)` needs the Owner. `hooks.server.ts` enforces both, actions included.
- `(owner)/users` is the model page: `contextFrom`, `attempt`, `readForm`, `FormMessage`, `PageHeader`, `toastSuccess`.
- Sidebar links are in `#lib/navigation.ts`.

## Code style

- Import with extensions: `#lib/money.ts`, `#lib/components/ui/button/index.ts`.
- Use the vocabulary of `SPEC.md`: Owner, Cashier, bill, batch, goods receipt, quality issue.
- Before writing Svelte, read the skills in `.claude/skills` (`svelte-code-writer`, `svelte-core-bestpractices`, `shadcn-svelte`).
