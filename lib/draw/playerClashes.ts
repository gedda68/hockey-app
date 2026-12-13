// lib/draw/playerClashes.ts
// Finds players who are down for two teams on matches that clash. Pure, so it is easy to test.
// Overlapping matches are a "block" (nobody can play both); two matches on the same day are a "warn" (heavy load, or a
// rule on playing twice in a day). When a match has a recorded squad, the squad is used instead of the whole roster.

import { dayOf, DEFAULT_OFFSET } from "@/lib/draw/time";

export interface ClashFixture {
  id: string;
  start: number;
  end: number;
  homeTeamId: string;
  awayTeamId: string;
  label?: string;
}
export interface PlayerClash {
  memberId: string;
  severity: "block" | "warn";
  kind: "overlap" | "same_day";
  fixtureIds: [string, string];
  teamIds: [string, string];
  message: string;
}
export interface PlayerClashOptions {
  /** Roster by team id (active players only). */
  rosterByTeam: Record<string, string[]>;
  /** Recorded squad by fixture id and team id; wins over the roster where present. */
  squadByFixture?: Record<string, Record<string, string[]>>;
  nameOfPlayer?: (memberId: string) => string;
  nameOfTeam?: (teamId: string) => string;
  offset?: string;
  /** Minutes of rest between matches that are not treated as an overlap. */
  bufferMinutes?: number;
}

/** The players that could be playing for `teamId` in this fixture. */
function playersFor(f: ClashFixture, teamId: string, o: PlayerClashOptions): Set<string> {
  const squad = o.squadByFixture?.[f.id]?.[teamId];
  return new Set(squad && squad.length ? squad : o.rosterByTeam[teamId] ?? []);
}

export function findPlayerClashes(fixtures: ClashFixture[], o: PlayerClashOptions): PlayerClash[] {
  const out: PlayerClash[] = [];
  const buf = (o.bufferMinutes ?? 0) * 60_000;
  const nameP = o.nameOfPlayer ?? ((id: string) => id);
  const nameT = o.nameOfTeam ?? ((id: string) => id);
  const seen = new Set<string>();
  const sorted = [...fixtures].filter((f) => Number.isFinite(f.start) && Number.isFinite(f.end)).sort((a, b) => a.start - b.start);

  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i], b = sorted[j];
      const sameDay = dayOf(a.start, o.offset ?? DEFAULT_OFFSET) === dayOf(b.start, o.offset ?? DEFAULT_OFFSET);
      if (!sameDay) { if (b.start - a.end > 36 * 3600_000) break; continue; }
      const overlap = a.start < b.end + buf && b.start < a.end + buf;
      for (const ta of [a.homeTeamId, a.awayTeamId]) {
        for (const tb of [b.homeTeamId, b.awayTeamId]) {
          if (ta === tb) continue; // the same team playing twice is a team clash, not a player one
          const pa = playersFor(a, ta, o), pb = playersFor(b, tb, o);
          for (const m of pa) {
            if (!pb.has(m)) continue;
            const key = `${m}|${a.id}|${b.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({
              memberId: m,
              severity: overlap ? "block" : "warn",
              kind: overlap ? "overlap" : "same_day",
              fixtureIds: [a.id, b.id],
              teamIds: [ta, tb],
              message: overlap
                ? `${nameP(m)} is down for ${nameT(ta)} and ${nameT(tb)} at overlapping times`
                : `${nameP(m)} is down for ${nameT(ta)} and ${nameT(tb)} on the same day`,
            });
          }
        }
      }
    }
  }
  return out.sort((x, y) => (x.severity === y.severity ? 0 : x.severity === "block" ? -1 : 1));
}
