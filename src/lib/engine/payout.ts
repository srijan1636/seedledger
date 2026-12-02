import type { CampaignStatus, Check } from "./campaign";

export const EARNINGS = {
  min: 10_000, // ₹100 in paise
  max: 100_000_000, // ₹10,00,000 in paise
  monthMs: 30 * 24 * 60 * 60 * 1000, // a "month" is 30 days
};

const fail = (error: string): Check => ({ ok: false, error });

/** Exact whole-number division that rounds down. */
function div(a: number, b: number): number {
  return (a - (a % b)) / b;
}

/** Multiplies and refuses to continue if the result is not exact. */
function mul(a: number, b: number): number {
  const product = a * b;
  if (!Number.isSafeInteger(product)) throw new Error("Numbers are too large");
  return product;
}

/** The most a backer can ever receive: their pledge times the cap. */
export function capFor(pledged: number, capPercent: number): number {
  return div(mul(pledged, capPercent), 100);
}

/** The backers' share of reported earnings (rounds down). */
export function shareOf(earned: number, sharePercent: number): number {
  return div(mul(earned, sharePercent), 100);
}

export type EarningsState = {
  status: CampaignStatus;
  liveAtMs: number;
  shareMonths: number;
  nowMs: number;
  earned: number;
};

/** Checks a creator may report earnings right now. Pure: the caller passes in the time. */
export function checkEarningsReport(s: EarningsState): Check {
  if (
    !Number.isSafeInteger(s.earned) ||
    s.earned < EARNINGS.min ||
    s.earned > EARNINGS.max
  ) {
    return fail("Earnings must be between ₹100 and ₹10,00,000");
  }
  if (s.status !== "LIVE") {
    return fail(
      "Earnings can be reported only after all milestones are released",
    );
  }
  const endMs = s.liveAtMs + s.shareMonths * EARNINGS.monthMs;
  if (s.nowMs > endMs) {
    return fail("The sharing period for this campaign has ended");
  }
  return { ok: true };
}

export type PayoutBacker = {
  id: string;
  pledged: number; // paise they put in (the weight)
  room: number; // paise they can still receive before their cap
};

export type SplitResult = {
  payouts: Record<string, number>;
  distributed: number;
  unallocated: number; // share nobody could take because everyone hit the cap
};

const byId = (a: { id: string }, b: { id: string }) =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/**
 * Splits an amount among backers in proportion to what they put in.
 * Rules, always the same:
 *  1. Nobody receives more than their room (their cap).
 *  2. What a capped backer cannot take goes to the others, in proportion.
 *  3. Leftover paise go to the largest fractions; ties go to the lowest id.
 *  4. The total always matches exactly.
 */
export function splitPayout(
  amount: number,
  backers: PayoutBacker[],
): SplitResult {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new Error("Amount must be whole paise, zero or more");
  }

  const payouts: Record<string, number> = {};
  for (const b of backers) {
    if (
      !b.id ||
      !Number.isSafeInteger(b.pledged) ||
      b.pledged <= 0 ||
      !Number.isSafeInteger(b.room) ||
      b.room < 0
    ) {
      throw new Error("Invalid backer");
    }
    if (b.id in payouts) throw new Error("Duplicate backer");
    payouts[b.id] = 0;
  }

  let active = backers.filter((b) => b.room > 0).sort(byId);
  let remaining = amount;

  while (remaining > 0 && active.length > 0) {
    const totalWeight = active.reduce((sum, b) => sum + b.pledged, 0);

    // Anyone whose fair share is more than their room gets exactly their room
    const capped = active.filter(
      (b) => mul(remaining, b.pledged) > mul(b.room, totalWeight),
    );
    if (capped.length > 0) {
      for (const b of capped) {
        payouts[b.id] += b.room;
        remaining -= b.room;
      }
      active = active.filter((b) => !capped.includes(b));
      continue;
    }

    // Nobody is capped: give each their whole paise, then hand out the leftovers
    const parts = active.map((b) => {
      const product = mul(remaining, b.pledged);
      const rem = product % totalWeight;
      return { b, floor: div(product, totalWeight), rem };
    });
    let extra = remaining - parts.reduce((sum, p) => sum + p.floor, 0);
    const order = [...parts].sort((x, y) => y.rem - x.rem || byId(x.b, y.b));
    for (const p of order) {
      const bonus = extra > 0 ? 1 : 0;
      extra -= bonus;
      payouts[p.b.id] += p.floor + bonus;
    }
    remaining = 0;
  }

  return { payouts, distributed: amount - remaining, unallocated: remaining };
}
