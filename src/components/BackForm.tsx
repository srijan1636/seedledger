"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatPaise } from "@/lib/money";

export default function BackForm({
  campaignId,
  remainingPaise,
  walletPaise,
}: {
  campaignId: string;
  remainingPaise: number;
  walletPaise: number;
}) {
  const router = useRouter();
  const inFlight = useRef(false);
  // Keeps the key of an unfinished attempt, so a retry can never charge twice
  const pending = useRef<{ amount: number; key: string } | null>(null);
  const [rupees, setRupees] = useState("500");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const remainingRupees = Math.floor(remainingPaise / 100);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;

    const value = Number(rupees);
    if (!Number.isInteger(value) || value < 100) {
      setError("Enter a whole number of rupees, at least ₹100");
      return;
    }
    const amount = value * 100;

    inFlight.current = true;
    setBusy(true);
    setMessage("");
    setError("");

    if (!pending.current || pending.current.amount !== amount) {
      pending.current = { amount, key: crypto.randomUUID() };
    }

    try {
      const res = await fetch(`/api/campaigns/${campaignId}/back`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": pending.current.key,
        },
        body: JSON.stringify({ amount }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "Could not back this campaign");
        if (res.status >= 400 && res.status < 500) pending.current = null;
        return;
      }

      pending.current = null;
      setMessage(`You backed this campaign with ${formatPaise(amount)}`);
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

  return (
    <form onSubmit={submit}>
      <label className="field">
        <span>Amount to back (₹)</span>
        <input
          type="number"
          min={100}
          step={1}
          value={rupees}
          onChange={(e) => setRupees(e.target.value)}
          required
        />
      </label>

      <div className="chip-row">
        <button type="button" className="chip" onClick={() => setRupees("500")}>
          ₹500
        </button>
        <button
          type="button"
          className="chip"
          onClick={() => setRupees("1000")}
        >
          ₹1,000
        </button>
        <button
          type="button"
          className="chip"
          onClick={() => setRupees(String(remainingRupees))}
        >
          All that is left
        </button>
      </div>

      <p className="small-note">
        Your wallet: {formatPaise(walletPaise)} · Still needed:{" "}
        {formatPaise(remainingPaise)}
      </p>

      <button
        type="submit"
        className="btn btn-primary auth-submit"
        style={{ marginTop: 16 }}
        disabled={busy}
      >
        {busy ? "Backing..." : "Back this campaign"}
      </button>

      {message && <p className="msg-ok">{message}</p>}
      {error && <p className="msg-err">{error}</p>}
    </form>
  );
}
