// lib/auth/passwordPolicy.ts
// What counts as an acceptable password. Pure, so the server and the forms apply the same rules.

export const MIN_PASSWORD_LENGTH = 10;

const COMMON = new Set([
  "password","password1","password12","password123","passw0rd","qwerty","qwerty123","qwertyuiop","letmein","welcome",
  "welcome1","welcome123","admin","admin123","administrator","iloveyou","monkey","dragon","football","hockey",
  "hockey123","changeme","change-me","abc123","abcd1234","123456","1234567","12345678","123456789","1234567890",
  "111111","000000","trustno1","sunshine","princess","master","login","letmein1","test1234","hockeyclub",
]);

export interface PolicyContext { username?: string; email?: string; firstName?: string; lastName?: string }

/** Returns the first problem, or null when the password is acceptable. */
export function passwordProblem(pw: unknown, ctx: PolicyContext = {}): string | null {
  const p = typeof pw === "string" ? pw : "";
  if (p.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (p.length > 128) return "Password must be 128 characters or fewer.";
  const lower = p.toLowerCase();
  const letters = lower.replace(/[^a-z]/g, "");
  if (COMMON.has(lower) || COMMON.has(letters) ) return "That password is too common. Choose something harder to guess.";
  if (new Set(lower).size < 5) return "Password needs more variety.";
  if (/^(.)\1+$/.test(p)) return "Password can't be one repeated character.";
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  if (classes < 2 && p.length < 16) return "Mix letters with numbers or symbols, or use a longer passphrase (16+ characters).";
  const personal = [ctx.username, ctx.email?.split("@")[0], ctx.firstName, ctx.lastName]
    .map((v) => String(v ?? "").toLowerCase()).filter((v) => v.length >= 4);
  if (personal.some((v) => lower.includes(v))) return "Password can't contain your name or username.";
  return null;
}
