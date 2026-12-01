import { NextResponse } from "next/server";
import { closeExpiredCampaigns } from "@/lib/services/campaigns";
import { fail, getAdmin, handleError } from "@/lib/api";

export async function POST() {
  const admin = await getAdmin();
  if (!admin) return fail("Admin only", 403);

  try {
    const result = await closeExpiredCampaigns();
    return NextResponse.json({
      message: `Closed ${result.campaigns} campaign(s) and refunded ${result.refunded} pledge(s).`,
    });
  } catch (err) {
    return handleError(err);
  }
}
