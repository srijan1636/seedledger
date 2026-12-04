import { prisma } from "../prisma";
import {
  checkConcentration,
  checkEarningsDrop,
  checkUnderreporting,
  type EarningPoint,
  type RiskHit,
} from "../engine/risk";
import { LedgerError } from "./ledger";

/** Runs all three risk rules and records any new flags. Safe to run again. */
export async function runRiskChecks() {
  const hits: RiskHit[] = [];

  // Rule 1: earnings drop, per campaign
  const earnings = await prisma.earning.findMany({
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      campaignId: true,
      reportedPaise: true,
      createdAt: true,
      campaign: { select: { creatorId: true } },
    },
  });
  const byCampaign = new Map<
    string,
    { creatorId: string; points: EarningPoint[] }
  >();
  for (const e of earnings) {
    const entry = byCampaign.get(e.campaignId) ?? {
      creatorId: e.campaign.creatorId,
      points: [],
    };
    entry.points.push({
      id: e.id,
      amount: e.reportedPaise,
      at: e.createdAt.getTime(),
    });
    byCampaign.set(e.campaignId, entry);
  }
  for (const [campaignId, entry] of byCampaign) {
    const hit = checkEarningsDrop(campaignId, entry.creatorId, entry.points);
    if (hit) hits.push(hit);
  }

  // Rule 2: backer concentration
  const pledges = await prisma.pledge.findMany({
    where: { status: "ACTIVE" },
    select: {
      backerId: true,
      amountPaise: true,
      campaign: { select: { creatorId: true } },
    },
  });
  hits.push(
    ...checkConcentration(
      pledges.map((p) => ({
        backerId: p.backerId,
        creatorId: p.campaign.creatorId,
        amount: p.amountPaise,
      })),
    ),
  );

  // Rule 3: repeated signs of under-reporting, from reconciliation
  const signs = await prisma.reconException.findMany({
    where: {
      status: { not: "DISMISSED" },
      OR: [
        { kind: "UNREPORTED_PAYMENT" },
        { kind: "AMOUNT_MISMATCH", diffPaise: { gt: 0 } },
      ],
    },
    select: { campaign: { select: { creatorId: true } } },
  });
  const perCreator = new Map<string, number>();
  for (const s of signs) {
    const id = s.campaign.creatorId;
    perCreator.set(id, (perCreator.get(id) ?? 0) + 1);
  }
  hits.push(
    ...checkUnderreporting(
      [...perCreator.entries()].map(([creatorId, count]) => ({
        creatorId,
        count,
      })),
    ),
  );

  const created =
    hits.length === 0
      ? { count: 0 }
      : await prisma.riskFlag.createMany({
          data: hits.map((h) => ({
            rule: h.rule,
            severity: h.severity,
            subjectUserId: h.subjectUserId,
            relatedUserId: h.relatedUserId,
            campaignId: h.campaignId,
            message: h.message,
            fingerprint: `${h.rule}|${h.key}`,
          })),
          skipDuplicates: true,
        });

  return { hits: hits.length, newFlags: created.count };
}

/** An admin marks a flag as reviewed. */
export async function reviewFlag(id: string) {
  const updated = await prisma.riskFlag.updateMany({
    where: { id, status: "OPEN" },
    data: { status: "REVIEWED", reviewedAt: new Date() },
  });
  if (updated.count === 0) {
    throw new LedgerError("That flag was not found or is already reviewed");
  }
}
