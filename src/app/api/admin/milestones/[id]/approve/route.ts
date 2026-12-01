import { NextResponse } from "next/server";
import { approveMilestone } from "@/lib/services/campaigns";
import { fail, getAdmin, handleError } from "@/lib/api";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const admin = await getAdmin();
  if (!admin) return fail("Admin only", 403);

  try {
    const result = await approveMilestone(id);
    return NextResponse.json({
      message: result.replayed
        ? "Already approved"
        : "Approved. The money was released to the creator.",
    });
  } catch (err) {
    return handleError(err);
  }
}
