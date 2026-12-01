import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/current-user";
import { backCampaign } from "@/lib/services/campaigns";
import { fail, handleError, readIdempotencyKey, readJson } from "@/lib/api";

const schema = z.object({
  amount: z.number().int().min(10_000).max(50_000_000),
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
    return fail("Amount must be a whole number of rupees, at least ₹100");
  }

  try {
    const result = await backCampaign({
      campaignId: id,
      backerId: user.id,
      amount: parsed.data.amount,
      clientKey: key,
    });
    return NextResponse.json({ replayed: result.replayed });
  } catch (err) {
    return handleError(err);
  }
}
