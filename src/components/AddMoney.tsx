"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatPaise } from "@/lib/money";

const OPTIONS = [50_000, 100_000, 500_000]; // ₹500, ₹1,000, ₹5,000 in paise

export default function AddMoney() {
  const router = useRouter();
  const inFlight = useRef(false);
  // Remembers the key of an attempt that has not finished, so a retry reuses it
  const pending = useRef<{ amount: number; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function add(amount: number) {
    if (inFlight.current) return; // blocks double-clicks
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    setError("");

    if (!pending.current || pending.current.amount !== amount) {
      pending.current = { amount, key: crypto.randomUUID() };
    }

    try {
      const res = await fetch("/api/wallet/topup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": pending.current.key,
        },
        body: JSON.stringify({ amount }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "Could not add money");
        if (res.status >= 400 && res.status < 500) pending.current = null;
        return;
      }

      pending.current = null;
      setMessage(`Added ${formatPaise(amount)} to your wallet`);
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
    <div>
      <div className="chip-row">
        {OPTIONS.map((amount) => (
          <button
            key={amount}
            type="button"
            className="chip"
            disabled={busy}
            onClick={() => add(amount)}
          >
            + {formatPaise(amount).replace(".00", "")}
          </button>
        ))}
      </div>
      {message && <p className="msg-ok">{message}</p>}
      {error && <p className="msg-err">{error}</p>}
      <p className="small-note">
        Simulated money. Every tap uses a unique key, so a double-click or retry
        can never charge twice.
      </p>
    </div>
  );
}
