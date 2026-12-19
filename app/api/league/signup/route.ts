/**
 * POST /api/league/signup { email, nickname, password, ageConfirmed } — join the fantasy league (anyone, worldwide).
 * Creates a fan account (email + nickname + password, nothing else) and emails a link to confirm the address.
 * An email that already has an account gets a note instead, and the reply is the same, so nobody can use this to
 * find out who has an account. Rate-limited per address of the sender.
 */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { rateLimitResponse } from "@/lib/rateLimit";
import { signUp } from "@/lib/fan/accounts";
import { sendAlreadyJoinedEmail, sendVerifyEmail } from "@/lib/fan/mail";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = rateLimitResponse(request, "fan-signup");
  if (limited) return limited;
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const r = await signUp(await getDatabase(), { email: String(body?.email ?? ""), nickname: String(body?.nickname ?? ""), password: String(body?.password ?? ""), ageConfirmed: body?.ageConfirmed === true });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    if ("existing" in r) await sendAlreadyJoinedEmail(r.email).catch(() => false);
    else await sendVerifyEmail(r.email, r.token).catch(() => false);
    return NextResponse.json({ ok: true, message: "Check your email and open the link to finish joining." });
  } catch (e) {
    console.error("league signup error:", e);
    return NextResponse.json({ error: "Couldn't sign you up right now. Try again soon." }, { status: 500 });
  }
}
