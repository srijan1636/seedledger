import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import {
  canApproveMilestone,
  canSubmitMilestone,
  checkBacking,
  validateCampaignPlan,
  type CampaignPlan,
  type CampaignStatus,
} from "../engine/campaign";
import { LedgerError, getOrCreateWallet, transfer } from "./ledger";

export type NewCampaign = CampaignPlan & {
  creatorId: string;
  title: string;
  description: string;
  deadline: Date;
};

/** Creates a campaign, its milestones and its escrow account together. */
export async function createCampaign(input: NewCampaign) {
  const check = validateCampaignPlan(input);
  if (!check.ok) throw new LedgerError(check.error);
  if (input.title.trim().length < 3) {
    throw new LedgerError("Title is too short");
  }
  if (input.deadline.getTime() <= Date.now()) {
    throw new LedgerError("Deadline must be in the future");
  }

  const creator = await prisma.user.findUnique({
    where: { id: input.creatorId },
    select: { role: true },
  });
  if (!creator || creator.role !== "CREATOR") {
    throw new LedgerError("Only creators can create campaigns");
  }

  await getOrCreateWallet(input.creatorId);

  return prisma.$transaction(async (tx) => {
    const campaign = await tx.campaign.create({
      data: {
        creatorId: input.creatorId,
        title: input.title.trim(),
        description: input.description.trim(),
        goalPaise: input.goal,
        sharePercent: input.sharePercent,
        capPercent: input.capPercent,
        shareMonths: input.shareMonths,
        deadline: input.deadline,
        milestones: {
          create: input.milestones.map((m, i) => ({
            position: i + 1,
            title: m.title.trim(),
            amountPaise: m.amount,
          })),
        },
      },
    });

    await tx.account.create({
      data: {
        code: `ESCROW:${campaign.id}`,
        type: "ESCROW",
        name: `Escrow: ${campaign.title}`,
        campaignId: campaign.id,
      },
    });

    return campaign;
  });
}

/** Backer puts money into escrow. Safe against retries and overfunding. */
export async function backCampaign(args: {
  campaignId: string;
  backerId: string;
  amount: number;
  clientKey: string;
}) {
  const campaign = await prisma.campaign.findUnique({
    where: { id: args.campaignId },
    select: { id: true, title: true },
  });
  if (!campaign) throw new LedgerError("Campaign not found");

  const [wallet, escrow] = await Promise.all([
    getOrCreateWallet(args.backerId),
    prisma.account.findUnique({ where: { code: `ESCROW:${campaign.id}` } }),
  ]);
  if (!escrow) throw new LedgerError("Campaign has no escrow account");

  return transfer({
    from: wallet.id,
    to: escrow.id,
    amount: args.amount,
    type: "BACKING",
    description: `Backed "${campaign.title}"`,
    idempotencyKey: `back:${args.backerId}:${args.clientKey}`,
    inside: async (tx) => {
      // Lock the campaign row so two backers cannot overfund it
      const rows = await tx.$queryRaw<
        {
          status: CampaignStatus;
          goalPaise: number;
          raisedPaise: number;
          deadline: Date;
          creatorId: string;
        }[]
      >(
        Prisma.sql`SELECT "status", "goalPaise", "raisedPaise", "deadline", "creatorId" FROM "Campaign" WHERE "id" = ${campaign.id} FOR UPDATE`,
      );
      const row = rows[0];
      if (!row) throw new LedgerError("Campaign not found");

      const allowed = checkBacking({
        status: row.status,
        deadlineMs: new Date(row.deadline).getTime(),
        nowMs: Date.now(),
        goal: row.goalPaise,
        raised: row.raisedPaise,
        creatorId: row.creatorId,
        backerId: args.backerId,
        amount: args.amount,
      });
      if (!allowed.ok) throw new LedgerError(allowed.error);

      await tx.pledge.create({
        data: {
          campaignId: campaign.id,
          backerId: args.backerId,
          amountPaise: args.amount,
        },
      });

      const raised = row.raisedPaise + args.amount;
      await tx.campaign.update({
        where: { id: campaign.id },
        data: {
          raisedPaise: raised,
          ...(raised === row.goalPaise ? { status: "FUNDED" as const } : {}),
        },
      });
    },
  });
}

/** Creator submits proof for the next milestone. */
export async function submitMilestone(args: {
  milestoneId: string;
  creatorId: string;
  proofNote: string;
}) {
  const note = args.proofNote.trim();
  if (note.length < 5 || note.length > 500) {
    throw new LedgerError("Proof note must be 5 to 500 characters");
  }

  const milestone = await prisma.milestone.findUnique({
    where: { id: args.milestoneId },
    include: { campaign: { include: { milestones: true } } },
  });
  if (!milestone) throw new LedgerError("Milestone not found");
  if (milestone.campaign.creatorId !== args.creatorId) {
    throw new LedgerError("Only the creator can submit proof");
  }

  const allowed = canSubmitMilestone(
    milestone.campaign.status,
    milestone.campaign.milestones.map((m) => ({
      id: m.id,
      position: m.position,
      status: m.status,
    })),
    milestone.id,
  );
  if (!allowed.ok) throw new LedgerError(allowed.error);

  const updated = await prisma.milestone.updateMany({
    where: { id: milestone.id, status: "PENDING" },
    data: { status: "SUBMITTED", proofNote: note, submittedAt: new Date() },
  });
  if (updated.count === 0) {
    throw new LedgerError("This milestone was already submitted");
  }
}

