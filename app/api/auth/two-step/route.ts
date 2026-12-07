// POST /api/auth/two-step — the second step of signing in.
//   { challenge, code }            check an authenticator / emailed / backup code and sign in
//   { challenge, resend: true }    email a new code (logins that use the email method)
// The challenge comes from the password step and lasts five minutes. Wrong codes count towards the same lock as wrong passwords.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { rateLimitResponse } from "@/lib/rateLimit";
import { getAuthSettings } from "@/lib/auth/authSettings";
import { createMemberSession, createStaffUserSession } from "@/lib/auth/createAppSession";
import { completeLogin, type SessionResultOk } from "@/lib/auth/completeLogin";
import { checkCode, hasTwoStep, readChallenge, type TwoStepState } from "@/lib/auth/twoStep";
import { loadAccountDoc, sendTwoStepEmailCode, twoStepPath } from "@/lib/auth/twoStepEmail";
import { getAttempts, recordFailure } from "@/lib/auth/loginAttempts";
import { isLocked, lockedMessage, minutesLeft } from "@/lib/auth/lockout";
import { logAuthEvent, requestMeta } from "@/lib/auth/authEvents";

const EXPIRED = "That sign-in has expired. Please enter your username and password again.";

export async function POST(request: NextRequest) {
  const limited = rateLimitResponse(request, "login");
  if (limited) return limited;
  try {
    const body = await request.json().catch(() => ({}));
    const ch = await readChallenge(body.challenge);
    if (!ch) return NextResponse.json({ error: EXPIRED, expired: true }, { status: 401 });

    const db = await getDatabase();
    const doc = await loadAccountDoc(db, ch.kind, ch.id);
    const state = (ch.kind === "user" ? doc?.twoStep : doc?.auth?.twoStep) as TwoStepState | undefined;
    if (!doc || !hasTwoStep(state)) return NextResponse.json({ error: EXPIRED, expired: true }, { status: 401 });

    const key = `2fa:${ch.attemptsKey}`;
    const attempts = await getAttempts(db, key);
    if (isLocked(attempts)) {
      const m = minutesLeft(attempts);
      return NextResponse.json({ error: lockedMessage(m), locked: true }, { status: 429 });
    }

    if (body.resend === true) {
      if (state.method !== "email") return NextResponse.json({ error: "This login doesn't use emailed codes." }, { status: 400 });
      await sendTwoStepEmailCode(db, ch);
      return NextResponse.json({ sent: true });
    }

    const who = ch.kind === "user" ? { username: String(doc.username ?? ""), userId: doc.userId } : { username: String(doc.auth?.username ?? ""), memberId: String(doc.memberId ?? "") };
    const result = checkCode(state, String(body.code ?? ""));
    const coll = db.collection(ch.kind === "user" ? "users" : "members");
    const path = twoStepPath(ch.kind);
    if (!result.ok) {
      if (result.patch) await coll.updateOne({ _id: doc._id }, { $set: Object.fromEntries(Object.entries(result.patch).map(([k, v]) => [`${path}.${k}`, v])) });
      const r = await recordFailure(db, key);
      await logAuthEvent(db, "login_failed", { actor: who, ...requestMeta(request), detail: { step: "two-step", reason: result.reason } });
      if (r.locked) await logAuthEvent(db, "account_locked", { actor: who, ...requestMeta(request), detail: { step: "two-step", minutes: minutesLeft(r.state) } });
      const msg = result.reason === "expired" ? "That code has expired. Ask for a new one." : "That code isn't right.";
      return NextResponse.json({ error: msg }, { status: 401 });
    }
    await coll.updateOne({ _id: doc._id }, { $set: Object.fromEntries(Object.entries(result.patch).map(([k, v]) => [`${path}.${k}`, v])) });

    // The session is built fresh, so a login disabled since the password step is still refused.
    const sessionResult = ch.kind === "user" ? await createStaffUserSession(db, doc) : await createMemberSession(db, doc);
    if (!sessionResult.ok) return NextResponse.json({ error: sessionResult.error }, { status: sessionResult.status });
    const settings = await getAuthSettings(db);
    return completeLogin(request, db, {
      kind: ch.kind, doc, sessionResult: sessionResult as unknown as SessionResultOk, attemptsKey: ch.attemptsKey, wantsRemember: ch.remember, settings,
      twoStep: result.usedBackup ? "backup" : state.method,
    });
  } catch (e) {
    console.error("two-step error:", e);
    return NextResponse.json({ error: "Verification failed" }, { status: 500 });
  }
}
