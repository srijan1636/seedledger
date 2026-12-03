import { Prisma, type AccountType } from "@prisma/client";
import { prisma } from "../prisma";
import {
  balanceChanges,
  validateJournal,
  type JournalLine,
} from "../engine/journal";

export class LedgerError extends Error {}

export type PostInput = {
  type: string;
  description: string;
  lines: JournalLine[];
  idempotencyKey?: string;
  /** Extra database work that succeeds or fails together with the money movement. */
  inside?: (tx: Prisma.TransactionClient) => Promise<void>;
};

export type PostResult = { transactionId: string; replayed: boolean };

// Wallets and escrow can never go below zero.
// The external bank and the platform account may.
const MUST_STAY_POSITIVE: AccountType[] = ["WALLET", "ESCROW"];

async function findByKey(key: string) {
  return prisma.ledgerTransaction.findUnique({
    where: { idempotencyKey: key },
    select: { id: true },
  });
}

export async function postTransaction(input: PostInput): Promise<PostResult> {
  const check = validateJournal(input.lines);
  if (!check.ok) throw new LedgerError(check.error);

  const key = input.idempotencyKey;

  // Fast path: this request was already processed
  if (key) {
    const existing = await findByKey(key);
    if (existing) return { transactionId: existing.id, replayed: true };
  }

  try {
    return await prisma.$transaction(
      async (tx): Promise<PostResult> => {
        const changes = balanceChanges(input.lines);
        const ids = Object.keys(changes).sort(); // same order every time avoids deadlocks

        // Lock these account rows so two requests cannot spend the same balance
        const locked = await tx.$queryRaw<
          { id: string; type: AccountType; balance: number }[]
        >(
          Prisma.sql`SELECT "id", "type", "balance" FROM "Account" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`,
        );
        if (locked.length !== ids.length) {
          throw new LedgerError("Unknown account in journal");
        }

        // Re-check the key now that we hold the locks (covers simultaneous retries)
        if (key) {
          const existing = await tx.ledgerTransaction.findUnique({
            where: { idempotencyKey: key },
            select: { id: true },
          });
          if (existing) return { transactionId: existing.id, replayed: true };
        }

        for (const account of locked) {
          const next = account.balance + changes[account.id];
          if (next < 0 && MUST_STAY_POSITIVE.includes(account.type)) {
            throw new LedgerError("Insufficient balance");
          }
        }

        const created = await tx.ledgerTransaction.create({
          data: {
            type: input.type,
            description: input.description,
            idempotencyKey: key ?? null,
            entries: {
              create: input.lines.map((line) => ({
                accountId: line.accountId,
                direction: line.direction,
                amount: line.amount,
              })),
            },
          },
          select: { id: true },
        });

        for (const id of ids) {
          await tx.account.update({
            where: { id },
            data: { balance: { increment: changes[id] } },
          });
        }

        // Extra work (pledge, milestone, refund mark). If it throws, everything rolls back.
        if (input.inside) await input.inside(tx);

        return { transactionId: created.id, replayed: false };
      },
      { maxWait: 30000, timeout: 30000 },
    );
  } catch (err) {
    // Two identical requests raced to insert: the loser becomes a replay
    if (
      key &&
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const existing = await findByKey(key);
      if (existing) return { transactionId: existing.id, replayed: true };
    }
    throw err;
  }
}

export async function getOrCreateWallet(userId: string) {
  return prisma.account.upsert({
    where: { code: `WALLET:${userId}` },
    update: {},
    create: {
      code: `WALLET:${userId}`,
      type: "WALLET",
      name: "Wallet",
      userId,
    },
  });
}

export async function getSystemAccount(code: "EXTERNAL_BANK" | "PLATFORM") {
  return prisma.account.upsert({
    where: { code },
    update: {},
    create: {
      code,
      type: code === "EXTERNAL_BANK" ? "EXTERNAL" : "PLATFORM",
      name: code === "EXTERNAL_BANK" ? "Simulated bank" : "Platform",
    },
  });
}

/** Move money from one account to another. */
export async function transfer(args: {
  from: string;
  to: string;
  amount: number;
  type: string;
  description: string;
  idempotencyKey?: string;
  inside?: (tx: Prisma.TransactionClient) => Promise<void>;
}) {
  return postTransaction({
    type: args.type,
    description: args.description,
    idempotencyKey: args.idempotencyKey,
    inside: args.inside,
    lines: [
      { accountId: args.from, direction: "DEBIT", amount: args.amount },
      { accountId: args.to, direction: "CREDIT", amount: args.amount },
    ],
  });
}

/** Fake top-up: simulated bank to the user's wallet. */
export async function topUp(
  userId: string,
  amount: number,
  idempotencyKey?: string,
) {
  const [wallet, bank] = await Promise.all([
    getOrCreateWallet(userId),
    getSystemAccount("EXTERNAL_BANK"),
  ]);
  return transfer({
    from: bank.id,
    to: wallet.id,
    amount,
    type: "TOPUP",
    description: "Simulated wallet top-up",
    idempotencyKey,
  });
}

/** Top-up for a signed-in user. The key is scoped to the user, so two users can never clash. */
export async function topUpWithClientKey(
  userId: string,
  amount: number,
  clientKey: string,
) {
  return topUp(userId, amount, `topup:${userId}:${clientKey}`);
}

/** Simulated withdrawal: the user's wallet back to the simulated bank. */
export async function withdrawWithClientKey(
  userId: string,
  amount: number,
  clientKey: string,
) {
  const [wallet, bank] = await Promise.all([
    getOrCreateWallet(userId),
    getSystemAccount("EXTERNAL_BANK"),
  ]);
  return transfer({
    from: wallet.id,
    to: bank.id,
    amount,
    type: "WITHDRAWAL",
    description: "Simulated withdrawal to bank",
    idempotencyKey: `withdraw:${userId}:${clientKey}`,
  });
}
