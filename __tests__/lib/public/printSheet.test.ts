import { describe, it, expect } from "vitest";
import { buildDrawSheet, byesFor, resultText, teamsIn, timeLabel, viewOf, type SheetMatch } from "@/lib/public/printSheet";

const m = (round: number | string, dateTime: string, home: string, away: string, extra: Partial<SheetMatch> = {}): SheetMatch => ({ round, dateTime, home, away, venue: "Pitch 1", ...extra });
const list = [
  m(2, "2026-05-09T08:00:00Z", "Cats", "Dogs"),
  m(1, "2026-05-02T09:00:00Z", "Cats", "Birds", { homeScore: 3, awayScore: 1 }),
  m(1, "2026-05-02T07:30:00Z", "Dogs", "Eels", { homeScore: 0, awayScore: 0, disputed: true }),
  m(1, "2026-05-03T01:00:00Z", "Fish", "Gulls"),
  m("Grand Final", "2026-08-30T05:00:00Z", "Cats", "Dogs", { roundLabel: "Grand Final" }),
  m(3, "not a date", "X", "Y"),
];

describe("print sheet", () => {
  it("orders rounds by when they are played, then days, then times", () => {
    const rounds = buildDrawSheet(list);
    expect(rounds.map((r) => r.label)).toEqual(["Round 1", "Round 2", "Grand Final"]);
    const r1 = rounds[0];
    expect(r1.days.length).toBe(2);
    expect(r1.days[0].matches.map((x) => x.home)).toEqual(["Dogs", "Cats"]);
  });
  it("shows local (Brisbane) times and results, flagging a disputed one", () => {
    const r1 = buildDrawSheet(list)[0];
    expect(r1.days[0].matches[0].time).toBe("5:30pm");
    expect(r1.days[0].matches[0].result).toBe("0 – 0 (under review)");
    expect(r1.days[0].matches[1].result).toBe("3 – 1");
    expect(timeLabel("2026-05-02T14:00:00Z")).toBe("12:00am");
    expect(resultText({})).toBe("");
  });
  it("can show one round and lists byes", () => {
    expect(buildDrawSheet(list, "2").map((r) => r.label)).toEqual(["Round 2"]);
    expect(buildDrawSheet(list, "All").length).toBe(3);
    expect(byesFor(list, "2", teamsIn(list))).toEqual(["Birds", "Eels", "Fish", "Gulls", "X", "Y"].filter((t) => !["Cats", "Dogs"].includes(t)));
  });
  it("falls back to both ladder and draw", () => {
    expect(viewOf("draw")).toBe("draw");
    expect(viewOf("zzz")).toBe("both");
  });
});
