/** POST /api/league/resend { email } — sends a new confirmation link. The reply is always the same, whether or not there is an account. */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { rateLimitResponse } from "@/lib/rateLimit";
import { newVerifyToken } from "@/lib/fan/accounts";
import { sendVerifyEmail } from "@/lib/fan/mail";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = rateLimitResponse(request, "fan-resend");
  if (limited) return limited;
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const t = await newVerifyToken(await getDatabase(), String(body?.email ?? ""));
    if (t) await sendVerifyEmail(t.email, t.token).catch(() => false);
  } catch (e) { console.error("league resend error:", e); }
  return NextResponse.json({ ok: true, message: "If that address has an unconfirmed account, a new link is on its way." });
}
