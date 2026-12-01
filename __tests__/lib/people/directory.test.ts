import { describe, expect, it } from "vitest";
import { fakeDb } from "../../helpers/fakeDb";
import { hasKind, isActiveMember, loadPeople, nextAllocations } from "@/lib/people/directory";

const now = new Date("2027-03-01T00:00:00Z");
const m = (id: string, roles: string[], status = "Active", extra: object = {}) => ({ memberId: id, roles, membership: { status, clubId: "c1" }, personalInfo: { firstName: id, lastName: "X" }, ...extra });

describe("people directory", () => {
  it("recognises kinds and active status", () => {
    expect(hasKind("umpires", ["role-umpire"])).toBe(true);
    expect(hasKind("coaches", ["assoc-coach"])).toBe(true);
    expect(hasKind("technical-officials", ["tech-official"])).toBe(true);
    expect(isActiveMember({ membership: { status: "Life" } })).toBe(true);
    expect(isActiveMember({ membership: { status: "Inactive" } })).toBe(false);
  });

  it("next allocations: future only, own slots, soonest first, skips declined and the other group", () => {
    const fx = [
      { fixtureId: "f3", scheduledStart: "2027-03-20T01:00:00Z", umpires: [{ umpireId: "u1", umpireType: "Umpire", allocationStatus: "accepted" }] },
      { fixtureId: "f1", scheduledStart: "2027-03-05T01:00:00Z", umpires: [{ umpireId: "u1", umpireType: "Umpire", allocationStatus: "assigned" }, { umpireId: "u1", umpireType: "Technical Official", allocationStatus: "assigned" }] },
      { fixtureId: "f0", scheduledStart: "2027-02-01T01:00:00Z", umpires: [{ umpireId: "u1", umpireType: "Umpire" }] },
      { fixtureId: "f2", scheduledStart: "2027-03-10T01:00:00Z", umpires: [{ umpireId: "u1", umpireType: "Umpire", allocationStatus: "declined" }] },
    ];
    const u = nextAllocations(fx, new Set(["u1"]), "umpire", now);
    expect(u.map((a) => a.fixtureId)).toEqual(["f1", "f3"]);
    expect(nextAllocations(fx, new Set(["u1"]), "technical", now).map((a) => a.fixtureId)).toEqual(["f1"]);
  });

  it("lists active umpires only, with their next appointments (by member id or umpire number)", async () => {
    const { db } = fakeDb({
      members: [m("u1", ["umpire"]), m("u2", ["umpire"], "Inactive"), m("u3", ["umpire"]), m("c1", ["coach"])],
      clubs: [{ id: "c1", name: "Club One" }],
      association_official_register: [{ memberId: "u1", umpireNumber: "U-77", isActive: true }, { memberId: "u3", isActive: false }],
      league_fixtures: [{ fixtureId: "f1", scheduledStart: "2027-03-05T01:00:00Z", round: 2, venueName: "Field 1", umpires: [{ umpireId: "U-77", umpireType: "Umpire", allocationStatus: "assigned" }] }],
    });
    const rows = await loadPeople(db, "umpires", {}, now);
    expect(rows.map((r) => r.memberId)).toEqual(["u1"]); // u2 inactive member, u3 register entry switched off
    expect(rows[0].clubName).toBe("Club One");
    expect(rows[0].allocations).toHaveLength(1);
    expect(rows[0].allocations[0].venueName).toBe("Field 1");
  });

  it("coaches list shows active coaches with no allocations", async () => {
    const { db } = fakeDb({ members: [m("c1", ["coach"]), m("c2", ["coach"], "Inactive"), m("p1", ["player"])], clubs: [], association_official_register: [], league_fixtures: [] });
    const rows = await loadPeople(db, "coaches", {}, now);
    expect(rows.map((r) => r.memberId)).toEqual(["c1"]);
    expect(rows[0].allocations).toEqual([]);
  });
});
