export const statusLabel = {
  FUNDING: "Raising money",
  FUNDED: "Funded",
  LIVE: "Live",
  FAILED: "Refunded",
} as const;

export const milestoneLabel = {
  PENDING: "Not started",
  SUBMITTED: "Waiting for approval",
  APPROVED: "Released",
} as const;

export function percentFunded(raised: number, goal: number) {
  if (goal <= 0) return 0;
  return Math.min(100, Math.floor((raised * 100) / goal));
}

export function daysLeft(deadline: Date, nowMs: number = Date.now()) {
  return Math.max(0, Math.ceil((deadline.getTime() - nowMs) / 86_400_000));
}

export function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(date);
}
