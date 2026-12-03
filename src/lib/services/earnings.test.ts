import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "../prisma";
import { LedgerError, getOrCreateWallet, topUp } from "./ledger";
import {
  approveMilestone,
  backCampaign,
  createCampaign,
  submitMilestone,
} from "./campaigns";
import { reportEarnings } from "./earnings";

// Safety: never run these tests against the real database
if (!process.env.DATABASE_URL?.includes("seedledger_test")) {
  throw new Error("Refusing to run: DATABASE_URL is not the test database");
}

async function resetDb() {
  await prisma.payout.deleteMany();
  await prisma.earning.deleteMany();
  await prisma.ledgerEntry.deleteMany();
  await prisma.ledgerTransaction.deleteMany();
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

async function newCampaign(creatorId: string) {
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

// A campaign that is fully funded and fully released (LIVE).
// Backers a, b, c put in 50,000 / 30,000 / 20,000, so their caps are 75,000 / 45,000 / 30,000.
async function liveCampaign() {
  const creator = await makeUser("creator", "CREATOR");
  const campaign = await newCampaign(creator.id);

  const pledges: [string, number][] = [
    ["a", 50_000],
    ["b", 30_000],
    ["c", 20_000],
  ];
  const backers = [];
  for (const [label, amount] of pledges) {
    const user = await makeUser(label);
    await topUp(user.id, amount, `seed-${user.id}`);
    await backCampaign({
      campaignId: campaign.id,
      backerId: user.id,
      amount,
      clientKey: `back-${label}-0001`,
    });
    backers.push(user);
  }

  const milestones = await prisma.milestone.findMany({
    where: { campaignId: campaign.id },
    orderBy: { position: "asc" },
  });
  for (const m of milestones) {
    await submitMilestone({
      milestoneId: m.id,
      creatorId: creator.id,
      proofNote: "Proof attached",
    });
    await approveMilestone(m.id);
  }

  return { creator, campaign, backers };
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

describe("earnings and payouts", () => {
  it("pays backers in proportion to what they put in", async () => {
    const { creator, campaign, backers } = await liveCampaign();
    const [a, b, c] = backers;

    // 10% of 200,000 is 20,000: split 50% / 30% / 20%
    const result = await reportEarnings({
      campaignId: campaign.id,
      creatorId: creator.id,
      earned: 200_000,
      clientKey: "report-0001",
    });

    expect(result.sharePaise).toBe(20_000);
    expect(result.paidPaise).toBe(20_000);
    expect(await walletBalance(a.id)).toBe(10_000);
    expect(await walletBalance(b.id)).toBe(6_000);
    expect(await walletBalance(c.id)).toBe(4_000);
    expect(await walletBalance(creator.id)).toBe(80_000);
    expect(await prisma.earning.count()).toBe(1);
    expect(await prisma.payout.count()).toBe(3);
    expect(await totalBalance()).toBe(0);
  });

  it("retry test: the same report sent 10 times pays only once", async () => {
    const { creator, campaign, backers } = await liveCampaign();

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        reportEarnings({
          campaignId: campaign.id,
          creatorId: creator.id,
          earned: 200_000,
          clientKey: "same-report-0001",
        }),
      ),
    );

    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await walletBalance(backers[0].id)).toBe(10_000);
    expect(await walletBalance(creator.id)).toBe(80_000);
    expect(await prisma.earning.count()).toBe(1);
    expect(await prisma.payout.count()).toBe(3);
    expect(await totalBalance()).toBe(0);
  });

  it("split test: awkward leftovers still add up exactly", async () => {
    const { creator, campaign, backers } = await liveCampaign();
    const [a, b, c] = backers;

    // 10% of 33,333 is 3,333 paise: exact shares are 1666.5 / 999.9 / 666.6
    const result = await reportEarnings({
      campaignId: campaign.id,
      creatorId: creator.id,
      earned: 33_333,
      clientKey: "report-odd-0001",
    });

    const gotA = await walletBalance(a.id);
    const gotB = await walletBalance(b.id);
    const gotC = await walletBalance(c.id);

    expect(result.paidPaise).toBe(3_333);
    expect(gotA + gotB + gotC).toBe(3_333);
    // The 2 leftover paise go to the largest fractions (b, then c)
    expect([gotA, gotB, gotC]).toEqual([1666, 1000, 667]);
    expect(await walletBalance(creator.id)).toBe(100_000 - 3_333);
    expect(await totalBalance()).toBe(0);
  });

  it("payouts stop once every backer reaches the cap", async () => {
    const { creator, campaign, backers } = await liveCampaign();
    const [a, b, c] = backers;
    await topUp(creator.id, 200_000, "creator-topup-0001");

    const share100k = {
      campaignId: campaign.id,
      creatorId: creator.id,
      earned: 1_000_000, // 10% is 100,000
    };

    const first = await reportEarnings({
      ...share100k,
      clientKey: "cap-report-1",
    });
    expect(first.paidPaise).toBe(100_000);

    // Only 50,000 of room is left across all backers
    const second = await reportEarnings({
      ...share100k,
      clientKey: "cap-report-2",
    });
    expect(second.sharePaise).toBe(100_000);
    expect(second.paidPaise).toBe(50_000);

    // Everyone is at the cap: nothing moves
    const third = await reportEarnings({
      ...share100k,
      clientKey: "cap-report-3",
    });
    expect(third.paidPaise).toBe(0);

    expect(await walletBalance(a.id)).toBe(75_000);
    expect(await walletBalance(b.id)).toBe(45_000);
    expect(await walletBalance(c.id)).toBe(30_000);
    expect(await walletBalance(creator.id)).toBe(150_000);
    expect(await prisma.earning.count()).toBe(3);
    expect(
      await prisma.ledgerTransaction.count({
        where: { type: "EARNINGS_SHARE" },
      }),
    ).toBe(2);
    expect(await totalBalance()).toBe(0);
  });

  it("rejects reporting before the campaign is live", async () => {
    const creator = await makeUser("creator", "CREATOR");
    const campaign = await newCampaign(creator.id);

    await expect(
      reportEarnings({
        campaignId: campaign.id,
        creatorId: creator.id,
        earned: 200_000,
        clientKey: "early-report-1",
      }),
    ).rejects.toBeInstanceOf(LedgerError);
    expect(await prisma.earning.count()).toBe(0);
  });

  it("rejects a report from someone who is not the creator", async () => {
    const { campaign } = await liveCampaign();
    const other = await makeUser("other", "CREATOR");

    await expect(
      reportEarnings({
        campaignId: campaign.id,
        creatorId: other.id,
        earned: 200_000,
        clientKey: "other-report-1",
      }),
    ).rejects.toBeInstanceOf(LedgerError);
    expect(await prisma.earning.count()).toBe(0);
  });

  it("rejects when the creator's wallet cannot cover the share, and changes nothing", async () => {
    const { creator, campaign, backers } = await liveCampaign();

    // 10% of 10,000,000 is 1,000,000. Backers can take 150,000, but the creator holds 100,000
    await expect(
      reportEarnings({
        campaignId: campaign.id,
        creatorId: creator.id,
        earned: 10_000_000,
        clientKey: "big-report-1",
      }),
    ).rejects.toBeInstanceOf(LedgerError);

    expect(await prisma.earning.count()).toBe(0);
    expect(await prisma.payout.count()).toBe(0);
    expect(await walletBalance(creator.id)).toBe(100_000);
    expect(await walletBalance(backers[0].id)).toBe(0);
    expect(await totalBalance()).toBe(0);
  });

  it("concurrency test: 10 reports at the same moment never pass the caps", async () => {
    const { creator, campaign, backers } = await liveCampaign();
    const [a, b, c] = backers;
    await topUp(creator.id, 500_000, "creator-topup-0002");

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        reportEarnings({
          campaignId: campaign.id,
          creatorId: creator.id,
          earned: 1_000_000,
          clientKey: `race-report-${i}`,
        }),
      ),
    );

    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    expect(await walletBalance(a.id)).toBe(75_000);
    expect(await walletBalance(b.id)).toBe(45_000);
    expect(await walletBalance(c.id)).toBe(30_000);
    expect(await walletBalance(creator.id)).toBe(450_000);
    expect(await prisma.earning.count()).toBe(10);
    expect(await totalBalance()).toBe(0);
  });
});
