import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import {
  LedgerError,
  getOrCreateWallet,
  topUpWithClientKey,
} from "@/lib/services/ledger";

const MAX_TOPUP = 5_000_000; // ₹50,000 in paise, per top-up

const bodySchema = z.object({
  amount: z.number().int().min(100).max(MAX_TOPUP),
});

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Please log in" }, { status: 401 });
  }

  const key = req.headers.get("idempotency-key");
  if (!key || key.length < 8 || key.length > 100) {
    return NextResponse.json(
      { error: "Missing Idempotency-Key header" },
      { status: 400 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Amount must be a whole number of paise, ₹1 to ₹50,000" },
      { status: 400 },
    );
  }

  try {
    const result = await topUpWithClientKey(
      session.user.id,
      parsed.data.amount,
      key,
    );
    const wallet = await getOrCreateWallet(session.user.id);
    return NextResponse.json({
      balance: wallet.balance,
      replayed: result.replayed,
    });
  } catch (err) {
    if (err instanceof LedgerError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
