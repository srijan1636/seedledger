import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "../prisma";
import { LedgerError, getOrCreateWallet, topUp } from "./ledger";
import {
  approveMilestone,
  backCampaign,
  closeExpiredCampaigns,
  createCampaign,
  submitMilestone,
} from "./campaigns";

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

async function makeUser(label: string, role: "BACKER" | "CREATOR" = "BACKER") {
  return prisma.user.create({
    data: {
      email: `${label}-${Math.random().toString(36).slice(2)}@test.dev`,
      name: label,
      passwordHash: "not-a-real-hash",
      role,
    },
  });
}

async function fundedBacker(label: string, amount: number) {
  const user = await makeUser(label);
  await topUp(user.id, amount, `seed-${user.id}`);
  return user;
}

async function makeCampaign(creatorId: string) {
  return createCampaign({
    creatorId,
    title: "Test mic",
    description: "Money for a good microphone",
    deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    goal: 100_000,
    sharePercent: 10,
    capPercent: 150,
    shareMonths: 24,
    milestones: [
      { title: "Buy the mic", amount: 40_000 },
      { title: "First 5 videos", amount: 60_000 },
    ],
  });
}

async function walletBalance(userId: string) {
  return (await getOrCreateWallet(userId)).balance;
}

async function escrowBalance(campaignId: string) {
  const account = await prisma.account.findUniqueOrThrow({
    where: { code: `ESCROW:${campaignId}` },
  });
  return account.balance;
}

async function totalBalance() {
  const sum = await prisma.account.aggregate({ _sum: { balance: true } });
  return sum._sum.balance ?? 0;
}

async function milestonesOf(campaignId: string) {
  return prisma.milestone.findMany({
    where: { campaignId },
    orderBy: { position: "asc" },
  });
}

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

describe("backing", () => {
  it("moves money from wallet to escrow and records a pledge", async () => {
    const creator = await makeUser("creator", "CREATOR");
    const backer = await fundedBacker("backer", 50_000);
    const campaign = await makeCampaign(creator.id);

    await backCampaign({
      campaignId: campaign.id,
      backerId: backer.id,
      amount: 30_000,
      clientKey: "back-key-0001",
    });

    expect(await walletBalance(backer.id)).toBe(20_000);
    expect(await escrowBalance(campaign.id)).toBe(30_000);

    const updated = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.id },
    });
    expect(updated.raisedPaise).toBe(30_000);
    expect(updated.status).toBe("FUNDING");
    expect(await prisma.pledge.count()).toBe(1);
    expect(await totalBalance()).toBe(0);
  });

  it("retry test: the same backing sent 20 times is charged once", async () => {
    const creator = await makeUser("creator", "CREATOR");
    const backer = await fundedBacker("backer", 50_000);
    const campaign = await makeCampaign(creator.id);

    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        backCampaign({
          campaignId: campaign.id,
          backerId: backer.id,
          amount: 30_000,
          clientKey: "same-key-0001",
        }),
      ),
    );

    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await walletBalance(backer.id)).toBe(20_000);
    expect(await escrowBalance(campaign.id)).toBe(30_000);
    expect(await prisma.pledge.count()).toBe(1);
    expect(await totalBalance()).toBe(0);
  });

  it("concurrency test: 20 backers racing never overfund the campaign", async () => {
    const creator = await makeUser("creator", "CREATOR");
    const campaign = await makeCampaign(creator.id);

    const backers = [];
    for (let i = 0; i < 20; i++) {
      backers.push(await fundedBacker(`b${i}`, 50_000));
    }

    // Goal is 100,000. Each backer tries 20,000. Exactly 5 can fit.
    const results = await Promise.allSettled(
      backers.map((b, i) =>
        backCampaign({
          campaignId: campaign.id,
          backerId: b.id,
          amount: 20_000,
          clientKey: `race-key-${i}-0001`,
        }),
      ),
    );

    const succeeded = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );
    expect(succeeded).toHaveLength(5);
    expect(failed).toHaveLength(15);
    expect(failed.every((r) => r.reason instanceof LedgerError)).toBe(true);

    const updated = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.id },
    });
    expect(updated.raisedPaise).toBe(100_000);
    expect(updated.status).toBe("FUNDED");
    expect(await escrowBalance(campaign.id)).toBe(100_000);
    expect(await prisma.pledge.count()).toBe(5);
    expect(await totalBalance()).toBe(0);
  });

  it("rejects a creator backing their own campaign", async () => {
    const creator = await makeUser("creator", "CREATOR");
    await topUp(creator.id, 50_000, "creator-seed-1");
    const campaign = await makeCampaign(creator.id);

    await expect(
      backCampaign({
        campaignId: campaign.id,
        backerId: creator.id,
        amount: 20_000,
        clientKey: "own-key-0001",
      }),
    ).rejects.toBeInstanceOf(LedgerError);

    expect(await prisma.pledge.count()).toBe(0);
    expect(await escrowBalance(campaign.id)).toBe(0);
  });

  it("rejects backing without enough balance and changes nothing", async () => {
    const creator = await makeUser("creator", "CREATOR");
    const backer = await fundedBacker("poor", 5_000);
    const campaign = await makeCampaign(creator.id);

    await expect(
      backCampaign({
        campaignId: campaign.id,
        backerId: backer.id,
        amount: 20_000,
        clientKey: "poor-key-0001",
      }),
    ).rejects.toBeInstanceOf(LedgerError);

    expect(await walletBalance(backer.id)).toBe(5_000);
    expect(await escrowBalance(campaign.id)).toBe(0);
    expect(await prisma.pledge.count()).toBe(0);
  });
});

