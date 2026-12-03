export type ChannelRef =
  | { kind: "id"; value: string }
  | { kind: "handle"; value: string }; // handle without the @

export type ParseResult =
  | { ok: true; ref: ChannelRef }
  | { ok: false; error: string };

const CHANNEL_ID = /^UC[0-9A-Za-z_-]{22}$/;
const HANDLE = /^[A-Za-z0-9._-]{3,30}$/;
const HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com"];

const HELP =
  "Paste your channel link (youtube.com/@yourname or youtube.com/channel/UC...) or just your @handle";

const bad = (error: string): { ok: false; error: string } => ({
  ok: false,
  error,
});

/** Works out which channel a creator means from what they pasted. */
export function parseChannelInput(input: string): ParseResult {
  const text = input.trim();
  if (!text || text.length > 200) return bad(HELP);

  if (CHANNEL_ID.test(text)) {
    return { ok: true, ref: { kind: "id", value: text } };
  }

  if (text.startsWith("@")) {
    const handle = text.slice(1);
    if (!HANDLE.test(handle)) return bad("That handle does not look right");
    return { ok: true, ref: { kind: "handle", value: handle } };
  }

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return bad(HELP);
  }
  if (!HOSTS.includes(url.hostname.toLowerCase())) return bad(HELP);

  const parts = url.pathname.split("/").filter(Boolean);
  const first = parts[0] ?? "";

  if (first.startsWith("@")) {
    const handle = first.slice(1);
    if (!HANDLE.test(handle)) return bad("That handle does not look right");
    return { ok: true, ref: { kind: "handle", value: handle } };
  }
  if (first === "channel" && CHANNEL_ID.test(parts[1] ?? "")) {
    return { ok: true, ref: { kind: "id", value: parts[1] } };
  }

  return bad(
    "That link type is not supported. Use a link with your @handle, or one that contains /channel/UC...",
  );
}

export type ChannelInfo = {
  id: string;
  title: string;
  handle: string | null;
  thumbnail: string | null;
  subscribers: number | null;
  videos: number | null;
};

export type ChannelResult =
  | { ok: true; channel: ChannelInfo }
  | { ok: false; error: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function toCount(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 2_000_000_000 ? n : null;
}

/** Reads YouTube's answer safely. Anything odd is dropped, never trusted. */
export function parseChannelResponse(json: unknown): ChannelResult {
  const root = asRecord(json);
  const items = root && Array.isArray(root.items) ? root.items : [];
  const item = asRecord(items[0]);
  if (!item) return bad("We could not find that channel");

  const id = item.id;
  if (typeof id !== "string" || !CHANNEL_ID.test(id)) {
    return bad("YouTube sent back something unexpected");
  }

  const snippet = asRecord(item.snippet);
  const title =
    snippet && typeof snippet.title === "string"
      ? snippet.title.trim().slice(0, 100)
      : "";
  if (!title) return bad("YouTube sent back something unexpected");

  const customUrl =
    snippet && typeof snippet.customUrl === "string"
      ? snippet.customUrl.trim().slice(0, 50)
      : "";

  const thumbs = snippet ? asRecord(snippet.thumbnails) : null;
  let thumbnail: string | null = null;
  for (const size of ["medium", "default", "high"]) {
    const t = thumbs ? asRecord(thumbs[size]) : null;
    if (t && typeof t.url === "string" && t.url.startsWith("https://")) {
      thumbnail = t.url.slice(0, 500);
      break;
    }
  }

  const stats = asRecord(item.statistics);
  const hidden = stats?.hiddenSubscriberCount === true;

  return {
    ok: true,
    channel: {
      id,
      title,
      handle: customUrl || null,
      thumbnail,
      subscribers: !stats || hidden ? null : toCount(stats.subscriberCount),
      videos: stats ? toCount(stats.videoCount) : null,
    },
  };
}
