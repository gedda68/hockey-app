import { describe, expect, it } from "vitest";
import { catchmentReport, engagementReport, familyReport, safetyReport } from "@/lib/insights/community";
import { roleKinds } from "@/lib/reports/groups";

describe("family groups", () => {
  const P = (memberId: string, o: Partial<Parameters<typeof familyReport>[0][number]> = {}) => ({ memberId, links: [], player: true, dob: "2015-01-01", ...o });
  it("joins people by family id and by links, and counts the gaps", () => {
    const r = familyReport([
      P("a", { familyId: "F1" }), P("b", { familyId: "F1" }), P("c", { links: ["a"] }), // one family of three players
      P("d", { links: ["x-unregistered"] }),                                              // linked to someone not registered
      P("e"),                                                                              // junior with no link
      P("p", { player: false, dob: "1980-01-01", links: ["d"] }),                         // parent of d
    ], 2026);
    expect(r.familyGroups).toBe(2);
    expect(r.peopleInFamilies).toBe(5);
    expect(r.sizes.find((s) => s.size === "3")?.families).toBe(1);
    expect(r.sizes.find((s) => s.size === "2")?.families).toBe(1);
    expect(r.multiPlayerFamilies).toBe(1); // d and her parent: only one player
    expect(r.threePlusPlayerFamilies).toBe(1);
    expect(r.juniorsWithoutFamilyLink).toBe(1);
    expect(r.linkedNotRegistered).toBe(1);
  });
  it("handles nobody", () => { expect(familyReport([], 2026)).toMatchObject({ familyGroups: 0, registered: 0, mostPlayersInOneFamily: 0 }); });
});

describe("catchment", () => {
  const A = (id: string, postcode: string, o = {}) => ({ memberId: id, postcode, suburb: "Kedron", state: "QLD", dob: "2014-01-01", player: true, ...o });
  it("groups small areas and compares with last season", () => {
    const now = [A("1", "4031"), A("2", "4031"), A("3", "4031"), A("4", "4032"), A("5", "4033"), A("6", "", { postcode: undefined })];
    const r = catchmentReport(now, [A("9", "4031"), A("8", "4031")], 2026);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ postcode: "4031", members: 3, previous: 2, changePct: 50, juniors: 3 });
    expect(r.smallAreas).toEqual({ areas: 2, members: 2 });
    expect(r.noAddress).toBe(1);
    expect(r.withAddress).toBe(5);
  });
});

describe("safety", () => {
  it("counts by month, merges confidential categories and compares with last year", () => {
    const r = safetyReport({
      from: "2026-07-01", to: "2027-06-30", today: "2026-12-01", players: 50,
      incidents: [
        { occurredAt: "2026-08-02T00:00:00Z", category: "conduct", severity: "high", status: "reported" },
        { occurredAt: "2026-08-20T00:00:00Z", category: "child-safety", severity: "low", status: "closed" },
        { occurredAt: "2026-11-25T00:00:00Z", category: "property", severity: "low", status: "reported" },
        { occurredAt: "2025-09-01T00:00:00Z", category: "other", severity: "low", status: "closed" },
      ],
      injuries: [{ occurredAt: "2026-09-01T00:00:00Z", bodyPart: "ankle", severity: "minor", status: "active" }, { occurredAt: "2026-09-09T00:00:00Z", bodyPart: "Ankle", severity: "minor", status: "cleared" }],
    });
    expect(r.incidents).toMatchObject({ total: 3, previous: 1, changePct: 200, open: 2, openOver30Days: 1, highOpen: 1 });
    expect(r.incidents.byCategory[0]).toEqual({ label: "Conduct and child safety (confidential)", count: 2 });
    expect(r.injuries).toMatchObject({ total: 2, active: 1, per100Players: 4 });
    expect(r.injuries.byBodyPart).toEqual([{ label: "Ankle", count: 2 }]);
    expect(r.months).toHaveLength(12);
    expect(r.months.find((m) => m.month === "2026-08")).toMatchObject({ incidents: 2 });
  });
});

describe("engagement", () => {
  it("counts newcomers, volunteers, attendance and availability answers", () => {
    const regs = [
      { memberId: "a", season: "2025", roles: ["role-player"] }, { memberId: "a", season: "2026", roles: ["role-player", "role-coach"] },
      { memberId: "b", season: "2026", roles: ["role-player"] }, { memberId: "c", season: "2026", roles: ["role-umpire"] },
    ];
    const r = engagementReport({
      regs, season: "2026", kinds: roleKinds,
      sessions: [{ startAt: "2026-09-01T08:00:00Z", status: "completed", attendance: [{ status: "present" }, { status: "absent" }, { status: "late" }, { status: "excused" }] }, { startAt: "2026-09-08T08:00:00Z", status: "scheduled", attendance: [] }],
      invites: [{ status: "answered", response: "in" }, { status: "answered", response: "out" }, { status: "pending" }, { status: "answered", response: "in" }],
    });
    expect(r).toMatchObject({ registered: 3, newcomers: 2, volunteers: 2, playersWhoAlsoHelp: 1, multiRole: 1 });
    expect(r.training).toMatchObject({ sessions: 2, withAttendance: 1, attendancePct: 50 });
    expect(r.availability).toMatchObject({ invites: 4, answered: 3, responsePct: 75, inPct: 66.7, out: 1 });
  });
});
