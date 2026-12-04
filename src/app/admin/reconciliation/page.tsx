import "../../recon.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { ledgerHealth } from "@/lib/services/reconciliation";
import { formatPaise } from "@/lib/money";
import { formatDate } from "@/lib/campaign-view";
import AppNav from "@/components/AppNav";
import ActionButton from "@/components/ActionButton";
import ExceptionActions from "@/components/ExceptionActions";

export const dynamic = "force-dynamic";

const kindLabel = {
  UNREPORTED_PAYMENT: "Payment received, not reported",
  UNSUPPORTED_REPORT: "Reported, no payment found",
  AMOUNT_MISMATCH: "Amounts differ",
  DUPLICATE_PAYMENT: "Duplicate payment line",
} as const;

const ruleLabel = {
  EARNINGS_DROP: "Earnings dropped",
  BACKER_CONCENTRATION: "Too much in one creator",
  REPEATED_UNDERREPORTING: "Possible under-reporting",
} as const;

type Detail = {
  kind: keyof typeof kindLabel;
  reportedPaise: number | null;
  receivedPaise: number | null;
  diffPaise: number | null;
};

function describe(e: Detail): string {
  switch (e.kind) {
    case "UNREPORTED_PAYMENT":
      return `A payment of ${formatPaise(e.receivedPaise ?? 0)} arrived, but no earnings report matches it.`;
    case "UNSUPPORTED_REPORT":
      return `The creator reported ${formatPaise(e.reportedPaise ?? 0)}, but no payment was found.`;
    case "AMOUNT_MISMATCH": {
      const diff = e.diffPaise ?? 0;
      return `Reported ${formatPaise(e.reportedPaise ?? 0)}, received ${formatPaise(e.receivedPaise ?? 0)}. ${
        diff > 0
          ? "More arrived than was reported, which may mean under-reporting."
          : "Less arrived than was reported."
      } Difference ${formatPaise(Math.abs(diff))}.`;
    }
    case "DUPLICATE_PAYMENT":
      return `The same payment line of ${formatPaise(e.receivedPaise ?? 0)} appears twice on the statement.`;
    default:
      return "";
  }
}

