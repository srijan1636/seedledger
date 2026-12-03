import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/current-user";
import { withdrawWithClientKey } from "@/lib/services/ledger";
import { fail, handleError, readIdempotencyKey, readJson } from "@/lib/api";

const schema = z.object({
  amount: z.number().int().min(100).max(1_000_000_000),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Please log in", 401);

  const key = readIdempotencyKey(req);
  if (!key) return fail("Missing Idempotency-Key header");

  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) {
    return fail("Amount must be a whole number of paise, at least ₹1");
  }

  try {
    const result = await withdrawWithClientKey(
      user.id,
      parsed.data.amount,
      key,
    );
    return NextResponse.json({ replayed: result.replayed });
  } catch (err) {
    return handleError(err);
  }
}
