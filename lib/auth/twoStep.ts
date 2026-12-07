// lib/auth/twoStep.ts
// Two-step verification: the secret and backup codes kept on a login, the short-lived challenge issued after a
// correct password, emailed codes, and which logins must have it. Stored the same way on `users` (twoStep) and
// on members (auth.twoStep).
//
// twoStep = { method: "app" | "email", secretEnc?, enabledAt, backupCodes: [sha256 hex], lastUsedStep? , pending?: { secretEnc, at } }

import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { verifyTotp } from "@/lib/auth/totp";

export type TwoStepMethod = "app" | "email";
export interface TwoStepState {
  method: TwoStepMethod;
  secretEnc?: string;
  enabledAt?: Date | string;
  backupCodes?: string[];
  lastUsedStep?: number | null;
  /** An emailed code waiting to be entered: { hash, expires, tries }. */
  emailCode?: { hash: string; expires: Date | string; tries: number } | null;
  pending?: { secretEnc: string; at: Date | string } | null;
}

/** Roles that must have two-step verification (they can manage other people's logins). */
export const TWO_STEP_REQUIRED_ROLES = ["super-admin", "association-admin", "club-admin"];
export const twoStepRequiredFor = (role: string | null | undefined, setting: boolean) => setting && TWO_STEP_REQUIRED_ROLES.includes(String(role ?? ""));
/** Same as hasTwoStep without narrowing the type (for code that also handles a half-finished set-up). */
export const isEnrolled = (s: unknown): boolean => hasTwoStep(s);
export const hasTwoStep = (s: unknown): s is TwoStepState => !!s && typeof s === "object" && !!(s as TwoStepState).enabledAt && !!(s as TwoStepState).method;

const secretKey = () => {
  const s = process.env.JWT_SECRET || process.env.SESSION_SECRET;
  if (!s) throw new Error("JWT_SECRET is not set");
  return s;
};
const key32 = () => createHash("sha256").update(`two-step|${secretKey()}`).digest();

// ── The authenticator secret is encrypted at rest ───────────────────────────────────────────────────────────
export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key32(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}
export function openSecret(sealed: string): string {
  const [iv, tag, enc] = sealed.split(".").map((p) => Buffer.from(p, "base64"));
  const d = createDecipheriv("aes-256-gcm", key32(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

// ── Backup codes: ten, single-use, stored hashed ─────────────────────────────────────────────────────────────
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newBackupCodes(n = 10): { plain: string[]; hashes: string[] } {
  const plain = Array.from({ length: n }, () => {
    const raw = Array.from({ length: 10 }, () => ALPHA[randomInt(ALPHA.length)]).join("");
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
  return { plain, hashes: plain.map((p) => sha(normBackup(p))) };
}
const normBackup = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Returns the remaining hashes when the code was valid (and so is now used up), or null. */
export function consumeBackupCode(hashes: string[] | undefined, code: string): string[] | null {
  const h = sha(normBackup(code));
  const list = hashes ?? [];
  const i = list.findIndex((x) => x.length === h.length && timingSafeEqual(Buffer.from(x), Buffer.from(h)));
  if (i < 0 || normBackup(code).length !== 10) return null;
  return list.filter((_, j) => j !== i);
}

// ── Emailed codes ────────────────────────────────────────────────────────────────────────────────────────────
export const EMAIL_CODE_MINUTES = 10;
export const EMAIL_CODE_TRIES = 5;
export function newEmailCode(now = new Date()): { code: string; stored: NonNullable<TwoStepState["emailCode"]> } {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return { code, stored: { hash: sha(code), expires: new Date(now.getTime() + EMAIL_CODE_MINUTES * 60_000), tries: 0 } };
}
export function checkEmailCode(stored: TwoStepState["emailCode"], code: string, now = new Date()): "ok" | "wrong" | "expired" | "none" {
  if (!stored) return "none";
  if (new Date(stored.expires).getTime() < now.getTime() || stored.tries >= EMAIL_CODE_TRIES) return "expired";
  const h = sha(String(code ?? "").replace(/\s+/g, ""));
  return h.length === stored.hash.length && timingSafeEqual(Buffer.from(h), Buffer.from(stored.hash)) ? "ok" : "wrong";
}

// ── Deciding whether a typed code is right ────────────────────────────────────────────────────────────────────
export type CodeResult =
  | { ok: true; patch: Partial<TwoStepState>; usedBackup: boolean }
  | { ok: false; reason: "wrong" | "expired" | "none"; patch?: Partial<TwoStepState> };

export function checkCode(state: TwoStepState, rawCode: string, now = new Date()): CodeResult {
  const code = String(rawCode ?? "").trim();
  if (/^\d{6}$/.test(code.replace(/\s+/g, ""))) {
    if (state.method === "app" && state.secretEnc) {
      const step = verifyTotp(openSecret(state.secretEnc), code, { now: now.getTime(), lastUsedStep: state.lastUsedStep });
      return step === null ? { ok: false, reason: "wrong" } : { ok: true, patch: { lastUsedStep: step }, usedBackup: false };
    }
    if (state.method === "email") {
      const r = checkEmailCode(state.emailCode, code, now);
      if (r === "ok") return { ok: true, patch: { emailCode: null }, usedBackup: false };
      if (r === "wrong") return { ok: false, reason: "wrong", patch: { emailCode: { ...state.emailCode!, tries: state.emailCode!.tries + 1 } } };
      return { ok: false, reason: r };
    }
  }
  const left = consumeBackupCode(state.backupCodes, code);
  if (left) return { ok: true, patch: { backupCodes: left }, usedBackup: true };
  return { ok: false, reason: "wrong" };
}

// ── The challenge: proof that the password was right, valid for five minutes ───────────────────────────────────
export interface Challenge { kind: "user" | "member"; id: string; attemptsKey: string; remember: boolean }
const CH_ISSUER = "two-step-challenge";
const chKey = () => new TextEncoder().encode(`${secretKey()}|challenge`);
export async function signChallenge(c: Challenge): Promise<string> {
  return new SignJWT({ ...c }).setProtectedHeader({ alg: "HS256" }).setIssuer(CH_ISSUER).setIssuedAt().setExpirationTime("5m").sign(chKey());
}
export async function readChallenge(token: unknown): Promise<Challenge | null> {
  try {
    const { payload } = await jwtVerify(String(token ?? ""), chKey(), { algorithms: ["HS256"], issuer: CH_ISSUER });
    if ((payload.kind !== "user" && payload.kind !== "member") || typeof payload.id !== "string") return null;
    return { kind: payload.kind, id: payload.id, attemptsKey: String(payload.attemptsKey ?? ""), remember: payload.remember === true };
  } catch { return null; }
}