/** Admin approves proof. That slice of escrow moves to the creator's wallet. */
export async function approveMilestone(milestoneId: string) {
  const milestone = await prisma.milestone.findUnique({
    where: { id: milestoneId },
    include: { campaign: true },
  });
  if (!milestone) throw new LedgerError("Milestone not found");
  if (milestone.status === "APPROVED") return { replayed: true };

  const allowed = canApproveMilestone(
    milestone.campaign.status,
    milestone.status,
  );
  if (!allowed.ok) throw new LedgerError(allowed.error);

  const campaign = milestone.campaign;
  const [escrow, wallet] = await Promise.all([
    prisma.account.findUnique({ where: { code: `ESCROW:${campaign.id}` } }),
    getOrCreateWallet(campaign.creatorId),
  ]);
  if (!escrow) throw new LedgerError("Campaign has no escrow account");

  const result = await transfer({
    from: escrow.id,
    to: wallet.id,
    amount: milestone.amountPaise,
    type: "MILESTONE_RELEASE",
    description: `Milestone ${milestone.position}: ${milestone.title}`,
    idempotencyKey: `release:${milestone.id}`,
    inside: async (tx) => {
      const updated = await tx.milestone.updateMany({
        where: { id: milestone.id, status: "SUBMITTED" },
        data: { status: "APPROVED", approvedAt: new Date() },
      });
      if (updated.count === 0) {
        throw new LedgerError("Milestone is not waiting for approval");
      }
      const stillOpen = await tx.milestone.count({
        where: { campaignId: campaign.id, status: { not: "APPROVED" } },
      });
      if (stillOpen === 0) {
        await tx.campaign.update({
          where: { id: campaign.id },
          data: { status: "LIVE", liveAt: new Date() },
        });
      }
    },
  });

  return { replayed: result.replayed };
}

/**
 * Ends a campaign whose deadline passed without reaching the goal,
 * then refunds every active pledge. Safe to run again and again.
 */
export async function closeCampaign(
  campaignId: string,
  now: Date = new Date(),
) {
  // Mark it failed first, so nobody can back it while we refund
  await prisma.campaign.updateMany({
    where: { id: campaignId, status: "FUNDING", deadline: { lte: now } },
    data: { status: "FAILED" },
  });

  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
  });
  if (!campaign || campaign.status !== "FAILED") return { refunded: 0 };

  const escrow = await prisma.account.findUnique({
    where: { code: `ESCROW:${campaign.id}` },
  });
  if (!escrow) throw new LedgerError("Campaign has no escrow account");

  const pledges = await prisma.pledge.findMany({
    where: { campaignId: campaign.id, status: "ACTIVE" },
    orderBy: { id: "asc" },
  });

  let refunded = 0;
  for (const pledge of pledges) {
    const wallet = await getOrCreateWallet(pledge.backerId);
    const result = await transfer({
      from: escrow.id,
      to: wallet.id,
      amount: pledge.amountPaise,
      type: "REFUND",
      description: `Refund: ${campaign.title}`,
      idempotencyKey: `refund:${pledge.id}`,
      inside: async (tx) => {
        await tx.pledge.updateMany({
          where: { id: pledge.id, status: "ACTIVE" },
          data: { status: "REFUNDED" },
        });
      },
    });
    if (!result.replayed) refunded += 1;
  }
  return { refunded };
}

/** Closes every campaign that missed its deadline and finishes any half-done refunds. */
export async function closeExpiredCampaigns(now: Date = new Date()) {
  const due = await prisma.campaign.findMany({
    where: {
      OR: [
        { status: "FUNDING", deadline: { lte: now } },
        { status: "FAILED", pledges: { some: { status: "ACTIVE" } } },
      ],
    },
    select: { id: true },
  });

  let refunded = 0;
  for (const c of due) {
    const result = await closeCampaign(c.id, now);
    refunded += result.refunded;
  }
  return { campaigns: due.length, refunded };
}

/** Demo helper for the admin: end a campaign's deadline right now and refund. */
export async function expireCampaignNow(campaignId: string) {
  const updated = await prisma.campaign.updateMany({
    where: { id: campaignId, status: "FUNDING" },
    data: { deadline: new Date() },
  });
  if (updated.count === 0) {
    throw new LedgerError(
      "Only campaigns that are still raising money can be ended",
    );
  }
  return closeCampaign(campaignId, new Date());
}
