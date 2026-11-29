# Engine rules

Everything in this folder must stay pure:

- No imports from outside this folder (no Prisma, Next.js, Zod, or app code)
- Plain data in, plain data out
- Money is integer paise only
- Tests are plain Vitest tests next to each file, no database

Contents (added as we build): splitter, journal validator, reconciliation diff.
