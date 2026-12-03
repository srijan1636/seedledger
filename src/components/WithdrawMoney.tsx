"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatPaise } from "@/lib/money";

export default function WithdrawMoney({
  balancePaise,
}: {
  balancePaise: number;
}) {
  const router = useRouter();
  const inFlight = useRef(false);
  // Keeps the key of an unfinished attempt, so a retry can never withdraw twice
  const pending = useRef<{ amount: number; key: string } | null>(null);
  const [rupees, setRupees] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function withdraw(amount: number) {
    if (inFlight.current) return;
    setMessage("");
    setError("");

    if (!Number.isSafeInteger(amount) || amount < 100) {
      setError("The smallest withdrawal is ₹1");
      return;
    }
    if (amount > balancePaise) {
      setError("That is more than your wallet balance");
      return;
    }

    inFlight.current = true;
    setBusy(true);

    if (!pending.current || pending.current.amount !== amount) {
      pending.current = { amount, key: crypto.randomUUID() };
    }

    try {
      const res = await fetch("/api/wallet/withdraw", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": pending.current.key,
        },
        body: JSON.stringify({ amount }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "Could not withdraw");
        if (res.status >= 400 && res.status < 500) pending.current = null;
        return;
      }

      pending.current = null;
      setRupees("");
      setMessage(`Withdrew ${formatPaise(amount)} from your wallet`);
      router.refresh();
    } catch {
      setError(
        "Network problem. Tap again to retry. You will not be charged twice.",
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = Number(rupees);
    if (!Number.isInteger(value) || value < 1) {
      setError("Enter a whole number of rupees, at least ₹1");
      return;
    }
    withdraw(value * 100);
  }

  return (
    <div
      style={{
        marginTop: 24,
        paddingTop: 20,
        borderTop: "1px solid var(--line)",
      }}
    >
      <div className="panel-label">TAKE MONEY OUT</div>

      <form
        onSubmit={onSubmit}
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          gap: 10,
          marginTop: 12,
        }}
      >
        <label className="field" style={{ flex: "1 1 160px" }}>
          <span>Amount (₹)</span>
          <input
            type="number"
            min={1}
            step={1}
            value={rupees}
            onChange={(e) => setRupees(e.target.value)}
            placeholder="500"
          />
        </label>
        <button
          type="submit"
          className="btn btn-sm"
          disabled={busy || balancePaise < 100}
        >
          {busy ? "Withdrawing..." : "Withdraw"}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy || balancePaise < 100}
          onClick={() => withdraw(balancePaise)}
        >
          Withdraw all
        </button>
      </form>

      {message && <p className="msg-ok">{message}</p>}
      {error && <p className="msg-err">{error}</p>}
      <p className="small-note">
        Sends money from your wallet back to the simulated bank. Money held in a
        campaign's escrow cannot be withdrawn.
      </p>
    </div>
  );
}
