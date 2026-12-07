// lib/auth/passwordPolicy.ts
// What counts as an acceptable password. Pure, so the server and the forms apply the same rules.

export const MIN_PASSWORD_LENGTH = 10;

const COMMON = new Set([
  // the usual suspects (checked as typed, and again with digits and symbols stripped)
  "password","passw0rd","pass","passwort","qwerty","qwertyuiop","qwertyui","asdfgh","asdfghjkl","zxcvbn","zxcvbnm","azerty","qazwsx",
  "letmein","welcome","admin","administrator","root","user","guest","login","signin","secret","changeme","change-me","default","temp","temporary",
  "iloveyou","monkey","dragon","football","baseball","basketball","soccer","hockey","cricket","rugby","tennis","golf","sunshine","princess","master",
  "shadow","superman","batman","trustno","starwars","pokemon","mustang","michael","jennifer","jessica","ashley","charlie","daniel","matthew",
  "thomas","jordan","hunter","buster","soccer","killer","freedom","whatever","computer","internet","football","liverpool","chelsea","arsenal",
  "abc","abcd","abcde","abcdef","abcdefg","aaaa","hello","hellothere","hockeyclub","hockeyteam","hockeyplayer","clubadmin","clubmember","hockeyaustralia",
  "queensland","brisbane","australia","commercial","welcome1","welcomehome","spring","summer","autumn","winter","january","february","march","april","may",
  "june","july","august","september","october","november","december","monday","tuesday","wednesday","thursday","friday","saturday","sunday",
  // digit-only passwords (letters stripped leaves "" so these are matched as typed)
  "123456","1234567","12345678","123456789","1234567890","12345","1234","111111","000000","654321","123123","112233","121212","987654321","1q2w3e4r","1qaz2wsx",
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
