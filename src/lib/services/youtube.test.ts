import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  afterAll,
  vi,
} from "vitest";
import { prisma } from "../prisma";
import { LedgerError } from "./ledger";
import { linkChannel, unlinkChannel } from "./youtube";

// Safety: never run these tests against the real database
if (!process.env.DATABASE_URL?.includes("seedledger_test")) {
  throw new Error("Refusing to run: DATABASE_URL is not the test database");
}

const ID_A = "UC" + "a".repeat(22);
const ID_B = "UC" + "b".repeat(22);

async function resetDb() {
  await prisma.ledgerEntry.deleteMany();
  await prisma.ledgerTransaction.deleteMany();
  await prisma.payout.deleteMany();
  await prisma.earning.deleteMany();
  await prisma.pledge.deleteMany();
  await prisma.milestone.deleteMany();
  await prisma.campaign.deleteMany();
  await prisma.account.deleteMany();
  await prisma.user.deleteMany();
}

async function makeUser(label: string, role: "BACKER" | "CREATOR" = "CREATOR") {
  return prisma.user.create({
    data: {
      email: `${label}-${Math.random().toString(36).slice(2)}@test.dev`,
      name: label,
      passwordHash: "not-a-real-hash",
      role,
    },
  });
}

function payload(id: string, title: string, handle: string) {
  return {
    items: [
      {
        id,
        snippet: {
          title,
          customUrl: handle,
          thumbnails: { medium: { url: "https://img.test/x.jpg" } },
        },
        statistics: {
          subscriberCount: "1200",
          videoCount: "34",
          hiddenSubscriberCount: false,
        },
      },
    ],
  };
}

// A pretend YouTube, so tests never call the real API
function stubYoutube(body: unknown, status = 200) {
  const fn = vi.fn(async (_url: string) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function channelOf(userId: string) {
  return prisma.user.findUniqueOrThrow({ where: { id: userId } });
}

beforeEach(async () => {
  await resetDb();
  process.env.YOUTUBE_API_KEY = "test-key";
});
afterEach(() => {
  vi.unstubAllGlobals();
});
afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

describe("linking a YouTube channel", () => {
  it("links a channel to a creator profile", async () => {
    const fn = stubYoutube(payload(ID_A, "Rohan Stories", "@rohanstories"));
    const creator = await makeUser("creator");

    await linkChannel(creator.id, "@rohanstories");

    const saved = await channelOf(creator.id);
    expect(saved.youtubeChannelId).toBe(ID_A);
    expect(saved.youtubeTitle).toBe("Rohan Stories");
    expect(saved.youtubeHandle).toBe("@rohanstories");
    expect(saved.youtubeSubs).toBe(1200);
    expect(saved.youtubeVideos).toBe(34);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(String(fn.mock.calls[0][0])).toContain("forHandle");
  });

  it("does not let a second account link the same channel", async () => {
    stubYoutube(payload(ID_A, "Rohan Stories", "@rohanstories"));
    const first = await makeUser("first");
    const second = await makeUser("second");

    await linkChannel(first.id, "@rohanstories");
    await expect(
      linkChannel(second.id, "@rohanstories"),
    ).rejects.toBeInstanceOf(LedgerError);

    expect((await channelOf(second.id)).youtubeChannelId).toBe(null);
    expect((await channelOf(first.id)).youtubeChannelId).toBe(ID_A);
  });

  it("replaces the old channel when the same creator links another", async () => {
    const creator = await makeUser("creator");

    stubYoutube(payload(ID_A, "First Channel", "@firstchannel"));
    await linkChannel(creator.id, "@firstchannel");

    stubYoutube(payload(ID_B, "Second Channel", "@secondchannel"));
    await linkChannel(creator.id, "@secondchannel");

    const saved = await channelOf(creator.id);
    expect(saved.youtubeChannelId).toBe(ID_B);
    expect(saved.youtubeTitle).toBe("Second Channel");
  });

  it("only lets creator accounts link, and does not call YouTube for others", async () => {
    const fn = stubYoutube(payload(ID_A, "Rohan Stories", "@rohanstories"));
    const backer = await makeUser("backer", "BACKER");

    await expect(
      linkChannel(backer.id, "@rohanstories"),
    ).rejects.toBeInstanceOf(LedgerError);

    expect(fn).not.toHaveBeenCalled();
    expect((await channelOf(backer.id)).youtubeChannelId).toBe(null);
  });

  it("unlinking clears the profile and frees the channel", async () => {
    stubYoutube(payload(ID_A, "Rohan Stories", "@rohanstories"));
    const first = await makeUser("first");
    const second = await makeUser("second");

    await linkChannel(first.id, "@rohanstories");
    await unlinkChannel(first.id);

    const cleared = await channelOf(first.id);
    expect(cleared.youtubeChannelId).toBe(null);
    expect(cleared.youtubeTitle).toBe(null);
    expect(cleared.youtubeSubs).toBe(null);

    await linkChannel(second.id, "@rohanstories");
    expect((await channelOf(second.id)).youtubeChannelId).toBe(ID_A);
  });

  it("rejects clearly when the server has no YouTube key", async () => {
    const fn = stubYoutube(payload(ID_A, "Rohan Stories", "@rohanstories"));
    delete process.env.YOUTUBE_API_KEY;
    const creator = await makeUser("creator");

    await expect(
      linkChannel(creator.id, "@rohanstories"),
    ).rejects.toBeInstanceOf(LedgerError);
    expect(fn).not.toHaveBeenCalled();
  });

  it("stores nothing when YouTube finds no channel or fails", async () => {
    const creator = await makeUser("creator");

    stubYoutube({ items: [] });
    await expect(linkChannel(creator.id, "@nobodyhere")).rejects.toBeInstanceOf(
      LedgerError,
    );

    stubYoutube({ error: { message: "quota" } }, 403);
    await expect(linkChannel(creator.id, "@nobodyhere")).rejects.toBeInstanceOf(
      LedgerError,
    );

    expect((await channelOf(creator.id)).youtubeChannelId).toBe(null);
  });
});
