import { describe, expect, it, beforeAll } from "vitest";
import { base32Decode, base32Encode, hotp, newSecret, totpAt, verifyTotp, otpauthUri } from "@/lib/auth/totp";
import { checkCode, newBackupCodes, newEmailCode, sealSecret, openSecret, signChallenge, readChallenge, twoStepRequiredFor, consumeBackupCode, type TwoStepState } from "@/lib/auth/twoStep";

beforeAll(() => { process.env.JWT_SECRET = "test-secret-test-secret-test-secret-123"; });

describe("TOTP", () => {
  // RFC 4226 appendix D: secret "12345678901234567890"
  const rfcSecret = base32Encode(Buffer.from("12345678901234567890"));
  it("matches the RFC 4226 test values", () => {
    expect([0, 1, 2, 3, 9].map((c) => hotp(rfcSecret, c))).toEqual(["755224", "287082", "359152", "969429", "520489"]);
  });
  it("matches the RFC 6238 value at t=59 (last 6 digits of 94287082)", () => {
    expect(totpAt(rfcSecret, 59_000)).toBe("287082");
  });
  it("round-trips base32", () => {
    const b = Buffer.from("hello world");
    expect(base32Decode(base32Encode(b)).toString()).toBe("hello world");
  });
  it("accepts the current and neighbouring step, rejects others and replays", () => {
    const s = newSecret(); const now = 1_700_000_000_000;
    const code = totpAt(s, now);
    const step = verifyTotp(s, code, { now });
    expect(step).not.toBeNull();
    expect(verifyTotp(s, totpAt(s, now - 30_000), { now })).not.toBeNull();
    expect(verifyTotp(s, totpAt(s, now + 120_000), { now })).toBeNull();
    expect(verifyTotp(s, code, { now, lastUsedStep: step })).toBeNull();
    expect(verifyTotp(s, "12345", { now })).toBeNull();
    expect(verifyTotp(s, "abcdef", { now })).toBeNull();
  });
  it("builds an otpauth link", () => {
    expect(otpauthUri("ABC", "me@x.com", "Hockey")).toContain("secret=ABC");
  });
});

describe("two-step state", () => {
  it("encrypts the secret at rest", () => {
    const s = newSecret(); const sealed = sealSecret(s);
    expect(sealed).not.toContain(s);
    expect(openSecret(sealed)).toBe(s);
  });
  it("backup codes work once", () => {
    const { plain, hashes } = newBackupCodes(3);
    const left = consumeBackupCode(hashes, plain[0].toLowerCase());
    expect(left).toHaveLength(2);
    expect(consumeBackupCode(left!, plain[0])).toBeNull();
    expect(consumeBackupCode(hashes, "AAAAA-AAAAA")).toBeNull();
  });
  it("checkCode: app code, backup code, wrong code", () => {
    const secret = newSecret(); const now = new Date(1_700_000_000_000);
    const { plain, hashes } = newBackupCodes(2);
    const st: TwoStepState = { method: "app", secretEnc: sealSecret(secret), enabledAt: new Date(), backupCodes: hashes };
    const good = checkCode(st, totpAt(secret, now.getTime()), now);
    expect(good.ok).toBe(true);
    expect(checkCode(st, "000000", now).ok).toBe(false);
    const bk = checkCode(st, plain[1], now);
    expect(bk.ok && bk.usedBackup).toBe(true);
  });
  it("checkCode: emailed code, expiry and tries", () => {
    const { code, stored } = newEmailCode(new Date("2026-01-01T00:00:00Z"));
    const st: TwoStepState = { method: "email", enabledAt: new Date(), emailCode: stored };
    expect(checkCode(st, code, new Date("2026-01-01T00:05:00Z")).ok).toBe(true);
    const late = checkCode(st, code, new Date("2026-01-01T00:11:00Z"));
    expect(late.ok).toBe(false);
    expect(!late.ok && late.reason).toBe("expired");
    const wrong = checkCode(st, code === "000000" ? "111111" : "000000", new Date("2026-01-01T00:01:00Z"));
    expect(!wrong.ok && wrong.patch?.emailCode?.tries).toBe(1);
  });
  it("challenge tokens carry the login and can't be forged", async () => {
    const t = await signChallenge({ kind: "user", id: "u1", attemptsKey: "u:1", remember: true });
    expect(await readChallenge(t)).toEqual({ kind: "user", id: "u1", attemptsKey: "u:1", remember: true });
    expect(await readChallenge(t + "x")).toBeNull();
    expect(await readChallenge("")).toBeNull();
  });
  it("which roles must use it", () => {
    expect(twoStepRequiredFor("club-admin", true)).toBe(true);
    expect(twoStepRequiredFor("club-admin", false)).toBe(false);
    expect(twoStepRequiredFor("player", true)).toBe(false);
  });
});
