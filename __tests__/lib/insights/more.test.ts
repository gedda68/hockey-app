import { describe, expect, it } from "vitest";
import { groupCounts, levelAt, statusOf, targetsReport, type Group } from "@/lib/insights/targets";
import { forecastAges } from "@/lib/insights/forecast";
import { cashForecast, collectionRate } from "@/lib/insights/cash";
import { squadReport } from "@/lib/insights/squads";
import { officialsReport } from "@/lib/insights/officials";
import type { Split } from "@/lib/insights/counts";

const counts = (n: number): Record<Group, number> => ({ male: n, female: n, juniorBoys: n, juniorGirls: n, total: n * 4 });

describe("targets", () => {
  it("compounds 3%, 5% and 10% a year from the starting point", () => {
    expect(levelAt(100, 0.03, 1)).toBe(103);
    expect(levelAt(100, 0.05, 2)).toBe(111); // 110.25 rounds up to whole players
    expect(levelAt(100, 0.1, 3)).toBe(134);
    expect(levelAt(100, 0.1, 0)).toBe(100);
  });
  it("grades actual against the three levels", () => {
    expect(statusOf(100, 100, 0)).toBe("baseline");
    expect(statusOf(102, 100, 1)).toBe("below");
    expect(statusOf(103, 100, 1)).toBe("target");
    expect(statusOf(105, 100, 1)).toBe("above");
    expect(statusOf(110, 100, 1)).toBe("stretch");
  });
  it("uses the chosen season as the starting point, and the report season for 'now'", () => {
    const r = targetsReport({ history: [{ season: "2026", counts: counts(100) }, { season: "2027", counts: counts(106) }], baseline: { season: "2026", counts: counts(100) }, season: "2027" });
    expect(r.years).toBe(1);
    const m = r.lines.find((l) => l.group === "male")!;
    expect([m.target, m.above, m.stretch, m.status, m.changePct, m.toTarget]).toEqual([103, 105, 110, "above", 6, 0]);
    expect(r.future[0].season).toBe("2028");
    expect(r.future[0].target.male).toBe(107); // 106.09 rounds up
  });
  it("without a locked baseline the shown season is the starting point", () => {
    const r = targetsReport({ history: [{ season: "2027", counts: counts(50) }], season: "2027" });
    expect(r.baselineLocked).toBe(false);
    expect(r.lines[0].status).toBe("baseline");
  });
  it("splits juniors (under 18) by gender", () => {
    const s = { total: 10, byGender: { Male: 6, Female: 4 }, byAge: {}, byGenderAge: { "Under 12": { Male: 2, Female: 1 }, "Under 18": { Male: 1, Female: 2 }, "Masters 35+": { Male: 3, Female: 1 } } } as unknown as Split;
    expect(groupCounts(s)).toEqual({ male: 6, female: 4, juniorBoys: 3, juniorGirls: 3, total: 10 });
  });
});

describe("age forecast", () => {
  const people = new Map<string, { dob?: string; gender?: string; name?: string }>();
  const regs: { memberId: string; season: string; roles: string[] }[] = [];
  for (let i = 0; i < 20; i++) { people.set(`m${i}`, { dob: `${2027 - 10}-03-01`, gender: "male" }); regs.push({ memberId: `m${i}`, season: "2026", roles: ["role-player"] }); if (i < 16) regs.push({ memberId: `m${i}`, season: "2027", roles: ["role-player"] }); }
  it("ages players on and applies retention", () => {
    const f = forecastAges(regs as never, people as never, "2027", 2);
    expect(f.current.total).toBe(16);
    expect(f.retention).toBe(80);
    expect(f.seasons).toHaveLength(2);
    expect(f.seasons[0].season).toBe("2028");
    expect(f.seasons[0].total).toBeLessThan(f.current.total + f.newPerYear + 1);
  });
  it("defaults retention with no history", () => {
    const f = forecastAges([], new Map(), "2027");
    expect(f.retention).toBe(80);
    expect(f.current.total).toBe(0);
  });
});

