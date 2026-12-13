// lib/draw/playerClashService.ts
// Loads upcoming matches for an association's clubs and reports players who are down for two teams on clashing matches.

import type { Db } from "mongodb";
import { findPlayerClashes, type ClashFixture } from "@/lib/draw/playerClashes";
import { fixtureEffectiveWindow } from "@/lib/competitions/pitchScheduleConflict";
import { activeRosterMemberIds } from "@/lib/officiating/umpireCoiAndAvailability";

type Doc = Record<string, unknown>;

export interface PlayerClashRow {
  memberId: string; playerName: string; severity: "block" | "warn"; kind: "overlap" | "same_day"; message: string;
  matches: { fixtureId: string; teamName: string; clubId: string; clubName: string; start: string; label: string }[];
}

const playerName = (m: Doc): string => { const p = (m.personalInfo as Doc | undefined) ?? {}; return `${String(p.firstName ?? "")} ${String(p.lastName ?? "")}`.trim(); };

export async function loadPlayerClashes(db: Db, o: { clubIds: string[]; fromMs: number; toMs: number }): Promise<PlayerClashRow[]> {
  if (!o.clubIds.length) return [];
  const own = (await db.collection("teams").find({ clubId: { $in: o.clubIds } }, { projection: { teamId: 1 } }).toArray()) as Doc[];
  const ownIds = own.map((t) => String(t.teamId));
  if (!ownIds.length) return [];
  const from = new Date(o.fromMs - 86400000).toISOString(), to = new Date(o.toMs + 86400000).toISOString();
  const fixtures = (await db.collection("league_fixtures").find(
    { $or: [{ homeTeamId: { $in: ownIds } }, { awayTeamId: { $in: ownIds } }], scheduledStart: { $gte: from, $lte: to }, status: { $nin: ["cancelled", "postponed"] } },
    { projection: { fixtureId: 1, homeTeamId: 1, awayTeamId: 1, scheduledStart: 1, scheduledEnd: 1 } },
  ).limit(2000).toArray()) as Doc[];
  if (!fixtures.length) return [];

  // The other side's players can also be down for one of our teams; load every team in these matches.
  const teamIds = [...new Set(fixtures.flatMap((f) => [String(f.homeTeamId), String(f.awayTeamId)]))];
  const teams = (await db.collection("teams").find({ teamId: { $in: teamIds } }).toArray()) as Doc[];
  const teamById = new Map(teams.map((t) => [String(t.teamId), t]));
  const rosterByTeam: Record<string, string[]> = Object.fromEntries(teams.map((t) => [String(t.teamId), [...activeRosterMemberIds(t as { roster?: unknown })]]));

  const fixtureIds = fixtures.map((f) => String(f.fixtureId));
  const lineups = (await db.collection("fixture_lineups").find({ fixtureId: { $in: fixtureIds } }, { projection: { fixtureId: 1, teamId: 1, players: 1 } }).toArray()) as Doc[];
  const squadByFixture: Record<string, Record<string, string[]>> = {};
  for (const l of lineups) {
    const ids = (Array.isArray(l.players) ? (l.players as Doc[]) : []).filter((p) => p?.memberId && p.didNotPlay !== true).map((p) => String(p.memberId));
    (squadByFixture[String(l.fixtureId)] ??= {})[String(l.teamId)] = ids;
  }

  const cf: ClashFixture[] = [];
  for (const f of fixtures) {
    const w = fixtureEffectiveWindow(f.scheduledStart as string, f.scheduledEnd as string | null, 0);
    if (w) cf.push({ id: String(f.fixtureId), start: w.start, end: w.end, homeTeamId: String(f.homeTeamId), awayTeamId: String(f.awayTeamId) });
  }
  const startOf = new Map(cf.map((f) => [f.id, f]));
  const raw = findPlayerClashes(cf, { rosterByTeam, squadByFixture }).filter((c) => c.teamIds.some((t) => ownIds.includes(t)))
    .filter((c) => { const s = startOf.get(c.fixtureIds[0])!.start; return s >= o.fromMs && s <= o.toMs; });
  if (!raw.length) return [];

  const clubIds = [...new Set(raw.flatMap((c) => c.teamIds.map((t) => String(teamById.get(t)?.clubId ?? ""))).filter(Boolean))];
  const clubs = (await db.collection("clubs").find({ id: { $in: clubIds } }, { projection: { id: 1, name: 1 } }).toArray()) as Doc[];
  const clubName = new Map(clubs.map((c) => [String(c.id), String(c.name ?? c.id)]));
  const members = (await db.collection("members").find({ memberId: { $in: [...new Set(raw.map((c) => c.memberId))] } }, { projection: { memberId: 1, personalInfo: 1 } }).toArray()) as Doc[];
  const nameOf = new Map(members.map((m) => [String(m.memberId), playerName(m)]));
  const label = (id: string) => { const f = fixtures.find((x) => String(x.fixtureId) === id)!; return `${String(teamById.get(String(f.homeTeamId))?.name ?? "Home")} v ${String(teamById.get(String(f.awayTeamId))?.name ?? "Away")}`; };

  return raw.map((c) => ({
    memberId: c.memberId, playerName: nameOf.get(c.memberId) || c.memberId, severity: c.severity, kind: c.kind,
    message: c.message.replace(c.memberId, nameOf.get(c.memberId) || c.memberId),
    matches: [0, 1].map((i) => {
      const t = teamById.get(c.teamIds[i]); const cid = String(t?.clubId ?? "");
      return { fixtureId: c.fixtureIds[i], teamName: String(t?.name ?? c.teamIds[i]), clubId: cid, clubName: clubName.get(cid) ?? cid, start: new Date(startOf.get(c.fixtureIds[i])!.start).toISOString(), label: label(c.fixtureIds[i]) };
    }),
  }));
}
