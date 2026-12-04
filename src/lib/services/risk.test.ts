import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "../prisma";
import { RECON } from "../engine/reconcile";
import { LedgerError } from "./ledger";
import { reviewFlag, runRiskChecks } from "./risk";

// Safety: never run these tests against the real database
if (!process.env.DATABASE_URL?.includes("seedledger_test")) {
  throw new Error("Refusing to run: DATABASE_URL is not the test database");
}

const D = RECON.dayMs;

async function resetDb() {
  await prisma.riskFlag.deleteMany();
  await prisma.reconException.deleteMany();
  await prisma.reconRun.deleteMany();
  await prisma.receivedPayment.deleteMany();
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

async function makeUser(label: string, role: "BACKER" | "CREATOR" = "CREATOR") {
  return prisma.user.create({
    data: {
      email: `${label}-${Math.random().toString(36).slice(2)}@test.dev`,
      name: label,
      passwordHash: "not-a-real-hash",
      role,
    },
  });
}

async function makeCampaign(creatorId: string) {
  return prisma.campaign.create({
    data: {
      creatorId,
      title: "Test campaign",
      description: "Test campaign",
      goalPaise: 100_000,
      raisedPaise: 100_000,
      sharePercent: 10,
      capPercent: 150,
      shareMonths: 24,
      deadline: new Date(Date.now() + D),
      status: "LIVE",
      liveAt: new Date(),
    },
  });
}

async function addEarning(
  campaignId: string,
  amount: number,
  daysAgo: number,
  n: number,
) {
  return prisma.earning.create({
    data: {
      campaignId,
      reportedPaise: amount,
      sharePaise: Math.floor(amount / 10),
      paidPaise: 0,
      clientKey: `k-${n}-${Math.random().toString(36).slice(2)}`,
      createdAt: new Date(Date.now() - daysAgo * D),
    },
  });
}

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

describe("risk checks", () => {
  it("flags an earnings drop once, however many times it runs", async () => {
    const creator = await makeUser("creator");
    const campaign = await makeCampaign(creator.id);
    await addEarning(campaign.id, 100_000, 70, 1);
    await addEarning(campaign.id, 100_000, 40, 2);
    await addEarning(campaign.id, 30_000, 10, 3);

    const first = await runRiskChecks();
    expect(first.newFlags).toBe(1);

    const flag = await prisma.riskFlag.findFirstOrThrow();
    expect(flag.rule).toBe("EARNINGS_DROP");
    expect(flag.severity).toBe("MEDIUM");
    expect(flag.subjectUserId).toBe(creator.id);
    expect(flag.status).toBe("OPEN");

    const second = await runRiskChecks();
    expect(second.newFlags).toBe(0);
    expect(await prisma.riskFlag.count()).toBe(1);
  });

  it("flags a backer who put too much into one creator", async () => {
    const creator = await makeUser("creator");
    const backer = await makeUser("backer", "BACKER");
    const campaign = await makeCampaign(creator.id);
    await prisma.pledge.create({
      data: {
        campaignId: campaign.id,
        backerId: backer.id,
        amountPaise: 2_500_000,
      },
    });

    const result = await runRiskChecks();
    expect(result.newFlags).toBe(1);

    const flag = await prisma.riskFlag.findFirstOrThrow();
    expect(flag.rule).toBe("BACKER_CONCENTRATION");
    expect(flag.severity).toBe("HIGH");
    expect(flag.subjectUserId).toBe(backer.id);
    expect(flag.relatedUserId).toBe(creator.id);
  });

  it("flags a creator with repeated signs of under-reporting", async () => {
    const creator = await makeUser("creator");
    const campaign = await makeCampaign(creator.id);
    const run = await prisma.reconRun.create({
      data: {
        reportedCount: 0,
        receivedCount: 2,
        matchedCount: 0,
        exceptionCount: 2,
      },
    });
    for (const n of [1, 2]) {
      await prisma.reconException.create({
        data: {
          runId: run.id,
          campaignId: campaign.id,
          kind: "UNREPORTED_PAYMENT",
          receivedPaise: 50_000,
          fingerprint: `test-${n}`,
        },
      });
    }

    const result = await runRiskChecks();
    expect(result.newFlags).toBe(1);

    const flag = await prisma.riskFlag.findFirstOrThrow();
    expect(flag.rule).toBe("REPEATED_UNDERREPORTING");
    expect(flag.severity).toBe("MEDIUM");
    expect(flag.subjectUserId).toBe(creator.id);
  });

  it("lets an admin mark a flag as reviewed, once", async () => {
    const creator = await makeUser("creator");
    const backer = await makeUser("backer", "BACKER");
    const campaign = await makeCampaign(creator.id);
    await prisma.pledge.create({
      data: {
        campaignId: campaign.id,
        backerId: backer.id,
        amountPaise: 2_500_000,
      },
    });
    await runRiskChecks();

    const flag = await prisma.riskFlag.findFirstOrThrow();
    await reviewFlag(flag.id);

    const after = await prisma.riskFlag.findUniqueOrThrow({
      where: { id: flag.id },
    });
    expect(after.status).toBe("REVIEWED");
    expect(after.reviewedAt).not.toBeNull();
    await expect(reviewFlag(flag.id)).rejects.toBeInstanceOf(LedgerError);
  });
});
