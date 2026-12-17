// lib/competitions/setupFacts.ts — loads the facts the setup checklist needs for each of an association's season competitions.
import { finalsQualifiers } from "@/lib/draw/finals";
import { readSeasonFormat } from "@/lib/competitions/seasonFormat";
import type { Db } from "mongodb";
import { buildChecklist, progressOf, type SetupFacts, type Step } from "@/lib/competitions/setupChecklist";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface SetupView { seasonCompetitionId: string; name: string; season: string; status: string; steps: Step[]; progress: ReturnType<typeof progressOf> }

export async function loadSetupViews(db: Db, associationId: string, only?: string): Promise<SetupView[]> {
  const scs = (await db.collection("season_competitions").find({ owningAssociationId: associationId, status: { $ne: "completed" }, ...(only ? { seasonCompetitionId: only } : {}) }).sort({ season: -1 }).limit(60).toArray()) as Doc[];
  if (!scs.length) return [];
  const ids = scs.map((s) => String(s.seasonCompetitionId));
  const [teams, fixtures, venues, comps] = await Promise.all([
    db.collection("teams").find({ seasonCompetitionId: { $in: ids } }, { projection: { seasonCompetitionId: 1, competitionDivisionId: 1, divisionId: 1 } }).limit(5000).toArray() as Promise<Doc[]>,
    db.collection("league_fixtures").find({ seasonCompetitionId: { $in: ids } }, { projection: { seasonCompetitionId: 1, published: 1, venueId: 1, status: 1 } }).limit(20000).toArray() as Promise<Doc[]>,
    db.collection("association_venues").find({ associationId, status: "active" }, { projection: { pitches: 1 } }).limit(200).toArray() as Promise<Doc[]>,
    db.collection("competitions").find({ competitionId: { $in: scs.map((s) => String(s.competitionId ?? "")) } }, { projection: { competitionId: 1, name: 1 } }).toArray() as Promise<Doc[]>,
  ]);
  const venuesWithPitches = venues.filter((v) => Array.isArray(v.pitches) && v.pitches.length > 0).length;
  const nameOf = new Map(comps.map((c) => [String(c.competitionId), String(c.name ?? "")]));
  return scs.map((s) => {
    const id = String(s.seasonCompetitionId);
    const mine = teams.filter((t) => t.seasonCompetitionId === id);
    const byDiv: Record<string, number> = {};
    for (const t of mine) { const d = String(t.competitionDivisionId ?? t.divisionId ?? "all"); byDiv[d] = (byDiv[d] ?? 0) + 1; }
    const fx = fixtures.filter((f) => f.seasonCompetitionId === id && f.status !== "cancelled");
    const r = s.ladderRules ?? {}, fs = s.finalsSeries ?? {};
    const teamCount = mine.length;
    const facts: SetupFacts = {
      status: String(s.status ?? "draft"), divisions: Array.isArray(s.divisions) ? s.divisions.length : 0, teams: teamCount, teamsByDivision: byDiv, venuesWithPitches,
      blockouts: Array.isArray(s.blockoutPeriods) ? s.blockoutPeriods.length : 0,
      finalsQualifiers: s.seasonFormat?.finals ? finalsQualifiers(teamCount, readSeasonFormat(s.seasonFormat).finals) : teamCount >= (fs.teamCountThreshold ?? 10) ? (fs.qualifierCountAtOrAboveThreshold ?? 5) : (fs.qualifierCountBelowThreshold ?? 4),
      pointsWin: r.pointsWin ?? 3, pointsDraw: r.pointsDraw ?? 1, pointsLoss: r.pointsLoss ?? 0,
      needsOfficials: !!(s.supplyRequirements && (s.supplyRequirements.umpires > 0 || s.supplyRequirements.technical > 0)) || (Array.isArray(s.technicalRequirements) && s.technicalRequirements.length > 0),
      fixtures: fx.length, published: fx.filter((f) => f.published === true).length, withVenue: fx.filter((f) => f.venueId).length,
    };
    const steps = buildChecklist(facts, { associationId, seasonCompetitionId: id });
    return { seasonCompetitionId: id, name: s.displayName || nameOf.get(String(s.competitionId)) || String(s.competitionId), season: String(s.season ?? ""), status: facts.status, steps, progress: progressOf(steps) };
  });
}
