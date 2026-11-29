import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "../prisma";
import {
  LedgerError,
  getOrCreateWallet,
  postTransaction,
  topUp,
  transfer,
} from "./ledger";

// Safety: never run these tests against the real database
if (!process.env.DATABASE_URL?.includes("seedledger_test")) {
  throw new Error("Refusing to run: DATABASE_URL is not the test database");
}

async function resetDb() {
  await prisma.ledgerEntry.deleteMany();
  await prisma.ledgerTransaction.deleteMany();
  await prisma.account.deleteMany();
  await prisma.user.deleteMany();
}

async function makeUser(label: string) {
  return prisma.user.create({
    data: {
      email: `${label}-${Math.random().toString(36).slice(2)}@test.dev`,
      name: label,
      passwordHash: "not-a-real-hash",
    },
  });
}

async function totalBalance() {
  const sum = await prisma.account.aggregate({ _sum: { balance: true } });
  return sum._sum.balance ?? 0;
}

async function balanceOf(accountId: string) {
  const account = await prisma.account.findUniqueOrThrow({
    where: { id: accountId },
  });
  return account.balance;
}

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

describe("ledger", () => {
  it("retry test: the same request sent 30 times charges only once", async () => {
    const user = await makeUser("retry");

    const results = await Promise.all(
      Array.from({ length: 30 }, () => topUp(user.id, 50_000, "topup-once")),
    );

    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(results.filter((r) => r.replayed)).toHaveLength(29);

    const wallet = await getOrCreateWallet(user.id);
    expect(wallet.balance).toBe(50_000);
    expect(await prisma.ledgerTransaction.count()).toBe(1);
    expect(await totalBalance()).toBe(0);
  });

  it("concurrency test: 200 simultaneous spends never overspend", async () => {
    const alice = await makeUser("alice");
    const bob = await makeUser("bob");
    await topUp(alice.id, 100_000, "seed-alice");

    const aliceWallet = await getOrCreateWallet(alice.id);
    const bobWallet = await getOrCreateWallet(bob.id);

    // Alice has 100,000 paise. 200 requests try to spend 2,000 each.
    // Exactly 50 can succeed.
    const results = await Promise.allSettled(
      Array.from({ length: 200 }, (_, i) =>
        transfer({
          from: aliceWallet.id,
          to: bobWallet.id,
          amount: 2_000,
          type: "TEST_SPEND",
          description: `spend ${i}`,
        }),
      ),
    );

    const succeeded = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );

    expect(succeeded).toHaveLength(50);
    expect(failed).toHaveLength(150);
    expect(failed.every((r) => r.reason instanceof LedgerError)).toBe(true);

    expect(await balanceOf(aliceWallet.id)).toBe(0);
    expect(await balanceOf(bobWallet.id)).toBe(100_000);
    expect(await totalBalance()).toBe(0); // zero drift
  });

  it("every transaction has debits equal to credits", async () => {
    const a = await makeUser("a");
    const b = await makeUser("b");
    await topUp(a.id, 80_000, "seed-a");
    const wa = await getOrCreateWallet(a.id);
    const wb = await getOrCreateWallet(b.id);
    await transfer({
      from: wa.id,
      to: wb.id,
      amount: 12_345,
      type: "TEST",
      description: "odd amount",
    });

    const entries = await prisma.ledgerEntry.findMany();
    const perTransaction = new Map<string, number>();
    for (const e of entries) {
      const signed = e.direction === "DEBIT" ? e.amount : -e.amount;
      perTransaction.set(
        e.transactionId,
        (perTransaction.get(e.transactionId) ?? 0) + signed,
      );
    }
    expect(perTransaction.size).toBe(2);
    for (const total of perTransaction.values()) {
      expect(total).toBe(0);
    }
  });

  it("rejects an unbalanced journal and changes nothing", async () => {
    const user = await makeUser("bad");
    const wallet = await getOrCreateWallet(user.id);

    await expect(
      postTransaction({
        type: "TEST",
        description: "unbalanced",
        lines: [
          { accountId: wallet.id, direction: "CREDIT", amount: 1000 },
          { accountId: wallet.id, direction: "DEBIT", amount: 900 },
        ],
      }),
    ).rejects.toBeInstanceOf(LedgerError);

    expect(await prisma.ledgerTransaction.count()).toBe(0);
    expect(await balanceOf(wallet.id)).toBe(0);
  });
});
