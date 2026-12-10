import { describe, expect, it } from "vitest";
import { volunteerReport } from "@/lib/insights/volunteers";
import { safetyReport } from "@/lib/insights/community";

const shift = (id: string, date: string, slots: number, kind = "canteen", start = "08:00", end = "10:00", status = "open") => ({ shiftId: id, kind, date, slots, startTime: start, endTime: end, status });
const su = (shiftId: string, memberId: string, status = "confirmed") => ({ shiftId, memberId, status });
const base = { from: "2027-01-01", to: "2027-12-31", today: "2027-06-01", kindLabel: (k: string) => k.toUpperCase(), memberName: (id: string) => `M-${id}` };

describe("volunteerReport", () => {
  const r = volunteerReport({ ...base, shifts: [shift("s1", "2027-03-01", 3), shift("s2", "2027-03-08", 2, "scoring", "09:00", "12:00"), shift("s3", "2027-09-01", 2), shift("s4", "2027-03-15", 5, "canteen", "08:00", "10:00", "cancelled")], signups: [su("s1", "a"), su("s1", "b"), su("s2", "a"), su("s2", "c", "swap_requested"), su("s3", "a"), su("s1", "z", "cancelled")] });
  it("counts places, fill rate and ignores cancelled shifts", () => {
    expect(r.totals).toMatchObject({ shifts: 3, places: 7, filled: 5, unfilled: 2, fillPct: 71.4, needCover: 1 });
    expect(r.totals.upcomingUnfilled).toBe(1);
  });
  it("gives hours only for shifts already held", () => {
    expect(r.totals.hoursGiven).toBe(2 + 2 + 3 + 3);
    expect(r.top[0]).toMatchObject({ memberId: "a", shifts: 2, hours: 5 });
    expect(r.byKind.find((k) => k.kind === "SCORING")!.hours).toBe(6);
  });
});

describe("safety by team", () => {
  it("counts injuries per team without naming anyone", () => {
    const inj = [{ occurredAt: "2027-03-01T00:00:00Z", bodyPart: "Knee", severity: "minor", status: "cleared", teamId: "t1" }, { occurredAt: "2027-03-02T00:00:00Z", bodyPart: "Ankle", severity: "serious", status: "active", teamId: "t1" }, { occurredAt: "2027-03-03T00:00:00Z", bodyPart: "Hand", severity: "minor", status: "active" }];
    const r = safetyReport({ incidents: [], injuries: inj, from: "2027-01-01", to: "2027-12-31", players: 20, today: "2027-06-01", teamName: () => "U12" });
    expect(r.byTeam).toEqual([{ teamId: "t1", team: "U12", injuries: 2, active: 1, moderateOrWorse: 1 }]);
    expect(r.injuriesWithoutTeam).toBe(1);
  });
});
