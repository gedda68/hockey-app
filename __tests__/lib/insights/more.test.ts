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
