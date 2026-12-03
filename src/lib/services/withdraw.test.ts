import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "../prisma";
import {
  LedgerError,
  getOrCreateWallet,
  topUp,
  withdrawWithClientKey,
} from "./ledger";

// Safety: never run these tests against the real database
if (!process.env.DATABASE_URL?.includes("seedledger_test")) {
  throw new Error("Refusing to run: DATABASE_URL is not the test database");
}

async function resetDb() {
  await prisma.ledgerEntry.deleteMany();
  await prisma.ledgerTransaction.deleteMany();
  await prisma.payout.deleteMany();
  await prisma.earning.deleteMany();
  await prisma.pledge.deleteMany();
  await prisma.milestone.deleteMany();
  await prisma.campaign.deleteMany();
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

async function walletBalance(userId: string) {
  return (await getOrCreateWallet(userId)).balance;
}

async function totalBalance() {
  const sum = await prisma.account.aggregate({ _sum: { balance: true } });
  return sum._sum.balance ?? 0;
}

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

describe("withdrawals", () => {
  it("moves money from the wallet back to the bank", async () => {
    const user = await makeUser("w1");
    await topUp(user.id, 50_000, "seed-w1");

    await withdrawWithClientKey(user.id, 20_000, "withdraw-key-01");

    expect(await walletBalance(user.id)).toBe(30_000);
    expect(
      await prisma.ledgerTransaction.count({ where: { type: "WITHDRAWAL" } }),
    ).toBe(1);
    expect(await totalBalance()).toBe(0);
  });

  it("rejects a withdrawal bigger than the balance and changes nothing", async () => {
    const user = await makeUser("w2");
    await topUp(user.id, 50_000, "seed-w2");

    await expect(
      withdrawWithClientKey(user.id, 60_000, "withdraw-key-02"),
    ).rejects.toBeInstanceOf(LedgerError);

    expect(await walletBalance(user.id)).toBe(50_000);
    expect(
      await prisma.ledgerTransaction.count({ where: { type: "WITHDRAWAL" } }),
    ).toBe(0);
    expect(await totalBalance()).toBe(0);
  });

  it("retry test: the same withdrawal sent 10 times takes money out once", async () => {
    const user = await makeUser("w3");
    await topUp(user.id, 50_000, "seed-w3");

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        withdrawWithClientKey(user.id, 20_000, "same-withdraw-key"),
      ),
    );

    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await walletBalance(user.id)).toBe(30_000);
    expect(await totalBalance()).toBe(0);
  });

  it("concurrency test: 20 racing withdrawals never overdraw the wallet", async () => {
    const user = await makeUser("w4");
    await topUp(user.id, 30_000, "seed-w4");

    // 30,000 in the wallet and 20 requests of 2,000 each: exactly 15 fit
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        withdrawWithClientKey(user.id, 2_000, `race-withdraw-${i}-key`),
      ),
    );

    const failed = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(15);
    expect(failed).toHaveLength(5);
    expect(failed.every((r) => r.reason instanceof LedgerError)).toBe(true);
    expect(await walletBalance(user.id)).toBe(0);
    expect(await totalBalance()).toBe(0);
  });
});