export default async function ReconciliationPage() {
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

  const [
    latestRun,
    exceptions,
    closedCount,
    flags,
    ledger,
    earningCount,
    paymentCount,
  ] = await Promise.all([
    prisma.reconRun.findFirst({ orderBy: { createdAt: "desc" } }),
    prisma.reconException.findMany({
      where: { status: "OPEN" },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { campaign: { select: { id: true, title: true } } },
    }),
    prisma.reconException.count({ where: { status: { not: "OPEN" } } }),
    prisma.riskFlag.findMany({
      where: { status: "OPEN" },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { campaign: { select: { id: true, title: true } } },
    }),
    ledgerHealth(),
    prisma.earning.count(),
    prisma.receivedPayment.count(),
  ]);

  const userIds = new Set<string>();
  for (const f of flags) {
    userIds.add(f.subjectUserId);
    if (f.relatedUserId) userIds.add(f.relatedUserId);
  }
  const people = await prisma.user.findMany({
    where: { id: { in: [...userIds] } },
    select: { id: true, name: true },
  });
  const nameOf = new Map(people.map((p) => [p.id, p.name]));

  const matchPct =
    latestRun && latestRun.reportedCount > 0
      ? Math.floor((latestRun.matchedCount * 100) / latestRun.reportedCount)
      : null;

  return (
    <div className="auth-page cp">
      <AppNav loggedIn isAdmin />

      <main className="wrap cp-main">
        <div className="cp-head">
          <div>
            <h1 className="cp-title">Reconciliation and risk</h1>
            <p className="cp-sub">
              Compare reported earnings with payments that really arrived, check
              that the ledger adds up, and review risk flags.
            </p>
          </div>
          <Link href="/admin" className="btn">
            Back to admin
          </Link>
        </div>

        <div className="admin-stack">
          <section className="panel panel-gold">
            <h2>Run the checks</h2>
            <p className="panel-text">
              Step 1 makes a simulated payment statement (some lines exact, some
              with fees, split, duplicated or missing). Step 2 matches it
              against reported earnings. Step 3 looks for risky patterns.
            </p>
            <div className="recon-actions">
              <ActionButton
                url="/api/admin/recon/generate"
                label="1. Generate demo statement"
                busyLabel="Generating..."
                ghost
              />
              <ActionButton
                url="/api/admin/recon/run"
                label="2. Run reconciliation"
                busyLabel="Matching..."
              />
              <ActionButton
                url="/api/admin/risk/run"
                label="3. Run risk checks"
                busyLabel="Checking..."
                ghost
              />
            </div>
            <p className="small-note">
              {earningCount} earnings report(s) and {paymentCount} statement
              line(s) so far. Reports from creators with more than a few
              earnings give the best demo.
            </p>
          </section>

          <section className="panel">
            <h2>Ledger health</h2>
            <div className={`health ${ledger.ok ? "health-ok" : "health-bad"}`}>
              <div>
                <strong>{ledger.ok ? "All good." : "Problem found."}</strong>{" "}
                {ledger.accountsChecked} account(s) checked.
              </div>
              <div>
                All balances add up to{" "}
                <strong>{formatPaise(ledger.totalBalance)}</strong>
                {ledger.totalBalance === 0
                  ? " (correct)"
                  : " (should be ₹0.00)"}
                .
              </div>
              <div>
                Accounts whose balance differs from their entries:{" "}
                <strong>{ledger.drifted.length}</strong>.
              </div>
              <div>
                Transactions with unequal debits and credits:{" "}
                <strong>{ledger.unbalancedTransactions}</strong>.
              </div>
            </div>
          </section>

          <section className="panel">
            <h2>Latest reconciliation</h2>
            {!latestRun ? (
              <p className="panel-text">Nothing has been run yet.</p>
            ) : (
              <>
                <div className="recon-stats">
                  <div className="recon-stat">
                    <div className="recon-stat-label">Reports</div>
                    <div className="recon-stat-value">
                      {latestRun.reportedCount}
                    </div>
                  </div>
                  <div className="recon-stat">
                    <div className="recon-stat-label">Payment lines</div>
                    <div className="recon-stat-value">
                      {latestRun.receivedCount}
                    </div>
                  </div>
                  <div className="recon-stat">
                    <div className="recon-stat-label">Auto-matched</div>
                    <div className="recon-stat-value">
                      {latestRun.matchedCount}
                      {matchPct !== null ? ` (${matchPct}%)` : ""}
                    </div>
                  </div>
                  <div className="recon-stat">
                    <div className="recon-stat-label">Exceptions found</div>
                    <div className="recon-stat-value">
                      {latestRun.exceptionCount}
                    </div>
                  </div>
                </div>
                <p className="small-note">
                  Run on {formatDate(latestRun.createdAt)}. {closedCount}{" "}
                  exception(s) have been closed so far.
                </p>
              </>
            )}
            <h2 style={{ marginTop: 22 }}>How matching works</h2>
            <ol className="layer-list">
              <li>Duplicate payment lines are set aside and flagged.</li>
              <li>Exact amount within 3 days.</li>
              <li>Within 2% (platform fees) and within 10 days.</li>
              <li>Two or three payments that add up to one report.</li>
              <li>Nearest payment in time, but a different amount: flagged.</li>
              <li>Anything left over is flagged.</li>
            </ol>
          </section>

          <section className="panel">
            <h2>Exceptions to review ({exceptions.length})</h2>
            {exceptions.length === 0 ? (
              <p className="panel-text">Nothing to review.</p>
            ) : (
              exceptions.map((e) => (
                <div key={e.id} className="exc-item">
                  <div className="exc-main">
                    <div className="exc-title">
                      <span className="kind-pill">{kindLabel[e.kind]}</span>
                      <Link href={`/campaigns/${e.campaign.id}`}>
                        {e.campaign.title}
                      </Link>
                    </div>
                    <p className="exc-text">{describe(e)}</p>
                  </div>
                  <ExceptionActions id={e.id} />
                </div>
              ))
            )}
          </section>

          <section className="panel">
            <h2>Risk flags ({flags.length})</h2>
            {flags.length === 0 ? (
              <p className="panel-text">No open risk flags.</p>
            ) : (
              flags.map((f) => (
                <div key={f.id} className="exc-item">
                  <div className="exc-main">
                    <div className="exc-title">
                      <span className={`sev-pill sev-${f.severity}`}>
                        {f.severity}
                      </span>
                      {ruleLabel[f.rule]}
                    </div>
                    <p className="exc-text">
                      {nameOf.get(f.subjectUserId) ?? "Unknown user"}
                      {f.relatedUserId
                        ? ` → ${nameOf.get(f.relatedUserId) ?? "Unknown user"}`
                        : ""}
                      {f.campaign ? ` · ${f.campaign.title}` : ""}
                    </p>
                    <p className="exc-text">{f.message}</p>
                  </div>
                  <ActionButton
                    url={`/api/admin/risk/flags/${f.id}/review`}
                    label="Mark reviewed"
                    busyLabel="Saving..."
                    ghost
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
