import { describe, it, expect } from "vitest";
import { RECON, reconcile, type Received, type Reported } from "./reconcile";
import { fnv1a, statementFor, type Scenario } from "./recon-data";

const D = RECON.dayMs;

function buildReports(count: number): Reported[] {
  const reports: Reported[] = [];
  for (let i = 0; i < count; i++) {
    reports.push({
      id: `e-${String(i).padStart(4, "0")}`,
      campaignId: `c${i % 20}`,
      amount: 10_000 + (fnv1a(`amount:${i}`) % 9_000_000),
      // reports in the same campaign are 30 days apart
      at: 400 * D + Math.floor(i / 20) * 30 * D,
    });
  }
  return reports;
}

describe("generated messy data", () => {
  it("gives the same statement every time for the same report", () => {
    const report = buildReports(1)[0];
    expect(statementFor(report)).toEqual(statementFor(report));
  });

  it("auto-matches what it should and flags every injected fault", () => {
    const reports = buildReports(1000);
    const received: Received[] = [];
    const truth: Record<Scenario, number> = {
      EXACT: 0,
      TOLERANCE: 0,
      GROUPED: 0,
      UNDER: 0,
      OVER: 0,
      MISSING: 0,
      DUPLICATE: 0,
    };
    let extras = 0;

    for (const report of reports) {
      const statement = statementFor(report);
      truth[statement.scenario] += 1;
      received.push(...statement.payments);
      if (statement.extra) {
        received.push(statement.extra);
        extras += 1;
      }
    }

    const result = reconcile(reports, received);
    const kind = (k: string) =>
      result.issues.filter((i) => i.kind === k).length;

    const injected =
      truth.UNDER + truth.OVER + truth.MISSING + truth.DUPLICATE + extras;
    const flagged = result.issues.length;

    expect(result.stats.matched).toBe(
      reports.length - truth.UNDER - truth.OVER - truth.MISSING,
    );
    expect(result.stats.exact).toBe(truth.EXACT + truth.DUPLICATE);
    expect(result.stats.tolerance).toBe(truth.TOLERANCE);
    expect(result.stats.grouped).toBe(truth.GROUPED);
    expect(kind("AMOUNT_MISMATCH")).toBe(truth.UNDER + truth.OVER);
    expect(kind("UNSUPPORTED_REPORT")).toBe(truth.MISSING);
    expect(kind("DUPLICATE_PAYMENT")).toBe(truth.DUPLICATE);
    expect(kind("UNREPORTED_PAYMENT")).toBe(extras);
    expect(flagged).toBe(injected);
    expect(extras).toBeGreaterThan(0);

    const matchedPct = ((result.stats.matched / reports.length) * 100).toFixed(
      1,
    );
    console.log(
      [
        `Reconciliation simulation`,
        `  records: ${reports.length} reports, ${received.length} payment lines`,
        `  auto-matched: ${result.stats.matched} of ${reports.length} reports (${matchedPct}%)`,
        `  by layer: exact ${result.stats.exact}, tolerance ${result.stats.tolerance}, grouped ${result.stats.grouped}`,
        `  exceptions: ${flagged} (mismatch ${kind("AMOUNT_MISMATCH")}, missing payment ${kind("UNSUPPORTED_REPORT")}, duplicate ${kind("DUPLICATE_PAYMENT")}, unreported ${kind("UNREPORTED_PAYMENT")})`,
        `  injected faults flagged: ${flagged} of ${injected} (100%)`,
      ].join("\n"),
    );
  });
});
