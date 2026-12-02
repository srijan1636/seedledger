"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatPaise } from "@/lib/money";

export default function EarningsForm({
  sharePercent,
  campaignId,
  walletPaise,
}: {
  sharePercent: number;
  campaignId: string;
  walletPaise: number;
}) {
  const router = useRouter();
  const inFlight = useRef(false);
  // Keeps the key of an unfinished attempt, so a retry can never pay twice
  const pending = useRef<{ sig: string; key: string } | null>(null);
  const [rupees, setRupees] = useState("20000");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const earnedNum = Number(rupees);
  const valid = Number.isInteger(earnedNum) && earnedNum >= 100;
  // Share in paise: rupees x 100 paise x percent / 100 = rupees x percent
  const previewShare = valid ? earnedNum * sharePercent : 0;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;

    if (!valid) {
      setError("Enter a whole number of rupees, at least ₹100");
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setMessage("");
    setError("");

    const sig = `${earnedNum}|${note}`;
    if (!pending.current || pending.current.sig !== sig) {
      pending.current = { sig, key: crypto.randomUUID() };
    }

    try {
      const res = await fetch(`/api/campaigns/${campaignId}/earnings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": pending.current.key,
        },
        body: JSON.stringify({
          earnedRupees: earnedNum,
          note: note.trim() ? note.trim() : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "Could not report earnings");
        if (res.status >= 400 && res.status < 500) pending.current = null;
        return;
      }

      pending.current = null;
      const paid = formatPaise(data.paidPaise);
      setMessage(
        data.paidPaise === data.sharePaise
          ? `Reported. Backers received ${paid}.`
          : `Reported. Backers received ${paid}. The rest was not paid because backers reached their cap.`,
      );
      setNote("");
      router.refresh();
    } catch {
      setError(
        "Network problem. Tap again to retry. Backers will not be paid twice.",
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="earn-form" onSubmit={submit}>
      <label className="field">
        <span>Earnings to report (₹)</span>
        <input
          type="number"
          min={100}
          step={1}
          value={rupees}
          onChange={(e) => setRupees(e.target.value)}
          required
        />
      </label>

      <label className="field" style={{ marginTop: 14 }}>
        <span>Note (optional, for example: March ad revenue)</span>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={200}
        />
      </label>

      <p className="small-note">
        Backers' share ({sharePercent}%): {formatPaise(previewShare)} · Your
        wallet: {formatPaise(walletPaise)}
      </p>
      <p className="small-note">
        The share comes from your wallet. Use the + buttons on your dashboard to
        add simulated income.
      </p>

      <button
        type="submit"
        className="btn btn-primary auth-submit"
        style={{ marginTop: 16 }}
        disabled={busy}
      >
        {busy ? "Reporting..." : "Report earnings and pay backers"}
      </button>

      {message && <p className="msg-ok">{message}</p>}
      {error && <p className="msg-err">{error}</p>}
    </form>
  );
}
