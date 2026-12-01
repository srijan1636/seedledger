import Link from "next/link";
import SignOutButton from "@/components/SignOutButton";

export default function AppNav({
  loggedIn,
  isAdmin,
}: {
  loggedIn: boolean;
  isAdmin?: boolean;
}) {
  return (
    <div className="wrap">
      <nav className="nav">
        <Link href="/" className="brand">
          Seed<span>Ledger</span>
        </Link>
        <div className="nav-actions">
          <Link href="/campaigns" className="nav-link">
            Campaigns
          </Link>
          {loggedIn && (
            <Link href="/dashboard" className="nav-link">
              Dashboard
            </Link>
          )}
          {loggedIn && (
            <Link href="/ledger" className="nav-link">
              Ledger
            </Link>
          )}
          {isAdmin && (
            <Link href="/admin" className="nav-link">
              Admin
            </Link>
          )}
          {loggedIn ? (
            <SignOutButton />
          ) : (
            <>
              <Link href="/login" className="btn">
                Log in
              </Link>
              <Link href="/signup" className="btn btn-primary">
                Get started
              </Link>
            </>
          )}
        </div>
      </nav>
    </div>
  );
}
