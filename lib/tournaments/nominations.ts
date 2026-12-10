// lib/tournaments/nominations.ts — every participating association nominates its teams, and each team's players must be
// known by the due date (a set number of days before the start). Teams can be nominated without players until then.
import type { Db } from "mongodb";
import { effectiveEntryRules, playersDueDate, type RepTournamentDoc } from "@/lib/tournaments/tournamentEntryRules";

type Doc = Record<string, unknown>;

export interface NominationRow {
  associationId: string; name: string; required: number; nominated: number; short: number;
  /** Nominated teams short of the full complement (only a problem once the due date has passed). */
  teamsShort: ShortTeam[];
}
export interface ShortTeam { entryId: string; teamName: string; clubId: string; associationId?: string; players: number; needed: number }
export interface NominationStatus { playersDueBy: string; playersOverdue: boolean; playersRequired: number; social: boolean; rows: NominationRow[]; shortTeams: ShortTeam[] }

/** Pure: the shortfalls given each association's nominated teams. */
export function nominationRows(required: number, associations: { associationId: string; name: string }[], entries: { entryId: string; teamName: string; associationId: string; clubId?: string; players: number }[], playersRequired = 1): NominationRow[] {
  return associations.map((a) => {
    const mine = entries.filter((e) => e.associationId === a.associationId);
    return { associationId: a.associationId, name: a.name, required, nominated: mine.length, short: Math.max(0, required - mine.length), teamsShort: mine.filter((e) => e.players < playersRequired).map((e) => ({ entryId: e.entryId, teamName: e.teamName, clubId: e.clubId ?? "", players: e.players, needed: playersRequired - e.players })) };
  });
}

export async function nominationStatus(db: Db, tournament: Doc, today: string = new Date().toISOString().slice(0, 10)): Promise<NominationStatus> {
  const rules = effectiveEntryRules(tournament as unknown as RepTournamentDoc);
  const tournamentId = String(tournament.tournamentId);
  const playersDueBy = playersDueDate(String(tournament.startDate ?? today), rules.playersDueDaysBefore);
  const assocIds = rules.participatingAssociationIds;
  const base = { playersDueBy, playersOverdue: today > playersDueBy, playersRequired: rules.playersRequired, social: rules.social };
  // A social tournament does not chase nominations or squads.
  if (rules.social) return { ...base, rows: [], shortTeams: [] };
  const [assocs, entries] = await Promise.all([
    db.collection("associations").find({ associationId: { $in: assocIds } }, { projection: { associationId: 1, name: 1 } }).toArray() as Promise<Doc[]>,
    db.collection("team_tournament_entries").find({ tournamentId, status: { $nin: ["withdrawn", "draft"] } }, { projection: { entryId: 1, teamName: 1, clubId: 1, attendingMemberIds: 1 } }).limit(2000).toArray() as Promise<Doc[]>,
  ]);
  const clubIds = [...new Set(entries.map((e) => String(e.clubId)))];
  const clubs = clubIds.length ? ((await db.collection("clubs").find({ $or: [{ id: { $in: clubIds } }, { clubId: { $in: clubIds } }] }, { projection: { id: 1, clubId: 1, parentAssociationId: 1 } }).toArray()) as Doc[]) : [];
  const parentOf = new Map<string, string>();
  for (const c of clubs) for (const k of [c.id, c.clubId]) if (typeof k === "string") parentOf.set(k, String(c.parentAssociationId ?? ""));
  const rows = nominationRows(rules.minTeamsPerAssociation, assocIds.map((id) => ({ associationId: id, name: String(assocs.find((a) => a.associationId === id)?.name ?? id) })), entries.map((e) => ({ entryId: String(e.entryId), teamName: String(e.teamName ?? "Team"), associationId: parentOf.get(String(e.clubId)) ?? "", clubId: String(e.clubId), players: Array.isArray(e.attendingMemberIds) ? e.attendingMemberIds.length : 0 })), rules.playersRequired);
  const shortTeams = entries.map((e) => ({ entryId: String(e.entryId), teamName: String(e.teamName ?? "Team"), clubId: String(e.clubId), associationId: parentOf.get(String(e.clubId)) ?? "", players: Array.isArray(e.attendingMemberIds) ? e.attendingMemberIds.length : 0 })).filter((e) => e.players < rules.playersRequired).map((e) => ({ ...e, needed: rules.playersRequired - e.players }));
  return { ...base, rows, shortTeams };
}
