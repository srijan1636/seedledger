"use client";

import { useRef, useState, type SyntheticEvent } from "react";
import { useRouter } from "next/navigation";
import "../app/youtube.css";

export type LinkedChannel = {
  id: string;
  title: string;
  handle: string | null;
  thumb: string | null;
  subs: number | null;
  videos: number | null;
};

function compact(n: number) {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
}

export default function YoutubeLink({
  linked,
}: {
  linked: LinkedChannel | null;
}) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function link(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const res = await fetch("/api/profile/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not link the channel");
        return;
      }
      setText("");
      setMessage(`Linked ${data.channel.title}`);
      router.refresh();
    } catch {
      setError("Network problem. Please try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function unlink() {
    if (inFlight.current) return;
    if (
      !window.confirm("Remove the linked YouTube channel from your profile?")
    ) {
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const res = await fetch("/api/profile/youtube", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not remove the channel");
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
      {linked && (
        <div className="yt-card">
          {linked.thumb && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className="yt-thumb"
              src={linked.thumb}
              alt=""
              referrerPolicy="no-referrer"
            />
          )}
          <div className="yt-body">
            <div className="yt-name">
              <a
                href={`https://www.youtube.com/channel/${linked.id}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {linked.title}
              </a>
            </div>
            <div className="yt-meta">
              {linked.handle ? `${linked.handle} · ` : ""}
              {linked.subs !== null
                ? `${compact(linked.subs)} subscribers · `
                : ""}
              {linked.videos !== null ? `${compact(linked.videos)} videos` : ""}
            </div>
          </div>
        </div>
      )}

      <form className="yt-form" onSubmit={link}>
        <label className="field">
          <span>
            {linked ? "Link a different channel" : "Channel link or @handle"}
          </span>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="@yourchannel or youtube.com/@yourchannel"
            maxLength={200}
            required
          />
        </label>
        <button
          type="submit"
          className="btn btn-sm btn-primary"
          disabled={busy}
        >
          {busy ? "Checking..." : "Link channel"}
        </button>
      </form>

      {linked && (
        <div className="yt-actions">
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={unlink}
          >
            Remove channel
          </button>
        </div>
      )}

      {message && <p className="msg-ok">{message}</p>}
      {error && <p className="msg-err">{error}</p>}
      <p className="yt-note">
        Backers will see this channel on your campaigns.
      </p>
    </div>
  );
}
