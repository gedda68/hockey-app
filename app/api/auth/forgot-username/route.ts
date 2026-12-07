/**
 * POST /api/auth/forgot-username
 * Emails the usernames that use an address. Always the same reply, so it can't reveal who has a login.
 */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { sendEmail } from "@/lib/email/client";
import { rateLimitResponse } from "@/lib/rateLimit";
import { findResetTargets } from "@/lib/auth/passwordReset";
import { buildUsernameReminderEmail } from "@/lib/email/templates/passwordChanged";

export async function POST(request: NextRequest) {
  const limited = rateLimitResponse(request, "forgot-username");
  if (limited) return limited;
  try {
    const body = await request.json();
    const email = (body.email ?? "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "A valid email address is required" }, { status: 400 });
    }
    const targets = await findResetTargets(await getDatabase(), email);
    if (targets.length) {
      const { subject, html, text } = buildUsernameReminderEmail({ usernames: [...new Set(targets.map((t) => t.username))] });
      await sendEmail({ to: email, subject, html, text }).catch((e) => console.error("username email failed:", e));
    }
    return NextResponse.json({ message: "If that email address is used by a login, we've sent the username to it." });
  } catch (error: unknown) {
    console.error("💥 forgot-username error:", error);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
