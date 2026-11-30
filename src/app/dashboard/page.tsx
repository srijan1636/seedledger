import "../wallet.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getOrCreateWallet } from "@/lib/services/ledger";
import { formatPaise } from "@/lib/money";
import SignOutButton from "@/components/SignOutButton";
import AddMoney from "@/components/AddMoney";

export const dynamic = "force-dynamic";

const roleText = {
  BACKER: "Backer",
  CREATOR: "Creator",
  ADMIN: "Admin",
} as const;

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const { id, name, role } = session.user;
  const wallet = await getOrCreateWallet(id);

  return (
    <div className="auth-page">
      <div className="wrap">
        <nav className="nav">
          <Link href="/" className="brand">
            Seed<span>Ledger</span>
          </Link>
          <div className="nav-actions">
            <Link href="/ledger" className="btn">
              Ledger
            </Link>
            <SignOutButton />
          </div>
        </nav>
      </div>

      <main className="wrap dash">
        <span className="tag">{roleText[role]}</span>
        <h1 className="dash-title">Hello, {name}</h1>

        <div className="dash-grid">
          <section className="panel panel-gold">
            <div className="panel-label">WALLET BALANCE</div>
            <div className="balance-value">{formatPaise(wallet.balance)}</div>
            <p className="panel-text">
              Simulated money you can use to back creators.
            </p>
            <AddMoney />
          </section>

          <section className="panel">
            <h2>Where did my money go?</h2>
            <p className="panel-text">
              Every rupee that moves is written to the ledger as a debit and a
              credit that always match. Open it to see each movement.
            </p>
            <Link href="/ledger" className="btn btn-primary">
              View my ledger
            </Link>
          </section>
        </div>
      </main>
    </div>
  );
}
