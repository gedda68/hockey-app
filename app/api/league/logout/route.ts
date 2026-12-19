/** POST /api/league/logout — signs the fan out. */
import { NextResponse } from "next/server";
import { clearFanCookie } from "@/lib/fan/session";

export async function POST(): Promise<NextResponse> {
  const res = NextResponse.json({ ok: true });
  clearFanCookie(res);
  return res;
}
