import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/current-user";
import { reportEarnings } from "@/lib/services/earnings";
import { fail, handleError, readIdempotencyKey, readJson } from "@/lib/api";

const schema = z.object({
  earnedRupees: z.number().int().min(100).max(1_000_000),
  note: z.string().trim().max(200).optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const user = await getCurrentUser();
  if (!user) return fail("Please log in", 401);

  const key = readIdempotencyKey(req);
  if (!key) return fail("Missing Idempotency-Key header");

  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) {
    return fail(
      "Earnings must be a whole number of rupees, ₹100 to ₹10,00,000",
    );
  }

  try {
    const result = await reportEarnings({
      campaignId: id,
      creatorId: user.id,
      earned: parsed.data.earnedRupees * 100,
      note: parsed.data.note,
      clientKey: key,
    });
    return NextResponse.json({
      replayed: result.replayed,
      sharePaise: result.sharePaise,
      paidPaise: result.paidPaise,
    });
  } catch (err) {
    return handleError(err);
  }
}
