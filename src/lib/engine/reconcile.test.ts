import { describe, it, expect } from "vitest";
import { RECON, reconcile, type Received, type Reported } from "./reconcile";

const D = RECON.dayMs;

const rep = (
  id: string,
  amount: number,
  day: number,
  campaignId = "c1",
): Reported => ({ id, campaignId, amount, at: day * D });

const pay = (
  id: string,
  amount: number,
  day: number,
  ref: string | null = null,
  campaignId = "c1",
): Received => ({ id, campaignId, amount, at: day * D, ref });

describe("reconcile", () => {
  it("matches an exact amount within 3 days", () => {
    const result = reconcile([rep("r1", 10_000, 10)], [pay("p1", 10_000, 8)]);
    expect(result.matches).toEqual([
      { reportedId: "r1", receivedIds: ["p1"], layer: "EXACT", diff: 0 },
    ]);
    expect(result.issues).toEqual([]);
  });

  it("never matches across different campaigns", () => {
    const result = reconcile(
      [rep("r1", 10_000, 10, "c1")],
      [pay("p1", 10_000, 10, null, "c2")],
    );
    expect(result.matches).toHaveLength(0);
    const kinds = result.issues.map((i) => i.kind).sort();
    expect(kinds).toEqual(["UNREPORTED_PAYMENT", "UNSUPPORTED_REPORT"]);
  });

  it("matches within 2% when a platform fee was taken", () => {
    const result = reconcile([rep("r1", 100_000, 10)], [pay("p1", 98_500, 7)]);
    expect(result.matches).toEqual([
      {
        reportedId: "r1",
        receivedIds: ["p1"],
        layer: "TOLERANCE",
        diff: -1_500,
      },
    ]);
    expect(result.issues).toEqual([]);
  });

  it("matches one report to two payments that add up", () => {
    const result = reconcile(
      [rep("r1", 100_000, 10)],
      [pay("p1", 60_000, 8), pay("p2", 40_000, 9)],
    );
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].layer).toBe("GROUPED");
    expect([...result.matches[0].receivedIds].sort()).toEqual(["p1", "p2"]);
    expect(result.matches[0].diff).toBe(0);
    expect(result.issues).toEqual([]);
  });

  it("matches one report to three payments that add up", () => {
    const result = reconcile(
      [rep("r1", 100_000, 10)],
      [pay("p1", 50_000, 8), pay("p2", 30_000, 9), pay("p3", 20_000, 7)],
    );
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].layer).toBe("GROUPED");
    expect(result.matches[0].receivedIds).toHaveLength(3);
    expect(result.issues).toEqual([]);
  });

  it("flags more money arriving than was reported (possible under-reporting)", () => {
    const result = reconcile([rep("r1", 100_000, 10)], [pay("p1", 120_000, 9)]);
    expect(result.matches).toHaveLength(0);
    expect(result.issues).toEqual([
      {
        kind: "AMOUNT_MISMATCH",
        campaignId: "c1",
        reportedId: "r1",
        receivedIds: ["p1"],
        reported: 100_000,
        received: 120_000,
        diff: 20_000,
      },
    ]);
  });

  it("flags less money arriving than was reported", () => {
    const result = reconcile([rep("r1", 100_000, 10)], [pay("p1", 70_000, 9)]);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].kind).toBe("AMOUNT_MISMATCH");
    expect(result.issues[0].diff).toBe(-30_000);
  });

  it("flags a report with no payment", () => {
    const result = reconcile([rep("r1", 50_000, 10)], []);
    expect(result.issues).toEqual([
      {
        kind: "UNSUPPORTED_REPORT",
        campaignId: "c1",
        reportedId: "r1",
        receivedIds: [],
        reported: 50_000,
        received: null,
        diff: null,
      },
    ]);
  });

  it("flags a payment with no report", () => {
    const result = reconcile([], [pay("p1", 50_000, 10)]);
    expect(result.issues).toEqual([
      {
        kind: "UNREPORTED_PAYMENT",
        campaignId: "c1",
        reportedId: null,
        receivedIds: ["p1"],
        reported: null,
        received: 50_000,
        diff: null,
      },
    ]);
  });

  it("flags a duplicate payment line and leaves it out of matching", () => {
    const result = reconcile(
      [rep("r1", 100_000, 10)],
      [pay("p1", 100_000, 9, "STMT-A"), pay("p2", 100_000, 9, "STMT-A")],
    );
    expect(result.matches).toEqual([
      { reportedId: "r1", receivedIds: ["p1"], layer: "EXACT", diff: 0 },
    ]);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].kind).toBe("DUPLICATE_PAYMENT");
    expect(result.issues[0].receivedIds).toEqual(["p2"]);
  });

  it("gives exact matches priority over looser ones", () => {
    // p1 is the exact payment for r2, but it is also within 2% of r1.
    const result = reconcile(
      [rep("r1", 100_000, 10), rep("r2", 101_000, 10)],
      [pay("p1", 101_000, 10), pay("p2", 99_000, 10)],
    );
    const forR1 = result.matches.find((m) => m.reportedId === "r1");
    const forR2 = result.matches.find((m) => m.reportedId === "r2");
    expect(forR2).toMatchObject({ receivedIds: ["p1"], layer: "EXACT" });
    expect(forR1).toMatchObject({ receivedIds: ["p2"], layer: "TOLERANCE" });
    expect(result.issues).toEqual([]);
  });

  it("gives the same answer whatever order the input arrives in", () => {
    const reports = [
      rep("r1", 100_000, 10),
      rep("r2", 80_000, 40),
      rep("r3", 55_000, 70),
    ];
    const payments = [
      pay("p1", 100_000, 9),
      pay("p2", 60_000, 38),
      pay("p3", 20_000, 39),
      pay("p4", 30_000, 70),
    ];
    const forward = reconcile(reports, payments);
    const backward = reconcile([...reports].reverse(), [...payments].reverse());
    expect(backward).toEqual(forward);
  });

  it("rejects decimal amounts and repeated ids", () => {
    expect(() => reconcile([rep("r1", 100.5, 10)], [])).toThrow();
    expect(() => reconcile([], [pay("p1", 0, 10)])).toThrow();
    expect(() =>
      reconcile([rep("r1", 100, 10), rep("r1", 200, 11)], []),
    ).toThrow();
  });
});
