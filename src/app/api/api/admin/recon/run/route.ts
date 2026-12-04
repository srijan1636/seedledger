import { NextResponse } from "next/server";
import { runReconciliation } from "@/lib/services/reconciliation";
import { fail, getAdmin, handleError } from "@/lib/api";

export async function POST() {
  const admin = await getAdmin();
  if (!admin) return fail("Admin only", 403);

  try {
    const r = await runReconciliation();
    return NextResponse.json({
      message: `Matched ${r.matched} of ${r.reported} reports. ${r.newExceptions} new exception(s), ${r.closed} closed automatically.`,
    });
  } catch (err) {
    return handleError(err);
  }
}
