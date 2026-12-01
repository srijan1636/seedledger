import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/current-user";
import { createCampaign } from "@/lib/services/campaigns";
import { fail, handleError, readJson } from "@/lib/api";

const schema = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().min(10).max(1000),
  goalRupees: z.number().int().min(1000).max(500000),
  days: z.number().int().min(1).max(90),
  sharePercent: z.number().int().min(1).max(50),
  capPercent: z.number().int().min(110).max(300),
  shareMonths: z.number().int().min(1).max(60),
  milestones: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(80),
        amountRupees: z.number().int().min(1),
      }),
    )
    .min(1)
    .max(5),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Please log in", 401);

  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) {
    return fail("Please check the form: a value is missing or out of range");
  }
  const d = parsed.data;

  try {
    const campaign = await createCampaign({
      creatorId: user.id,
      title: d.title,
      description: d.description,
      deadline: new Date(Date.now() + d.days * 86_400_000),
      goal: d.goalRupees * 100,
      sharePercent: d.sharePercent,
      capPercent: d.capPercent,
      shareMonths: d.shareMonths,
      milestones: d.milestones.map((m) => ({
        title: m.title,
        amount: m.amountRupees * 100,
      })),
    });
    return NextResponse.json({ id: campaign.id }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