describe("cash forecast", () => {
  it("places money by due week and spreads overdue", () => {
    const r = cashForecast({ today: "2026-12-01", owed: [{ amountCents: 10000, dueDate: "2026-12-10" }, { amountCents: 10000, dueDate: "2026-11-01" }, { amountCents: 10000, dueDate: "2028-01-01" }], yearCostsCents: 52000, collectRate: 0.8, openingCents: 5000 });
    expect(r.weeks).toHaveLength(13);
    expect(r.weeks[1].inflowCents).toBe(9000); // 8000 due that week + 1000 overdue share
    expect(r.assumptions.overdueCents).toBe(10000);
    expect(r.assumptions.dueInPeriodCents).toBe(10000);
    expect(r.weeks[0].outflowCents).toBe(1000);
    expect(r.weeks[0].inflowCents).toBe(1000); // 10000*0.8*0.5/4
    expect(r.weeks[12].balanceCents).not.toBeNull();
  });
  it("flags the first week the balance goes negative", () => {
    const r = cashForecast({ today: "2026-12-01", owed: [], yearCostsCents: 520000, collectRate: 0.8, openingCents: 15000 });
    expect(r.firstShortfallWeek).toBe("2026-12-08");
    expect(r.lowestBalanceCents).toBeLessThan(0);
  });
  it("has no balance without an opening figure", () => {
    expect(cashForecast({ today: "2026-12-01", owed: [], yearCostsCents: 0, collectRate: 1 }).weeks[0].balanceCents).toBeNull();
  });
  it("collection rate falls back with little history and is bounded", () => {
    expect(collectionRate(0, 0)).toBe(0.85);
    expect(collectionRate(90000, 10000)).toBe(0.9);
    expect(collectionRate(1000000, 0)).toBe(1);
    expect(collectionRate(100000, 900000)).toBe(0.5);
  });
});

describe("squads", () => {
  it("sorts the worst first and counts players needed", () => {
    const r = squadReport([{ clubId: "c1", category: "Open", teams: [{ name: "A", players: new Array(14).fill(1) }, { name: "B", players: new Array(8).fill(1) }, { name: "C", players: [] }, { name: "D", players: new Array(12).fill(1) }] }], new Map([["c1", "Club One"]]), 11);
    expect(r.rows.map((x) => x.status)).toEqual(["empty", "short", "tight", "ok"]);
    expect(r.summary).toEqual({ teams: 4, short: 2, tight: 1, playersNeeded: 14 });
    expect(r.rows[0].club).toBe("Club One");
  });
});

describe("officials", () => {
  it("counts accredited and lists what expires soon", () => {
    const r = officialsReport({
      today: "2026-12-01", names: new Map([["a", "Ann"], ["b", "Bob"]]), coachIds: ["a", "b"], umpireIds: ["b"],
      credentials: [
        { memberId: "a", kind: "coach", levelKey: "level-1", status: "verified", expiresOn: "2027-01-15" },
        { memberId: "b", kind: "safety", scheme: "first-aid", status: "verified", expiresOn: "2026-11-01" },
        { memberId: "b", kind: "umpire", levelKey: "l2", status: "verified" },
        { memberId: "b", kind: "coach", levelKey: "level-1", status: "pending" },
      ],
    });
    expect(r.counts).toMatchObject({ coaches: 2, coachesAccredited: 1, umpires: 1, umpiresWithLevel: 1, firstAiders: 0 });
    expect(r.expiring).toHaveLength(1);
    expect(r.expiring[0]).toMatchObject({ name: "Ann", daysLeft: 45 });
    expect(r.expired[0]).toMatchObject({ name: "Bob", what: "First Aid" });
  });
});

import { assocMoneyReport, competitionReport, officiatingCover } from "@/lib/insights/assoc";

