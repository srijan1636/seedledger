"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  url: string;
  label: string;
  busyLabel?: string;
  ghost?: boolean;
  confirmText?: string;
};

export default function ActionButton({
  url,
  label,
  busyLabel,
  ghost,
  confirmText,
}: Props) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function run() {
    if (inFlight.current) return;
    if (confirmText && !window.confirm(confirmText)) return;

    inFlight.current = true;
    setBusy(true);
    setError("");
    setDone("");
    try {
      const res = await fetch(url, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong");
        return;
      }
      setDone(data.message ?? "Done");
      router.refresh();
    } catch {
      setError("Network problem. Please try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="action-wrap">
      <button
        type="button"
        className={`btn btn-sm ${ghost ? "" : "btn-primary"}`}
        disabled={busy}
        onClick={run}
      >
        {busy ? (busyLabel ?? "Working...") : label}
      </button>
      {done && <p className="msg-ok">{done}</p>}
      {error && <p className="msg-err">{error}</p>}
    </div>
  );
}
