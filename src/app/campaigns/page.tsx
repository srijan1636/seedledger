import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { formatPaise } from "@/lib/money";
import { daysLeft, percentFunded, statusLabel } from "@/lib/campaign-view";
import AppNav from "@/components/AppNav";

export const dynamic = "force-dynamic";

export default async function CampaignsPage() {
  const user = await getCurrentUser();
  const campaigns = await prisma.campaign.findMany({
    orderBy: { createdAt: "desc" },
    include: { creator: { select: { name: true } } },
  });

  return (
    <div className="auth-page cp">
      <AppNav loggedIn={!!user} isAdmin={user?.role === "ADMIN"} />

      <main className="wrap cp-main">
        <div className="cp-head">
          <div>
            <h1 className="cp-title">Campaigns</h1>
            <p className="cp-sub">
              Back a creator early. Your money waits in escrow until they prove
              progress, and everything here uses simulated money.
            </p>
          </div>
          {user?.role === "CREATOR" && (
            <Link href="/campaigns/new" className="btn btn-primary">
              Create a campaign
            </Link>
          )}
        </div>

        {campaigns.length === 0 ? (
          <div className="panel empty-box">
            No campaigns yet.{" "}
            {user?.role === "CREATOR"
              ? "Create the first one."
              : "Check back soon, or sign up as a creator to start one."}
          </div>
        ) : (
          <div className="cp-grid">
            {campaigns.map((c) => {
              const percent = percentFunded(c.raisedPaise, c.goalPaise);
              return (
                <Link
                  key={c.id}
                  href={`/campaigns/${c.id}`}
                  className="cp-card"
                >
                  <div className="cp-card-top">
                    <span className={`status-pill st-${c.status}`}>
                      {statusLabel[c.status]}
                    </span>
                    <span className="cp-by">by {c.creator.name}</span>
                  </div>
                  <h2>{c.title}</h2>
                  <div>
                    <div className="bar">
                      <div
                        className="bar-fill"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                  <div className="cp-row">
                    <span>
                      <strong>{formatPaise(c.raisedPaise)}</strong> of{" "}
                      {formatPaise(c.goalPaise)}
                    </span>
                    <span>{percent}%</span>
                  </div>
                  <div className="cp-row">
                    <span>
                      {c.sharePercent}% of earnings · up to {c.capPercent / 100}
                      x
                    </span>
                    <span>
                      {c.status === "FUNDING"
                        ? `${daysLeft(c.deadline)}d left`
                        : ""}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
