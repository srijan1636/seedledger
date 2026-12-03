import "../wallet.css";
import "../campaigns.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { getOrCreateWallet } from "@/lib/services/ledger";
import { prisma } from "@/lib/prisma";
import { formatPaise } from "@/lib/money";
import { statusLabel } from "@/lib/campaign-view";
import AppNav from "@/components/AppNav";
import AddMoney from "@/components/AddMoney";
import WithdrawMoney from "@/components/WithdrawMoney";
import YoutubeSection from "@/components/YoutubeSection";

export const dynamic = "force-dynamic";

const roleText = {
  BACKER: "Backer",
  CREATOR: "Creator",
  ADMIN: "Admin",
} as const;

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const wallet = await getOrCreateWallet(user.id);
  const myCampaigns =
    user.role === "CREATOR"
      ? await prisma.campaign.findMany({
          where: { creatorId: user.id },
          orderBy: { createdAt: "desc" },
          take: 5,
        })
      : [];
  const myPledges = await prisma.pledge.findMany({
    where: { backerId: user.id },
    orderBy: { createdAt: "desc" },
    take: 5,
    include: { campaign: { select: { id: true, title: true } } },
  });

  return (
    <div className="auth-page cp">
      <AppNav loggedIn isAdmin={user.role === "ADMIN"} />

      <main className="wrap dash">
        <span className="tag">{roleText[user.role]}</span>
        <h1 className="cp-title" style={{ marginTop: 18 }}>
          Hello, {user.name}
        </h1>

        <div className="dash-grid">
          <section className="panel panel-gold">
            <div className="panel-label">WALLET BALANCE</div>
            <div className="balance-value">{formatPaise(wallet.balance)}</div>
            <p className="panel-text">
              Simulated money you can use to back creators.
            </p>
            <AddMoney />
            <WithdrawMoney balancePaise={wallet.balance} />
          </section>

          <section className="panel">
            <h2>Where to next?</h2>
            <p className="panel-text">
              Every rupee that moves is written to the ledger as a debit and a
              credit that always match.
            </p>
            <div className="dash-links">
              <Link href="/campaigns" className="btn btn-primary">
                Browse campaigns
              </Link>
              {user.role === "CREATOR" && (
                <Link href="/campaigns/new" className="btn">
                  Create a campaign
                </Link>
              )}
              <Link href="/ledger" className="btn">
                View my ledger
              </Link>
              {user.role === "ADMIN" && (
                <Link href="/admin" className="btn">
                  Admin panel
                </Link>
              )}
            </div>
          </section>

          {user.role === "CREATOR" && <YoutubeSection userId={user.id} />}

          {user.role === "CREATOR" && (
            <section className="panel">
              <h2>Your campaigns</h2>
              {myCampaigns.length === 0 ? (
                <p className="panel-text">
                  You have not started a campaign yet.
                </p>
              ) : (
                <ul className="mini-list">
                  {myCampaigns.map((c) => (
                    <li key={c.id}>
                      <Link href={`/campaigns/${c.id}`}>{c.title}</Link>
                      <span className={`status-pill st-${c.status}`}>
                        {statusLabel[c.status]}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className="panel">
            <h2>Your pledges</h2>
            {myPledges.length === 0 ? (
              <p className="panel-text">You have not backed a campaign yet.</p>
            ) : (
              <ul className="mini-list">
                {myPledges.map((p) => (
                  <li key={p.id}>
                    <Link href={`/campaigns/${p.campaign.id}`}>
                      {p.campaign.title}
                    </Link>
                    <span>
                      {formatPaise(p.amountPaise)}
                      {p.status === "REFUNDED" ? " (refunded)" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
