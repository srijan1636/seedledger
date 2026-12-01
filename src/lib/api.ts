import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/current-user";
import { LedgerError } from "@/lib/services/ledger";

export function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function handleError(err: unknown) {
  if (err instanceof LedgerError) return fail(err.message, 400);
  console.error(err);
  return fail("Server error", 500);
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export function readIdempotencyKey(req: Request): string | null {
  const key = req.headers.get("idempotency-key");
  if (!key || key.length < 8 || key.length > 100) return null;
  return key;
}

export async function getAdmin() {
  const user = await getCurrentUser();
  return user && user.role === "ADMIN" ? user : null;
}
