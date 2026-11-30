import { describe, it, expect } from "vitest";
import { assessCompliance } from "@/lib/health/compliance";
import { assessClub } from "@/lib/health/clubHealth";

const NOW = new Date("2026-12-01T00:00:00Z");
const get = (r: ReturnType<typeof assessCompliance>, id: string) => r.find((c) => c.id === (id as never))!;
const base = { credentials: [], staff: [], members: [], consents: [], privacyRequests: [], incidents: [], now: NOW };

describe("assessCompliance", () => {
  it("is clean when nothing is wrong", () => {
    expect(assessCompliance(base).every((c) => c.count === 0)).toBe(true);
  });
  it("flags coaches without a current child-safety induction", () => {
    const cred = { memberId: "m1", kind: "safety", scheme: "child-safety", status: "verified", expiresOn: "2027-06-01", label: "x" };
    const r = assessCompliance({ ...base, staff: [{ memberId: "m1", name: "A" }, { memberId: "m2", name: "B" }], credentials: [cred] });
    expect(get(r, "staff-child-safety").issues.map((i) => i.memberId)).toEqual(["m2"]);
    const expired = assessCompliance({ ...base, staff: [{ memberId: "m1", name: "A" }], credentials: [{ ...cred, expiresOn: "2026-01-01" }] });
    expect(get(expired, "staff-child-safety").count).toBe(1);
  });
  it("flags expired, expiring soon and stale pending credentials", () => {
    const mk = (o: object) => ({ memberId: "m", memberName: "M", kind: "coach", label: "Coach L1", status: "verified", ...o });
    const r = assessCompliance({ ...base, credentials: [mk({ expiresOn: "2026-11-01" }), mk({ expiresOn: "2026-12-15" }), mk({ expiresOn: "2027-12-15" }), mk({ status: "pending", createdAt: "2026-11-01T00:00:00Z" }), mk({ status: "pending", createdAt: "2026-11-28T00:00:00Z" })] });
    expect(get(r, "credential-expiry").count).toBe(2);
    expect(get(r, "credential-pending").count).toBe(1);
  });
  it("flags children with no membership consent", () => {
    const kid = { memberId: "k", personalInfo: { firstName: "K", lastName: "L", dateOfBirth: "2015-01-01" } };
    const adult = { memberId: "a", personalInfo: { dateOfBirth: "1990-01-01" } };
    expect(get(assessCompliance({ ...base, members: [kid, adult] }), "child-consent").count).toBe(1);
    const c = { memberId: "k", purposes: ["membership"], grantedAt: "2026-01-01T00:00:00Z" };
    expect(get(assessCompliance({ ...base, members: [kid], consents: [c] }), "child-consent").count).toBe(0);
    expect(get(assessCompliance({ ...base, members: [kid], consents: [{ ...c, withdrawnAt: "2026-02-01T00:00:00Z" }] }), "child-consent").count).toBe(1);
  });
  it("flags overdue open privacy requests and open breaches only", () => {
    const r = assessCompliance({ ...base,
      privacyRequests: [{ status: "in_progress", dueAt: "2026-11-20T00:00:00Z", subjectMemberId: "m" }, { status: "in_progress", dueAt: "2026-12-20T00:00:00Z", subjectMemberId: "n" }, { status: "completed", dueAt: "2026-01-01T00:00:00Z", subjectMemberId: "o" }],
      incidents: [{ title: "x", status: "reported", becameAwareAt: "2026-11-30T00:00:00Z" }, { title: "y", status: "closed", becameAwareAt: "2026-01-01T00:00:00Z" }] });
    expect(get(r, "privacy-overdue").count).toBe(1);
    expect(get(r, "breach-open").count).toBe(1);
  });
});

describe("assessClub with compliance", () => {
  it("shows compliance checks first and lowers the score", () => {
    const extra = assessCompliance({ ...base, incidents: [{ title: "x", status: "reported", becameAwareAt: "2026-11-30T00:00:00Z" }] });
    const h = assessClub({ members: [], teams: [], now: NOW, extra });
    expect(h.checks[0].id).toBe("breach-open");
    expect(h.score).toBeLessThan(100);
  });
});
