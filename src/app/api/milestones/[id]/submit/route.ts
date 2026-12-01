import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/current-user";
import { submitMilestone } from "@/lib/services/campaigns";
import { fail, handleError, readJson } from "@/lib/api";

const schema = z.object({
  proofNote: z.string().trim().min(5).max(500),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const user = await getCurrentUser();
  if (!user) return fail("Please log in", 401);

  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) return fail("Proof note must be 5 to 500 characters");

  try {
    await submitMilestone({
      milestoneId: id,
      creatorId: user.id,
      proofNote: parsed.data.proofNote,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
