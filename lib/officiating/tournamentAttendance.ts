// lib/officiating/tournamentAttendance.ts — the tournaments an official is on, as the days they are automatically away.
import type { Db } from "mongodb";
import { isTournamentCompetition, spanOfStarts, type TournamentSpan } from "@/lib/officiating/officialRules";
import { todayInZone } from "@/lib/member/availability";

type Doc = Record<string, unknown>;

/** Upcoming or current tournaments these ids are allocated to (not declined, not standby), with the days they run. */
export async function tournamentSpansFor(db: Db, ids: string[], today: string = todayInZone()): Promise<TournamentSpan[]> {
  if (!ids.length) return [];
  const mine = (await db.collection("league_fixtures").find({ "umpires.umpireId": { $in: ids }, status: { $nin: ["cancelled"] }, scheduledStart: { $gte: `${today}T00:00` } }, { projection: { seasonCompetitionId: 1, umpires: 1 } }).limit(1000).toArray()) as Doc[];
  const comps = [...new Set(mine.filter((f) => ((f.umpires as Doc[] | undefined) ?? []).some((u) => ids.includes(String(u.umpireId)) && u.isStandby !== true && u.allocationStatus !== "declined")).map((f) => String(f.seasonCompetitionId)))];
  if (!comps.length) return [];
  const docs = (await db.collection("season_competitions").find({ seasonCompetitionId: { $in: comps } }, { projection: { seasonCompetitionId: 1, isTournament: 1, name: 1, displayName: 1 } }).toArray()) as Doc[];
  const tournaments = docs.filter((c) => isTournamentCompetition(c as never));
  if (!tournaments.length) return [];
  const all = (await db.collection("league_fixtures").find({ seasonCompetitionId: { $in: tournaments.map((c) => String(c.seasonCompetitionId)) }, status: { $nin: ["cancelled"] } }, { projection: { seasonCompetitionId: 1, scheduledStart: 1 } }).limit(3000).toArray()) as Doc[];
  const out: TournamentSpan[] = [];
  for (const c of tournaments) {
    const id = String(c.seasonCompetitionId);
    const span = spanOfStarts(all.filter((f) => String(f.seasonCompetitionId) === id).map((f) => f.scheduledStart as string));
    if (span && span.toDay >= today) out.push({ seasonCompetitionId: id, name: String(c.displayName ?? c.name ?? id), ...span });
  }
  return out.sort((a, b) => a.fromDay.localeCompare(b.fromDay));
}
