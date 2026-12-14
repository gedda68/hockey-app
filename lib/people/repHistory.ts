// lib/people/repHistory.ts
// The representative teams a person has been selected for, and their playing statistics, for the public person page.
// Only adults who aren't protected are ever shown (see canNamePlayer); card reasons are never included, only counts.
import type { Db } from "mongodb";
import { bioAccessFor } from "@/lib/people/bioAccess";
import { aggregateMemberCareerInAssociation } from "@/lib/competitions/playerCareerStats";
import { sumPlayerTotals, type PlayerSeasonTotals } from "@/lib/competitions/playerSeasonStats";
import { addLines, emptyLine, loadRepGameStats, type RepEventLine, type StatLine } from "@/lib/tournaments/repMatchStats";
import { FIXTURE_LINEUPS_COLLECTION } from "@/lib/db/schemas/fixtureLineup.schema";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface RepEntry { season: string; level: string; ageGroup: string; team: string | null; reserve: boolean }
export type { StatLine };
export interface PersonStats { year: string; thisYear: StatLine; allTime: StatLine; /** Club and association competitions, all time. */ club: StatLine; /** Representative events (carnivals, state and national titles), newest first. */ events: RepEventLine[] }

export const toStatLine = (t: PlayerSeasonTotals): StatLine => ({ matches: t.matchesWithEvents, goals: t.goals, assists: t.assists, gkSaves: t.gkSaves, green: t.greenCards, yellow: t.yellowCards, red: t.redCards });
export const hasStats = (s: StatLine) => Object.values(s).some((n) => n > 0);

/** Pure: newest season first, then level and age group; the same selection is listed once. */
export function sortAndDedupe(rows: RepEntry[]): RepEntry[] {
  const seen = new Set<string>();
  const out: RepEntry[] = [];
  for (const r of rows) {
    const k = [r.season, r.level, r.ageGroup, r.team ?? "", r.reserve].join("|").toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); out.push(r);
  }
  return out.sort((a, b) => b.season.localeCompare(a.season) || a.level.localeCompare(b.level) || a.ageGroup.localeCompare(b.ageGroup));
}

/** Everyone picked for a published rep team has a bio page, except protected members. */
export async function hasBio(db: Db, memberId: string): Promise<{ bio: boolean; photo?: string }> {
  return (await bioAccessFor(db, [memberId])).get(memberId) ?? { bio: false };
}

export async function loadRepHistory(db: Db, memberId: string): Promise<RepEntry[]> {
  const rows: RepEntry[] = [];

  const rosters = (await db.collection("rosters").find({ $or: [{ "teams.players.playerId": memberId }, { "shadowPlayers.playerId": memberId }] }).limit(200).toArray()) as Doc[];
  const assocIds = [...new Set(rosters.map((r) => String(r.associationId ?? "")).filter(Boolean))];
  const assocs = assocIds.length ? ((await db.collection("associations").find({ associationId: { $in: assocIds } }, { projection: { associationId: 1, name: 1 } }).toArray()) as Doc[]) : [];
  const assocName = new Map(assocs.map((a) => [String(a.associationId), String(a.name ?? "")]));
  for (const r of rosters) {
    const level = assocName.get(String(r.associationId ?? "")) || "Representative";
    for (const t of (r.teams as Doc[] | undefined) ?? []) {
      if (((t.players as Doc[] | undefined) ?? []).some((p) => p.playerId === memberId)) rows.push({ season: String(r.season ?? ""), level, ageGroup: String(r.ageGroup ?? ""), team: t.name ? String(t.name) : null, reserve: false });
    }
    if (((r.shadowPlayers as Doc[] | undefined) ?? []).some((p) => p.playerId === memberId)) rows.push({ season: String(r.season ?? ""), level, ageGroup: String(r.ageGroup ?? ""), team: null, reserve: true });
  }

  const noms = (await db.collection("rep_nominations").find({ nomineeId: memberId, status: "accepted" }, { projection: { windowId: 1, isShadow: 1 } }).limit(200).toArray()) as Doc[];
  if (noms.length) {
    const wins = (await db.collection("nomination_windows").find({ windowId: { $in: noms.map((n) => n.windowId) }, category: "rep-team", status: "published" }).toArray()) as Doc[];
    const byId = new Map(wins.map((w) => [String(w.windowId), w]));
    for (const n of noms) {
      const w = byId.get(String(n.windowId));
      if (w) rows.push({ season: String(w.seasonYear ?? ""), level: String(w.scopeName ?? "") || "Representative", ageGroup: String(w.ageGroup ?? "Representative"), team: null, reserve: n.isShadow === true });
    }
  }
  return sortAndDedupe(rows);
}

/** Current-year and all-time statistics: club and association competitions plus every representative event played in. */
export async function loadPersonStats(db: Db, memberId: string, now: Date = new Date()): Promise<PersonStats | null> {
  const year = String(now.getFullYear());
  const events = await loadRepGameStats(db, memberId);
  let club = emptyLine(), clubNow = emptyLine();
  const lineups = (await db.collection(FIXTURE_LINEUPS_COLLECTION).find({ "players.memberId": memberId }, { projection: { fixtureId: 1 } }).limit(2000).toArray()) as Doc[];
  if (lineups.length) {
    const fixtures = (await db.collection("league_fixtures").find({ fixtureId: { $in: [...new Set(lineups.map((l) => String(l.fixtureId)))] }, published: true }, { projection: { seasonCompetitionId: 1 } }).toArray()) as Doc[];
    const scIds = [...new Set(fixtures.map((f) => String(f.seasonCompetitionId)))];
    const scs = scIds.length ? ((await db.collection("season_competitions").find({ seasonCompetitionId: { $in: scIds } }, { projection: { owningAssociationId: 1 } }).toArray()) as Doc[]) : [];
    const all: PlayerSeasonTotals[] = [], current: PlayerSeasonTotals[] = [];
    for (const owner of [...new Set(scs.map((s) => String(s.owningAssociationId ?? "")).filter(Boolean))]) {
      const { bySeason } = await aggregateMemberCareerInAssociation(db, memberId, owner);
      for (const s of bySeason) { all.push(s.totals); if (String(s.season) === year) current.push(s.totals); }
    }
    club = toStatLine(sumPlayerTotals(memberId, all)); clubNow = toStatLine(sumPlayerTotals(memberId, current));
  }
  if (!events.length && !hasStats(club)) return null;
  return combineStats(year, club, clubNow, events);
}

/** Pure: club totals plus rep events into this-year and all-time. */
export function combineStats(year: string, club: StatLine, clubNow: StatLine, events: RepEventLine[]): PersonStats {
  const rep = events.reduce((a, e) => addLines(a, e.line), emptyLine());
  const repNow = events.filter((e) => e.season === year).reduce((a, e) => addLines(a, e.line), emptyLine());
  return { year, thisYear: addLines(clubNow, repNow), allTime: addLines(club, rep), club, events };
}
