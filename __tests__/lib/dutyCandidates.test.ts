import { describe, expect, it } from "vitest";
import { dutyCandidates, type DutyLike } from "@/lib/notifications/candidates";
import { CATEGORIES, defaultPrefs, allows } from "@/lib/notifications/prefs";

const now = new Date("2026-06-04T00:00:00Z");
const at = (h: number) => new Date(now.getTime() + h * 3600_000).toISOString();
const duty = (o: Partial<DutyLike>): DutyLike => ({ fixtureId: "f1", scheduledStart: at(24), role: "umpire", allocationStatus: "assigned", venueName: "Perry Park", round: 3, ...o });

describe("dutyCandidates", () => {
  it("tells someone they have been allocated and need to reply", () => {
    const [c] = dutyCandidates([duty({ scheduledStart: at(24 * 10) })], now);
    expect(c.type).toBe("duty_offer");
    expect(c.title).toBe("You have been allocated as umpire");
    expect(c.message).toContain("Perry Park");
    expect(c.category).toBe("officiating");
    expect(c.link).toBe("/admin/my-duties");
  });
  it("makes the reply more urgent inside three days", () => {
    expect(dutyCandidates([duty({ dateAllocated: now.toISOString() })], now)[0].title).toContain("reply needed");
  });
  it("reminds someone who accepted only in the three days before", () => {
    expect(dutyCandidates([duty({ allocationStatus: "accepted" })], now)[0].type).toBe("duty_reminder");
    expect(dutyCandidates([duty({ allocationStatus: "accepted", scheduledStart: at(24 * 5) })], now)).toEqual([]);
  });
  it("says nothing for declined, standby, cancelled, finished or past matches", () => {
    expect(dutyCandidates([duty({ allocationStatus: "declined" }), duty({ isStandby: true }), duty({ fixtureStatus: "cancelled" }), duty({ fixtureStatus: "completed" }), duty({ scheduledStart: at(-2) })], now)).toEqual([]);
  });
  it("keeps one notice per match and role, and names a technical role", () => {
    const c = dutyCandidates([duty({ role: "technical_official", allocationStatus: "accepted" }), duty({ role: "umpire", allocationStatus: "accepted" })], now);
    expect(new Set(c.map((x) => x.dedupeKey)).size).toBe(2);
    expect(c[0].title).toBe("Upcoming match: technical official");
  });
});

describe("officiating category", () => {
  it("is in the list, on by default in the app, and can be switched off", () => {
    expect(CATEGORIES).toContain("officiating");
    const p = defaultPrefs();
    const n = { level: "association" as const, category: "officiating" as const };
    expect(allows(p, n)).toBe(true);
    p.categories.officiating.inApp = false;
    expect(allows(p, n)).toBe(false);
  });
});
