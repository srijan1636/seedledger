import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { getOrCreateWallet } from "@/lib/services/ledger";
import { canSubmitMilestone } from "@/lib/engine/campaign";
import { formatPaise } from "@/lib/money";
import {
  daysLeft,
  formatDate,
  milestoneLabel,
  percentFunded,
  statusLabel,
} from "@/lib/campaign-view";
import AppNav from "@/components/AppNav";
import ActionButton from "@/components/ActionButton";
import BackForm from "@/components/BackForm";
import SubmitProof from "@/components/SubmitProof";

export const dynamic = "force-dynamic";

export default async function CampaignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();

  const campaign = await prisma.campaign.findUnique({
    where: { id },
    include: {
      creator: { select: { name: true } },
      milestones: { orderBy: { position: "asc" } },
    },
  });
  if (!campaign) notFound();

  const [backerGroups, escrow, wallet] = await Promise.all([
    prisma.pledge.groupBy({ by: ["backerId"], where: { campaignId: id } }),
    prisma.account.findUnique({ where: { code: `ESCROW:${id}` } }),
    user ? getOrCreateWallet(user.id) : Promise.resolve(null),
  ]);

  const isOwner = user?.id === campaign.creatorId;
  const isAdmin = user?.role === "ADMIN";
  const open =
    campaign.status === "FUNDING" && campaign.deadline.getTime() > Date.now();
  const canBack = !!user && !isOwner && open;
  const remaining = campaign.goalPaise - campaign.raisedPaise;
  const percent = percentFunded(campaign.raisedPaise, campaign.goalPaise);
  const infos = campaign.milestones.map((m) => ({
    id: m.id,
    position: m.position,
    status: m.status,
  }));

  const stateNote = {
    FUNDING: open
      ? `${daysLeft(campaign.deadline)} day(s) left. If the goal is not reached by ${formatDate(campaign.deadline)}, every backer is refunded.`
      : "The deadline has passed. Waiting for the refund to be processed.",
    FUNDED:
      "Goal reached. The money is held in escrow and released one milestone at a time, after the admin approves each proof.",
    LIVE: "All milestones are released. This is where sharing earnings with backers starts.",
    FAILED: "The goal was not reached, so every backer was refunded.",
  }[campaign.status];

  return (
    <div className="auth-page cp">
      <AppNav loggedIn={!!user} isAdmin={isAdmin} />

      <main className="wrap cp-main">
        <div className="cp-head">
          <div>
            <span className={`status-pill st-${campaign.status}`}>
              {statusLabel[campaign.status]}
            </span>
            <h1 className="cp-title" style={{ marginTop: 14 }}>
              {campaign.title}
            </h1>
            <p className="cp-sub">by {campaign.creator.name}</p>
          </div>
          <Link href="/campaigns" className="btn">
            All campaigns
          </Link>
        </div>

        <div className="detail">
          <div className="detail-main">
            <p className="detail-desc">{campaign.description}</p>

            <div>
              <div className="bar">
                <div className="bar-fill" style={{ width: `${percent}%` }} />
              </div>
              <div className="cp-row" style={{ marginTop: 10 }}>
                <span>
                  <strong>{formatPaise(campaign.raisedPaise)}</strong> raised of{" "}
                  {formatPaise(campaign.goalPaise)}
                </span>
                <span>{percent}%</span>
              </div>
            </div>

            <p className="state-note">{stateNote}</p>

            <div className="stat-grid">
              <div className="stat">
                <div className="stat-label">Backers</div>
                <div className="stat-value">{backerGroups.length}</div>
              </div>
              <div className="stat">
                <div className="stat-label">In escrow</div>
                <div className="stat-value">
                  {formatPaise(escrow?.balance ?? 0)}
                </div>
              </div>
              <div className="stat">
                <div className="stat-label">Deadline</div>
                <div className="stat-value">
                  {formatDate(campaign.deadline)}
                </div>
              </div>
              <div className="stat">
                <div className="stat-label">Share of earnings</div>
                <div className="stat-value">{campaign.sharePercent}%</div>
              </div>
              <div className="stat">
                <div className="stat-label">Return cap</div>
                <div className="stat-value">{campaign.capPercent / 100}x</div>
              </div>
              <div className="stat">
                <div className="stat-label">Share period</div>
                <div className="stat-value">{campaign.shareMonths} months</div>
              </div>
            </div>

            <div>
              <h2 className="section-h">Milestones</h2>
              <ul className="ms-list">
                {campaign.milestones.map((m) => {
                  const submittable =
                    isOwner &&
                    canSubmitMilestone(campaign.status, infos, m.id).ok;
                  return (
                    <li key={m.id} className="ms-item">
                      <div className="ms-top">
                        <div>
                          <div className="ms-name">
                            {m.position}. {m.title}
                          </div>
                          <div className="ms-amt">
                            {formatPaise(m.amountPaise)}
                          </div>
                        </div>
                        <span className={`ms-pill ms-${m.status}`}>
                          {milestoneLabel[m.status]}
                        </span>
                      </div>

                      {m.proofNote && (
                        <p className="ms-proof">Proof: {m.proofNote}</p>
                      )}

                      {submittable && <SubmitProof milestoneId={m.id} />}

                      {isAdmin &&
                        m.status === "SUBMITTED" &&
                        campaign.status === "FUNDED" && (
                          <ActionButton
                            url={`/api/admin/milestones/${m.id}/approve`}
                            label="Approve and release money"
                            busyLabel="Releasing..."
                          />
                        )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <aside className="detail-side">
            <section className="panel panel-gold">
              <h2>Back this campaign</h2>
              {canBack && wallet ? (
                <BackForm
                  campaignId={campaign.id}
                  remainingPaise={remaining}
                  walletPaise={wallet.balance}
                />
              ) : !user ? (
                <>
                  <p className="side-note">Log in to back this campaign.</p>
                  <Link href="/login" className="btn btn-primary">
                    Log in
                  </Link>
                </>
              ) : isOwner ? (
                <p className="side-note">This is your campaign.</p>
              ) : (
                <p className="side-note">
                  Backing is closed for this campaign.
                </p>
              )}
            </section>

            {isAdmin && campaign.status === "FUNDING" && (
              <section className="panel">
                <h2>Admin demo</h2>
                <p className="side-note">
                  End the deadline right now. If the goal is not reached, every
                  backer is refunded straight away.
                </p>
                <ActionButton
                  url={`/api/admin/campaigns/${campaign.id}/expire`}
                  label="End deadline now and refund"
                  busyLabel="Refunding..."
                  ghost
                  confirmText="End this campaign now and refund all backers?"
                />
              </section>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
