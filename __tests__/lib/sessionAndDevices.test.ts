import { describe, expect, it } from "vitest";
import { canRemember, lifetimeFor, skipsIdleSignOut, clampSessionHours, clampRememberDays } from "@/lib/auth/sessionLifetime";
import { assessSignIn, describeDevice, deviceId } from "@/lib/auth/devices";
import { passwordProblem } from "@/lib/auth/passwordPolicy";

const S = { sessionHours: 12, rememberDays: 14, allowRemember: true };
const CHROME_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36";
const SAFARI_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1";

describe("session lifetime", () => {
  it("is 12 hours unless remembered", () => {
    expect(lifetimeFor({ wantsRemember: false, role: "player" }, S)).toEqual({ remember: false, hours: 12 });
  });
  it("remembers ordinary members for 14 days", () => {
    expect(lifetimeFor({ wantsRemember: true, role: "player" }, S)).toEqual({ remember: true, hours: 336 });
  });
  it("never remembers admin roles, or when switched off", () => {
    for (const r of ["super-admin", "association-admin", "club-admin"]) expect(canRemember(r)).toBe(false);
    expect(lifetimeFor({ wantsRemember: true, role: "club-admin" }, S).remember).toBe(false);
    expect(lifetimeFor({ wantsRemember: true, role: "player" }, { ...S, allowRemember: false }).remember).toBe(false);
  });
  it("skips the idle timer only for remembered non-admin roles", () => {
    expect(skipsIdleSignOut(true, "player")).toBe(true);
    expect(skipsIdleSignOut(true, "club-admin")).toBe(false);
    expect(skipsIdleSignOut(false, "player")).toBe(false);
  });
  it("clamps settings", () => {
    expect(clampSessionHours(500)).toBe(72);
    expect(clampSessionHours("x")).toBe(12);
    expect(clampRememberDays(0)).toBe(1);
  });
});

describe("device recognition", () => {
  it("describes browsers", () => {
    expect(describeDevice(CHROME_WIN).label).toBe("Chrome on Windows");
    expect(describeDevice(SAFARI_IOS).label).toBe("Safari on iOS");
  });
  it("does not warn on the very first sign-in", () => {
    const r = assessSignIn([], new Date(), { accountKey: "a", userAgent: CHROME_WIN, country: "AU" });
    expect(r.warn).toBe(false);
    expect(r.updated).toHaveLength(1);
  });
  it("warns about a new device but not a known one", () => {
    const now = new Date();
    const first = assessSignIn([], now, { accountKey: "a", userAgent: CHROME_WIN, country: "AU" });
    expect(assessSignIn(first.updated, now, { accountKey: "a", userAgent: CHROME_WIN, country: "AU" }).warn).toBe(false);
    const other = assessSignIn(first.updated, now, { accountKey: "a", userAgent: SAFARI_IOS, country: "AU" });
    expect(other).toMatchObject({ newDevice: true, newCountry: false, warn: true });
    expect(other.updated).toHaveLength(2);
  });
  it("warns about a new country", () => {
    const first = assessSignIn([], new Date(), { accountKey: "a", userAgent: CHROME_WIN, country: "AU" });
    expect(assessSignIn(first.updated, new Date(), { accountKey: "a", userAgent: CHROME_WIN, country: "NZ" }).newCountry).toBe(true);
  });
  it("keeps a device id per login", () => {
    expect(deviceId("a", CHROME_WIN)).not.toBe(deviceId("b", CHROME_WIN));
  });
});

describe("password policy", () => {
  it("rejects short, common, repetitive and personal passwords", () => {
    expect(passwordProblem("short1A")).toMatch(/at least 10/);
    expect(passwordProblem("password123")).toMatch(/common/);
    expect(passwordProblem("aaaaaaaaaaaa")).toBeTruthy();
    expect(passwordProblem("Gedda68!club", { username: "gedda68" })).toMatch(/name or username/);
    expect(passwordProblem("onlylowercaseletters")).toBeNull(); // 20 chars passphrase
    expect(passwordProblem("lowercase")).toBeTruthy();
  });
  it("rejects common words with digits or symbols added", () => {
    for (const p of ["Password123!", "Welcome2026!!", "Qwerty12345", "Hockey2026!!", "Brisbane#2026", "Summer2026!!"]) expect(passwordProblem(p), p).toMatch(/common/);
  });
  it("accepts a reasonable password", () => {
    expect(passwordProblem("Blue-Hockey-Sticks-42")).toBeNull();
    expect(passwordProblem("hunter2hunter2")).toBeNull();
  });
});
