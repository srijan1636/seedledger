# SeedLedger

A revenue-share funding platform where backers fund early-stage creators in milestones and receive a share of the creator's future earnings, built on a double-entry ledger. **All money is simulated. This is a portfolio project, not a financial product.**

**Live demo:** https://seedledger.vercel.app

## How it works

1. A **creator** starts a campaign with a goal, a deadline, a share of earnings (for example 10%), a return cap (for example 1.5x) and up to five milestones.
2. **Backers** put money in. It is held in **escrow**, not paid to the creator.
3. If the goal is reached, the campaign is **funded**. The creator submits proof for each milestone, and an **admin** approves it, which releases that slice of escrow to the creator.
4. If the deadline passes without reaching the goal, every backer is **refunded** from escrow.
5. When the campaign is **live**, the creator reports earnings. The agreed share is split among backers in proportion to what each put in, until each backer has received their cap.
6. Every movement of money is written to a **ledger** that any user can read.

   
<img width="6465" height="762" alt="Campaign Escrow Wallet Flow-2026-12-07-115624" src="https://github.com/user-attachments/assets/3129644b-e019-45e3-943b-a97d5dbd6ff3" />



## What is built

- **Accounts and roles:** backer, creator and admin, with email and password login (NextAuth) and Zod validation on every input.
- **Wallets:** simulated top-up and withdrawal, protected against double clicks and retries.
- **Campaigns:** goal, deadline, share, cap, milestones, escrow, automatic status changes, refunds.
- **Earnings and payouts:** a proportional split with return caps and a fixed rule for leftover paise.
- **Ledger view:** every user can see where each rupee went.
- **Reconciliation:** compares reported earnings with a payment statement, and routes differences to an admin exception queue.
- **Ledger health check:** verifies the books add up.
- **Risk rules:** earnings drops, backer concentration, and repeated signs of under-reporting.
- **YouTube channel link:** creators can link a channel by link or @handle (YouTube Data API).

## Design decisions

| Decision | Why |
|---|---|
| **Double-entry ledger** | Every movement is a debit and a credit that must match, so money never appears or disappears and any balance can be audited. |
| **Integer paise** | Money is stored as whole numbers. There are no rounding errors. |
| **Row-level locking** | Account rows are locked in a fixed order inside a database transaction, so two requests cannot spend the same balance and cannot deadlock each other. |
| **Idempotency keys** | Each money request carries a unique key. A retry or double click returns the first result instead of moving money twice. The key is checked before the transaction, again after the locks are taken, and enforced by a unique database constraint. |
| **Pledge, milestone and refund updates share the money's transaction** | Either everything happens or nothing does. |
| **Pure `engine` folder** | The money rules (journal validator, payout splitter, reconciliation matcher, risk rules) have no database and no framework imports. They are fast to test and easy to reason about. |
| **Layered reconciliation** | Matching runs from strict to loose (exact, within 2% for fees, grouped payments, nearest-in-time mismatch), so a strong match is never stolen by a weaker one. |

### Payout split rule

The backers' share is divided in proportion to each pledge. No backer receives more than their cap, and what a capped backer cannot take goes to the others. Leftover paise go to the largest fractions, with ties going to the lowest id, so the total always matches exactly.

### Reconciliation layers

1. Duplicate payment lines are set aside and flagged.
2. Exact amount within 3 days.
3. Within 2% (platform fees) and within 10 days.
4. Two or three payments that add up to one report.
5. Nearest payment in time but a different amount: flagged as a mismatch.
6. Anything left over is flagged as an unreported payment or an unsupported report.

## Tests

119 tests in 16 files, run against a separate test database.

| Guarantee | How it is tested |
|---|---|
| The same top-up sent 30 times is charged once | Concurrent retry test |
| 200 simultaneous spends from one wallet never overspend | Concurrency test: exactly 50 succeed, 150 are rejected, total balance stays zero |
| 20 backers racing for the last part of a goal never overfund it | Concurrency test: exactly 5 fit |
| Approving one milestone 10 times releases money once | Concurrency test |
| Three refund jobs at the same moment refund each backer once | Concurrency test |
| 20 racing withdrawals never overdraw a wallet | Concurrency test |
| Payout splits always add up exactly and never pass a cap | 300 random cases |
| Reconciliation finds every injected fault | Simulation on 1,000 generated reports: 100% of injected faults flagged  |
| The ledger itself is consistent | A health check detects drifted balances and unbalanced transactions |

## Tech stack

Next.js (App Router), TypeScript, Tailwind CSS, PostgreSQL, Prisma, NextAuth, Zod, Vitest. Deployed on Vercel with a Neon database.

## Run it locally

You need Node.js 20 or newer and a running PostgreSQL.

```bash
git clone https://github.com/srijan1636/seedledger.git
cd seedledger
npm install
```

Create a `.env` file:

```
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/seedledger"
NEXTAUTH_SECRET="a long random string"
NEXTAUTH_URL="http://localhost:3000"
YOUTUBE_API_KEY="optional, only for linking YouTube channels"
```

Then create the tables and start the app:

```bash
npx prisma migrate deploy
npm run dev
```

To make an admin, sign up an account, then change its `role` to `ADMIN` in `npx prisma studio`.

### Run the tests

The tests use their own database and refuse to run against any other. Create it, then run them:

```bash
# PowerShell
$env:DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/seedledger_test"; npx prisma db push --skip-generate; Remove-Item Env:DATABASE_URL

npx vitest run
```

If your local database password differs, update the test database URL in `vitest.config.ts`.

## Project structure

```
src/
  app/          pages and API routes
  components/   UI pieces
  lib/
    engine/     pure money rules: no database, no framework
    services/   database logic that calls the engine
prisma/         schema and migrations
```

## Limitations and next steps

I would rather name these than hide them.

- **Money is simulated.** A real product would need payment partners and financial licensing.
- **Channel ownership is not verified.** A linked YouTube channel is checked for existence only. A real version would use Sign in with Google to prove ownership.
- **Refunds run when an admin clicks a button.** A real version would use a scheduled job.
- **The payment statement is generated.** Reconciliation runs against simulated statement lines, not a live payment feed.
- **Balances are 32-bit paise.** The largest balance is about 2.1 crore rupees. A production version would use 64-bit integers.
- **No rate limiting** on signups or top-ups.
- **The reconciliation matcher handles one report to many payments,** not many reports to one payment.
## Licence

MIT
