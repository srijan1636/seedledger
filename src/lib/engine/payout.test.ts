import { describe, it, expect } from "vitest";
import {
  EARNINGS,
  capFor,
  checkEarningsReport,
  shareOf,
  splitPayout,
  type EarningsState,
} from "./payout";

describe("splitPayout", () => {
  it("splits in proportion to what each backer put in", () => {
    const result = splitPayout(1000, [
      { id: "a", pledged: 100, room: 1_000_000 },
      { id: "b", pledged: 200, room: 1_000_000 },
      { id: "c", pledged: 700, room: 1_000_000 },
    ]);
    expect(result.payouts).toEqual({ a: 100, b: 200, c: 700 });
    expect(result.distributed).toBe(1000);
    expect(result.unallocated).toBe(0);
  });

  it("splits ₹100 among 3 equal backers and the extra paise goes to the first", () => {
    const result = splitPayout(10_000, [
      { id: "a", pledged: 100, room: 1_000_000 },
      { id: "b", pledged: 100, room: 1_000_000 },
      { id: "c", pledged: 100, room: 1_000_000 },
    ]);
    expect(result.payouts).toEqual({ a: 3334, b: 3333, c: 3333 });
  });

  it("always adds up exactly and never passes a cap (300 random cases)", () => {
    let seed = 12345;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < 300; i++) {
      const count = 1 + Math.floor(rand() * 6);
      const backers = Array.from({ length: count }, (_, k) => {
        const pledged = 1 + Math.floor(rand() * 100_000);
        const room = Math.floor(rand() * (pledged * 2 + 1));
        return { id: `b${k}`, pledged, room };
      });
      const amount = Math.floor(rand() * 2_000_000);

      const result = splitPayout(amount, backers);
      const paid = Object.values(result.payouts).reduce((s, v) => s + v, 0);
      const totalRoom = backers.reduce((s, b) => s + b.room, 0);

      expect(paid).toBe(result.distributed);
      expect(result.distributed + result.unallocated).toBe(amount);
      expect(result.distributed).toBe(Math.min(amount, totalRoom));
      for (const b of backers) {
        const got = result.payouts[b.id];
        expect(Number.isInteger(got)).toBe(true);
        expect(got).toBeGreaterThanOrEqual(0);
        expect(got).toBeLessThanOrEqual(b.room);
      }
    }
  });

  it("gives what a capped backer cannot take to the others", () => {
    const result = splitPayout(500, [
      { id: "a", pledged: 100, room: 10 },
      { id: "b", pledged: 100, room: 1000 },
    ]);
    expect(result.payouts).toEqual({ a: 10, b: 490 });
    expect(result.unallocated).toBe(0);
  });

  it("returns the unallocated rest when everyone is capped", () => {
    const result = splitPayout(100, [
      { id: "a", pledged: 100, room: 10 },
      { id: "b", pledged: 100, room: 20 },
    ]);
    expect(result.payouts).toEqual({ a: 10, b: 20 });
    expect(result.distributed).toBe(30);
    expect(result.unallocated).toBe(70);
  });

  it("handles zero amounts and no backers", () => {
    expect(
      splitPayout(0, [{ id: "a", pledged: 100, room: 50 }]).payouts,
    ).toEqual({ a: 0 });
    const none = splitPayout(500, []);
    expect(none.distributed).toBe(0);
    expect(none.unallocated).toBe(500);
  });

  it("rejects decimals and invalid backers", () => {
    expect(() =>
      splitPayout(10.5, [{ id: "a", pledged: 100, room: 50 }]),
    ).toThrow();
    expect(() =>
      splitPayout(10, [{ id: "a", pledged: 0, room: 50 }]),
    ).toThrow();
    expect(() =>
      splitPayout(10, [
        { id: "a", pledged: 100, room: 50 },
        { id: "a", pledged: 100, room: 50 },
      ]),
    ).toThrow();
  });
});

describe("capFor and shareOf", () => {
  it("round down to whole paise", () => {
    expect(capFor(200_000, 150)).toBe(300_000);
    expect(capFor(333, 150)).toBe(499);
    expect(shareOf(2_000_000, 10)).toBe(200_000);
    expect(shareOf(33_333, 10)).toBe(3_333);
  });
});

const live: EarningsState = {
  status: "LIVE",
  liveAtMs: 0,
  shareMonths: 24,
  nowMs: 10 * 86_400_000,
  earned: 200_000,
};

describe("checkEarningsReport", () => {
  it("accepts a report on a live campaign inside the sharing period", () => {
    expect(checkEarningsReport(live)).toEqual({ ok: true });
  });

  it("rejects a campaign that is not live", () => {
    expect(checkEarningsReport({ ...live, status: "FUNDED" }).ok).toBe(false);
    expect(checkEarningsReport({ ...live, status: "FAILED" }).ok).toBe(false);
  });

  it("rejects a report after the sharing period", () => {
    const afterEnd = 24 * EARNINGS.monthMs + 1;
    expect(checkEarningsReport({ ...live, nowMs: afterEnd }).ok).toBe(false);
    expect(
      checkEarningsReport({ ...live, nowMs: 24 * EARNINGS.monthMs }).ok,
    ).toBe(true);
  });

  it("rejects amounts outside the allowed range", () => {
    expect(checkEarningsReport({ ...live, earned: 5_000 }).ok).toBe(false);
    expect(checkEarningsReport({ ...live, earned: 200_000_000 }).ok).toBe(
      false,
    );
    expect(checkEarningsReport({ ...live, earned: 20_000.5 }).ok).toBe(false);
  });
});
