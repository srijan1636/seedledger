export const RECON = {
  dayMs: 86_400_000,
  exactDays: 3,
  windowDays: 10,
  toleranceBps: 200, // 2%
  maxGroupSize: 3,
  maxGroupCandidates: 12,
};

export type Reported = {
  id: string;
  campaignId: string;
  amount: number; // whole paise
  at: number; // milliseconds
};

export type Received = {
  id: string;
  campaignId: string;
  amount: number;
  at: number;
  ref: string | null;
};

export type MatchLayer = "EXACT" | "TOLERANCE" | "GROUPED";

export type Match = {
  reportedId: string;
  receivedIds: string[];
  layer: MatchLayer;
  diff: number; // received minus reported
};

export type ReconKind =
  | "UNREPORTED_PAYMENT"
  | "UNSUPPORTED_REPORT"
  | "AMOUNT_MISMATCH"
  | "DUPLICATE_PAYMENT";

export type ReconIssue = {
  kind: ReconKind;
  campaignId: string;
  reportedId: string | null;
  receivedIds: string[];
  reported: number | null;
  received: number | null;
  diff: number | null; // received minus reported
};

export type ReconStats = {
  reports: number;
  payments: number;
  matched: number;
  exact: number;
  tolerance: number;
  grouped: number;
  exceptions: number;
};

export type ReconResult = {
  matches: Match[];
  issues: ReconIssue[];
  stats: ReconStats;
};

type Timed = { id: string; amount: number; at: number };