describe("milestones", () => {
  it("releases escrow to the creator in order and ends LIVE", async () => {
    const creator = await makeUser("creator", "CREATOR");
    const backer = await fundedBacker("backer", 100_000);
    const campaign = await makeCampaign(creator.id);

    await backCampaign({
      campaignId: campaign.id,
      backerId: backer.id,
      amount: 100_000,
      clientKey: "full-key-0001",
    });
    const [m1, m2] = await milestonesOf(campaign.id);

    // The second milestone cannot go first
    await expect(
      submitMilestone({
        milestoneId: m2.id,
        creatorId: creator.id,
        proofNote: "Trying to skip ahead",
      }),
    ).rejects.toBeInstanceOf(LedgerError);

    await submitMilestone({
      milestoneId: m1.id,
      creatorId: creator.id,
      proofNote: "Mic receipt attached",
    });
    await approveMilestone(m1.id);

    expect(await walletBalance(creator.id)).toBe(40_000);
    expect(await escrowBalance(campaign.id)).toBe(60_000);
    expect(
      (await prisma.campaign.findUniqueOrThrow({ where: { id: campaign.id } }))
        .status,
    ).toBe("FUNDED");

    await submitMilestone({
      milestoneId: m2.id,
      creatorId: creator.id,
      proofNote: "First 5 videos are published",
    });
    await approveMilestone(m2.id);

    expect(await walletBalance(creator.id)).toBe(100_000);
    expect(await escrowBalance(campaign.id)).toBe(0);
    expect(
      (await prisma.campaign.findUniqueOrThrow({ where: { id: campaign.id } }))
        .status,
    ).toBe("LIVE");
    expect(await totalBalance()).toBe(0);
  });

  it("approving the same milestone 10 times releases money only once", async () => {
    const creator = await makeUser("creator", "CREATOR");
    const backer = await fundedBacker("backer", 100_000);
    const campaign = await makeCampaign(creator.id);

    await backCampaign({
      campaignId: campaign.id,
      backerId: backer.id,
      amount: 100_000,
      clientKey: "full-key-0002",
    });
    const [m1] = await milestonesOf(campaign.id);
    await submitMilestone({
      milestoneId: m1.id,
      creatorId: creator.id,
      proofNote: "Mic receipt attached",
    });

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => approveMilestone(m1.id)),
    );

    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    expect(await walletBalance(creator.id)).toBe(40_000);
    expect(await escrowBalance(campaign.id)).toBe(60_000);
    expect(await totalBalance()).toBe(0);
  });
});

describe("refunds", () => {
  async function setupFailedCampaign() {
    const creator = await makeUser("creator", "CREATOR");
    const campaign = await makeCampaign(creator.id);
    const backers = [
      await fundedBacker("r1", 50_000),
      await fundedBacker("r2", 50_000),
      await fundedBacker("r3", 50_000),
    ];
    const amounts = [20_000, 30_000, 10_000];

    for (let i = 0; i < backers.length; i++) {
      await backCampaign({
        campaignId: campaign.id,
        backerId: backers[i].id,
        amount: amounts[i],
        clientKey: `refund-key-${i}-0001`,
      });
    }

    // Pretend the deadline already passed
    await prisma.campaign.update({
      where: { id: campaign.id },
      data: { deadline: new Date(Date.now() - 1000) },
    });
    return { campaign, backers };
  }

  it("refunds every backer when the goal is missed, and only once", async () => {
    const { campaign, backers } = await setupFailedCampaign();

    const first = await closeExpiredCampaigns();
    expect(first).toEqual({ campaigns: 1, refunded: 3 });

    for (const b of backers) {
      expect(await walletBalance(b.id)).toBe(50_000);
    }
    expect(await escrowBalance(campaign.id)).toBe(0);
    expect(
      (await prisma.campaign.findUniqueOrThrow({ where: { id: campaign.id } }))
        .status,
    ).toBe("FAILED");
    expect(await prisma.pledge.count({ where: { status: "REFUNDED" } })).toBe(
      3,
    );
    expect(await totalBalance()).toBe(0);

    // Running it again changes nothing
    const second = await closeExpiredCampaigns();
    expect(second).toEqual({ campaigns: 0, refunded: 0 });
    for (const b of backers) {
      expect(await walletBalance(b.id)).toBe(50_000);
    }
  });

  it("three refund jobs running at the same moment still refund once", async () => {
    const { campaign, backers } = await setupFailedCampaign();

    const results = await Promise.all([
      closeExpiredCampaigns(),
      closeExpiredCampaigns(),
      closeExpiredCampaigns(),
    ]);

    const totalRefunded = results.reduce((sum, r) => sum + r.refunded, 0);
    expect(totalRefunded).toBe(3);
    for (const b of backers) {
      expect(await walletBalance(b.id)).toBe(50_000);
    }
    expect(await escrowBalance(campaign.id)).toBe(0);
    expect(await totalBalance()).toBe(0);
  });
});
