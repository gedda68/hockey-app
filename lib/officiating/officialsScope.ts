// lib/officiating/officialsScope.ts — the thing officials are engaged for: a season competition, or a representative
// tournament (a separate product with its own teams and fixtures). Everything built for competitions (technical roles,
// what each association supplies, the daily fee, fines) works on either through this one shape.
import { ObjectId, type Db } from "mongodb";
import { isTournamentCompetition } from "@/lib/officiating/officialRules";
import { effectiveEntryRules, fineIssuer, type RepTournamentDoc } from "@/lib/tournaments/tournamentEntryRules";

type Doc = Record<string, unknown>;

/** Umpires appointed to a tournament use this role key, alongside the technical roles. */
export const UMPIRE_ROLE = { key: "umpire", label: "Umpire" } as const;

export interface OfficialsScope {
  kind: "season" | "rep";
  id: string;
  collection: "season_competitions" | "rep_tournaments";
  filter: Doc;
  /** Looks like a season competition document to the shared code (seasonCompetitionId, owningAssociationId, ...). */
  doc: Doc;
  /** The raw document, for access checks. */
  raw: Doc;
  name: string;
  tournament: boolean;
  startDay: string | null;
  endDay: string | null;
}

export async function loadOfficialsScope(db: Db, id: string): Promise<OfficialsScope | null> {
  const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId: id })) as Doc | null;
  if (sc) {
    const tournament = isTournamentCompetition(sc as never);
    return { kind: "season", id, collection: "season_competitions", filter: { seasonCompetitionId: id }, doc: sc, raw: sc, name: String(sc.displayName ?? sc.name ?? id), tournament, startDay: null, endDay: null };
  }
  const t = (await db.collection("rep_tournaments").findOne(ObjectId.isValid(id) ? { $or: [{ _id: new ObjectId(id) }, { tournamentId: id }] } : { tournamentId: id })) as Doc | null;
  if (!t) return null;
  const tournamentId = String(t.tournamentId ?? id);
  const rules = effectiveEntryRules(t as unknown as RepTournamentDoc);
  const owner = fineIssuer(t as never, rules) || String(t.brandingAssociationId ?? t.hostId ?? "");
  const doc: Doc = { ...t, seasonCompetitionId: tournamentId, owningAssociationId: owner, participatingAssociationIds: rules.participatingAssociationIds, isTournament: true, displayName: t.title, _rep: true };
  return { kind: "rep", id: tournamentId, collection: "rep_tournaments", filter: { tournamentId }, doc, raw: t, name: String(t.title ?? tournamentId), tournament: true, startDay: String(t.startDate ?? "").slice(0, 10) || null, endDay: String(t.endDate ?? "").slice(0, 10) || null };
}
