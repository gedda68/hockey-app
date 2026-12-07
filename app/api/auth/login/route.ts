// app/api/auth/login/route.ts
// Login endpoint — checks users collection first, then members.

import { NextRequest, NextResponse } from "next/server";
import {
  getDatabase,
  isMongoAuthError,
  isMongoConnectionError,
} from "@/lib/mongodb";
import { verifyPassword } from "@/lib/auth/username";
import bcrypt from "bcryptjs";
import { escapeRegex } from "@/lib/utils/regex";
import {
  createMemberSession,
  createStaffUserSession,
} from "@/lib/auth/createAppSession";
import { getAuthSettings } from "@/lib/auth/authSettings";
import { completeLogin } from "@/lib/auth/completeLogin";
import { hasTwoStep, signChallenge, type Challenge, type TwoStepState } from "@/lib/auth/twoStep";
import { sendTwoStepEmailCode } from "@/lib/auth/twoStepEmail";
import { rateLimitResponse } from "@/lib/rateLimit";
import { attemptKey, isLocked, lockedMessage, minutesLeft } from "@/lib/auth/lockout";
import { getAttempts, recordFailure } from "@/lib/auth/loginAttempts";
import { logAuthEvent, requestMeta } from "@/lib/auth/authEvents";

// A real bcrypt hash, compared against when no login matches so the response takes as long as a real check.
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hash("not-a-real-password", 12));

export async function POST(request: NextRequest) {
  // ── Rate limiting: 10 attempts / 15 min per IP ────────────────────────────
  const limited = rateLimitResponse(request, "login");
  if (limited) return limited;

  try {
    const body = await request.json();
    const { username, email, password } = body;
    const wantsRemember = body.rememberMe === true;

    const loginIdentifier = (username || email || "").trim();
    const loginRegex = escapeRegex(loginIdentifier);

    if (!loginIdentifier || !password) {
      return NextResponse.json(
        { error: "Username and password are required" },
        { status: 400 },
      );
    }

    const db = await getDatabase();
    const authSettings = await getAuthSettings(db);

    // ── 1. Check users collection (admin / staff accounts) ──────────────────
    const user = await db.collection("users").findOne({
      $or: [
        { username: { $regex: `^${loginRegex}$`, $options: "i" } },
        { email: loginIdentifier.toLowerCase() },
      ],
    });

    // The member login, when there is no staff login to use. (Looked up now so that both kinds share one
    // failure counter and one lock, keyed on the account, or on what was typed when nothing matches.)
    const member =
      user && user.passwordHash
        ? null
        : await db.collection("members").findOne({
            "auth.username": { $regex: `^${loginRegex}$`, $options: "i" },
          });
    const account =
      user && user.passwordHash
        ? { kind: "user" as const, id: String(user.userId || user._id) }
        : member?.auth?.passwordHash
          ? { kind: "member" as const, id: String(member._id) }
          : null;
    const attemptsKey = attemptKey(account, loginIdentifier);

    // ── Locked after too many wrong passwords ───────────────────────────────
    const attempts = await getAttempts(db, attemptsKey);
    if (isLocked(attempts)) {
      const minutes = minutesLeft(attempts);
      await logAuthEvent(db, "login_blocked", { actor: { username: loginIdentifier }, ...requestMeta(request), detail: { reason: "locked", minutes } });
      return NextResponse.json({ error: lockedMessage(minutes), locked: true }, { status: 429 });
    }

    /** The password was right but this login uses two-step verification: no session yet, just a short-lived challenge. */
    const twoStepChallenge = async (c: Challenge, state: TwoStepState) => {
      if (state.method === "email") await sendTwoStepEmailCode(db, c);
      return NextResponse.json({ twoStep: true, method: state.method, challenge: await signChallenge(c) });
    };

    /** One wrong-password answer for every case: unknown name, wrong password, or the one that locks. */
    const wrongPassword = async (actor: { username: string; userId?: string; memberId?: string }) => {
      if (!account) await bcrypt.compare(password, await getDummyHash()); // same time as a real check, so timing doesn't reveal the name
      const r = await recordFailure(db, attemptsKey);
      await logAuthEvent(db, "login_failed", { actor, ...requestMeta(request), detail: { known: !!account } });
      if (r.locked) {
        await logAuthEvent(db, "account_locked", { actor, ...requestMeta(request), detail: { minutes: minutesLeft(r.state), lockCount: r.state.lockCount } });
      }
      return NextResponse.json({ error: "Invalid username or password" }, { status: 401 });
    };

    if (user && user.passwordHash) {
      const isValid = await bcrypt.compare(password, user.passwordHash);
      if (!isValid) {
        return wrongPassword({ username: String(user.username ?? loginIdentifier), userId: user.userId });
      }

      const sessionResult = await createStaffUserSession(db, user);
      if (!sessionResult.ok) {
        await logAuthEvent(db, "login_blocked", { actor: { username: String(user.username ?? ""), userId: user.userId }, ...requestMeta(request), detail: { reason: sessionResult.error } });
        return NextResponse.json(
          { error: sessionResult.error },
          { status: sessionResult.status },
        );
      }

      if (hasTwoStep(user.twoStep)) {
        return twoStepChallenge({ kind: "user", id: String(user._id), attemptsKey, remember: wantsRemember }, user.twoStep);
      }
      return completeLogin(request, db, { kind: "user", doc: user, sessionResult, attemptsKey, wantsRemember, settings: authSettings });
    }

    // ── 2. Member logins (portal / player accounts) ─────────────────────────
    if (member && member.auth?.passwordHash) {
      const isValid = await verifyPassword(password, member.auth.passwordHash);
      if (!isValid) {
        return wrongPassword({ username: String(member.auth?.username ?? loginIdentifier), memberId: String(member.memberId ?? "") });
      }

      const sessionResult = await createMemberSession(db, member);
      if (!sessionResult.ok) {
        await logAuthEvent(db, "login_blocked", { actor: { username: String(member.auth?.username ?? ""), memberId: String(member.memberId ?? "") }, ...requestMeta(request), detail: { reason: sessionResult.error } });
        return NextResponse.json(
          { error: sessionResult.error },
          { status: sessionResult.status },
        );
      }

      if (hasTwoStep(member.auth?.twoStep)) {
        return twoStepChallenge({ kind: "member", id: String(member._id), attemptsKey, remember: wantsRemember }, member.auth.twoStep);
      }
      return completeLogin(request, db, { kind: "member", doc: member, sessionResult, attemptsKey, wantsRemember, settings: authSettings });
    }

    // ── 3. Not found in either collection: same answer, same counting, as a wrong password ──
    return wrongPassword({ username: loginIdentifier });
  } catch (error: unknown) {
    console.error("💥 Login error:", error);
    if (isMongoAuthError(error)) {
      return NextResponse.json(
        { error: "Database authentication failed. Check MongoDB username/password and auth source in MONGODB_URI." },
        { status: 503 },
      );
    }
    if (isMongoConnectionError(error)) {
      return NextResponse.json(
        { error: "Database is unreachable. Check MongoDB network access and URI host configuration." },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "Authentication failed" },
      { status: 500 },
    );
  }
}
