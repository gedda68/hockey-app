import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { sealField, openField, isSealed, maskTail, fieldKeyConfigured } from "@/lib/security/fieldCrypto";
import { sealWwcc, revealWwcc, maskRosterStaff, keepWwccNumbers } from "@/lib/coaching/wwccNumber";

const KEY = "k".repeat(40);
const OLD = "o".repeat(40);
let saved: [string | undefined, string | undefined];
beforeEach(() => { saved = [process.env.FIELD_ENCRYPTION_KEY, process.env.FIELD_ENCRYPTION_KEY_PREVIOUS]; process.env.FIELD_ENCRYPTION_KEY = KEY; delete process.env.FIELD_ENCRYPTION_KEY_PREVIOUS; });
afterEach(() => { for (const [i, k] of ["FIELD_ENCRYPTION_KEY", "FIELD_ENCRYPTION_KEY_PREVIOUS"].entries()) { if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i]; } });

describe("field encryption", () => {
  it("round-trips and hides the value", () => {
    const s = sealField("WWC1234567E", "wwcc-card");
    expect(isSealed(s)).toBe(true);
    expect(s).not.toContain("1234567");
    expect(openField(s, "wwcc-card")).toBe("WWC1234567E");
  });
  it("won't open under a different purpose, and gives a new result each time", () => {
    const s = sealField("abc12345", "wwcc-card");
    expect(openField(s, "other")).toBeNull();
    expect(sealField("abc12345", "wwcc-card")).not.toBe(s);
  });
  it("opens old values after a key change using the previous key", () => {
    process.env.FIELD_ENCRYPTION_KEY = OLD;
    const s = sealField("secret-number", "p");
    process.env.FIELD_ENCRYPTION_KEY = KEY; process.env.FIELD_ENCRYPTION_KEY_PREVIOUS = OLD;
    expect(openField(s, "p")).toBe("secret-number");
    delete process.env.FIELD_ENCRYPTION_KEY_PREVIOUS;
    expect(openField(s, "p")).toBeNull();
  });
  it("stores plain text when no key is set, and still reads it back", () => {
    delete process.env.FIELD_ENCRYPTION_KEY;
    expect(fieldKeyConfigured()).toBe(false);
    expect(sealField("plain-1", "p")).toBe("plain-1");
    expect(openField("plain-1", "p")).toBe("plain-1");
  });
  it("shows only the last four characters", () => {
    expect(maskTail("WWC1234567E")).toBe("•••• 567E");
    expect(maskTail("")).toBe("");
  });
});

const roster = () => ({ teams: [{ name: "U12", staff: [{ id: "s1", memberId: "m1", wwccCardNumber: sealWwcc("WWC9998887X") }, { id: "s2", memberId: "m2" }] }] });

describe("staff card numbers on rosters", () => {
  it("are masked before leaving the server", () => {
    const r = roster(); maskRosterStaff(r);
    const [a, b] = r.teams[0].staff as Record<string, unknown>[];
    expect(a.wwccCardNumber).toBeUndefined();
    expect(a.wwccCardNumberSet).toBe(true);
    expect(a.wwccCardNumberMasked).toBe("•••• 887X");
    expect(JSON.stringify(r)).not.toContain("9998");
    expect(b.wwccCardNumberSet).toBeUndefined();
  });
  it("survive a save from a screen that never had them", () => {
    const old = roster();
    const fromScreen = { teams: [{ name: "U12", staff: [{ id: "s1", memberId: "m1", wwccCardNumberSet: true, wwccCardNumberMasked: "•••• 887X" }, { id: "s2", memberId: "m2" }] }] };
    keepWwccNumbers(old.teams, fromScreen.teams);
    const [a, b] = fromScreen.teams[0].staff as Record<string, unknown>[];
    expect(revealWwcc(a.wwccCardNumber)).toBe("WWC9998887X");
    expect(a.wwccCardNumberMasked).toBeUndefined();
    expect(b.wwccCardNumber).toBeUndefined();
  });
  it("are sealed when a screen does send a new one", () => {
    const teams = [{ staff: [{ id: "s9", wwccCardNumber: "NEW-5550001" }] }];
    keepWwccNumbers([], teams);
    expect(isSealed(teams[0].staff[0].wwccCardNumber)).toBe(true);
    expect(revealWwcc(teams[0].staff[0].wwccCardNumber)).toBe("NEW-5550001");
  });
});
