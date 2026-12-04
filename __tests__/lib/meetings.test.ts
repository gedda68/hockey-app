import { describe, it, expect } from "vitest";
import {
  agmTimeline, checkNominee, checkNotice, checkPeople, electionOrder, meetingPhase, methodFor, nominationsCloseAt, positionsDue, showsPopup, termEnd, googleCalendarUrl,
} from "@/lib/meetings/meetings";
import { isValid } from "@/lib/meetings/nominate";

const base = { financial: true, age: 40, ineligibleForOffice: false, executiveRolesHeld: [] as string[] };
const exec = { executive: true, roleKey: "club:treasurer" };

describe("AGM timeline", () => {
  it("follows the procedure: report -60, notice -28, close -14, check -10, publish -7, records +7", () => {
    const t = agmTimeline("2027-10-30T09:00:00.000Z")!;
    const days = (d: Date) => Math.round((t.meeting.getTime() - d.getTime()) / 86_400_000);
    expect([days(t.positionsDueReport), days(t.noticeBy), days(t.nominationsClose), days(t.eligibilityCheck), days(t.publishCandidates)]).toEqual([60, 28, 14, 10, 7]);
    expect(days(t.recordsUpdated)).toBe(-7);
  });
  it("closes nominations 14 days before an AGM and 7 before a special meeting", () => {
    expect(nominationsCloseAt("agm", "2027-10-30T00:00:00Z")?.toISOString().slice(0, 10)).toBe("2027-10-16");
    expect(nominationsCloseAt("special", "2027-10-30T00:00:00Z")?.toISOString().slice(0, 10)).toBe("2027-10-23");
  });
  it("needs the notice period before the notice can go", () => {
    const now = new Date("2027-09-01T00:00:00Z");
    expect(checkNotice("agm", "2027-10-30T00:00:00Z", now).ok).toBe(true);
    expect(checkNotice("agm", "2027-09-20T00:00:00Z", now).ok).toBe(false);
    expect(checkNotice("rule-change", "2027-09-25T00:00:00Z", now).ok).toBe(true);
    expect(checkNotice("rule-change", "2027-09-15T00:00:00Z", now).ok).toBe(false);
  });
});

describe("eligibility", () => {
  it("passes a financial adult with no other executive role", () => expect(checkNominee(base, exec).eligible).toBe(true));
  it("rejects non-financial, under 18 for executive, register match and a second executive role", () => {
    expect(checkNominee({ ...base, financial: false }, exec).code).toBe("NOT_FINANCIAL");
    expect(checkNominee({ ...base, age: 17 }, exec).code).toBe("UNDER_AGE");
    expect(checkNominee({ ...base, age: 17 }, { executive: false, roleKey: "club:registrar" }).eligible).toBe(true);
    expect(checkNominee({ ...base, ineligibleForOffice: true }, exec).code).toBe("REGISTER");
    expect(checkNominee({ ...base, executiveRolesHeld: ["club:secretary"] }, exec).code).toBe("ONE_EXECUTIVE");
  });
  it("lets the holder stand again for the same post", () => {
    expect(checkNominee({ ...base, executiveRolesHeld: ["club:treasurer"] }, exec).eligible).toBe(true);
  });
  it("checks the register before anything else", () => {
    expect(checkNominee({ ...base, financial: false, ineligibleForOffice: true }, exec).code).toBe("REGISTER");
  });
  it("needs three different people", () => {
    expect(checkPeople({ nomineeId: "a", nominatorId: "b", seconderId: "c", route: "notified" })).toBeNull();
    expect(checkPeople({ nomineeId: "a", nominatorId: "b", seconderId: "b", route: "notified" })).toMatch(/different/);
    expect(checkPeople({ nomineeId: "a", nominatorId: "a", seconderId: "c", route: "notified" })).toMatch(/themselves/);
  });
  it("counts a nomination only when consented, seconded, eligible and standing", () => {
    const n = { status: "active", consent: "given", seconded: true, eligibility: { eligible: true, code: "OK" } } as const;
    expect(isValid(n)).toBe(true);
    expect(isValid({ ...n, consent: "pending" })).toBe(false);
    expect(isValid({ ...n, seconded: false })).toBe(false);
    expect(isValid({ ...n, status: "withdrawn" })).toBe(false);
    expect(isValid({ ...n, eligibility: { eligible: false, code: "REGISTER" } })).toBe(false);
  });
});

describe("elections and terms", () => {
  it("decides by the number of valid nominees", () => {
    expect([methodFor(0), methodFor(1), methodFor(3)]).toEqual(["floor", "unopposed", "ballot"]);
  });
  it("elects term positions before annual ones", () => {
    const o = electionOrder([{ title: "Registrar", termYears: 1 }, { title: "President", termYears: 3 }, { title: "Treasurer", termYears: 2 }]);
    expect(o.map((p) => p.title)).toEqual(["President", "Treasurer", "Registrar"]);
  });
  it("ends a term a year per term-year later, or at the end of the vacated term for a casual fill", () => {
    expect(termEnd("2026-10-30T09:00:00Z", { termYears: 1 })).toBe("2027-10-30");
    expect(termEnd("2026-10-30T09:00:00Z", { termYears: 3 })).toBe("2029-10-30");
    expect(termEnd("2027-03-01T09:00:00Z", { termYears: 3, remainderEnds: "2028-10-30" })).toBe("2028-10-30");
  });
  it("lists annual positions and term positions ending by the AGM", () => {
    const due = positionsDue([
      { termYears: 1, scheduledEnd: null }, { termYears: 3, scheduledEnd: "2027-10-30T00:00:00Z" }, { termYears: 3, scheduledEnd: "2028-10-30T00:00:00Z" },
    ], "2027-10-30T09:00:00Z");
    expect(due).toHaveLength(2);
  });
});

describe("pop-up and calendar", () => {
  const m = { status: "noticed", kind: "agm", meetingAt: "2027-10-30T09:00:00.000Z" } as const;
  it("shows from the notice until the meeting is over, never for drafts or cancelled meetings", () => {
    expect(showsPopup(m, new Date("2027-10-01T00:00:00Z"))).toBe(true);
    expect(showsPopup(m, new Date("2027-10-25T00:00:00Z"))).toBe(true);
    expect(showsPopup(m, new Date("2027-11-02T00:00:00Z"))).toBe(false);
    expect(showsPopup({ ...m, status: "draft" }, new Date("2027-10-01T00:00:00Z"))).toBe(false);
    expect(showsPopup({ ...m, status: "cancelled" }, new Date("2027-10-01T00:00:00Z"))).toBe(false);
  });
  it("knows when nominations are open", () => {
    expect(meetingPhase(m, new Date("2027-10-10T00:00:00Z"))).toBe("nominations-open");
    expect(meetingPhase(m, new Date("2027-10-20T00:00:00Z"))).toBe("nominations-closed");
  });
  it("builds a Google Calendar link", () => {
    const u = googleCalendarUrl({ title: "AGM 2027", meetingAt: "2027-10-30T09:00:00.000Z", location: "Clubhouse" });
    expect(u).toContain("calendar.google.com");
    expect(u).toContain("20271030T090000Z%2F20271030T110000Z");
  });
});
