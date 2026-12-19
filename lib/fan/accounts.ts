// lib/fan/accounts.ts — fan accounts for the fantasy league. Email, nickname and a password, with the email verified
// before the first sign-in. Nothing else about the person is kept.
import type { Db } from "mongodb";
import bcrypt from "bcryptjs";
import { createHash, randomBytes, randomUUID } from "crypto";
import { nicknameKey, normaliseEmail, signupProblem, type SignupInput } from "@/lib/fan/rules";

type Doc = Record<string, unknown>;
export const FANS = "fan_accounts";
const VERIFY_HOURS = 48;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const iso = (d: Date) => d.toISOString();

export type SignupResult =
  | { ok: true; fanId: string; token: string; email: string }
  | { ok: true; existing: true; email: string }
  | { ok: false; error: string; status: number };

/** Creates the account and a verification token. An email already in use gets no new account (the caller tells that person by email). */
export async function signUp(db: Db, input: Partial<SignupInput>, now = new Date()): Promise<SignupResult> {
  const problem = signupProblem(input);
  if (problem) return { ok: false, error: problem, status: 400 };
  const email = normaliseEmail(input.email);
  const nick = String(input.nickname).trim();
  const col = db.collection(FANS);
  if (await col.findOne({ email })) return { ok: true, existing: true, email };
  if (await col.findOne({ nicknameKey: nicknameKey(nick) })) return { ok: false, error: "That nickname is taken. Choose another.", status: 409 };
  const token = randomBytes(32).toString("base64url");
  const fanId = `fan-${randomUUID()}`;
  await col.insertOne({
    fanId, email, nickname: nick, nicknameKey: nicknameKey(nick), passwordHash: await bcrypt.hash(String(input.password), 12), status: "active",
    ageConfirmedAt: iso(now), createdAt: iso(now), emailVerifiedAt: null, verifyHash: sha(token), verifyExpires: iso(new Date(now.getTime() + VERIFY_HOURS * 3_600_000)), failedLogins: 0,
  });
  return { ok: true, fanId, token, email };
}

export async function verifyEmail(db: Db, token: string, now = new Date()): Promise<{ ok: true; fanId: string; nickname: string } | { ok: false; error: string }> {
  if (!token || token.length < 20) return { ok: false, error: "That link isn't valid." };
  const fan = (await db.collection(FANS).findOne({ verifyHash: sha(token) })) as Doc | null;
  if (!fan) return { ok: false, error: "That link isn't valid, or it was already used." };
  if (Date.parse(String(fan.verifyExpires)) < now.getTime()) return { ok: false, error: "That link has expired. Ask for a new one." };
  await db.collection(FANS).updateOne({ fanId: fan.fanId }, { $set: { emailVerifiedAt: iso(now) }, $unset: { verifyHash: "", verifyExpires: "" } });
  return { ok: true, fanId: String(fan.fanId), nickname: String(fan.nickname) };
}

/** A fresh verification link for an unverified account. Returns null when there is nothing to send (no account, or already verified). */
export async function newVerifyToken(db: Db, emailIn: string, now = new Date()): Promise<{ token: string; email: string } | null> {
  const email = normaliseEmail(emailIn);
  const fan = (await db.collection(FANS).findOne({ email, emailVerifiedAt: null, status: "active" })) as Doc | null;
  if (!fan) return null;
  const token = randomBytes(32).toString("base64url");
  await db.collection(FANS).updateOne({ fanId: fan.fanId }, { $set: { verifyHash: sha(token), verifyExpires: iso(new Date(now.getTime() + VERIFY_HOURS * 3_600_000)) } });
  return { token, email };
}

export type LoginResult = { ok: true; fanId: string; nickname: string } | { ok: false; error: string; status: number; unverified?: boolean };

export async function login(db: Db, emailIn: string, password: string, now = new Date()): Promise<LoginResult> {
  const generic = { ok: false as const, error: "Email or password isn't right.", status: 401 };
  const col = db.collection(FANS);
  const fan = (await col.findOne({ email: normaliseEmail(emailIn) })) as Doc | null;
  if (!fan || fan.status !== "active") { await bcrypt.compare(String(password), "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali"); return generic; }
  if (fan.lockedUntil && Date.parse(String(fan.lockedUntil)) > now.getTime()) return { ok: false, error: "Too many tries. Wait a few minutes and try again.", status: 429 };
  if (!(await bcrypt.compare(String(password), String(fan.passwordHash)))) {
    const fails = Number(fan.failedLogins ?? 0) + 1;
    await col.updateOne({ fanId: fan.fanId }, { $set: fails >= MAX_FAILS ? { failedLogins: 0, lockedUntil: iso(new Date(now.getTime() + LOCK_MINUTES * 60_000)) } : { failedLogins: fails } });
    return generic;
  }
  if (!fan.emailVerifiedAt) return { ok: false, error: "Check your email and open the link we sent to confirm your address.", status: 403, unverified: true };
  await col.updateOne({ fanId: fan.fanId }, { $set: { failedLogins: 0, lastLoginAt: iso(now) }, $unset: { lockedUntil: "" } });
  return { ok: true, fanId: String(fan.fanId), nickname: String(fan.nickname) };
}

/** Removes the account. (Their picks are removed by the league code, which owns them.) */
export async function deleteFan(db: Db, fanId: string): Promise<void> {
  await db.collection(FANS).deleteOne({ fanId });
}
