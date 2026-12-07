/**
 * POST /api/auth/forgot-password
 *
 * Accepts an email address and, for every login that uses it, emails a single-use reset link that lasts
 * 30 minutes (stored hashed; see lib/auth/passwordReset.ts). A family that shares one address gets one email
 * per login, each naming its username.
 *
 * Always replies the same way, whether or not the address belongs to a login, so it can't be used to find
 * out who has an account. A second request for the same login within a minute sends nothing new.
 */

import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { sendEmail } from "@/lib/email/client";
import { buildPasswordResetEmail } from "@/lib/email/templates/passwordReset";
import { rateLimitResponse } from "@/lib/rateLimit";
import { findResetTargets, issueResetToken, RESET_TTL_MINUTES } from "@/lib/auth/passwordReset";
import { logAuthEvent, requestMeta } from "@/lib/auth/authEvents";

const SAME_REPLY = { message: "If an account with that email exists, a reset link has been sent." };

export async function POST(request: NextRequest) {
  const limited = rateLimitResponse(request, "forgot-password");
  if (limited) return limited;

  try {
    const body = await request.json();
    const email = (body.email ?? "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "A valid email address is required" }, { status: 400 });
    }

    const db = await getDatabase();
    const meta = requestMeta(request);
    for (const target of await findResetTargets(db, email)) {
      const token = await issueResetToken(db, target, new Date(), meta.ip);
      if (!token) continue; // one was sent a moment ago
      const { subject, html, text } = buildPasswordResetEmail({ firstName: target.firstName, resetToken: token, expiryMinutes: RESET_TTL_MINUTES, username: target.username });
      await sendEmail({ to: email, subject, html, text }).catch((e) => console.error("reset email failed:", e));
      await logAuthEvent(db, "password_reset_requested", { actor: { username: target.username }, ...meta, detail: { account: target.kind } });
    }
    return NextResponse.json(SAME_REPLY);
  } catch (error: unknown) {
    console.error("💥 forgot-password error:", error);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
