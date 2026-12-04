import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { reconcile } from "../engine/reconcile";
import { statementFor } from "../engine/recon-data";
import { LedgerError } from "./ledger";

/**
 * Simulation helper: writes the messy statement lines a payment platform
 * might have sent for the earnings reported so far. Safe to run again.
 */
export async function generateDemoStatement() {
  const earnings = await prisma.earning.findMany({
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      campaignId: true,
      reportedPaise: true,
      createdAt: true,
    },
  });

  const rows: Prisma.ReceivedPaymentCreateManyInput[] = [];
  for (const e of earnings) {
    const statement = statementFor({
      id: e.id,
      campaignId: e.campaignId,
      amount: e.reportedPaise,
      at: e.createdAt.getTime(),
    });
    const lines = statement.extra
      ? [...statement.payments, statement.extra]
      : statement.payments;
    for (const line of lines) {
      rows.push({
        campaignId: line.campaignId,
        amountPaise: line.amount,
        receivedAt: new Date(line.at),
        reference: line.ref,
        demoEarningId: e.id,
        demoKey: line.id.slice(`p-${e.id}-`.length),
      });
    }
  }

  const created =
    rows.length === 0
      ? { count: 0 }
      : await prisma.receivedPayment.createMany({
          data: rows,
          skipDuplicates: true,
        });

  return { reportsCovered: earnings.length, paymentsCreated: created.count };
}

/**
 * Compares every reported earning with every payment on the statement.
 * New problems go into the exception queue. Problems that no longer exist
 * close themselves. Problems an admin already handled are left alone.
 */
export async function runReconciliation() {
  const [earnings, payments] = await Promise.all([
    prisma.earning.findMany({
      select: {
        id: true,
        campaignId: true,
        reportedPaise: true,
        createdAt: true,
      },
    }),
    prisma.receivedPayment.findMany({
      select: {
        id: true,
        campaignId: true,
        amountPaise: true,
        receivedAt: true,
        reference: true,
      },
    }),
  ]);

  const result = reconcile(
    earnings.map((e) => ({
      id: e.id,
      campaignId: e.campaignId,
      amount: e.reportedPaise,
      at: e.createdAt.getTime(),
    })),
    payments.map((p) => ({
      id: p.id,
      campaignId: p.campaignId,
      amount: p.amountPaise,
      at: p.receivedAt.getTime(),
      ref: p.reference,
    })),
  );

  const rows = result.issues.map((issue) => ({
    ...issue,
    fingerprint: `${issue.kind}|${issue.reportedId ?? "-"}|${
      [...issue.receivedIds].sort().join(",") || "-"
    }`,
  }));

  return prisma.$transaction(
    async (tx) => {
      const run = await tx.reconRun.create({
        data: {
          reportedCount: result.stats.reports,
          receivedCount: result.stats.payments,
          matchedCount: result.stats.matched,
          exceptionCount: rows.length,
        },
      });

      const created =
        rows.length === 0
          ? { count: 0 }
          : await tx.reconException.createMany({
              data: rows.map((r) => ({
                runId: run.id,
                campaignId: r.campaignId,
                kind: r.kind,
                earningId: r.reportedId,
                receivedIds: r.receivedIds,
                reportedPaise: r.reported,
                receivedPaise: r.received,
                diffPaise: r.diff,
                fingerprint: r.fingerprint,
              })),
              skipDuplicates: true,
            });

      await tx.reconRun.update({
        where: { id: run.id },
        data: { newExceptions: created.count },
      });

      const closed = await tx.reconException.updateMany({
        where: {
          status: "OPEN",
          fingerprint: { notIn: rows.map((r) => r.fingerprint) },
        },
        data: {
          status: "RESOLVED",
          resolvedAt: new Date(),
          note: "Closed automatically: the numbers now match",
        },
      });

      return {
        runId: run.id,
        reported: result.stats.reports,
        received: result.stats.payments,
        matched: result.stats.matched,
        exact: result.stats.exact,
        tolerance: result.stats.tolerance,
        grouped: result.stats.grouped,
        exceptions: rows.length,
        newExceptions: created.count,
        closed: closed.count,
      };
    },
    { maxWait: 30000, timeout: 30000 },
  );
}

/** An admin closes an exception, with an optional note. */
export async function resolveException(
  id: string,
  status: "RESOLVED" | "DISMISSED",
  note?: string,
) {
  const cleaned = note && note.trim() ? note.trim().slice(0, 200) : null;
  const updated = await prisma.reconException.updateMany({
    where: { id, status: "OPEN" },
    data: { status, note: cleaned, resolvedAt: new Date() },
  });
  if (updated.count === 0) {
    throw new LedgerError("That exception was not found or is already closed");
  }
}

/**
 * Checks the ledger itself:
 * 1. all balances add up to zero
 * 2. each account's stored balance equals the sum of its entries
 * 3. every transaction has debits equal to credits
 */
export async function ledgerHealth() {
  const [accounts, sums, total, unbalanced] = await Promise.all([
    prisma.account.findMany({
      select: { id: true, code: true, balance: true },
    }),
    prisma.ledgerEntry.groupBy({
      by: ["accountId", "direction"],
      _sum: { amount: true },
    }),
    prisma.account.aggregate({ _sum: { balance: true } }),
    prisma.$queryRaw<{ transactionId: string }[]>(
      Prisma.sql`SELECT "transactionId" FROM "LedgerEntry" GROUP BY "transactionId" HAVING SUM(CASE WHEN "direction" = 'DEBIT' THEN "amount" ELSE -"amount" END) <> 0 LIMIT 50`,
    ),
  ]);

  const computed = new Map<string, number>();
  for (const row of sums) {
    const amount = row._sum.amount ?? 0;
    computed.set(
      row.accountId,
      (computed.get(row.accountId) ?? 0) +
        (row.direction === "CREDIT" ? amount : -amount),
    );
  }

  const drifted = accounts
    .filter((a) => (computed.get(a.id) ?? 0) !== a.balance)
    .map((a) => ({
      accountId: a.id,
      code: a.code,
      stored: a.balance,
      computed: computed.get(a.id) ?? 0,
    }));

  const totalBalance = total._sum.balance ?? 0;
  return {
    ok: totalBalance === 0 && drifted.length === 0 && unbalanced.length === 0,
    totalBalance,
    accountsChecked: accounts.length,
    drifted,
    unbalancedTransactions: unbalanced.length,
  };
}
