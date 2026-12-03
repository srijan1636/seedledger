import "../app/youtube.css";
import { prisma } from "@/lib/prisma";

function compact(n: number) {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
}

export default async function CreatorChannel({
  creatorId,
}: {
  creatorId: string;
}) {
  const c = await prisma.user.findUnique({
    where: { id: creatorId },
    select: {
      youtubeChannelId: true,
      youtubeTitle: true,
      youtubeHandle: true,
      youtubeThumb: true,
      youtubeSubs: true,
      youtubeVideos: true,
    },
  });
  if (!c || !c.youtubeChannelId || !c.youtubeTitle) return null;

  return (
    <div>
      <div className="yt-card">
        {c.youtubeThumb && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="yt-thumb"
            src={c.youtubeThumb}
            alt=""
            referrerPolicy="no-referrer"
          />
        )}
        <div className="yt-body">
          <div className="yt-name">
            <a
              href={`https://www.youtube.com/channel/${c.youtubeChannelId}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {c.youtubeTitle}
            </a>
          </div>
          <div className="yt-meta">
            {c.youtubeHandle ? `${c.youtubeHandle} · ` : ""}
            {c.youtubeSubs !== null
              ? `${compact(c.youtubeSubs)} subscribers · `
              : ""}
            {c.youtubeVideos !== null
              ? `${compact(c.youtubeVideos)} videos`
              : ""}
          </div>
        </div>
      </div>
      <p className="yt-note">
        Linked by the creator. Ownership is not verified.
      </p>
    </div>
  );
}
