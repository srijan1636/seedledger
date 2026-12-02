import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import type { JournalLine } from "../engine/journal";
import {
  capFor,
  checkEarningsReport,
  shareOf,
  splitPayout,
} from "../engine/payout";
import { LedgerError, getOrCreateWallet, postTransaction } from "./ledger";

// Thrown inside the transaction when another report changed the numbers
// after we read them. We then read again and retry.
class StaleSnapshot extends Error {}

async function pledgedByBacker(
  db: Prisma.TransactionClient,
  campaignId: string,
) {
  const rows = await db.pledge.groupBy({
    by: ["backerId"],
    where: { campaignId, status: "ACTIVE" },
    _sum: { amountPaise: true },
  });
  return new Map<string, number>(
    rows.map((r) => [r.backerId, r._sum.amountPaise ?? 0] as [string, number]),
  );
}

async function receivedByBacker(
  db: Prisma.TransactionClient,
  campaignId: string,
) {
  const rows = await db.payout.groupBy({
    by: ["backerId"],
    where: { campaignId },
    _sum: { amountPaise: true },
  });
  return new Map<string, number>(
    rows.map((r) => [r.backerId, r._sum.amountPaise ?? 0] as [string, number]),
  );
}

function sameMap(a: Map<string, number>, b: Map<string, number>) {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) {
    if (b.get(key) !== value) return false;
  }
  return true;
}

export type ReportResult = {
  earningId: string;
  sharePaise: number;
  paidPaise: number;
  replayed: boolean;
};

/**
 * The creator reports earnings. The backers' share is taken from the
 * creator's wallet and split among backers, up to each backer's cap.
 */
export async function reportEarnings(args: {
  campaignId: string;
  creatorId: string;
  earned: number; // paise
  note?: string;
  clientKey: string;
}): Promise<ReportResult> {
  const key = `earning:${args.creatorId}:${args.clientKey}`;

  // Already processed? Return the first result.
  const done = await prisma.earning.findUnique({ where: { clientKey: key } });
  if (done) {
    return {
      earningId: done.id,
      sharePaise: done.sharePaise,
      paidPaise: done.paidPaise,
      replayed: true,
    };
  }

  const campaign = await prisma.campaign.findUnique({
    where: { id: args.campaignId },
  });
  if (!campaign) throw new LedgerError("Campaign not found");
  if (campaign.creatorId !== args.creatorId) {
    throw new LedgerError("Only the creator can report earnings");
  }

  const allowed = checkEarningsReport({
    status: campaign.status,
    liveAtMs: (campaign.liveAt ?? new Date()).getTime(),
    shareMonths: campaign.shareMonths,
    nowMs: Date.now(),
    earned: args.earned,
  });
  if (!allowed.ok) throw new LedgerError(allowed.error);

  const share = shareOf(args.earned, campaign.sharePercent);
  const note =
    args.note && args.note.trim() ? args.note.trim().slice(0, 200) : null;
  const creatorWallet = await getOrCreateWallet(args.creatorId);

  for (let attempt = 0; attempt < 12; attempt++) {
    const pledged = await pledgedByBacker(prisma, campaign.id);
    const received = await receivedByBacker(prisma, campaign.id);

    const backers = [...pledged.entries()].map(([id, amount]) => ({
      id,
      pledged: amount,
      room: Math.max(
        0,
        capFor(amount, campaign.capPercent) - (received.get(id) ?? 0),
      ),
    }));
    const split = splitPayout(share, backers);

    // Everyone has reached their cap (or the share is zero): record it, move no money
    if (split.distributed === 0) {
      try {
        const earning = await prisma.earning.create({
          data: {
            campaignId: campaign.id,
            reportedPaise: args.earned,
            sharePaise: share,
            paidPaise: 0,
            note,
            clientKey: key,
          },
        });
        return {
          earningId: earning.id,
          sharePaise: share,
          paidPaise: 0,
          replayed: false,
        };
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002"
        ) {
          const again = await prisma.earning.findUnique({
            where: { clientKey: key },
          });
          if (again) {
            return {
              earningId: again.id,
              sharePaise: again.sharePaise,
              paidPaise: again.paidPaise,
              replayed: true,
            };
          }
        }
        throw err;
      }
    }

    const payees = backers.filter((b) => split.payouts[b.id] > 0);
    const lines: JournalLine[] = [
      {
        accountId: creatorWallet.id,
        direction: "DEBIT",
        amount: split.distributed,
      },
    ];
    for (const b of payees) {
      const wallet = await getOrCreateWallet(b.id);
      lines.push({
        accountId: wallet.id,
        direction: "CREDIT",
        amount: split.payouts[b.id],
      });
    }

    try {
      const result = await postTransaction({
        type: "EARNINGS_SHARE",
        description: `Earnings share: ${campaign.title}`,
        idempotencyKey: key,
        lines,
        inside: async (tx) => {
          // Another report may have paid backers since we read the numbers
          const now = await receivedByBacker(tx, campaign.id);
          if (!sameMap(now, received)) throw new StaleSnapshot();

          const earning = await tx.earning.create({
            data: {
              campaignId: campaign.id,
              reportedPaise: args.earned,
              sharePaise: share,
              paidPaise: split.distributed,
              note,
              clientKey: key,
            },
          });
          await tx.payout.createMany({
            data: payees.map((b) => ({
              earningId: earning.id,
              campaignId: campaign.id,
              backerId: b.id,
              amountPaise: split.payouts[b.id],
            })),
          });
        },
      });

      const saved = await prisma.earning.findUniqueOrThrow({
        where: { clientKey: key },
      });
      return {
        earningId: saved.id,
        sharePaise: saved.sharePaise,
        paidPaise: saved.paidPaise,
        replayed: result.replayed,
      };
    } catch (err) {
      if (err instanceof StaleSnapshot) continue; // read the fresh numbers and try again
      if (
        err instanceof LedgerError &&
        err.message === "Insufficient balance"
      ) {
        throw new LedgerError(
          "Your wallet cannot cover the backers' share. Add money to your wallet first.",
        );
      }
      throw err;
    }
  }

  throw new LedgerError("Too many reports at once. Please try again.");
}
