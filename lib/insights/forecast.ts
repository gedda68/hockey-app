// lib/insights/forecast.ts
// Age forecast: where the player base is heading over the next few seasons, so a gap is seen before it arrives.
// Today's players age a year each season and some do not return (the recent retention rate); new players keep arriving
// at the ages they have recently arrived at. A projection from recent history, not a promise.

import { AGE_ORDER, ageGroup, genderLabel, roleKinds } from "@/lib/reports/groups";
import type { Person, Reg } from "@/lib/reports/committee";

export interface ForecastSeason { season: string; total: number; byAge: Record<string, number>; byGender: Record<string, number> }
export interface ForecastGap { ageGroup: string; now: number; later: number; lossPct: number }
export interface Forecast {
  season: string; retention: number; newPerYear: number;
  current: ForecastSeason; seasons: ForecastSeason[]; gaps: ForecastGap[]; ageGroups: string[];
  assumptions: string[];
}

const DEFAULT_RETENTION = 0.8;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const synthDob = (year: number) => `${year}-06-01`;
const birthYear = (dob?: string) => { const y = new Date(String(dob ?? "")).getFullYear(); return Number.isNaN(y) ? null : y; };

export function forecastAges(regs: Reg[], people: Map<string, Person>, season: string, ahead = 3): Forecast {
  const S = Number(season);
  const players = new Map<string, Set<string>>(); // season -> player ids
  const first = new Map<string, number>();        // member -> first season seen (any role)
  for (const r of regs) {
    const y = Number(r.season); if (!r.memberId || !Number.isFinite(y)) continue;
    first.set(r.memberId, Math.min(first.get(r.memberId) ?? y, y));
    if (roleKinds(r.roles).player) (players.get(r.season) ?? players.set(r.season, new Set()).get(r.season)!).add(r.memberId);
  }
  const nowIds = [...(players.get(season) ?? [])];

  // Retention: the share of last season's players who played again, averaged over up to two seasons.
  const rates: number[] = [];
  for (const y of [S, S - 1]) {
    const prev = players.get(String(y - 1)), cur = players.get(String(y));
    if (prev && prev.size >= 5 && cur) rates.push([...prev].filter((id) => cur.has(id)).length / prev.size);
  }
  const retention = clamp(rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : DEFAULT_RETENTION, 0.3, 1);

  // New players: those whose first season was that season, over up to three recent seasons.
  const entrants: { age: number; gender: string; weight: number }[] = [];
  const entrySeasons = [S, S - 1, S - 2].filter((y) => players.get(String(y)) && players.get(String(y - 1)));
  for (const y of entrySeasons) for (const id of players.get(String(y))!) {
    if (first.get(id) !== y) continue;
    const by = birthYear(people.get(id)?.dob);
    entrants.push({ age: by == null ? -1 : y - by, gender: genderLabel(people.get(id)?.gender), weight: 1 / entrySeasons.length });
  }
  const newPerYear = Math.round(entrants.reduce((s, e) => s + e.weight, 0));

  const blank = (season: string): ForecastSeason => ({ season, total: 0, byAge: {}, byGender: {} });
  const put = (f: ForecastSeason, age: number, gender: string, w: number) => {
    const g = age < 0 ? "Unknown" : ageGroup(synthDob(Number(f.season) - age), Number(f.season));
    f.byAge[g] = (f.byAge[g] ?? 0) + w; f.byGender[gender] = (f.byGender[gender] ?? 0) + w; f.total += w;
  };

  const current = blank(season);
  for (const id of nowIds) { const p = people.get(id); const by = birthYear(p?.dob); put(current, by == null ? -1 : S - by, genderLabel(p?.gender), 1); }

  const seasons: ForecastSeason[] = [];
  for (let k = 1; k <= ahead; k++) {
    const f = blank(String(S + k));
    for (const id of nowIds) { const p = people.get(id); const by = birthYear(p?.dob); put(f, by == null ? -1 : S + k - by, genderLabel(p?.gender), Math.pow(retention, k)); }
    // players who arrive in each coming season, aged on to this one
    for (let j = 1; j <= k; j++) for (const e of entrants) put(f, e.age < 0 ? -1 : e.age + (k - j), e.gender, e.weight * Math.pow(retention, k - j));
    seasons.push(f);
  }
  const round = (f: ForecastSeason) => ({ season: f.season, total: Math.round(f.total), byAge: Object.fromEntries(Object.entries(f.byAge).map(([k, v]) => [k, Math.round(v)])), byGender: Object.fromEntries(Object.entries(f.byGender).map(([k, v]) => [k, Math.round(v)])) });
  const cur = round(current), out = seasons.map(round);

  const last = out[out.length - 1];
  const ageGroups = AGE_ORDER.filter((a) => cur.byAge[a] || out.some((s) => s.byAge[a]));
  const gaps = ageGroups.map((a) => ({ ageGroup: a, now: cur.byAge[a] ?? 0, later: last?.byAge[a] ?? 0 })).filter((g) => g.now >= 5 && g.later < g.now * 0.85).map((g) => ({ ...g, lossPct: Math.round(((g.now - g.later) / g.now) * 100) })).sort((a, b) => b.lossPct - a.lossPct);

  return {
    season, retention: Math.round(retention * 1000) / 10, newPerYear, current: cur, seasons: out, gaps, ageGroups,
    assumptions: [
      `${Math.round(retention * 100)}% of players come back each season${rates.length ? " (the recent average)" : " (no history yet, so the usual 80% is assumed)"}.`,
      `About ${newPerYear} new players arrive each year, at the ages recent new players arrived.`,
      "Nobody changes club, moves away or returns after a break beyond what the retention rate allows.",
    ],
  };
}
