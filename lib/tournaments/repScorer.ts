// lib/tournaments/repScorer.ts
// Shared by the rep game live-scoring routes: checks the tournament's organisation access, then finds the tournament, game and both squads, and checks access.
import type { Db } from "mongodb";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { requirePermission } from "@/lib/auth/middleware";
import { requireRepTournamentResourceAccess, type RepTournamentHostDoc } from "@/lib/auth/repTournamentScope";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface RepScorerGame { db: Db; tournament: Doc; fixture: Doc; homeSquad: string[]; awaySquad: string[]; userId: string }

export async function loadManageableRepGame(request: NextRequest, id: string, fixtureId: string): Promise<RepScorerGame | { error: NextResponse }> {
  const { user, response } = await requirePermission(request, "results.manage");
  if (response || !user) return { error: response ?? NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  const db = (await clientPromise).db(dbName());
  const tournament = (await db.collection("rep_tournaments").findOne(ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { tournamentId: id })) as Doc | null;
  if (!tournament) return { error: NextResponse.json({ error: "Tournament not found" }, { status: 404 }) };
  const scope = await requireRepTournamentResourceAccess(request, tournament as RepTournamentHostDoc);
  if (scope.response) return { error: scope.response };
  const fixture = (await db.collection("rep_tournament_fixtures").findOne({ tournamentId: String(tournament.tournamentId ?? id), fixtureId })) as Doc | null;
  if (!fixture) return { error: NextResponse.json({ error: "Game not found" }, { status: 404 }) };
  if (!fixture.homeEntryId || !fixture.awayEntryId) return { error: NextResponse.json({ error: "Both teams must be known before a game can be scored." }, { status: 400 }) };
  const entries = (await db.collection("team_tournament_entries").find({ entryId: { $in: [fixture.homeEntryId, fixture.awayEntryId] } }, { projection: { entryId: 1, attendingMemberIds: 1 } }).toArray()) as Doc[];
  const squadOf = (eid: string) => ((entries.find((e) => e.entryId === eid)?.attendingMemberIds as string[] | undefined) ?? []).map(String);
  return { db, tournament, fixture, homeSquad: squadOf(fixture.homeEntryId), awaySquad: squadOf(fixture.awayEntryId), userId: String(user.userId) };
}

/** Drawn at full time, and the game is set to go to a shootout (the game's own switch, else the tournament's drawn-match setting). */
export const shootoutOn = (fixture: Doc, tournament: Doc): boolean => (typeof fixture.shootoutIfDrawn === "boolean" ? fixture.shootoutIfDrawn : tournament.pointsSystem?.shootouts === true);
