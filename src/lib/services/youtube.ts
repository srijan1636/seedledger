import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import {
  parseChannelInput,
  parseChannelResponse,
  type ChannelInfo,
} from "../engine/youtube";
import { LedgerError } from "./ledger";

const ENDPOINT = "https://www.googleapis.com/youtube/v3/channels";

/** Looks a channel up on YouTube. The key stays on the server. */
export async function fetchChannel(input: string): Promise<ChannelInfo> {
  const parsed = parseChannelInput(input);
  if (!parsed.ok) throw new LedgerError(parsed.error);

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new LedgerError("YouTube linking is not set up on this server yet");
  }

  const params = new URLSearchParams({
    part: "snippet,statistics",
    key: apiKey,
  });
  if (parsed.ref.kind === "id") params.set("id", parsed.ref.value);
  else params.set("forHandle", `@${parsed.ref.value}`);

  let res: Response;
  try {
    res = await fetch(`${ENDPOINT}?${params.toString()}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new LedgerError("Could not reach YouTube. Please try again.");
  }

  if (!res.ok) {
    console.error("YouTube API error, status", res.status);
    throw new LedgerError(
      "YouTube is not available right now. Please try again later.",
    );
  }

  const json: unknown = await res.json().catch(() => null);
  const result = parseChannelResponse(json);
  if (!result.ok) throw new LedgerError(result.error);
  return result.channel;
}

/** A creator links a channel to their profile. No admin approval needed. */
export async function linkChannel(userId: string, input: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  if (!user || user.role !== "CREATOR") {
    throw new LedgerError("Only creator accounts can link a YouTube channel");
  }

  const channel = await fetchChannel(input);

  try {
    await prisma.user.update({
      where: { id: userId },
      data: {
        youtubeChannelId: channel.id,
        youtubeTitle: channel.title,
        youtubeHandle: channel.handle,
        youtubeThumb: channel.thumbnail,
        youtubeSubs: channel.subscribers,
        youtubeVideos: channel.videos,
        youtubeLinkedAt: new Date(),
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new LedgerError(
        "This channel is already linked to another account",
      );
    }
    throw err;
  }
  return channel;
}

export async function unlinkChannel(userId: string) {
  await prisma.user.update({
    where: { id: userId },
    data: {
      youtubeChannelId: null,
      youtubeTitle: null,
      youtubeHandle: null,
      youtubeThumb: null,
      youtubeSubs: null,
      youtubeVideos: null,
      youtubeLinkedAt: null,
    },
  });
}
