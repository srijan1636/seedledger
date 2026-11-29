"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";

type Role = "BACKER" | "CREATOR";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("BACKER");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, role }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not sign up");
        return;
      }

      const login = await signIn("credentials", {
        redirect: false,
        email,
        password,
      });
      if (login?.error) {
        router.push("/login");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="wrap">
        <nav className="nav">
          <Link href="/" className="brand">
            Seed<span>Ledger</span>
          </Link>
          <Link href="/login" className="btn">
            Log in
          </Link>
        </nav>
      </div>

      <main className="auth-main">
        <form className="auth-card" onSubmit={onSubmit}>
          <h1>Create your account</h1>
          <p className="auth-sub">Simulated money only. No real payments.</p>

          <div className="role-row">
            <button
              type="button"
              className={`role-btn ${role === "BACKER" ? "active" : ""}`}
              onClick={() => setRole("BACKER")}
            >
              I want to back creators
            </button>
            <button
              type="button"
              className={`role-btn ${role === "CREATOR" ? "active" : ""}`}
              onClick={() => setRole("CREATOR")}
            >
              I am a creator
            </button>
          </div>

          <label className="field">
            <span>Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              autoComplete="name"
            />
          </label>

          <label className="field">
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </label>

          <label className="field">
            <span>Password (at least 8 characters)</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </label>

          {error && <p className="error-text">{error}</p>}

          <button
            type="submit"
            className="btn btn-primary auth-submit"
            disabled={loading}
          >
            {loading ? "Creating account..." : "Create account"}
          </button>

          <p className="auth-switch">
            Already have an account? <Link href="/login">Log in</Link>
          </p>
        </form>
      </main>
    </div>
  );
}
