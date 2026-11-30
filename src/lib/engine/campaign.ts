export type CampaignStatus = "FUNDING" | "FUNDED" | "LIVE" | "FAILED";
export type MilestoneStatus = "PENDING" | "SUBMITTED" | "APPROVED";

export type MilestonePlan = { title: string; amount: number };

export type CampaignPlan = {
  goal: number; // whole paise
  sharePercent: number; // share of earnings, e.g. 10
  capPercent: number; // 150 means backers stop at 1.5x
  shareMonths: number;
  milestones: MilestonePlan[];
};

export type Check = { ok: true } | { ok: false; error: string };

export const LIMITS = {
  minGoal: 100_000, // ₹1,000
  maxGoal: 50_000_000, // ₹5,00,000
  maxMilestones: 5,
  minSharePercent: 1,
  maxSharePercent: 50,
  minCapPercent: 110,
  maxCapPercent: 300,
  minMonths: 1,
  maxMonths: 60,
  minPledge: 10_000, // ₹100
};

const fail = (error: string): Check => ({ ok: false, error });

function inRange(value: number, min: number, max: number) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

/** Checks a new campaign is sensible before anything is saved. */
export function validateCampaignPlan(plan: CampaignPlan): Check {
  if (!inRange(plan.goal, LIMITS.minGoal, LIMITS.maxGoal)) {
    return fail("Goal must be between ₹1,000 and ₹5,00,000");
  }
  if (
    !inRange(plan.sharePercent, LIMITS.minSharePercent, LIMITS.maxSharePercent)
  ) {
    return fail("Share of earnings must be between 1% and 50%");
  }
  if (!inRange(plan.capPercent, LIMITS.minCapPercent, LIMITS.maxCapPercent)) {
    return fail("Return cap must be between 1.1x and 3x");
  }
  if (!inRange(plan.shareMonths, LIMITS.minMonths, LIMITS.maxMonths)) {
    return fail("Share period must be between 1 and 60 months");
  }

  const count = plan.milestones.length;
  if (count < 1 || count > LIMITS.maxMilestones) {
    return fail("Use between 1 and 5 milestones");
  }

  let total = 0;
  for (const m of plan.milestones) {
    if (!m.title || m.title.trim().length === 0) {
      return fail("Every milestone needs a title");
    }
    if (!Number.isSafeInteger(m.amount) || m.amount <= 0) {
      return fail("Milestone amounts must be whole paise above zero");
    }
    total += m.amount;
  }
  if (total !== plan.goal) {
    return fail("Milestone amounts must add up to the goal");
  }
  return { ok: true };
}

export type BackingState = {
  status: CampaignStatus;
  deadlineMs: number;
  nowMs: number;
  goal: number;
  raised: number;
  creatorId: string;
  backerId: string;
  amount: number;
};

/** Checks one backing is allowed. Pure: the caller passes in the time. */
export function checkBacking(s: BackingState): Check {
  if (!Number.isSafeInteger(s.amount) || s.amount < LIMITS.minPledge) {
    return fail("The smallest pledge is ₹100");
  }
  if (s.status !== "FUNDING") {
    return fail("This campaign is not raising money any more");
  }
  if (s.nowMs >= s.deadlineMs) {
    return fail("This campaign has passed its deadline");
  }
  if (s.creatorId === s.backerId) {
    return fail("You cannot back your own campaign");
  }
  if (s.raised + s.amount > s.goal) {
    return fail("That is more than the campaign still needs");
  }
  return { ok: true };
}

export type MilestoneInfo = {
  id: string;
  position: number;
  status: MilestoneStatus;
};

/** A creator may submit proof only when funded, in order, once. */
export function canSubmitMilestone(
  campaignStatus: CampaignStatus,
  milestones: MilestoneInfo[],
  milestoneId: string,
): Check {
  const target = milestones.find((m) => m.id === milestoneId);
  if (!target) return fail("Milestone not found");
  if (campaignStatus !== "FUNDED") {
    return fail(
      "Proof can be submitted only after the campaign is fully funded",
    );
  }
  if (target.status !== "PENDING") {
    return fail("This milestone was already submitted");
  }
  const earlierOpen = milestones.some(
    (m) => m.position < target.position && m.status !== "APPROVED",
  );
  if (earlierOpen) return fail("Finish the earlier milestones first");
  return { ok: true };
}

/** An admin may approve only submitted proof on a funded campaign. */
export function canApproveMilestone(
  campaignStatus: CampaignStatus,
  milestoneStatus: MilestoneStatus,
): Check {
  if (campaignStatus !== "FUNDED") {
    return fail("This campaign is not in the milestone stage");
  }
  if (milestoneStatus !== "SUBMITTED") {
    return fail("Milestone is not waiting for approval");
  }
  return { ok: true };
}