describe("competition health", () => {
  const NOW = new Date("2026-06-10T00:00:00Z");
  const fx = (o: Record<string, unknown>) => ({ seasonCompetitionId: "sc1", status: "completed", result: { resultType: "normal", homeScore: 2, awayScore: 1 }, ...o });
  it("counts forfeits, postponements, late results and margins", () => {
    const r = competitionReport({
      season: "2026", now: NOW, names: new Map([["sc1", "Premier"]]),
      fixtures: [
        fx({ round: 1 }), fx({ round: 1, result: { resultType: "normal", homeScore: 7, awayScore: 0 }, resultSubmittedAt: "2026-05-01T00:00:00Z", resultApprovedAt: "2026-05-09T00:00:00Z", matchEvents: [{ kind: "yellow_card" }, { kind: "red_card" }] }),
        fx({ round: 2, result: { resultType: "forfeit", forfeitingTeamId: "t1" } }), fx({ round: 2, status: "postponed" }), fx({ round: 3, status: "scheduled", scheduledStart: "2026-06-01T00:00:00Z" }), fx({ round: 3, status: "scheduled" }),
      ],
    });
    const row = r.rows[0];
    expect(row).toMatchObject({ name: "Premier", fixtures: 6, played: 3, forfeits: 1, postponed: 1, overdue: 1, unscheduled: 1, lateApprovals: 1, redCards: 1 });
    expect(row.avgMargin).toBe(4);
    expect(row.blowoutPct).toBe(50);
    expect(row.cardsPerGame).toBe(2);
    expect(row.flags).toEqual(expect.arrayContaining(["forfeits", "late-results", "overdue", "unscheduled", "postponements"]));
    expect(r.byRound.find((x) => x.round === 2)).toMatchObject({ played: 1, postponed: 1, forfeits: 1 });
  });
});

describe("association money", () => {
  it("splits affiliation by club, income by source and umpire cost", () => {
    const pay = (clubId: string, status: string, amt: number, extra = {}) => ({ clubId, status, createdAt: "2026-02-01T00:00:00Z", lineItems: [{ type: "association", amount: amt }, { type: "club", amount: 50 }], ...extra });
    const r = assocMoneyReport({
      payments: [pay("c1", "paid", 20), pay("c1", "pending", 20), pay("c2", "pending", 10, { dueDate: "2026-12-30" })], clubOf: (p) => String(p.clubId), clubNames: new Map([["c1", "One"], ["c2", "Two"]]),
      today: "2026-12-01", dueDateOf: (p) => String(p.dueDate ?? "2026-03-03"), shopCents: 1000, manualIncome: [{ label: "Sponsorship", cents: 500 }],
      lines: [{ seasonCompetitionId: "sc1", fixtureId: "f1", amountCents: 4000, status: "paid" }, { seasonCompetitionId: "sc1", fixtureId: "f1", amountCents: 4000, status: "pending" }, { seasonCompetitionId: "sc1", fixtureId: "f2", amountCents: 4000, status: "pending" }],
      fixturesWithUmpires: new Map(), compNames: new Map([["sc1", "Premier"]]), from: "2026-01-01", to: "2026-12-31",
    });
    expect(r.affiliation).toMatchObject({ billedCents: 5000, paidCents: 2000, overdueCents: 2000, collectedPct: 40 });
    expect(r.affiliation.byClub[0]).toMatchObject({ name: "One", overdueCents: 2000 });
    expect(r.sources.map((s) => s.label)).toEqual(expect.arrayContaining(["Association fees", "Club fees (collected through the system)", "Shop and tickets", "Sponsorship"]));
    expect(r.umpires).toMatchObject({ totalCents: 12000, games: 2, perGameCents: 6000, paidCents: 4000, unpaidCents: 8000 });
  });
});

