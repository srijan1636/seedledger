import { describe, it, expect } from "vitest";
import { parseChannelInput, parseChannelResponse } from "./youtube";

const ID = "UC" + "a".repeat(22);

describe("parseChannelInput", () => {
  it("accepts a channel id", () => {
    expect(parseChannelInput(ID)).toEqual({
      ok: true,
      ref: { kind: "id", value: ID },
    });
  });

  it("accepts a plain @handle", () => {
    expect(parseChannelInput("@my_channel")).toEqual({
      ok: true,
      ref: { kind: "handle", value: "my_channel" },
    });
  });

  it("accepts a handle link, with or without https and extra path", () => {
    const want = { ok: true, ref: { kind: "handle", value: "my_channel" } };
    expect(parseChannelInput("https://www.youtube.com/@my_channel")).toEqual(
      want,
    );
    expect(parseChannelInput("youtube.com/@my_channel/videos?x=1")).toEqual(
      want,
    );
  });

  it("accepts a channel link", () => {
    expect(parseChannelInput(`https://www.youtube.com/channel/${ID}`)).toEqual({
      ok: true,
      ref: { kind: "id", value: ID },
    });
  });

  it("rejects other websites", () => {
    expect(parseChannelInput("https://example.com/@abc").ok).toBe(false);
    expect(parseChannelInput("https://youtube.com.evil.com/@abc").ok).toBe(
      false,
    );
  });

  it("rejects YouTube links that are not a channel", () => {
    expect(parseChannelInput("https://www.youtube.com/watch?v=abc").ok).toBe(
      false,
    );
    expect(parseChannelInput("https://www.youtube.com/c/somename").ok).toBe(
      false,
    );
    expect(parseChannelInput("https://www.youtube.com/user/somename").ok).toBe(
      false,
    );
  });

  it("rejects empty or junk input", () => {
    expect(parseChannelInput("").ok).toBe(false);
    expect(parseChannelInput("   ").ok).toBe(false);
    expect(parseChannelInput("@a").ok).toBe(false);
    expect(parseChannelInput("hello world").ok).toBe(false);
  });
});

const item = (over: Record<string, unknown> = {}) => ({
  items: [
    {
      id: ID,
      snippet: {
        title: "Rohan Stories",
        customUrl: "@rohanstories",
        thumbnails: { medium: { url: "https://img.test/a.jpg" } },
      },
      statistics: {
        subscriberCount: "1200",
        videoCount: "34",
        hiddenSubscriberCount: false,
      },
      ...over,
    },
  ],
});

describe("parseChannelResponse", () => {
  it("reads a normal channel", () => {
    expect(parseChannelResponse(item())).toEqual({
      ok: true,
      channel: {
        id: ID,
        title: "Rohan Stories",
        handle: "@rohanstories",
        thumbnail: "https://img.test/a.jpg",
        subscribers: 1200,
        videos: 34,
      },
    });
  });

  it("leaves subscribers empty when the channel hides them", () => {
    const hidden = item({
      statistics: {
        subscriberCount: "0",
        videoCount: "5",
        hiddenSubscriberCount: true,
      },
    });
    const result = parseChannelResponse(hidden);
    expect(result.ok && result.channel.subscribers).toBe(null);
    expect(result.ok && result.channel.videos).toBe(5);
  });

  it("reports a missing channel", () => {
    expect(parseChannelResponse({ items: [] }).ok).toBe(false);
    expect(parseChannelResponse({}).ok).toBe(false);
    expect(parseChannelResponse(null).ok).toBe(false);
  });

  it("drops a thumbnail that is not https", () => {
    const result = parseChannelResponse(
      item({
        snippet: {
          title: "Rohan Stories",
          thumbnails: { medium: { url: "http://img.test/a.jpg" } },
        },
      }),
    );
    expect(result.ok && result.channel.thumbnail).toBe(null);
  });

  it("rejects a response with a wrong channel id", () => {
    expect(parseChannelResponse(item({ id: "not-a-channel-id" })).ok).toBe(
      false,
    );
  });
});
