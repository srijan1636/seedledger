import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { SignOutButton } from "@/components/SignOutButton";

const roleText = {
  BACKER: "Backer",
  CREATOR: "Creator",
  ADMIN: "Admin",
} as const;

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const { name, email, role } = session.user;

  return (
    <div className="auth-page">
      <div className="wrap">
        <nav className="nav">
          <Link href="/" className="brand">
            Seed<span>Ledger</span>
          </Link>
          <SignOutButton />
        </nav>
      </div>

      <main className="wrap dash">
        <span className="tag">{roleText[role]}</span>
        <h1 className="dash-title">Hello, {name}</h1>
        <p className="lead">
          You are logged in as {email}. Your wallet, campaigns and ledger will
          appear here as we build them.
        </p>
      </main>
    </div>
  );
}
