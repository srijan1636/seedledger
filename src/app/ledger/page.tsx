import "../wallet.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatPaise } from "@/lib/money";
import SignOutButton from "@/components/SignOutButton";

export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export default async function LedgerPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const entries = await prisma.ledgerEntry.findMany({
    where: { account: { userId: session.user.id } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 50,
    include: {
      account: true,
      transaction: { include: { entries: { include: { account: true } } } },
    },
  });

  return (
    <div className="auth-page">
      <div className="wrap">
        <nav className="nav">
          <Link href="/" className="brand">
            Seed<span>Ledger</span>
          </Link>
          <div className="nav-actions">
            <Link href="/dashboard" className="btn">
              Dashboard
            </Link>
            <SignOutButton />
          </div>
        </nav>
      </div>

      <main className="wrap dash">
        <h1 className="dash-title">Your ledger</h1>
        <p className="lead">
          Every movement of your money, newest first. Credits add to your
          wallet, debits take from it.
        </p>

        {entries.length === 0 ? (
          <div className="ledger-wrap">
            <div className="empty-box">
              Nothing here yet. Add some money from your dashboard.
            </div>
          </div>
        ) : (
          <div className="ledger-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>What</th>
                  <th>Type</th>
                  <th style={{ textAlign: "right" }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => {
                  const others = entry.transaction.entries
                    .filter((e) => e.id !== entry.id)
                    .map((e) => e.account.name)
                    .join(", ");
                  const isCredit = entry.direction === "CREDIT";
                  const route = isCredit
                    ? `${others} → ${entry.account.name}`
                    : `${entry.account.name} → ${others}`;

                  return (
                    <tr key={entry.id}>
                      <td>{dateFormat.format(entry.createdAt)}</td>
                      <td>
                        <div className="cell-main">
                          {entry.transaction.description}
                        </div>
                        <div className="cell-sub">{route}</div>
                      </td>
                      <td>
                        <span className="type-pill">
                          {entry.transaction.type}
                        </span>
                      </td>
                      <td className={`amt ${isCredit ? "amt-in" : "amt-out"}`}>
                        {isCredit ? "+" : "-"}
                        {formatPaise(entry.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
