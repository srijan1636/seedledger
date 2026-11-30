import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "../prisma";
import { getOrCreateWallet, topUpWithClientKey } from "./ledger";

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

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

describe("topUpWithClientKey", () => {
  it("same user and same key twice credits only once", async () => {
    const user = await makeUser("once");
    const first = await topUpWithClientKey(user.id, 50_000, "key-12345678");
    const second = await topUpWithClientKey(user.id, 50_000, "key-12345678");

    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect((await getOrCreateWallet(user.id)).balance).toBe(50_000);
  });

  it("two users using the same key are both credited", async () => {
    const a = await makeUser("a");
    const b = await makeUser("b");
    await topUpWithClientKey(a.id, 10_000, "shared-key-1234");
    await topUpWithClientKey(b.id, 20_000, "shared-key-1234");

    expect((await getOrCreateWallet(a.id)).balance).toBe(10_000);
    expect((await getOrCreateWallet(b.id)).balance).toBe(20_000);
  });

  it("different keys credit twice", async () => {
    const user = await makeUser("twice");
    await topUpWithClientKey(user.id, 30_000, "key-aaaaaaaa");
    await topUpWithClientKey(user.id, 30_000, "key-bbbbbbbb");

    expect((await getOrCreateWallet(user.id)).balance).toBe(60_000);
  });
});
