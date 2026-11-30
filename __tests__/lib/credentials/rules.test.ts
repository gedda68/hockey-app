import { describe, it, expect } from "vitest";
import { validateLodge, effectiveStatus, highestRank, meetsLevel, holdsSafety, transition, reminderFor, DEFAULT_LADDER, type CredentialLike } from "@/lib/credentials/rules";

const now = new Date("2027-03-01T00:00:00Z");
const ok = { kind: "coach", levelKey: "level-2", issuedOn: "2026-01-01", expiresOn: "2030-01-01", evidenceCount: 1 };
const cred = (o: Partial<CredentialLike>): CredentialLike => ({ status: "verified", kind: "coach", levelRank: 3, expiresOn: "2030-01-01", ...o });

describe("validateLodge", () => {
  it("accepts a complete coach or umpire credential", () => {
    expect(validateLodge(ok)).toEqual([]);
    expect(validateLodge({ ...ok, kind: "umpire" })).toEqual([]);
  });
  it("needs proof, a ladder level and sensible dates", () => {
    expect(validateLodge({ ...ok, evidenceCount: 0 }).join()).toMatch(/certificate/);
    expect(validateLodge({ ...ok, levelKey: "level-9" }).join()).toMatch(/ladder/);
    expect(validateLodge({ ...ok, expiresOn: "2025-01-01" }).join()).toMatch(/after the issue/);
    expect(validateLodge({ ...ok, issuedOn: "" }).join()).toMatch(/issued/);
    expect(validateLodge({ ...ok, kind: "x" })[0]).toMatch(/kind/);
  });
  it("code of conduct needs no proof; first aid does", () => {
    expect(validateLodge({ kind: "safety", scheme: "code-of-conduct", issuedOn: "2027-01-01", evidenceCount: 0 })).toEqual([]);
    expect(validateLodge({ kind: "safety", scheme: "first-aid", issuedOn: "2027-01-01", evidenceCount: 0 }).join()).toMatch(/certificate/);
    expect(validateLodge({ kind: "safety", scheme: "nope", issuedOn: "2027-01-01", evidenceCount: 1 }).join()).toMatch(/safety/);
  });
  it("uses an association's own ladder", () => {
    expect(validateLodge({ ...ok, levelKey: "gold" }, [{ key: "gold", label: "Gold", rank: 1 }])).toEqual([]);
  });
});

describe("status and level", () => {
  it("expires and warns", () => {
    expect(effectiveStatus({ status: "verified", expiresOn: "2026-12-31" }, now)).toBe("expired");
    expect(effectiveStatus({ status: "verified", expiresOn: "2027-04-01" }, now)).toBe("expiring");
    expect(effectiveStatus({ status: "verified", expiresOn: null }, now)).toBe("verified");
    expect(effectiveStatus({ status: "pending", expiresOn: "2030-01-01" }, now)).toBe("pending");
  });
  it("counts only current verified credentials toward a level", () => {
    const list = [cred({ levelRank: 3 }), cred({ levelRank: 5, status: "pending" }), cred({ levelRank: 4, expiresOn: "2026-01-01" }), cred({ kind: "umpire", levelRank: 5 })];
    expect(highestRank(list, "coach", now)).toBe(3);
    expect(meetsLevel(list, "coach", 3, now)).toBe(true);
    expect(meetsLevel(list, "coach", 4, now)).toBe(false);
    expect(meetsLevel([], "coach", 0, now)).toBe(true);
  });
  it("finds a current safety credential", () => {
    expect(holdsSafety([cred({ kind: "safety", scheme: "first-aid" })], "first-aid", now)).toBe(true);
    expect(holdsSafety([cred({ kind: "safety", scheme: "first-aid", expiresOn: "2026-01-01" })], "first-aid", now)).toBe(false);
  });
  it("default ladder is ordered", () => {
    expect(DEFAULT_LADDER.map((l) => l.rank)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("verification", () => {
  it("only a verifier who is not the owner decides, with a reason to reject", () => {
    expect(transition("pending", "verify", { isOwner: false, isVerifier: true })).toEqual({ ok: true, status: "verified" });
    expect(transition("pending", "verify", { isOwner: true, isVerifier: true })).toMatchObject({ ok: false });
    expect(transition("pending", "verify", { isOwner: false, isVerifier: false })).toMatchObject({ ok: false });
    expect(transition("pending", "reject", { isOwner: false, isVerifier: true })).toMatchObject({ ok: false });
    expect(transition("pending", "reject", { isOwner: false, isVerifier: true, reason: "Blurry" })).toEqual({ ok: true, status: "rejected" });
    expect(transition("verified", "verify", { isOwner: false, isVerifier: true })).toMatchObject({ ok: false });
  });
  it("the owner can withdraw while pending", () => {
    expect(transition("pending", "withdraw", { isOwner: true, isVerifier: false })).toEqual({ ok: true, status: "withdrawn" });
    expect(transition("verified", "withdraw", { isOwner: true, isVerifier: false })).toMatchObject({ ok: false });
  });
});

describe("reminders", () => {
  const c = (expiresOn: string) => ({ credentialId: "c1", expiresOn, label: "Level 2 coach" });
  it("steps through 90, 30 and 7 days, then expired", () => {
    expect(reminderFor(c("2027-05-15"), now)?.key).toBe("c1:90");
    expect(reminderFor(c("2027-03-20"), now)?.key).toBe("c1:30");
    expect(reminderFor(c("2027-03-05"), now)?.key).toBe("c1:7");
    expect(reminderFor(c("2027-02-01"), now)?.key).toBe("c1:expired");
    expect(reminderFor(c("2028-01-01"), now)).toBeNull();
    expect(reminderFor({ credentialId: "c", expiresOn: null, label: "x" }, now)).toBeNull();
  });
});

describe("recognised experience and overseas accreditation", () => {
  const exp = { ...ok, basis: "experience", statement: "Twelve years umpiring first-grade, referee Sam Lee can confirm" };
  it("is accepted with a written case and proof", () => {
    expect(validateLodge(exp)).toEqual([]);
    expect(validateLodge({ ...exp, basis: "overseas", origin: "England Hockey" })).toEqual([]);
  });
  it("needs the statement, proof and (overseas) the issuing body", () => {
    expect(validateLodge({ ...exp, statement: "lots" }).join()).toMatch(/Describe the experience/);
    expect(validateLodge({ ...exp, evidenceCount: 0 }).join()).toMatch(/proof/i);
    expect(validateLodge({ ...exp, basis: "overseas" }).join()).toMatch(/country/);
    expect(validateLodge({ ...exp, basis: "nope" }).join()).toMatch(/Unknown basis/);
  });
  it("can't replace a safety certificate", () => {
    expect(validateLodge({ kind: "safety", scheme: "first-aid", issuedOn: "2027-01-01", evidenceCount: 1, basis: "experience", statement: "I have done first aid for many years now" }).join()).toMatch(/can't replace/);
  });
  it("verifying experience needs the verifier's recorded basis", () => {
    expect(transition("pending", "verify", { isOwner: false, isVerifier: true, basis: "experience" })).toMatchObject({ ok: false });
    expect(transition("pending", "verify", { isOwner: false, isVerifier: true, basis: "experience", reason: "Confirmed with the association's umpire panel" })).toEqual({ ok: true, status: "verified" });
    expect(transition("pending", "verify", { isOwner: false, isVerifier: true, basis: "accreditation" })).toEqual({ ok: true, status: "verified" });
  });
});
