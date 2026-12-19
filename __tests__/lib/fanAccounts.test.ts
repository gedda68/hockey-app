import { describe, expect, it } from "vitest";
import { writableDb } from "../helpers/writableDb";
import { login, newVerifyToken, signUp, verifyEmail } from "@/lib/fan/accounts";
import { nicknameProblem, signupProblem } from "@/lib/fan/rules";
import { readFanToken, signFanToken } from "@/lib/fan/session";

process.env.JWT_SECRET = "test-secret-for-fan-tests-0123456789";
const NOW = new Date("2027-03-01T00:00:00Z");
const good = { email: "Fan@Example.com ", nickname: "TipMaster", password: "correct-horse-battery", ageConfirmed: true };

describe("fan sign-up rules", () => {
  it("accepts a good sign-up and explains what is wrong with a bad one", () => {
    expect(signupProblem(good)).toBeNull();
    expect(signupProblem({ ...good, ageConfirmed: false })).toMatch(/16/);
    expect(signupProblem({ ...good, email: "nope" })).toMatch(/email/i);
    expect(signupProblem({ ...good, password: "short" })).toMatch(/10 characters/);
  });
  it("keeps nicknames clean", () => {
    for (const bad of ["ab", "x".repeat(21), "has space", "admin", "Mod_erator", "12345", "super-fuck"]) expect(nicknameProblem(bad), bad).not.toBeNull();
    for (const ok of ["TipMaster", "stick_2_goal", "Pen-Corner99"]) expect(nicknameProblem(ok), ok).toBeNull();
  });
});

describe("fan accounts", () => {
  it("signs up, needs the email confirmed, then signs in", async () => {
    const db = writableDb({ fan_accounts: [] });
    const s = await signUp(db as never, good, NOW);
    if (!s.ok || "existing" in s) throw new Error("expected a new account");
    expect(s.email).toBe("fan@example.com");
    const early = await login(db as never, "fan@example.com", good.password, NOW);
    expect(early.ok).toBe(false);
    expect(!early.ok && early.unverified).toBe(true);
    const v = await verifyEmail(db as never, s.token, NOW);
    expect(v.ok).toBe(true);
    expect((await verifyEmail(db as never, s.token, NOW)).ok).toBe(false); // one use only
    const ok = await login(db as never, "FAN@example.com", good.password, NOW);
    expect(ok.ok && ok.nickname).toBe("TipMaster");
  });
  it("never stores the password or a real name, only a hash", async () => {
    const db = writableDb({ fan_accounts: [] });
    await signUp(db as never, good, NOW);
    const row = JSON.stringify((db as never as { collection: (n: string) => { find: (q: object) => { toArray: () => Promise<unknown[]> } } }).collection("fan_accounts") && await (db as never as { collection: (n: string) => { find: (q: object) => { toArray: () => Promise<unknown[]> } } }).collection("fan_accounts").find({}).toArray());
    expect(row).not.toContain(good.password);
    expect(row).toContain("$2");
  });
  it("tells an existing email apart without creating a second account, and rejects a taken nickname", async () => {
    const db = writableDb({ fan_accounts: [] });
    await signUp(db as never, good, NOW);
    const again = await signUp(db as never, good, NOW);
    expect(again.ok && "existing" in again).toBe(true);
    const clash = await signUp(db as never, { ...good, email: "other@example.com", nickname: "tipmaster" }, NOW);
    expect(!clash.ok && clash.status).toBe(409);
  });
  it("locks after five wrong passwords, and expired links stop working", async () => {
    const db = writableDb({ fan_accounts: [] });
    const s = await signUp(db as never, good, NOW);
    if (!s.ok || "existing" in s) throw new Error("expected a new account");
    expect((await verifyEmail(db as never, s.token, new Date(NOW.getTime() + 49 * 3_600_000))).ok).toBe(false);
    const fresh = await newVerifyToken(db as never, good.email, NOW);
    expect(fresh && (await verifyEmail(db as never, fresh.token, NOW)).ok).toBe(true);
    for (let i = 0; i < 5; i++) await login(db as never, good.email, "wrong-password-here", NOW);
    const locked = await login(db as never, good.email, good.password, NOW);
    expect(!locked.ok && locked.status).toBe(429);
    expect((await login(db as never, good.email, good.password, new Date(NOW.getTime() + 16 * 60_000))).ok).toBe(true);
  });
});

describe("fan session", () => {
  it("round-trips and rejects other tokens", async () => {
    const t = await signFanToken({ fanId: "fan-1", nickname: "TipMaster" });
    expect(await readFanToken(t)).toEqual({ fanId: "fan-1", nickname: "TipMaster" });
    expect(await readFanToken(t + "x")).toBeNull();
    expect(await readFanToken(undefined)).toBeNull();
  });
});
