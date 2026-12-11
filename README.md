# Supermarket inventory, billing and TQM

A single-store system for an Indian supermarket. Daily billing, stock and purchasing work produces quality data, and the Quality module helps the Owner act on it.

- `SPEC.md`: what the system does and why
- `PLAN.md`: build order, report material and demo script
- `traceability.csv`: customer needs traced to modules, controls and KPIs

## Run it on your computer

You need [Bun](https://bun.sh).

1. `bun install`
2. Copy `.env.example` to `.env`. Set `ORIGIN` to `http://localhost:5173` and `BETTER_AUTH_SECRET` to 32 or more random characters.
3. `bun run db:seed` fills `local.db` with three months of sample data. It takes about a minute.
4. `bun run dev`, then open http://localhost:5173. Other devices on the same network can open the "Network" address it prints.

| Account | Email                | Password   |
| ------- | -------------------- | ---------- |
| Owner   | `owner@demo.local`   | `demo1234` |
| Cashier | `cashier@demo.local` | `demo1234` |

The Owner PIN is `1234`. With `DEMO_PASSWORD="demo1234"` in `.env`, the sign-in page also has one-click demo buttons.

The sample data ends the day before you create it. To refresh it before a demo, stop the app, delete `local.db` and run `bun run db:seed` again.

To start with an empty store instead, skip step 3 and run `bun run db:migrate`, then `bun scripts/create-owner.ts "Your Name" you@example.com yourpassword 1234`.

## Put it online

1. Push this repository to GitHub.
2. In the [Turso](https://turso.tech) dashboard, create a database. Copy its URL (`libsql://...`) and create a token.
3. Create fresh sample data. The link is public, so choose your own password and PIN. In PowerShell:

   ```powershell
   Remove-Item online.db* -ErrorAction SilentlyContinue
   $env:DATABASE_URL = "file:online.db"
   $env:DEMO_PASSWORD = "choose-a-password"
   $env:DEMO_PIN = "choose-4-to-6-digits"
   bun run db:seed
   ```

4. Copy it to Turso from the same window, then close the window:

   ```powershell
   $env:UPLOAD_URL = "libsql://..."
   $env:UPLOAD_TOKEN = "..."
   bun run db:upload
   ```

5. In [Vercel](https://vercel.com), import the GitHub repository and add these environment variables before deploying:

   | Name                  | Value                                                                            |
   | --------------------- | -------------------------------------------------------------------------------- |
   | `DATABASE_URL`        | the Turso URL                                                                    |
   | `DATABASE_AUTH_TOKEN` | the Turso token                                                                  |
   | `BETTER_AUTH_SECRET`  | 32 or more random characters                                                     |
   | `ORIGIN`              | the site address, such as `https://your-project.vercel.app`, without a final `/` |

   To show the demo sign-in buttons online, also add `DEMO_PASSWORD` with the password from step 3. Anyone with the link can then use the site as the Owner, so do this only with sample data.

6. If Vercel gives the site a different address, correct `ORIGIN` and redeploy.

Choose Turso and Vercel regions close to each other, or billing will feel slow.

## Tests

- `bun run test`: business rules against a real temporary database
- `bun run test:e2e`: the main flow in Microsoft Edge
- `bun run check` and `bun run lint`: types and code style
