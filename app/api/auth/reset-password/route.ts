/**
 * POST /api/auth/reset-password   Body: { token, password, confirmPassword }
 * GET  /api/auth/reset-password?token=...   checks a link without using it
 *
 * The link is single-use and expires after 30 minutes. Setting the password signs the login out everywhere
 * (its session version is raised), clears any lock, and emails the person a notice.
 */

import { isReusedPassword, nextHistory, REUSED_MESSAGE } from "@/lib/auth/passwordHistory";
import { passwordProblem } from "@/lib/auth/passwordPolicy";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { hashPassword } from "@/lib/auth/username";
import { rateLimitResponse } from "@/lib/rateLimit";
import { consumeReset, findValidReset } from "@/lib/auth/passwordReset";
import { bumpOp } from "@/lib/auth/sessionVersion";
import { forgetAccountState } from "@/lib/auth/accountGate";
import { attemptKey } from "@/lib/auth/lockout";
import { clearAttempts } from "@/lib/auth/loginAttempts";
import { logAuthEvent, requestMeta } from "@/lib/auth/authEvents";
import { sendEmail } from "@/lib/email/client";
import { buildPasswordChangedEmail } from "@/lib/email/templates/passwordChanged";

const INVALID = "Invalid or expired reset link";

export async function POST(request: NextRequest) {
  const limited = rateLimitResponse(request, "reset-password");
  if (limited) return limited;

  try {
    const { token, password, confirmPassword } = await request.json();
    if (!token || typeof token !== "string") return NextResponse.json({ error: "Reset token is required" }, { status: 400 });
    const weak = passwordProblem(password);
    if (weak) return NextResponse.json({ error: weak }, { status: 400 });
    if (password !== confirmPassword) return NextResponse.json({ error: "Passwords do not match" }, { status: 400 });

    const db = await getDatabase();
    const resetDoc = await findValidReset(db, token);
    if (!resetDoc) return NextResponse.json({ error: INVALID }, { status: 400 });

    const kind = resetDoc.kind === "member" ? "member" : "user";
    const passwordHash = await hashPassword(password);
    const now = new Date();

    let filter: Record<string, unknown>;
    let set: Record<string, unknown>;
    if (kind === "user") {
      filter = { userId: resetDoc.accountId };
      set = { passwordHash, forcePasswordChange: false, lastPasswordChange: now.toISOString(), updatedAt: now };
    } else {
      if (!ObjectId.isValid(String(resetDoc.accountId))) return NextResponse.json({ error: INVALID }, { status: 400 });
      filter = { _id: new ObjectId(String(resetDoc.accountId)) };
      // A member's password lives under `auth` (this used to write to the wrong field, so member resets never worked).
      set = { "auth.passwordHash": passwordHash, "auth.forcePasswordChange": false, "auth.lastPasswordChange": now.toISOString() };
    }
    const coll = db.collection(kind === "user" ? "users" : "members");
    const before = await coll.findOne(filter, { projection: { memberId: 1, username: 1, firstName: 1, email: 1, status: 1, auth: 1, personalInfo: 1, contact: 1, passwordHash: 1, passwordHistory: 1 } });
    if (!before) return NextResponse.json({ error: INVALID }, { status: 400 });

    // Checked before the link is used up, so the person can try again with a different password.
    const oldHash = kind === "user" ? before.passwordHash : before.auth?.passwordHash;
    const oldHistory = kind === "user" ? before.passwordHistory : before.auth?.passwordHistory;
    if (await isReusedPassword(password, oldHash, oldHistory)) return NextResponse.json({ error: REUSED_MESSAGE }, { status: 400 });
    set[kind === "user" ? "passwordHistory" : "auth.passwordHistory"] = nextHistory(oldHash, oldHistory);

    // The link is used up before the password changes, so two clicks can't both succeed.
    await consumeReset(db, resetDoc, now);
    await coll.updateOne(filter, { $set: set, ...bumpOp(kind) });
    forgetAccountState();
    await clearAttempts(db, attemptKey({ kind, id: String(resetDoc.accountId) }, ""));

    const username = String(kind === "user" ? before.username ?? "" : before.auth?.username ?? "");
    const meta = requestMeta(request);
    await logAuthEvent(db, "password_reset", { actor: { username, ...(kind === "member" ? { memberId: String(before.memberId ?? "") } : { userId: String(resetDoc.accountId) }) }, ...meta, detail: { via: "email-link", signedOutEverywhere: true } });

    const to = String(resetDoc.email ?? "");
    if (to) {
      const mail = buildPasswordChangedEmail({ firstName: String(kind === "user" ? before.firstName ?? "" : before.personalInfo?.firstName ?? "") || "there", username });
      await sendEmail({ to, ...mail }).catch((e) => console.error("password-changed email failed:", e));
    }
    return NextResponse.json({ message: "Password updated successfully. You can now log in." });
  } catch (error: unknown) {
    console.error("💥 reset-password error:", error);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const token = new URL(request.url).searchParams.get("token");
    if (!token) return NextResponse.json({ valid: false, error: "Token is required" }, { status: 400 });
    const doc = await findValidReset(await getDatabase(), token);
    return NextResponse.json(doc ? { valid: true } : { valid: false, error: "Invalid or expired token" });
  } catch (error: unknown) {
    console.error("💥 reset-password validate error:", error);
    return NextResponse.json({ valid: false, error: "Something went wrong" }, { status: 500 });
  }
}
