import { describe, it, expect } from "vitest";
import { attemptKey, emptyAttempts, isLocked, lockedMessage, minutesLeft, registerFailure, MAX_FAILURES, LOCK_MINUTES, type AttemptState } from "@/lib/auth/lockout";

const t0 = new Date("2026-12-08T00:00:00Z");
const minutes = (n: number) => new Date(t0.getTime() + n * 60_000);

function failTimes(n: number, start: AttemptState = emptyAttempts(), at = t0) {
  let s = start; let locked = false;
  for (let i = 0; i < n; i++) ({ state: s, locked } = registerFailure(s, at));
  return { s, locked };
}

describe("lockout", () => {
  it("locks on the fifth wrong password, for 15 minutes", () => {
    expect(failTimes(MAX_FAILURES - 1).locked).toBe(false);
    const { s, locked } = failTimes(MAX_FAILURES);
    expect(locked).toBe(true);
    expect(isLocked(s, t0)).toBe(true);
    expect(minutesLeft(s, t0)).toBe(15);
    expect(isLocked(s, minutes(16))).toBe(false);
  });
  it("each further lock lasts longer, up to a day", () => {
    let s = emptyAttempts(); const lengths: number[] = [];
    let now = t0;
    for (let round = 0; round < 7; round++) {
      s = failTimes(MAX_FAILURES, { ...s, lockedUntil: null }, now).s;
      lengths.push(minutesLeft(s, now));
      now = new Date(s.lockedUntil!.getTime() + 1000);
    }
    expect(lengths).toEqual([...LOCK_MINUTES, LOCK_MINUTES[LOCK_MINUTES.length - 1], LOCK_MINUTES[LOCK_MINUTES.length - 1]]);
  });
  it("failures more than an hour apart don't add up", () => {
    let s = failTimes(MAX_FAILURES - 1).s;
    s = registerFailure(s, minutes(120)).state;
    expect(s.fails).toBe(1);
    expect(isLocked(s, minutes(120))).toBe(false);
  });
  it("doesn't count more failures while locked", () => {
    const { s } = failTimes(MAX_FAILURES);
    const again = registerFailure(s, minutes(1));
    expect(again.locked).toBe(false);
    expect(again.state).toBe(s);
  });
  it("a real login and an unknown name are keyed so both can lock the same way", () => {
    expect(attemptKey({ kind: "user", id: "u1" }, "anything")).toBe("u:u1");
    expect(attemptKey({ kind: "member", id: "abc" }, "anything")).toBe("m:abc");
    expect(attemptKey(null, "  NoSuchPerson ")).toBe("x:nosuchperson");
  });
  it("tells the same thing to everyone", () => {
    expect(lockedMessage(15)).toMatch(/Try again in 15 minutes/);
    expect(lockedMessage(1)).toMatch(/1 minute,/);
  });
});
