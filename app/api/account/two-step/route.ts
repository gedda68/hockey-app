// /api/account/two-step — set up, check and turn off two-step verification for the signed-in login.
//   GET                                   status
//   POST { action: "begin-app" }          new authenticator secret + QR code (not active until confirmed)
//   POST { action: "begin-email" }        email a code to the login's address
//   POST { action: "confirm", code }      turn it on; returns ten backup codes, shown once
//   POST { action: "new-backup-codes", password }
//   DELETE { password }                   turn it off (not for logins that must have it)
import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import bcrypt from "bcryptjs";
import { getDatabase } from "@/lib/mongodb";
import { attachSessionCookie, getSession, type SessionData } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/username";
import { getAuthSettings } from "@/lib/auth/authSettings";
import { logAuthEvent, requestMeta, actorFromSession } from "@/lib/auth/authEvents";
import { newSecret, otpauthUri, verifyTotp } from "@/lib/auth/totp";
import { checkEmailCode, isEnrolled, newBackupCodes, openSecret, sealSecret, twoStepRequiredFor, type TwoStepState } from "@/lib/auth/twoStep";
import { accountEmail, loadAccountDoc, sendTwoStepEmailCode, twoStepPath } from "@/lib/auth/twoStepEmail";

const isStaff = (s: SessionData) => s.staffUser === true || !s.memberId;

async function load(session: SessionData) {
  const db = await getDatabase();
  const kind = isStaff(session) ? "user" : "member";
  const doc = kind === "user"
    ? await db.collection("users").findOne({ userId: session.userId })
    : await loadAccountDoc(db, "member", String(session.userId));
  return { db, kind: kind as "user" | "member", doc };
}

async function passwordOk(kind: "user" | "member", doc: { passwordHash?: string; auth?: { passwordHash?: string } }, pw: unknown) {
  const hash = kind === "user" ? doc.passwordHash : doc.auth?.passwordHash;
  if (!hash || typeof pw !== "string" || !pw) return false;
  return kind === "user" ? bcrypt.compare(pw, hash) : verifyPassword(pw, hash);
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const { db, kind, doc } = await load(session);
  if (!doc) return NextResponse.json({ error: "Login not found" }, { status: 404 });
  const state = (kind === "user" ? doc.twoStep : doc.auth?.twoStep) as TwoStepState | undefined;
  const settings = await getAuthSettings(db);
  return NextResponse.json({
    enabled: isEnrolled(state), method: isEnrolled(state) ? (state?.method ?? null) : null,
    backupCodesLeft: isEnrolled(state) ? (state?.backupCodes?.length ?? 0) : 0,
    required: twoStepRequiredFor(session.role, settings.twoStepForAdmins),
    email: accountEmail(kind, doc).to ?? null,
  });
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const { db, kind, doc } = await load(session);
  if (!doc) return NextResponse.json({ error: "Login not found" }, { status: 404 });
  const coll = db.collection(kind === "user" ? "users" : "members");
  const path = twoStepPath(kind);
  const state = (kind === "user" ? doc.twoStep : doc.auth?.twoStep) as TwoStepState | undefined;
  const who = actorFromSession(session);
  const meta = requestMeta(request);
  const account = String(kind === "user" ? doc.username : doc.auth?.username ?? "");

  if (body.action === "begin-app") {
    if (isEnrolled(state)) return NextResponse.json({ error: "Two-step verification is already on. Turn it off first to change method." }, { status: 409 });
    const secret = newSecret();
    await coll.updateOne({ _id: doc._id }, { $set: { [path]: { method: "app", pending: { secretEnc: sealSecret(secret), at: new Date() } } } });
    return NextResponse.json({ secret, otpauth: otpauthUri(secret, account || "login"), qr: await QRCode.toDataURL(otpauthUri(secret, account || "login"), { margin: 1, width: 220 }) });
  }

  if (body.action === "begin-email") {
    if (isEnrolled(state)) return NextResponse.json({ error: "Two-step verification is already on." }, { status: 409 });
    if (!accountEmail(kind, doc).to) return NextResponse.json({ error: "This login has no email address to send codes to." }, { status: 400 });
    await coll.updateOne({ _id: doc._id }, { $set: { [path]: { method: "email" } } });
    const sent = await sendTwoStepEmailCode(db, { kind, id: String(doc._id) });
    return sent ? NextResponse.json({ sent: true }) : NextResponse.json({ error: "We couldn't send the email. Try again shortly." }, { status: 502 });
  }

  if (body.action === "confirm") {
    if (isEnrolled(state)) return NextResponse.json({ error: "Already on" }, { status: 409 });
    let method: "app" | "email" | null = null;
    const patch: Record<string, unknown> = {};
    if (state?.method === "app" && state.pending) {
      const secret = openSecret(state.pending.secretEnc);
      const step = verifyTotp(secret, String(body.code ?? ""));
      if (step === null) return NextResponse.json({ error: "That code isn't right. Check the time on your phone and try the next code." }, { status: 400 });
      method = "app"; patch.secretEnc = state.pending.secretEnc; patch.lastUsedStep = step; patch.pending = null;
    } else if (state?.method === "email") {
      if (checkEmailCode(state.emailCode, String(body.code ?? "")) !== "ok") return NextResponse.json({ error: "That code isn't right or has expired." }, { status: 400 });
      method = "email"; patch.emailCode = null;
    }
    if (!method) return NextResponse.json({ error: "Start set-up first." }, { status: 400 });
    const codes = newBackupCodes();
    await coll.updateOne({ _id: doc._id }, { $set: { [path]: { method, enabledAt: new Date(), backupCodes: codes.hashes, ...patch } } });
    await logAuthEvent(db, "two_step_enabled", { actor: who, ...meta, detail: { method } });
    const res = NextResponse.json({ enabled: true, method, backupCodes: codes.plain });
    if (session.twoStepRequired) {
      const { twoStepRequired: _t, ...rest } = session;
      void _t;
      await attachSessionCookie(res, rest as SessionData);
    }
    return res;
  }

  if (body.action === "new-backup-codes") {
    if (!isEnrolled(state)) return NextResponse.json({ error: "Two-step verification is off." }, { status: 400 });
    if (!(await passwordOk(kind, doc, body.password))) return NextResponse.json({ error: "Your password isn't right." }, { status: 403 });
    const codes = newBackupCodes();
    await coll.updateOne({ _id: doc._id }, { $set: { [`${path}.backupCodes`]: codes.hashes } });
    await logAuthEvent(db, "backup_codes_regenerated", { actor: who, ...meta });
    return NextResponse.json({ backupCodes: codes.plain });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function DELETE(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const { db, kind, doc } = await load(session);
  if (!doc) return NextResponse.json({ error: "Login not found" }, { status: 404 });
  const settings = await getAuthSettings(db);
  if (twoStepRequiredFor(session.role, settings.twoStepForAdmins)) {
    return NextResponse.json({ error: "Two-step verification is required for your role, so it can't be turned off." }, { status: 403 });
  }
  if (!(await passwordOk(kind, doc, body.password))) return NextResponse.json({ error: "Your password isn't right." }, { status: 403 });
  await db.collection(kind === "user" ? "users" : "members").updateOne({ _id: doc._id }, { $unset: { [twoStepPath(kind)]: "" } });
  await logAuthEvent(db, "two_step_disabled", { actor: actorFromSession(session), ...requestMeta(request) });
  return NextResponse.json({ enabled: false });
}
