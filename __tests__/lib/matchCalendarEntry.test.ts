import { describe, expect, it } from "vitest";
import { matchCalendarFile, matchCalendarItem, matchFileName } from "@/lib/calendar/matchEntry";

const m = { matchId: "fx-1", homeTeam: "Chargers A", awayTeam: "Wolves", dateTime: "2027-03-06T22:00:00.000Z", round: 3, division: "Premier", status: "Scheduled" };

describe("match calendar entry", () => {
  it("names the match, its round and its length", () => {
    const i = matchCalendarItem(m, { venue: "Ground 1" })!;
    expect(i.title).toBe("Chargers A v Wolves");
    expect(i.description).toBe("Premier · Round 3");
    expect(i.location).toBe("Ground 1");
    expect(i.end.getTime() - i.start.getTime()).toBe(90 * 60_000);
    expect(i.status).toBe("CONFIRMED");
  });
  it("carries postponed and cancelled status", () => {
    expect(matchCalendarItem({ ...m, status: "Postponed" }, {})!.status).toBe("TENTATIVE");
    expect(matchCalendarItem({ ...m, status: "Cancelled" }, {})!.status).toBe("CANCELLED");
  });
  it("makes a calendar file, or nothing when there is no start time", () => {
    const f = matchCalendarFile(m, { now: new Date("2027-01-01T00:00:00Z") })!;
    expect(f).toContain("BEGIN:VCALENDAR");
    expect(f).toContain("SUMMARY:Chargers A v Wolves");
    expect(f).toContain("DTSTART:20270306T220000Z");
    expect(matchCalendarFile({ ...m, dateTime: "" }, {})).toBeNull();
  });
  it("makes a safe file name", () => {
    expect(matchFileName("a/b c")).toBe("a-b-c.ics");
    expect(matchFileName("")).toBe("match.ics");
  });
});
