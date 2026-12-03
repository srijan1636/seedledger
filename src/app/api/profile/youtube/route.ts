import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/current-user";
import { linkChannel, unlinkChannel } from "@/lib/services/youtube";
import { fail, handleError, readJson } from "@/lib/api";

const schema = z.object({ channel: z.string().trim().min(3).max(200) });

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Please log in", 401);

  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) {
    return fail("Paste your channel link or @handle");
  }

  try {
    const channel = await linkChannel(user.id, parsed.data.channel);
    return NextResponse.json({ channel });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return fail("Please log in", 401);

  try {
    await unlinkChannel(user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
