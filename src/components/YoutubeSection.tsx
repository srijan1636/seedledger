import "../app/youtube.css";
import { prisma } from "@/lib/prisma";
import YoutubeLink from "@/components/YoutubeLink";

export default async function YoutubeSection({ userId }: { userId: string }) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      youtubeChannelId: true,
      youtubeTitle: true,
      youtubeHandle: true,
      youtubeThumb: true,
      youtubeSubs: true,
      youtubeVideos: true,
    },
  });

  const linked =
    user && user.youtubeChannelId && user.youtubeTitle
      ? {
          id: user.youtubeChannelId,
          title: user.youtubeTitle,
          handle: user.youtubeHandle,
          thumb: user.youtubeThumb,
          subs: user.youtubeSubs,
          videos: user.youtubeVideos,
        }
      : null;

  return (
    <section className="panel">
      <h2>Your YouTube channel</h2>
      <p className="panel-text">
        Link your channel so backers can see who you are. Anyone can link
        straight away, with no approval needed.
      </p>
      <YoutubeLink linked={linked} />
    </section>
  );
}
