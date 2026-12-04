import { NextResponse } from "next/server";
import { generateDemoStatement } from "@/lib/services/reconciliation";
import { fail, getAdmin, handleError } from "@/lib/api";

export async function POST() {
  const admin = await getAdmin();
  if (!admin) return fail("Admin only", 403);

  try {
    const r = await generateDemoStatement();
    return NextResponse.json({
      message: `Statement ready: ${r.paymentsCreated} new payment line(s) for ${r.reportsCovered} report(s).`,
    });
  } catch (err) {
    return handleError(err);
  }
}
