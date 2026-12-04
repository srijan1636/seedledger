import { RECON, type Received, type Reported } from "./reconcile";

export type Scenario =
  | "EXACT"
  | "TOLERANCE"
  | "GROUPED"
  | "UNDER"
  | "OVER"
  | "MISSING"
  | "DUPLICATE";

/** A small, fixed hash. The same text always gives the same number. */
export function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** What kind of mess a report gets. About half arrive clean. */
export function scenarioFor(key: string): Scenario {
  const bucket = fnv1a(key) % 20;
  if (bucket < 10) return "EXACT";
  if (bucket < 13) return "TOLERANCE";
  if (bucket < 16) return "GROUPED";
  if (bucket === 16) return "UNDER";
  if (bucket === 17) return "OVER";
  if (bucket === 18) return "MISSING";
  return "DUPLICATE";
}

export type Statement = {
  scenario: Scenario;
  payments: Received[];
  extra: Received | null; // a payment nobody reported
};

/** The statement lines a platform might have paid for one report. */
export function statementFor(rep: Reported): Statement {
  const day = RECON.dayMs;
  const scenario = scenarioFor(rep.id);

  const h = fnv1a(`${rep.id}:d`);
  const early = h % 3; // 0 to 2 days before the report
  const late = 1 + (h % 5); // 1 to 5 days before the report
  const ref = `STMT-${fnv1a(rep.id).toString(36).toUpperCase()}`;

  const line = (
    suffix: string,
    amount: number,
    daysBefore: number,
  ): Received => ({
    id: `p-${rep.id}-${suffix}`,
    campaignId: rep.campaignId,
    amount,
    at: rep.at - daysBefore * day,
    ref: `${ref}-${suffix}`,
  });

  let payments: Received[] = [];

  if (scenario === "EXACT") {
    payments = [line("1", rep.amount, early)];
  } else if (scenario === "TOLERANCE") {
    const fee = Math.round(rep.amount * 0.015);
    payments = [line("1", rep.amount - fee, late)];
  } else if (scenario === "GROUPED") {
    const first = Math.floor(rep.amount * 0.6);
    payments = [
      line("1", first, late),
      line("2", rep.amount - first, early + 1),
    ];
  } else if (scenario === "UNDER") {
    payments = [line("1", Math.round(rep.amount * 1.2), late)];
  } else if (scenario === "OVER") {
    payments = [line("1", Math.round(rep.amount * 0.7), late)];
  } else if (scenario === "DUPLICATE") {
    const original = line("1", rep.amount, early);
    payments = [original, { ...original, id: `${original.id}-dup` }];
  }

  let extra: Received | null = null;
  if (fnv1a(`${rep.id}:x`) % 10 === 0) {
    extra = {
      id: `p-${rep.id}-x`,
      campaignId: rep.campaignId,
      amount: 100_000 + (fnv1a(`${rep.id}:xa`) % 4_000_000),
      at: rep.at - 12 * day,
      ref: `${ref}-X`,
    };
  }

  return { scenario, payments, extra };
}
