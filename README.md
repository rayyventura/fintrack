# Finance

A personal finance tracker for Portugal: accounts, transactions, transfers, budgets, savings goals, recurring payments and reports, in EUR.

Built with Next.js 15 (App Router, Server Actions), TypeScript, PostgreSQL (Neon), Drizzle ORM, Auth.js and Tailwind CSS v4. Deployed on Vercel.

**Status:** Phases 1 and 2 of the implementation plan. Bank sync (Phase 3) isn't built yet; CSV import covers Revolut and Wise statements in the meantime.

## Deploy to Vercel (about 10 minutes)

1. **Import the repo.** In Vercel, choose *Add New → Project* and import this GitHub repo. Don't deploy yet if it asks; the first build will fail without a database, which is fine.
2. **Add Neon.** In the project, open *Storage → Create Database → Neon* (Marketplace), pick region **Frankfurt (eu-central-1)**, and connect it to all environments. This sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
3. **Create a GitHub OAuth app** at <https://github.com/settings/developers> → *New OAuth App*:
   - Homepage URL: `https://<your-project>.vercel.app`
   - Callback URL: `https://<your-project>.vercel.app/api/auth/callback/github`
4. **Set environment variables** in *Settings → Environment Variables*:

   | Name | Value |
   | --- | --- |
   | `AUTH_SECRET` | output of `openssl rand -base64 32` |
   | `AUTH_GITHUB_ID` | OAuth app client ID |
   | `AUTH_GITHUB_SECRET` | OAuth app client secret |
   | `ALLOWED_GITHUB_USERS` | your GitHub username(s), comma separated. **Set this** (or `ALLOWED_EMAILS`), otherwise anyone with a GitHub account can sign up. |

5. **Deploy** (or *Redeploy*). The build runs `scripts/migrate.mjs` first, which applies any new SQL files in `migrations/` once, then builds the app.
6. Open the site, sign in with GitHub, and add your first account.

Preview deployments work the same way; with the Neon integration each preview gets its own database branch. OAuth only works on the domain in the callback URL, so add a second OAuth app if you want to sign in on previews.

## Local development

```bash
cp .env.example .env.local   # fill in DATABASE_URL (a Neon branch works) and AUTH_*
npm install
npm run db:migrate
npm run dev
```

For local sign-in, create a separate GitHub OAuth app with callback `http://localhost:3000/api/auth/callback/github`.

```bash
npm test          # domain unit tests (Vitest)
npm run typecheck
```

CI (`.github/workflows/ci.yml`) runs both on every push. The Vercel build skips type checking so a deploy is never blocked silently; CI is where type errors show up.

## Features

**Phase 1: finance foundation**
- GitHub sign-in, database sessions in HTTP-only cookies, optional email allow-list
- Accounts: current, savings, cash, credit, investment; opening balances; archive
- Expenses, income, refunds (linked to the original), adjustments, and transfers stored as two linked legs
- Transaction list with search, filters (account, category, type, status, dates) and pagination
- Categories with subcategories, notes, merchant and tags
- Dashboard: total balance, pending, income, spending, net, accounts, recent activity
- CSV import (Revolut and Wise formats detected) and CSV/JSON export

**Phase 2: spending intelligence**
- Categorisation rules (contains / starts with / equals / regex, priority, enable/disable), with an explanation on each transaction they touch
- Merchant normalisation: noise stripping plus your own aliases; the original bank description is always kept
- Suggestions for uncategorised transactions based on your history, marked "Suggested" until you confirm
- Recurring detection (weekly / monthly / yearly) as suggestions you confirm or dismiss; upcoming payments on the dashboard
- Monthly budgets with subcategory roll-up and a configurable alert threshold
- Savings goals with a contribution ledger and "save X per month" guidance
- Reports: 6-month income vs spending, by category, top merchants, savings rate
- Quick entry: `Dinner, €28.50, yesterday`, `Uber 12,40`, `+1500 salary`, `Salário 1200 ontem`

**Reconciliation**
- Re-importing the same CSV never creates duplicates (deterministic row hash + unique index)
- Imported rows that match a manual entry (same account and amount, within 3 days) are merged into it
- "Possible duplicates" and "Is this a transfer?" helpers on each transaction

## Financial rules

These live in `src/domain/ledger.ts` and are covered by unit tests.

1. **Expenses** are booked outflows to external parties. **Income** is booked inflows from external parties.
2. **Transfers** between your own accounts are excluded from income and spending.
3. **Credit cards:** the purchase is the expense; paying off the card is a transfer.
4. **Refunds** reduce spending in their category.
5. **Pending** transactions are shown separately and never mixed into booked totals. **Cancelled** ones are ignored.
6. **Opening balances** and **adjustments** change balances but never count as income or spending.
7. **Currencies** are never mixed. Totals are in EUR; accounts in other currencies are shown in their own currency.

Money is stored as integer cents (`BIGINT`). Transaction dates are calendar dates; "today" uses your timezone (default Europe/Lisbon).

## Project layout

```
migrations/          SQL migrations (source of truth for constraints and indexes)
scripts/migrate.mjs  applies migrations at build time, with an advisory lock
src/domain/          pure, tested business logic (money, ledger rules, rules engine, CSV, recurring, quick entry)
src/server/          database schema, queries, server actions; every query is scoped to the signed-in user
src/app/             pages (App Router)
src/components/      UI
```

Adding a schema change: add `migrations/0002_something.sql` and mirror the columns in `src/server/db/schema.ts`.

## Security notes

- Every read and write filters by the session's user id on the server; ids from the browser are never trusted on their own.
- Server Actions get Next.js's built-in origin check (CSRF protection). Security headers are set in `next.config.ts`.
- CSV export neutralises spreadsheet formula injection. Regex rules are length-limited.
- No bank credentials are ever stored. When bank sync arrives it will go through an Open Banking provider behind an adapter interface.
- Delete everything you own from *Settings → Delete all my data*.

This isn't a legal or regulatory assessment; check GDPR obligations before letting other people use it.

## Next up (Phase 3)

Open Banking provider evaluation (Enable Banking, GoCardless Bank Account Data, Tink) for Revolut and Wise in Portugal, consent lifecycle, background sync. The schema already has `provider_transaction_id` with a per-account unique index ready for it.
