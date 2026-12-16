import { describe, expect, it } from "vitest";
import { buildMyMatch, venueLine } from "@/lib/officiating/myMatch";

const fixture = { fixtureId: "f1", round: 3, scheduledStart: "2027-03-06T08:00:00.000Z", status: "scheduled", venueName: "Perry Park", homeTeamId: "h", awayTeamId: "a",
  umpires: [{ umpireId: "U1", umpireType: "Field", allocationStatus: "accepted" }, { umpireId: "U2", umpireType: "Field" }, { umpireId: "U3", umpireType: "Field", allocationStatus: "declined" }, { umpireId: "U4", umpireType: "Standby", isStandby: true }] };
const base = { fixture, mySlot: fixture.umpires[0], teamName: (id: string) => (id === "h" ? "Home HC" : "Away HC"), umpireName: (id: string) => `Name ${id}`, competition: "Div 1", payLines: [{ amountCents: 8500, currency: "AUD", status: "approved" }], report: null, address: "1 Park Rd, Bardon", now: new Date("2027-03-06T12:00:00Z") };

describe("umpire's match page", () => {
  it("shows the match, my role and the other umpires (not declined ones, not me)", () => {
    const v = buildMyMatch(base);
    expect(v.home).toBe("Home HC");
    expect(v.me).toMatchObject({ umpireType: "Field", allocationStatus: "accepted" });
    expect(v.others.map((o) => o.name)).toEqual(["Name U2", "Name U4"]);
    expect(v.pay).toEqual([{ amountCents: 8500, currency: "AUD", status: "approved" }]);
  });
  it("says whether the report is due", () => {
    expect(buildMyMatch({ ...base, now: new Date("2027-03-06T07:00:00Z") }).report.state).toBe("not_yet");
    expect(buildMyMatch(base).report.state).toBe("due");
    expect(buildMyMatch({ ...base, report: { status: "submitted" } }).report.state).toBe("submitted");
  });
  it("builds a calendar entry with the venue and address, and none without a start", () => {
    const v = buildMyMatch(base);
    expect(v.calendar).toContain("SUMMARY:Umpire: Home HC v Away HC");
    expect(v.calendar).toContain("Perry Park\\, 1 Park Rd\\, Bardon");
    expect(buildMyMatch({ ...base, fixture: { ...fixture, scheduledStart: null } }).calendar).toBeNull();
    expect(venueLine("A", "")).toBe("A");
  });
});
