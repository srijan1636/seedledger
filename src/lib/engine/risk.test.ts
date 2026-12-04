import { describe, it, expect } from "vitest";
import {
  checkConcentration,
  checkEarningsDrop,
  checkUnderreporting,
  type EarningPoint,
} from "./risk";

const D = 86_400_000;
const points = (amounts: number[]): EarningPoint[] =>
  amounts.map((amount, i) => ({ id: `e${i}`, amount, at: i * 30 * D }));

describe("checkEarningsDrop", () => {
  it("flags a drop of 50% or more as MEDIUM", () => {
    const hit = checkEarningsDrop(
      "c1",
      "u1",
      points([100_000, 100_000, 40_000]),
    );
    expect(hit).not.toBeNull();
    expect(hit?.severity).toBe("MEDIUM");
    expect(hit?.subjectUserId).toBe("u1");
    expect(hit?.message).toContain("60%");
  });

  it("flags a drop of 75% or more as HIGH", () => {
    const hit = checkEarningsDrop(
      "c1",
      "u1",
      points([100_000, 100_000, 20_000]),
    );
    expect(hit?.severity).toBe("HIGH");
  });

  it("does not flag a small drop or too few reports", () => {
    expect(
      checkEarningsDrop("c1", "u1", points([100_000, 90_000, 80_000])),
    ).toBeNull();
    expect(checkEarningsDrop("c1", "u1", points([100_000, 10_000]))).toBeNull();
  });
});

describe("checkConcentration", () => {
  it("flags more than ₹20,000 in one creator as HIGH", () => {
    const hits = checkConcentration([
      { backerId: "b1", creatorId: "c1", amount: 2_500_000 },
    ]);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      severity: "HIGH",
      subjectUserId: "b1",
      relatedUserId: "c1",
    });
  });

  it("flags a big share in one creator as MEDIUM when the backer has several", () => {
    const hits = checkConcentration([
      { backerId: "b1", creatorId: "c1", amount: 800_000 },
      { backerId: "b1", creatorId: "c2", amount: 300_000 },
    ]);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ severity: "MEDIUM", relatedUserId: "c1" });
  });

  it("does not flag small or balanced pledges", () => {
    const hits = checkConcentration([
      { backerId: "b1", creatorId: "c1", amount: 400_000 },
      { backerId: "b2", creatorId: "c1", amount: 250_000 },
      { backerId: "b2", creatorId: "c2", amount: 250_000 },
    ]);
    expect(hits).toEqual([]);
  });
});

describe("checkUnderreporting", () => {
  it("flags creators by how many signs there are", () => {
    const hits = checkUnderreporting([
      { creatorId: "c1", count: 1 },
      { creatorId: "c2", count: 2 },
      { creatorId: "c3", count: 5 },
    ]);
    expect(hits).toHaveLength(2);
    expect(hits[0]).toMatchObject({ subjectUserId: "c2", severity: "MEDIUM" });
    expect(hits[1]).toMatchObject({ subjectUserId: "c3", severity: "HIGH" });
  });
});
