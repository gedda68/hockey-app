import { describe, expect, it } from "vitest";
import { allClear, buildAttention, type ClubFacts } from "@/lib/clubs/dashboard";

const base: ClubFacts = { clubSlug: "chc", matches: [], rosteredNotFinancial: 0, planRequests: 0, activeSquads: 0, teams: 3 };
const m = (o: Partial<ClubFacts["matches"][number]>) => ({ teamName: "Div 1", opponent: "Rivals", when: "Tomorrow", daysAway: 1, level: "ok" as const, named: 11, ...o });

describe("club dashboard attention list", () => {
  it("is empty when everything is fine", () => {
    expect(buildAttention({ ...base, matches: [m({})] })).toEqual([]);
    expect(allClear({ ...base, matches: [m({})] })).toMatch(/ready/i);
  });
  it("says so when there is nothing on or no teams", () => {
    expect(allClear(base)).toMatch(/nothing on/i);
    expect(allClear({ ...base, teams: 0 })).toMatch(/no teams/i);
  });
  it("puts teams that can't field a side first", () => {
    const list = buildAttention({ ...base, rosteredNotFinancial: 2, planRequests: 1, matches: [m({ level: "forfeit", teamName: "Div 2" }), m({ level: "short" })] });
    expect(list[0].key).toBe("forfeit");
    expect(list[0].level).toBe("urgent");
    expect(list[0].detail).toContain("Div 2");
    expect(list.map((x) => x.key)).toEqual(["forfeit", "short", "notFinancial", "plans"]);
  });
  it("flags squads not named only when the match is within 3 days", () => {
    expect(buildAttention({ ...base, matches: [m({ named: 0, daysAway: 5 })] })).toEqual([]);
    const l = buildAttention({ ...base, matches: [m({ named: 0, daysAway: 2 })] });
    expect(l[0].key).toBe("unnamed");
    expect(l[0].href).toBe("/admin/clubs/chc/match-rosters");
  });
  it("pluralises correctly", () => {
    expect(buildAttention({ ...base, rosteredNotFinancial: 1 })[0].title).toBe("1 rostered player not financial");
    expect(buildAttention({ ...base, rosteredNotFinancial: 3 })[0].title).toBe("3 rostered players not financial");
  });
  it("shows overdue money when supplied", () => {
    const l = buildAttention({ ...base, overdueCents: 123400, owingCents: 250000 });
    expect(l[0].title).toBe("$1,234 overdue");
    expect(l[0].detail).toContain("$2,500");
  });
});

describe("club dashboard: affiliation owing", () => {
  it("is urgent when overdue and names the association", () => {
    const l = buildAttention({ ...base, owesAssociation: { totalCents: 495000, overdueCents: 495000, count: 1, names: ["Queensland Hockey"] } });
    expect(l[0]).toMatchObject({ key: "affiliation", level: "urgent", title: "$4,950 owing to Queensland Hockey ($4,950 overdue)" });
  });
  it("is quiet when nothing is owing", () => {
    expect(buildAttention({ ...base, owesAssociation: { totalCents: 0, overdueCents: 0, count: 0, names: [] } })).toEqual([]);
  });
});

describe("club dashboard: unanswered and health", () => {
  it("counts players who haven't answered for matches within 3 days", () => {
    const l = buildAttention({ ...base, matches: [m({ waiting: 4, daysAway: 2, when: "In 2 days" }), m({ teamName: "Div 2", waiting: 9, daysAway: 6 })] });
    expect(l[0]).toMatchObject({ key: "unanswered", title: "4 players haven't said if they can play" });
  });
  it("lists the top health issues, skipping low severity and empty checks", () => {
    const l = buildAttention({ ...base, health: { score: 70, issues: [
      { id: "blue-card", title: "Blue cards", severity: "high", count: 3 },
      { id: "missing-contact", title: "No contact details", severity: "medium", count: 5 },
      { id: "duplicates", title: "Possible duplicates", severity: "low", count: 2 },
      { id: "empty-team", title: "Empty teams", severity: "high", count: 0 },
    ] } });
    expect(l.map((x) => [x.key, x.level])).toEqual([["health:blue-card", "soon"], ["health:missing-contact", "info"]]);
  });
});
