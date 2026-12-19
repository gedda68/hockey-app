/** POST /api/league/verify { token } — confirms the email address from the link and signs the fan in. */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { rateLimitResponse } from "@/lib/rateLimit";
import { verifyEmail } from "@/lib/fan/accounts";
import { setFanCookie } from "@/lib/fan/session";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = rateLimitResponse(request, "fan-verify");
  if (limited) return limited;
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const r = await verifyEmail(await getDatabase(), String(body?.token ?? ""));
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    const res = NextResponse.json({ ok: true, nickname: r.nickname });
    await setFanCookie(res, { fanId: r.fanId, nickname: r.nickname });
    return res;
  } catch (e) {
    console.error("league verify error:", e);
    return NextResponse.json({ error: "Couldn't confirm right now. Try again soon." }, { status: 500 });
  }
}
