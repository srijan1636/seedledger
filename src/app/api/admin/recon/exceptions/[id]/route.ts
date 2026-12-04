import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveException } from "@/lib/services/reconciliation";
import { fail, getAdmin, handleError, readJson } from "@/lib/api";

const schema = z.object({
  status: z.enum(["RESOLVED", "DISMISSED"]),
  note: z.string().trim().max(200).optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const admin = await getAdmin();
  if (!admin) return fail("Admin only", 403);

  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) return fail("Choose resolve or dismiss");

  try {
    await resolveException(id, parsed.data.status, parsed.data.note);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
