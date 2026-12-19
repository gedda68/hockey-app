// lib/fan/rules.ts — what a fantasy-league (fan) sign-up must look like. Pure, so the server and the forms agree.
// A fan account holds only an email, a nickname and a password: no real name, no date of birth.
import { passwordProblem } from "@/lib/auth/passwordPolicy";

export const MIN_AGE = 16;
const RESERVED = ["admin", "administrator", "moderator", "mod", "staff", "support", "official", "officials", "umpire", "system", "hockey", "league", "root", "owner", "sponsor", "anonymous", "null", "undefined"];
// Kept short on purpose: it stops the obvious. Anything else is dealt with by suspending the account.
const BLOCKED = ["fuck", "shit", "cunt", "nigg", "fag", "rape", "nazi", "hitler", "slut", "whore", "bitch", "dick", "cock", "pussy", "tits"];

export const normaliseEmail = (v: unknown): string => String(v ?? "").trim().toLowerCase();
export const nicknameKey = (v: unknown): string => String(v ?? "").trim().toLowerCase();

export function nicknameProblem(v: unknown): string | null {
  const n = String(v ?? "").trim();
  if (n.length < 3 || n.length > 20) return "Nickname must be 3 to 20 characters.";
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(n)) return "Use letters, numbers, dashes and underscores only.";
  const k = n.toLowerCase().replace(/[-_]/g, "");
  if (RESERVED.includes(k)) return "That nickname is reserved. Choose another.";
  if (BLOCKED.some((b) => k.includes(b))) return "Please choose a different nickname.";
  if (/^\d+$/.test(n)) return "Add some letters to your nickname.";
  return null;
}

export function emailProblem(v: unknown): string | null {
  const e = normaliseEmail(v);
  if (e.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return "Enter a valid email address.";
  return null;
}

export interface SignupInput { email: string; nickname: string; password: string; ageConfirmed: boolean }

/** The first problem with a sign-up, or null. */
export function signupProblem(i: Partial<SignupInput>): string | null {
  return emailProblem(i.email) ?? nicknameProblem(i.nickname)
    ?? passwordProblem(i.password, { email: normaliseEmail(i.email), username: String(i.nickname ?? "") })
    ?? (i.ageConfirmed === true ? null : `You need to be ${MIN_AGE} or older to join.`);
}
