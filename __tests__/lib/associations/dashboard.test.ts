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

describe("association attention list: money between organisations", () => {
  const side = (total: number, overdue: number, names: string[]) => ({ totalCents: total, overdueCents: overdue, count: names.length, byOrg: names.map((n) => ({ id: n, name: n, cents: total / names.length, overdueCents: 0, count: 1 })) });
  const none = side(0, 0, []);
  it("puts overdue money you owe first, as urgent", () => {
    const l = buildAssocAttention({ ...base, waitingNominations: 1, invoices: { owedToYou: side(100000, 0, ["Eagles"]), youOwe: side(20000, 20000, ["State"]) } });
    expect(l[0]).toMatchObject({ key: "you-owe", level: "urgent" });
    expect(l[0].title).toBe("You owe $200 ($200 overdue)");
    expect(l.map((x) => x.key)).toEqual(["you-owe", "waiting", "owed-to-you"]);
  });
  it("shows money owed to you as info until it is overdue", () => {
    expect(buildAssocAttention({ ...base, invoices: { owedToYou: side(100000, 0, ["Eagles"]), youOwe: none } })[0]).toMatchObject({ key: "owed-to-you", level: "info" });
    expect(buildAssocAttention({ ...base, invoices: { owedToYou: side(100000, 50000, ["Eagles", "Hawks"]), youOwe: none } })[0]).toMatchObject({ key: "owed-to-you", level: "soon" });
  });
});

describe("association attention list: result disputes", () => {
  it("is urgent once the oldest dispute has waited 5 days", () => {
    expect(buildAssocAttention({ ...base, disputes: { waiting: 2, oldestDays: 5 } })[0]).toMatchObject({ key: "disputes", level: "urgent", title: "2 result disputes waiting for a decision" });
    expect(buildAssocAttention({ ...base, disputes: { waiting: 1, oldestDays: 1 } })[0].level).toBe("soon");
    expect(buildAssocAttention({ ...base, disputes: { waiting: 0, oldestDays: 0 } })).toEqual([]);
  });
});