describe("umpire cover", () => {
  it("counts games with no or too few umpires, declines and workload", () => {
    const u = (id: string, st = "accepted", extra = {}) => ({ umpireId: id, allocationStatus: st, ...extra });
    const r = officiatingCover({
      today: "2026-12-01", perGame: 2, registered: 5, names: new Map([["sc1", "Premier"]]),
      fixtures: [
        { seasonCompetitionId: "sc1", status: "scheduled", scheduledStart: "2026-12-03T00:00:00Z", umpires: [u("a"), u("b", "assigned")] },
        { seasonCompetitionId: "sc1", status: "scheduled", scheduledStart: "2026-12-04T00:00:00Z", umpires: [u("a"), u("c", "declined")] },
        { seasonCompetitionId: "sc1", status: "scheduled", scheduledStart: "2026-12-05T00:00:00Z", umpires: [] },
        { seasonCompetitionId: "sc1", status: "cancelled", umpires: [] },
      ],
    });
    expect(r).toMatchObject({ games: 3, covered: 1, short: 1, noUmpire: 1, declined: 1 });
    expect(r.upcoming).toEqual({ games: 3, noUmpire: 1, short: 1, unconfirmed: 1 });
    expect(r.workload).toMatchObject({ registered: 5, used: 2, unused: 3, max: 2 });
  });
});

import { channelsReport, lapsedPeople, leavingReport } from "@/lib/insights/journey";

describe("channels", () => {
  it("counts people once, leaves imports out of the dates, and splits new from returning", () => {
    const regs = [
      { memberId: "a", season: "2026", roles: [], at: "2026-09-01T00:00:00Z", channel: "online" },
      { memberId: "a", season: "2027", roles: [], at: "2027-09-02T02:00:00Z", channel: "online" },
      { memberId: "a", season: "2027", roles: [], at: "2027-10-10T02:00:00Z", channel: "online" }, // second record, same person
      { memberId: "b", season: "2027", roles: [], at: "2027-09-03T02:00:00Z", channel: "online" },
      { memberId: "c", season: "2027", roles: [], at: "2027-01-01T00:00:00Z", channel: "import" },
      { memberId: "d", season: "2027", roles: [], at: "2027-09-05T02:00:00Z" },
    ];
    const r = channelsReport(regs as never, "2027");
    expect(r).toMatchObject({ people: 4, newPeople: 3, returningPeople: 1 });
    expect(r.channels.map((c) => [c.channel, c.people])).toEqual([["online", 2], ["import", 1], ["unrecorded", 1]]);
    expect(r.timing).toMatchObject({ dated: 3, peakMonth: "Sep" });
    expect(r.byMonth[0]).toMatchObject({ month: "Sep", thisSeason: 3, lastSeason: 1 });
  });
});

describe("leaving", () => {
  const people = new Map([["a", { name: "Ann", dob: "2010-01-01", gender: "female" }], ["b", { name: "Bob", dob: "1990-01-01", gender: "male" }], ["c", { name: "Cy", dob: "2012-01-01", gender: "male" }]]);
  const regs = [{ memberId: "a", season: "2026", roles: [] }, { memberId: "b", season: "2026", roles: [] }, { memberId: "b", season: "2025", roles: [] }, { memberId: "c", season: "2026", roles: [] }, { memberId: "c", season: "2027", roles: [] }];
  it("finds people who did not return and tallies reasons", () => {
    const reasons = new Map([["a", { reason: "moved" }]]);
    const list = lapsedPeople(regs as never, people as never, "2027", reasons);
    expect(list.map((x) => x.name)).toEqual(["Ann", "Bob"]);
    expect(list[0]).toMatchObject({ reason: "moved", seasonsRegistered: 1, ageGroup: "Under 18" });
    const r = leavingReport(regs as never, people as never, "2027", reasons);
    expect(r).toMatchObject({ registeredBefore: 3, returned: 1, lapsed: 2, lapsedPct: 66.7, withReason: 1, withReasonPct: 50, oneSeasonOnly: 1 });
    expect(r.byReason[0]).toMatchObject({ label: "Moved away", count: 1 });
    expect(r.byGender.find((g) => g.gender === "Female")).toMatchObject({ lapsed: 1, of: 1 });
  });
});
