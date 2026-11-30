import { describe, it, expect } from "vitest";
import {
  validateCampaignPlan,
  checkBacking,
  canSubmitMilestone,
  canApproveMilestone,
  type BackingState,
  type CampaignPlan,
  type MilestoneInfo,
} from "./campaign";

const plan: CampaignPlan = {
  goal: 100_000,
  sharePercent: 10,
  capPercent: 150,
  shareMonths: 24,
  milestones: [
    { title: "Buy the mic", amount: 40_000 },
    { title: "First 5 videos", amount: 60_000 },
  ],
};

describe("validateCampaignPlan", () => {
  it("accepts a good plan", () => {
    expect(validateCampaignPlan(plan)).toEqual({ ok: true });
  });

  it("rejects milestones that do not add up to the goal", () => {
    const bad = {
      ...plan,
      milestones: [
        { title: "A", amount: 40_000 },
        { title: "B", amount: 50_000 },
      ],
    };
    expect(validateCampaignPlan(bad).ok).toBe(false);
  });

  it("rejects decimal amounts", () => {
    const bad = {
      ...plan,
      milestones: [
        { title: "A", amount: 40_000.5 },
        { title: "B", amount: 59_999.5 },
      ],
    };
    expect(validateCampaignPlan(bad).ok).toBe(false);
  });

  it("rejects more than 5 milestones", () => {
    const bad = {
      ...plan,
      milestones: [
        { title: "1", amount: 10_000 },
        { title: "2", amount: 10_000 },
        { title: "3", amount: 10_000 },
        { title: "4", amount: 10_000 },
        { title: "5", amount: 10_000 },
        { title: "6", amount: 50_000 },
      ],
    };
    expect(validateCampaignPlan(bad).ok).toBe(false);
  });

  it("rejects a goal outside the allowed range", () => {
    const tooSmall = {
      ...plan,
      goal: 50_000,
      milestones: [{ title: "A", amount: 50_000 }],
    };
    const tooBig = {
      ...plan,
      goal: 60_000_000,
      milestones: [{ title: "A", amount: 60_000_000 }],
    };
    expect(validateCampaignPlan(tooSmall).ok).toBe(false);
    expect(validateCampaignPlan(tooBig).ok).toBe(false);
  });

  it("rejects an invalid share, cap or period", () => {
    expect(validateCampaignPlan({ ...plan, sharePercent: 0 }).ok).toBe(false);
    expect(validateCampaignPlan({ ...plan, sharePercent: 80 }).ok).toBe(false);
    expect(validateCampaignPlan({ ...plan, capPercent: 100 }).ok).toBe(false);
    expect(validateCampaignPlan({ ...plan, shareMonths: 0 }).ok).toBe(false);
  });
});

const open: BackingState = {
  status: "FUNDING",
  deadlineMs: 2_000_000,
  nowMs: 1_000_000,
  goal: 100_000,
  raised: 0,
  creatorId: "creator",
  backerId: "backer",
  amount: 20_000,
};

describe("checkBacking", () => {
  it("accepts a valid backing", () => {
    expect(checkBacking(open)).toEqual({ ok: true });
  });

  it("rejects a pledge below the minimum", () => {
    expect(checkBacking({ ...open, amount: 5_000 }).ok).toBe(false);
  });

  it("rejects a campaign that is not raising money", () => {
    expect(checkBacking({ ...open, status: "FUNDED" }).ok).toBe(false);
    expect(checkBacking({ ...open, status: "FAILED" }).ok).toBe(false);
  });

  it("rejects backing after the deadline", () => {
    expect(checkBacking({ ...open, nowMs: 3_000_000 }).ok).toBe(false);
  });

  it("rejects a creator backing their own campaign", () => {
    expect(checkBacking({ ...open, backerId: "creator" }).ok).toBe(false);
  });

  it("rejects more than the campaign still needs", () => {
    expect(checkBacking({ ...open, raised: 90_000, amount: 20_000 }).ok).toBe(
      false,
    );
    expect(checkBacking({ ...open, raised: 80_000, amount: 20_000 }).ok).toBe(
      true,
    );
  });
});

const two: MilestoneInfo[] = [
  { id: "m1", position: 1, status: "PENDING" },
  { id: "m2", position: 2, status: "PENDING" },
];

describe("canSubmitMilestone", () => {
  it("allows the first milestone when the campaign is funded", () => {
    expect(canSubmitMilestone("FUNDED", two, "m1")).toEqual({ ok: true });
  });

  it("blocks the second milestone until the first is approved", () => {
    expect(canSubmitMilestone("FUNDED", two, "m2").ok).toBe(false);
    const firstDone: MilestoneInfo[] = [
      { id: "m1", position: 1, status: "APPROVED" },
      { id: "m2", position: 2, status: "PENDING" },
    ];
    expect(canSubmitMilestone("FUNDED", firstDone, "m2").ok).toBe(true);
  });

  it("blocks submitting while the campaign is still raising money", () => {
    expect(canSubmitMilestone("FUNDING", two, "m1").ok).toBe(false);
  });

  it("blocks submitting the same milestone twice", () => {
    const submitted: MilestoneInfo[] = [
      { id: "m1", position: 1, status: "SUBMITTED" },
      { id: "m2", position: 2, status: "PENDING" },
    ];
    expect(canSubmitMilestone("FUNDED", submitted, "m1").ok).toBe(false);
  });
});

describe("canApproveMilestone", () => {
  it("approves only submitted proof on a funded campaign", () => {
    expect(canApproveMilestone("FUNDED", "SUBMITTED")).toEqual({ ok: true });
    expect(canApproveMilestone("FUNDED", "PENDING").ok).toBe(false);
    expect(canApproveMilestone("FUNDED", "APPROVED").ok).toBe(false);
    expect(canApproveMilestone("FUNDING", "SUBMITTED").ok).toBe(false);
  });
});
