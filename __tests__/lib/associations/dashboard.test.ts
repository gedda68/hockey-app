import { describe, expect, it } from "vitest";
import { buildAssocAttention, daysText, type AssocFacts } from "@/lib/associations/dashboard";

const base: AssocFacts = { associationId: "a1", closingWindows: [], waitingNominations: 0, tournaments: [], meetings: [], events: [], owedByClubs: [], stats: { season: "2026", clubs: 0, teams: 0, membersNow: 0, membersAllTime: 0, competitionsNow: 0, competitionsAllTime: 0, matchesPlayedNow: 0, matchesPlayedAllTime: 0, seasonsRun: 0 } };
const win = (o: Partial<AssocFacts["closingWindows"][number]>) => ({ windowId: "w", title: "U16 squad", closeDate: "2026-12-16", daysLeft: 2, pending: 0, ...o });

describe("association attention list", () => {
  it("is empty when nothing is due", () => expect(buildAssocAttention(base)).toEqual([]));
  it("words days naturally", () => { expect(daysText(0)).toBe("today"); expect(daysText(1)).toBe("tomorrow"); expect(daysText(5)).toBe("in 5 days"); });
  it("makes windows closing within 3 days urgent and later ones 'soon'", () => {
    const l = buildAssocAttention({ ...base, closingWindows: [win({}), win({ windowId: "w2", title: "Umpires", daysLeft: 9 })] });
    expect(l.map((x) => [x.key, x.level])).toEqual([["closing-soon", "urgent"], ["closing", "soon"]]);
    expect(l[0].detail).toContain("U16 squad (in 2 days)");
  });
  it("flags waiting nominations and fees owed by clubs", () => {
    const l = buildAssocAttention({ ...base, waitingNominations: 1, owedByClubs: [{ clubId: "c1", clubName: "Eagles", cents: 150000 }, { clubId: "c2", clubName: "Hawks", cents: 50000 }] });
    expect(l[0].title).toBe("1 nomination waiting for a decision");
    expect(l[1].title).toBe("$2,000 tournament fees owed by 2 clubs");
    expect(l[1].detail).toBe("Eagles $1,500, Hawks $500");
  });
  it("mentions a meeting within 2 weeks and a tournament within a month, last", () => {
    const l = buildAssocAttention({ ...base, waitingNominations: 2, meetings: [{ meetingId: "m", title: "AGM", at: "x", daysAway: 10, kind: "agm", status: "draft" }], tournaments: [{ tournamentId: "t", title: "U14 Champs", startDate: "x", daysAway: 20, location: "Gold Coast" }] });
    expect(l.map((x) => x.key)).toEqual(["waiting", "meeting", "tournament"]);
    expect(l[1].detail).toBe("Notice not sent yet.");
  });
  it("ignores meetings and tournaments that are far off", () => {
    expect(buildAssocAttention({ ...base, meetings: [{ meetingId: "m", title: "AGM", at: "x", daysAway: 40, kind: "agm", status: "noticed" }], tournaments: [{ tournamentId: "t", title: "T", startDate: "x", daysAway: 60, location: "" }] })).toEqual([]);
  });
});
