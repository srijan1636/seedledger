import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { formatPaise } from "@/lib/money";
import { daysLeft, formatDate, percentFunded } from "@/lib/campaign-view";
import AppNav from "@/components/AppNav";
import ActionButton from "@/components/ActionButton";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  if (user.role !== "ADMIN") {
    return (
      <div className="auth-page cp">
        <AppNav loggedIn isAdmin={false} />
        <main className="wrap cp-main">
          <div className="panel" style={{ maxWidth: 560 }}>
            <h2>Admin only</h2>
            <p className="panel-text">This page is for the platform admin.</p>
            <Link href="/dashboard" className="btn">
              Back to dashboard
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const [waiting, raising] = await Promise.all([
    prisma.milestone.findMany({
      where: { status: "SUBMITTED" },
      orderBy: { submittedAt: "asc" },
      include: { campaign: { select: { id: true, title: true } } },
    }),
    prisma.campaign.findMany({
      where: { status: "FUNDING" },
      orderBy: { deadline: "asc" },
    }),
  ]);

  return (
    <div className="auth-page cp">
      <AppNav loggedIn isAdmin />

      <main className="wrap cp-main">
        <div className="cp-head">
          <div>
            <h1 className="cp-title">Admin</h1>
            <p className="cp-sub">
              Approve milestone proof to release escrow money, and close
              campaigns that missed their goal.
            </p>
          </div>
          <ActionButton
            url="/api/admin/close-expired"
            label="Close expired campaigns"
            busyLabel="Refunding..."
            confirmText="Close every campaign past its deadline and refund its backers?"
          />
        </div>

        <div className="admin-stack">
          <section className="panel">
            <h2>Reconciliation and risk</h2>
            <p className="panel-text">
              Match reported earnings against payments received, check the
              ledger, and review risk flags.
            </p>
            <Link href="/admin/reconciliation" className="btn btn-primary">
              Open reconciliation
            </Link>
          </section>
          <section className="panel">
            <h2>Waiting for approval</h2>
            {waiting.length === 0 ? (
              <p className="panel-text">No proof is waiting right now.</p>
            ) : (
              waiting.map((m) => (
                <div key={m.id} className="admin-item">
                  <div style={{ maxWidth: 520 }}>
                    <div className="ms-name">
                      <Link href={`/campaigns/${m.campaign.id}`}>
                        {m.campaign.title}
                      </Link>
                    </div>
                    <div className="ms-amt">
                      Milestone {m.position}: {m.title} ·{" "}
                      {formatPaise(m.amountPaise)}
                    </div>
                    {m.proofNote && (
                      <p className="ms-proof" style={{ marginTop: 10 }}>
                        Proof: {m.proofNote}
                      </p>
                    )}
                  </div>
                  <ActionButton
                    url={`/api/admin/milestones/${m.id}/approve`}
                    label="Approve and release"
                    busyLabel="Releasing..."
                  />
                </div>
              ))
            )}
          </section>

          <section className="panel">
            <h2>Raising money now</h2>
            {raising.length === 0 ? (
              <p className="panel-text">No campaigns are raising money.</p>
            ) : (
              raising.map((c) => (
                <div key={c.id} className="admin-item">
                  <div>
                    <div className="ms-name">
                      <Link href={`/campaigns/${c.id}`}>{c.title}</Link>
                    </div>
                    <div className="ms-amt">
                      {formatPaise(c.raisedPaise)} of {formatPaise(c.goalPaise)}{" "}
                      ({percentFunded(c.raisedPaise, c.goalPaise)}%) · ends{" "}
                      {formatDate(c.deadline)} · {daysLeft(c.deadline)}d left
                    </div>
                  </div>
                  <ActionButton
                    url={`/api/admin/campaigns/${c.id}/expire`}
                    label="End now and refund"
                    busyLabel="Refunding..."
                    ghost
                    confirmText="End this campaign now and refund all backers?"
                  />
                </div>
              ))
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