function compare(a: { at: number; id: string }, b: { at: number; id: string }) {
  if (a.at !== b.at) return a.at - b.at;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function validate(items: Timed[], label: string) {
  const seen = new Set<string>();
  for (const item of items) {
    if (!item.id || seen.has(item.id)) {
      throw new Error(`Duplicate or empty ${label} id`);
    }
    seen.add(item.id);
    if (!Number.isSafeInteger(item.amount) || item.amount <= 0) {
      throw new Error(`Invalid ${label} amount`);
    }
    if (!Number.isFinite(item.at)) {
      throw new Error(`Invalid ${label} date`);
    }
  }
}

function withinTolerance(diff: number, base: number) {
  return diff * 10_000 <= base * RECON.toleranceBps;
}

/**
 * Compares reported earnings with payments that actually arrived.
 * Pure: no database, no clock. The same input always gives the same answer.
 */
export function reconcile(
  reported: Reported[],
  received: Received[],
): ReconResult {
  validate(reported, "reported");
  validate(received, "received");

  const windowMs = RECON.windowDays * RECON.dayMs;
  const exactMs = RECON.exactDays * RECON.dayMs;

  const campaignIds = [
    ...new Set([
      ...reported.map((r) => r.campaignId),
      ...received.map((p) => p.campaignId),
    ]),
  ].sort();

  const matches: Match[] = [];
  const issues: ReconIssue[] = [];

  for (const campaignId of campaignIds) {
    const reports = reported
      .filter((r) => r.campaignId === campaignId)
      .sort(compare);
    const lines = received
      .filter((p) => p.campaignId === campaignId)
      .sort(compare);

    // Layer 0: the same payment line twice is a duplicate, and is left out
    const seenRefs = new Set<string>();
    const pool: Received[] = [];
    for (const line of lines) {
      if (line.ref) {
        const key = `${line.ref}|${line.amount}`;
        if (seenRefs.has(key)) {
          issues.push({
            kind: "DUPLICATE_PAYMENT",
            campaignId,
            reportedId: null,
            receivedIds: [line.id],
            reported: null,
            received: line.amount,
            diff: null,
          });
          continue;
        }
        seenRefs.add(key);
      }
      pool.push(line);
    }

    const used = new Set<string>();
    const free = () => pool.filter((p) => !used.has(p.id));

    // Layer 1: exact amount, close in time
    let todo = reports.filter((rep) => {
      let best: Received | null = null;
      let bestGap = Infinity;
      for (const p of free()) {
        if (p.amount !== rep.amount) continue;
        const gap = Math.abs(p.at - rep.at);
        if (gap <= exactMs && gap < bestGap) {
          best = p;
          bestGap = gap;
        }
      }
      if (!best) return true;
      used.add(best.id);
      matches.push({
        reportedId: rep.id,
        receivedIds: [best.id],
        layer: "EXACT",
        diff: 0,
      });
      return false;
    });

    // Layer 2: within 2% (platform fees), inside the time window
    todo = todo.filter((rep) => {
      let best: Received | null = null;
      let bestDiff = Infinity;
      let bestGap = Infinity;
      for (const p of free()) {
        const gap = Math.abs(p.at - rep.at);
        if (gap > windowMs) continue;
        const diff = Math.abs(p.amount - rep.amount);
        if (!withinTolerance(diff, rep.amount)) continue;
        if (diff < bestDiff || (diff === bestDiff && gap < bestGap)) {
          best = p;
          bestDiff = diff;
          bestGap = gap;
        }
      }
      if (!best) return true;
      used.add(best.id);
      matches.push({
        reportedId: rep.id,
        receivedIds: [best.id],
        layer: "TOLERANCE",
        diff: best.amount - rep.amount,
      });
      return false;
    });

    // Layer 3: two or three payments that add up to one report
    todo = todo.filter((rep) => {
      const near = free()
        .filter((p) => Math.abs(p.at - rep.at) <= windowMs)
        .sort((a, b) => {
          const gapA = Math.abs(a.at - rep.at);
          const gapB = Math.abs(b.at - rep.at);
          if (gapA !== gapB) return gapA - gapB;
          return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        })
        .slice(0, RECON.maxGroupCandidates);

      const combos: Received[][] = [];
      for (let i = 0; i < near.length; i++) {
        for (let j = i + 1; j < near.length; j++) {
          combos.push([near[i], near[j]]);
          if (RECON.maxGroupSize >= 3) {
            for (let k = j + 1; k < near.length; k++) {
              combos.push([near[i], near[j], near[k]]);
            }
          }
        }
      }

      let best: Received[] | null = null;
      let bestDiff = Infinity;
      for (const combo of combos) {
        const sum = combo.reduce((total, p) => total + p.amount, 0);
        const diff = Math.abs(sum - rep.amount);
        if (!withinTolerance(diff, rep.amount)) continue;
        if (
          best === null ||
          diff < bestDiff ||
          (diff === bestDiff && combo.length < best.length)
        ) {
          best = combo;
          bestDiff = diff;
        }
      }
      if (!best) return true;

      for (const p of best) used.add(p.id);
      const sum = best.reduce((total, p) => total + p.amount, 0);
      matches.push({
        reportedId: rep.id,
        receivedIds: best.map((p) => p.id),
        layer: "GROUPED",
        diff: sum - rep.amount,
      });
      return false;
    });

    // Layer 4: nearest payment in time, but the amounts differ
    todo = todo.filter((rep) => {
      let best: Received | null = null;
      let bestGap = Infinity;
      for (const p of free()) {
        const gap = Math.abs(p.at - rep.at);
        if (gap <= windowMs && gap < bestGap) {
          best = p;
          bestGap = gap;
        }
      }
      if (!best) return true;
      used.add(best.id);
      issues.push({
        kind: "AMOUNT_MISMATCH",
        campaignId,
        reportedId: rep.id,
        receivedIds: [best.id],
        reported: rep.amount,
        received: best.amount,
        diff: best.amount - rep.amount,
      });
      return false;
    });

    // Leftovers
    for (const rep of todo) {
      issues.push({
        kind: "UNSUPPORTED_REPORT",
        campaignId,
        reportedId: rep.id,
        receivedIds: [],
        reported: rep.amount,
        received: null,
        diff: null,
      });
    }
    for (const p of free()) {
      issues.push({
        kind: "UNREPORTED_PAYMENT",
        campaignId,
        reportedId: null,
        receivedIds: [p.id],
        reported: null,
        received: p.amount,
        diff: null,
      });
    }
  }

  const count = (layer: MatchLayer) =>
    matches.filter((m) => m.layer === layer).length;

  return {
    matches,
    issues,
    stats: {
      reports: reported.length,
      payments: received.length,
      matched: matches.length,
      exact: count("EXACT"),
      tolerance: count("TOLERANCE"),
      grouped: count("GROUPED"),
      exceptions: issues.length,
    },
  };
}
