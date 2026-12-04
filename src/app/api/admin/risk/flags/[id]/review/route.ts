import { NextResponse } from "next/server";
import { reviewFlag } from "@/lib/services/risk";
import { fail, getAdmin, handleError } from "@/lib/api";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const admin = await getAdmin();
  if (!admin) return fail("Admin only", 403);

  try {
    await reviewFlag(id);
    return NextResponse.json({ message: "Marked as reviewed" });
  } catch (err) {
    return handleError(err);
  }
}
