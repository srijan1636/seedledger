"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export default function ExceptionActions({ id }: { id: string }) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function act(status: "RESOLVED" | "DISMISSED") {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/recon/exceptions/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, note: note.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong");
        return;
      }
      router.refresh();
    } catch {
      setError("Network problem. Please try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="exc-actions">
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note (optional)"
          maxLength={200}
        />
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={busy}
          onClick={() => act("RESOLVED")}
        >
          Resolve
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy}
          onClick={() => act("DISMISSED")}
        >
          Dismiss
        </button>
      </div>
      {error && <p className="msg-err">{error}</p>}
    </div>
  );
}
