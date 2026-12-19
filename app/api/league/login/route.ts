/** POST /api/league/login { email, password } — signs a fan in. Five wrong passwords lock the account for 15 minutes. */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { rateLimitResponse } from "@/lib/rateLimit";
import { login } from "@/lib/fan/accounts";
import { setFanCookie } from "@/lib/fan/session";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = rateLimitResponse(request, "fan-login");
  if (limited) return limited;
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const r = await login(await getDatabase(), String(body?.email ?? ""), String(body?.password ?? ""));
    if (!r.ok) return NextResponse.json({ error: r.error, unverified: r.unverified === true }, { status: r.status });
    const res = NextResponse.json({ ok: true, nickname: r.nickname });
    await setFanCookie(res, { fanId: r.fanId, nickname: r.nickname });
    return res;
  } catch (e) {
    console.error("league login error:", e);
    return NextResponse.json({ error: "Couldn't sign you in right now. Try again soon." }, { status: 500 });
  }
}
