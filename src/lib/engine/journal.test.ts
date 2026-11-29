import { describe, it, expect } from "vitest";
import { validateJournal, balanceChanges, type JournalLine } from "./journal";

const good: JournalLine[] = [
  { accountId: "wallet", direction: "DEBIT", amount: 200000 },
  { accountId: "escrow", direction: "CREDIT", amount: 200000 },
];

describe("validateJournal", () => {
  it("accepts a balanced journal", () => {
    expect(validateJournal(good)).toEqual({ ok: true });
  });

  it("rejects when debits and credits differ", () => {
    const bad: JournalLine[] = [
      { accountId: "a", direction: "DEBIT", amount: 100 },
      { accountId: "b", direction: "CREDIT", amount: 99 },
    ];
    expect(validateJournal(bad).ok).toBe(false);
  });

  it("rejects decimal amounts", () => {
    const bad: JournalLine[] = [
      { accountId: "a", direction: "DEBIT", amount: 10.5 },
      { accountId: "b", direction: "CREDIT", amount: 10.5 },
    ];
    expect(validateJournal(bad).ok).toBe(false);
  });

  it("rejects zero and negative amounts", () => {
    const zero: JournalLine[] = [
      { accountId: "a", direction: "DEBIT", amount: 0 },
      { accountId: "b", direction: "CREDIT", amount: 0 },
    ];
    const negative: JournalLine[] = [
      { accountId: "a", direction: "DEBIT", amount: -5 },
      { accountId: "b", direction: "CREDIT", amount: -5 },
    ];
    expect(validateJournal(zero).ok).toBe(false);
    expect(validateJournal(negative).ok).toBe(false);
  });

  it("rejects a journal with fewer than 2 lines", () => {
    expect(validateJournal([good[0]]).ok).toBe(false);
  });

  it("rejects an unknown direction", () => {
    const bad = [
      { accountId: "a", direction: "SIDEWAYS", amount: 100 },
      { accountId: "b", direction: "CREDIT", amount: 100 },
    ] as unknown as JournalLine[];
    expect(validateJournal(bad).ok).toBe(false);
  });
});

describe("balanceChanges", () => {
  it("credit adds, debit subtracts, and the total is zero", () => {
    const changes = balanceChanges(good);
    expect(changes).toEqual({ wallet: -200000, escrow: 200000 });
    const total = Object.values(changes).reduce((a, b) => a + b, 0);
    expect(total).toBe(0);
  });
});
