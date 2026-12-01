"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export default function SubmitProof({ milestoneId }: { milestoneId: string }) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/milestones/${milestoneId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proofNote: note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not submit proof");
        return;
      }
      setNote("");
      router.refresh();
    } catch {
      setError("Network problem. Please try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <label className="field">
        <span>Proof (for example: receipt number or video link)</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          minLength={5}
          maxLength={500}
          required
        />
      </label>
      <button
        type="submit"
        className="btn btn-sm btn-primary"
        style={{ marginTop: 12 }}
        disabled={busy}
      >
        {busy ? "Submitting..." : "Submit proof"}
      </button>
      {error && <p className="msg-err">{error}</p>}
    </form>
  );
}
