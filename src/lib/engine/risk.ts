export type RiskRule =
  | "EARNINGS_DROP"
  | "BACKER_CONCENTRATION"
  | "REPEATED_UNDERREPORTING";
export type RiskSeverity = "LOW" | "MEDIUM" | "HIGH";

export type RiskHit = {
  rule: RiskRule;
  severity: RiskSeverity;
  subjectUserId: string;
  relatedUserId: string | null;
  campaignId: string | null;
  key: string; // makes the same finding the same flag every time
  message: string;
};

export const RISK = {
  dropMinReports: 3, // the latest report plus at least two before it
  dropBaselineReports: 3,
  dropMediumPct: 50,
  dropHighPct: 75,
  concentrationMinTotal: 500_000, // ₹5,000 in paise
  concentrationSharePct: 60,
  concentrationAbsLimit: 2_000_000, // ₹20,000 in paise
  underMedium: 2,
  underHigh: 4,
};

export type EarningPoint = { id: string; amount: number; at: number };

/** Flags a latest report that is far below the creator's recent average. */
export function checkEarningsDrop(
  campaignId: string,
  creatorId: string,
  points: EarningPoint[],
): RiskHit | null {
  const sorted = [...points].sort((a, b) => {
    if (a.at !== b.at) return a.at - b.at;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  if (sorted.length < RISK.dropMinReports) return null;

  const latest = sorted[sorted.length - 1];
  const before = sorted.slice(-1 - RISK.dropBaselineReports, -1);
  const baseline = Math.floor(
    before.reduce((sum, p) => sum + p.amount, 0) / before.length,
  );
  if (baseline <= 0 || latest.amount >= baseline) return null;

  const dropPct = Math.floor(((baseline - latest.amount) * 100) / baseline);
  if (dropPct < RISK.dropMediumPct) return null;

  return {
    rule: "EARNINGS_DROP",
    severity: dropPct >= RISK.dropHighPct ? "HIGH" : "MEDIUM",
    subjectUserId: creatorId,
    relatedUserId: null,
    campaignId,
    key: `${campaignId}:${latest.id}`,
    message: `Latest earnings report is ${dropPct}% below the average of the previous ${before.length} reports`,
  };
}

export type PledgeRow = { backerId: string; creatorId: string; amount: number };

function byKey<T>(a: [string, T], b: [string, T]) {
  return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
}

/** Flags a backer who has put too much into one creator. */
export function checkConcentration(pledges: PledgeRow[]): RiskHit[] {
  const perBacker = new Map<
    string,
    { total: number; byCreator: Map<string, number> }
  >();
  for (const p of pledges) {
    const info = perBacker.get(p.backerId) ?? {
      total: 0,
      byCreator: new Map<string, number>(),
    };
    info.total += p.amount;
    info.byCreator.set(
      p.creatorId,
      (info.byCreator.get(p.creatorId) ?? 0) + p.amount,
    );
    perBacker.set(p.backerId, info);
  }

  const hits: RiskHit[] = [];
  for (const [backerId, info] of [...perBacker.entries()].sort(byKey)) {
    for (const [creatorId, sum] of [...info.byCreator.entries()].sort(byKey)) {
      const share = Math.floor((sum * 100) / info.total);

      if (sum > RISK.concentrationAbsLimit) {
        hits.push({
          rule: "BACKER_CONCENTRATION",
          severity: "HIGH",
          subjectUserId: backerId,
          relatedUserId: creatorId,
          campaignId: null,
          key: `${backerId}:${creatorId}:HIGH`,
          message: "More than ₹20,000 has been backed into one creator",
        });
      } else if (
        info.byCreator.size >= 2 &&
        info.total >= RISK.concentrationMinTotal &&
        share > RISK.concentrationSharePct
      ) {
        hits.push({
          rule: "BACKER_CONCENTRATION",
          severity: "MEDIUM",
          subjectUserId: backerId,
          relatedUserId: creatorId,
          campaignId: null,
          key: `${backerId}:${creatorId}:MEDIUM`,
          message: `${share}% of this backer's pledged money is in one creator`,
        });
      }
    }
  }
  return hits;
}

/** Flags a creator with repeated signs that earnings were under-reported. */
export function checkUnderreporting(
  rows: { creatorId: string; count: number }[],
): RiskHit[] {
  const hits: RiskHit[] = [];
  for (const row of [...rows].sort((a, b) =>
    a.creatorId < b.creatorId ? -1 : a.creatorId > b.creatorId ? 1 : 0,
  )) {
    if (row.count < RISK.underMedium) continue;
    const severity: RiskSeverity =
      row.count >= RISK.underHigh ? "HIGH" : "MEDIUM";
    hits.push({
      rule: "REPEATED_UNDERREPORTING",
      severity,
      subjectUserId: row.creatorId,
      relatedUserId: null,
      campaignId: null,
      key: `${row.creatorId}:${severity}`,
      message: `${row.count} unreported payments or amount differences suggest earnings may be under-reported`,
    });
  }
  return hits;
}
