import { NextResponse } from "next/server";
import { expireCampaignNow } from "@/lib/services/campaigns";
import { fail, getAdmin, handleError } from "@/lib/api";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const admin = await getAdmin();
  if (!admin) return fail("Admin only", 403);

  try {
    const result = await expireCampaignNow(id);
    return NextResponse.json({
      message: `Campaign ended. Refunded ${result.refunded} pledge(s).`,
    });
  } catch (err) {
    return handleError(err);
  }
}
