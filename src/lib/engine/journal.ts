export type Direction = "DEBIT" | "CREDIT";

export type JournalLine = {
  accountId: string;
  direction: Direction;
  amount: number; // whole paise, always positive
};

export type JournalCheck = { ok: true } | { ok: false; error: string };

function fail(error: string): JournalCheck {
  return { ok: false, error };
}

/** Checks a journal is safe to post. Pure: no database, no clock. */
export function validateJournal(lines: JournalLine[]): JournalCheck {
  if (!Array.isArray(lines) || lines.length < 2) {
    return fail("A journal needs at least 2 lines");
  }

  let debits = 0;
  let credits = 0;

  for (const line of lines) {
    if (!line.accountId) return fail("Every line needs an account");
    if (line.direction !== "DEBIT" && line.direction !== "CREDIT") {
      return fail("Direction must be DEBIT or CREDIT");
    }
    if (!Number.isSafeInteger(line.amount)) {
      return fail("Amount must be a whole number of paise");
    }
    if (line.amount <= 0) {
      return fail("Amount must be greater than zero");
    }
    if (line.direction === "DEBIT") debits += line.amount;
    else credits += line.amount;
  }

  if (!Number.isSafeInteger(debits) || !Number.isSafeInteger(credits)) {
    return fail("Totals are too large");
  }
  if (debits !== credits) {
    return fail(`Debits (${debits}) must equal credits (${credits})`);
  }
  return { ok: true };
}

/** Net change per account: credit adds, debit subtracts. */
export function balanceChanges(lines: JournalLine[]): Record<string, number> {
  const changes: Record<string, number> = {};
  for (const line of lines) {
    const delta = line.direction === "CREDIT" ? line.amount : -line.amount;
    changes[line.accountId] = (changes[line.accountId] ?? 0) + delta;
  }
  return changes;
}
