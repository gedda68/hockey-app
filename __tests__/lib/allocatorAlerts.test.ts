import { describe, expect, it } from "vitest";
import { allocatorAlertCandidates, type AllocatorAlertLike } from "@/lib/notifications/candidates";
import { allocatorScopeOf } from "@/lib/officiating/allocatorAlerts";

const now = new Date("2026-06-04T00:00:00Z");
const row = (o: Partial<AllocatorAlertLike> = {}): AllocatorAlertLike => ({ fixtureId: "f1", seasonCompetitionId: "sc1", associationId: "bha", round: 4, scheduledStart: "2026-06-10T00:00:00Z", open: 1, declined: [], lapsed: [], keen: [], ...o });

describe("allocatorAlertCandidates", () => {
  it("says who declined and that a replacement is needed", () => {
    const [c] = allocatorAlertCandidates([row({ declined: ["Sam Ump"] })], now);
    expect(c.type).toBe("officials_replacement");
    expect(c.title).toMatch(/^Replacement needed: Round 4/);
    expect(c.message).toContain("Sam Ump declined");
    expect(c.message).toContain("1 spot open");
    expect(c.category).toBe("officiating");
    expect(c.link).toBe("/admin/associations/bha/competition-panel/sc1");
  });
  it("reports a missed reply deadline and volunteers together in one alert", () => {
    const c = allocatorAlertCandidates([row({ lapsed: ["A B"], keen: ["C D", "E F", "G H"] })], now);
    expect(c).toHaveLength(1);
    expect(c[0].message).toContain("no reply from A B by the deadline");
    expect(c[0].message).toContain("C D, E F and 1 more say they can do it");
  });
  it("is only an interest alert when nobody has dropped out", () => {
    expect(allocatorAlertCandidates([row({ keen: ["C D"] })], now)[0].type).toBe("officials_keen");
  });
  it("says nothing for a full match, a past match, or one with nothing to report", () => {
    expect(allocatorAlertCandidates([row({ open: 0, declined: ["X"] }), row({ scheduledStart: "2026-06-01T00:00:00Z", declined: ["X"] }), row({})], now)).toEqual([]);
  });
});

describe("who allocates officials", () => {
  const a = (role: string, scopeType: string, scopeId?: string) => ({ role, scopeType, scopeId, active: true, grantedAt: "" }) as never;
  it("is the association admins for their own association", () => {
    expect(allocatorScopeOf([a("association-admin", "association", "bha")])).toEqual({ all: false, associationIds: ["bha"] });
  });
  it("is everything for a super admin", () => {
    expect(allocatorScopeOf([a("super-admin", "global")]).all).toBe(true);
  });
  it("is nobody for club roles or players", () => {
    expect(allocatorScopeOf([a("club-admin", "club", "c1"), a("player", "club", "c1")])).toEqual({ all: false, associationIds: [] });
  });
});
