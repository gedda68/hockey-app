import { describe, expect, it, vi } from "vitest";
import { acceptDeadline, hasLapsed } from "@/lib/officiating/acceptDeadline";
import { openSlots } from "@/lib/officiating/openMatches";
import { dutyOutcome } from "@/lib/member/umpireSelfService";
import { dutyCandidates } from "@/lib/notifications/candidates";
import { canAllocateIn } from "@/lib/officiating/coordinators";

vi.mock("@/lib/email/client", () => ({ sendEmail: vi.fn() }));
const H = 3600_000;
const start = "2026-06-20T00:00:00.000Z";
const at = (offsetH: number) => new Date(Date.parse(start) + offsetH * H);

describe("accept deadline", () => {
  it("is two days before the match", () => {
    expect(acceptDeadline(start, new Date(Date.parse(start) - 20 * 24 * H).toISOString())?.toISOString()).toBe(at(-48).toISOString());
  });
  it("gives a late allocation a day to reply, never past the start", () => {
    expect(acceptDeadline(start, at(-30).toISOString())?.toISOString()).toBe(at(-6).toISOString());
    expect(acceptDeadline(start, at(-2).toISOString())?.toISOString()).toBe(start);
  });
  it("has no deadline without a start time", () => expect(acceptDeadline(null)).toBeNull());
  it("lapses an unanswered allocation after the deadline, but not an accepted or declined one", () => {
    const slot = { allocationStatus: "assigned", dateAllocated: at(-24 * 10).toISOString() };
    expect(hasLapsed(slot, start, at(-49))).toBe(false);
    expect(hasLapsed(slot, start, at(-47))).toBe(true);
    expect(hasLapsed({ ...slot, allocationStatus: "accepted" }, start, at(-1))).toBe(false);
    expect(hasLapsed({ ...slot, allocationStatus: "declined" }, start, at(-1))).toBe(false);
  });
  it("reopens a lapsed slot", () => {
    const u = [{ umpireId: "a", allocationStatus: "assigned", dateAllocated: at(-24 * 10).toISOString() }, { umpireId: "b", allocationStatus: "accepted" }];
    expect(openSlots(u, 2, start, at(-60))).toBe(0);
    expect(openSlots(u, 2, start, at(-40))).toBe(1);
  });
  it("labels a lapsed duty and stops offering notices for it", () => {
    const d = { allocationStatus: "assigned", dateAllocated: at(-24 * 10).toISOString(), scheduledStart: start };
    expect(dutyOutcome(d, at(-40))).toBe("lapsed");
    expect(dutyOutcome(d, at(-60))).toBe("upcoming");
    expect(dutyCandidates([{ fixtureId: "f", role: "umpire", ...d }], at(-40))).toEqual([]);
    expect(dutyCandidates([{ fixtureId: "f", role: "umpire", ...d }], at(-60))[0].message).toContain("by");
  });
});

describe("who is told about a decline", () => {
  const a = (role: string, scopeType: string, scopeId?: string) => [{ role, scopeType, scopeId, active: true, grantedAt: "2026-01-01" }];
  it("includes the association's own administrators and global admins", () => {
    expect(canAllocateIn(a("association-admin", "association", "bha"), "bha")).toBe(true);
    expect(canAllocateIn(a("super-admin", "global"), "bha")).toBe(true);
  });
  it("excludes other associations and people who cannot allocate", () => {
    expect(canAllocateIn(a("association-admin", "association", "gha"), "bha")).toBe(false);
    expect(canAllocateIn(a("club-admin", "club", "c1"), "bha")).toBe(false);
  });
});
