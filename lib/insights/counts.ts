// lib/insights/counts.ts
// Historic counts: how many members and players, each season, split by gender, by age group, and by both.
// Pure: registrations and people in, tables out. Age is the hockey convention (season year minus birth year).

import { AGE_ORDER, ageGroup, genderLabel, roleKinds, type Gender } from "@/lib/reports/groups";
import type { Person, Reg } from "@/lib/reports/committee";

export const GENDERS: Gender[] = ["Female", "Male", "Other", "Unknown"];
export type Cohort = "members" | "players";
export interface Split { total: number; byGender: Record<Gender, number>; byAge: Record<string, number>; byGenderAge: Record<string, Record<Gender, number>> }
export interface SeasonCounts { season: string; members: Split; players: Split }
export interface CountsHistory { seasons: SeasonCounts[]; ageGroups: string[] }

const empty = (): Split => ({ total: 0, byGender: { Female: 0, Male: 0, Other: 0, Unknown: 0 }, byAge: {}, byGenderAge: {} });
function add(s: Split, g: Gender, age: string) {
  s.total++; s.byGender[g]++; s.byAge[age] = (s.byAge[age] ?? 0) + 1;
  (s.byGenderAge[age] ??= { Female: 0, Male: 0, Other: 0, Unknown: 0 })[g]++;
}

export function countsHistory(regs: Reg[], people: Map<string, Person>, seasons: string[]): CountsHistory {
  const out: SeasonCounts[] = [];
  const used = new Set<string>();
  for (const season of [...seasons].sort()) {
    const members = empty(), players = empty();
    const roles = new Map<string, Set<string>>();
    for (const r of regs) if (r.season === season && r.memberId) { const s = roles.get(r.memberId) ?? new Set(); r.roles.forEach((x) => s.add(x)); roles.set(r.memberId, s); }
    for (const [id, rs] of roles) {
      const p = people.get(id);
      const g = genderLabel(p?.gender), age = ageGroup(p?.dob, Number(season));
      used.add(age);
      add(members, g, age);
      if (roleKinds([...rs]).player) add(players, g, age);
    }
    out.push({ season, members, players });
  }
  return { seasons: out, ageGroups: AGE_ORDER.filter((a) => used.has(a)) };
}

/** Flat rows for a spreadsheet: one per season, cohort and age group, with the gender split. */
export function countsRows(h: CountsHistory): (string | number)[][] {
  const rows: (string | number)[][] = [["Season", "Group", "Age group", "Female", "Male", "Other", "Unknown", "Total"]];
  for (const s of h.seasons) for (const cohort of ["members", "players"] as Cohort[]) {
    const sp = s[cohort];
    for (const age of h.ageGroups) { const c = sp.byGenderAge[age]; if (!c) continue; rows.push([s.season, cohort === "members" ? "All members" : "Players", age, c.Female, c.Male, c.Other, c.Unknown, c.Female + c.Male + c.Other + c.Unknown]); }
    rows.push([s.season, cohort === "members" ? "All members" : "Players", "All ages", sp.byGender.Female, sp.byGender.Male, sp.byGender.Other, sp.byGender.Unknown, sp.total]);
  }
  return rows;
}
