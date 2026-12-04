import { NextResponse } from "next/server";
import { runRiskChecks } from "@/lib/services/risk";
import { fail, getAdmin, handleError } from "@/lib/api";

export async function POST() {
  const admin = await getAdmin();
  if (!admin) return fail("Admin only", 403);

  try {
    const r = await runRiskChecks();
    return NextResponse.json({
      message: `Found ${r.hits} risk signal(s), ${r.newFlags} new.`,
    });
  } catch (err) {
    return handleError(err);
  }
}
