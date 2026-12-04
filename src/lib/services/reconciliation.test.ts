import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "../prisma";
import { RECON } from "../engine/reconcile";
import { statementFor } from "../engine/recon-data";
import { LedgerError, getOrCreateWallet, topUp } from "./ledger";
import {
  generateDemoStatement,
  ledgerHealth,
  resolveException,
  runReconciliation,
} from "./reconciliation";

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

async function makeCampaign(creatorId: string, title: string) {
  return prisma.campaign.create({
    data: {
      creatorId,
      title,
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

function statementOf(e: {
  id: string;
  campaignId: string;
  reportedPaise: number;
  createdAt: Date;
}) {
  return statementFor({
    id: e.id,
    campaignId: e.campaignId,
    amount: e.reportedPaise,
    at: e.createdAt.getTime(),
  });
}

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

describe("demo statement", () => {
  it("writes the statement lines once, however many times it runs", async () => {
    const creator = await makeUser("creator");
    const campaign = await makeCampaign(creator.id, "One");
    const earnings = [];
    for (let k = 0; k < 6; k++) {
      earnings.push(
        await addEarning(campaign.id, 100_000 + k * 54_321, 5 + k * 30, k),
      );
    }

    let expected = 0;
    for (const e of earnings) {
      const s = statementOf(e);
      expected += s.payments.length + (s.extra ? 1 : 0);
    }

    const first = await generateDemoStatement();
    expect(first.paymentsCreated).toBe(expected);

    const second = await generateDemoStatement();
    expect(second.paymentsCreated).toBe(0);
    expect(await prisma.receivedPayment.count()).toBe(expected);
  });
});

describe("reconciliation", () => {
  it("turns a messy statement into the right exceptions, only once", async () => {
    const creator = await makeUser("creator");
    const earnings = [];
    let n = 0;
    for (let c = 0; c < 4; c++) {
      const campaign = await makeCampaign(creator.id, `Campaign ${c}`);
      for (let k = 0; k < 5; k++) {
        earnings.push(
          await addEarning(campaign.id, 100_000 + n * 54_321, 5 + k * 30, n),
        );
        n += 1;
      }
    }

    let mismatches = 0;
    let missing = 0;
    let duplicates = 0;
    let extras = 0;
    let lines = 0;
    for (const e of earnings) {
      const s = statementOf(e);
      if (s.scenario === "UNDER" || s.scenario === "OVER") mismatches += 1;
      if (s.scenario === "MISSING") missing += 1;
      if (s.scenario === "DUPLICATE") duplicates += 1;
      if (s.extra) extras += 1;
      lines += s.payments.length + (s.extra ? 1 : 0);
    }

    const generated = await generateDemoStatement();
    expect(generated.paymentsCreated).toBe(lines);

    const first = await runReconciliation();
    const total = mismatches + missing + duplicates + extras;
    expect(first.reported).toBe(20);
    expect(first.matched).toBe(20 - mismatches - missing);
    expect(first.exceptions).toBe(total);
    expect(first.newExceptions).toBe(total);

    const count = (
      kind:
        | "AMOUNT_MISMATCH"
        | "UNSUPPORTED_REPORT"
        | "DUPLICATE_PAYMENT"
        | "UNREPORTED_PAYMENT",
    ) => prisma.reconException.count({ where: { kind } });
    expect(await count("AMOUNT_MISMATCH")).toBe(mismatches);
    expect(await count("UNSUPPORTED_REPORT")).toBe(missing);
    expect(await count("DUPLICATE_PAYMENT")).toBe(duplicates);
    expect(await count("UNREPORTED_PAYMENT")).toBe(extras);

    // A second run creates nothing new
    const second = await runReconciliation();
    expect(second.newExceptions).toBe(0);
    expect(second.exceptions).toBe(total);
    expect(await prisma.reconException.count()).toBe(total);
  });

  it("keeps an exception closed after an admin handled it", async () => {
    const creator = await makeUser("creator");
    const campaign = await makeCampaign(creator.id, "C");
    await addEarning(campaign.id, 100_000, 5, 1);

    const first = await runReconciliation();
    expect(first.newExceptions).toBe(1);

    const issue = await prisma.reconException.findFirstOrThrow();
    expect(issue.kind).toBe("UNSUPPORTED_REPORT");

    await resolveException(issue.id, "RESOLVED", "Checked with the creator");
    const second = await runReconciliation();
    expect(second.newExceptions).toBe(0);

    const after = await prisma.reconException.findUniqueOrThrow({
      where: { id: issue.id },
    });
    expect(after.status).toBe("RESOLVED");
    expect(after.note).toBe("Checked with the creator");

    await expect(
      resolveException(issue.id, "DISMISSED"),
    ).rejects.toBeInstanceOf(LedgerError);
  });

  it("closes an exception by itself when the missing payment arrives", async () => {
    const creator = await makeUser("creator");
    const campaign = await makeCampaign(creator.id, "C");
    const earning = await addEarning(campaign.id, 100_000, 5, 1);

    await runReconciliation();
    expect(
      await prisma.reconException.count({ where: { status: "OPEN" } }),
    ).toBe(1);

    await prisma.receivedPayment.create({
      data: {
        campaignId: campaign.id,
        amountPaise: 100_000,
        receivedAt: new Date(earning.createdAt.getTime() - D),
        reference: "STMT-1",
      },
    });

    const again = await runReconciliation();
    expect(again.matched).toBe(1);
    expect(again.exceptions).toBe(0);
    expect(again.closed).toBe(1);

    const issue = await prisma.reconException.findFirstOrThrow();
    expect(issue.status).toBe("RESOLVED");
    expect(issue.note).toContain("automatically");
  });
});

describe("ledger health", () => {
  it("is healthy when the books are clean", async () => {
    const a = await makeUser("a", "BACKER");
    const b = await makeUser("b", "BACKER");
    await topUp(a.id, 50_000, "seed-a");
    await topUp(b.id, 20_000, "seed-b");

    const health = await ledgerHealth();
    expect(health.ok).toBe(true);
    expect(health.totalBalance).toBe(0);
    expect(health.drifted).toEqual([]);
    expect(health.unbalancedTransactions).toBe(0);
  });

  it("detects a balance that no longer matches its entries", async () => {
    const a = await makeUser("a", "BACKER");
    await topUp(a.id, 50_000, "seed-a");
    const wallet = await getOrCreateWallet(a.id);

    await prisma.account.update({
      where: { id: wallet.id },
      data: { balance: { increment: 500 } },
    });

    const health = await ledgerHealth();
    expect(health.ok).toBe(false);
    expect(health.totalBalance).toBe(500);
    expect(health.drifted).toHaveLength(1);
    expect(health.drifted[0]).toMatchObject({
      accountId: wallet.id,
      stored: 50_500,
      computed: 50_000,
    });
  });

  it("detects a transaction whose debits and credits differ", async () => {
    const a = await makeUser("a", "BACKER");
    await topUp(a.id, 50_000, "seed-a");
    const wallet = await getOrCreateWallet(a.id);

    await prisma.ledgerEntry.deleteMany({ where: { accountId: wallet.id } });

    const health = await ledgerHealth();
    expect(health.ok).toBe(false);
    expect(health.unbalancedTransactions).toBe(1);
  });
});
