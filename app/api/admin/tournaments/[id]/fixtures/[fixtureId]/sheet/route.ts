// GET — the match sheet for one rep tournament fixture: both squads (names) and who played, with goals, assists, saves and cards.
// PUT — save the sheet. Everyone named must be in that team's tournament squad.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import clientPromise from "@/lib/mongodb";
import { requirePermission } from "@/lib/auth/middleware";
import { requireRepTournamentResourceAccess, type RepTournamentHostDoc } from "@/lib/auth/repTournamentScope";
import { buildSheet } from "@/lib/tournaments/repMatchStats";
import { MATCH_EVENT_KINDS } from "@/lib/competitions/playerSeasonStats";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const filterFor = (id: string) => (ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { tournamentId: id });

const Body = z.object({
  homePlayerIds: z.array(z.string().min(1)).max(18),
  awayPlayerIds: z.array(z.string().min(1)).max(18),
  events: z.array(z.object({ kind: z.enum(MATCH_EVENT_KINDS), side: z.enum(["home", "away"]), memberId: z.string().min(1), assistMemberId: z.string().min(1).nullable().optional(), minute: z.number().int().min(0).max(200).nullable().optional() })).max(200),
}).strict();

async function load(request: NextRequest, id: string, fixtureId: string) {
  const db = (await clientPromise).db(dbName());
  const tournament = (await db.collection("rep_tournaments").findOne(filterFor(id))) as Doc | null;
  if (!tournament) return { error: NextResponse.json({ error: "Tournament not found" }, { status: 404 }) };
  const scope = await requireRepTournamentResourceAccess(request, tournament as RepTournamentHostDoc);
  if (scope.response) return { error: scope.response };
  const fixture = (await db.collection("rep_tournament_fixtures").findOne({ tournamentId: String(tournament.tournamentId ?? id), fixtureId })) as Doc | null;
  if (!fixture) return { error: NextResponse.json({ error: "Fixture not found" }, { status: 404 }) };
  if (!fixture.homeEntryId || !fixture.awayEntryId) return { error: NextResponse.json({ error: "Both teams must be known before a match sheet can be entered." }, { status: 400 }) };
  const entries = (await db.collection("team_tournament_entries").find({ entryId: { $in: [fixture.homeEntryId, fixture.awayEntryId] } }, { projection: { entryId: 1, attendingMemberIds: 1 } }).toArray()) as Doc[];
  const squadOf = (eid: string) => ((entries.find((e) => e.entryId === eid)?.attendingMemberIds as string[] | undefined) ?? []).map(String);
  return { db, fixture, home: squadOf(fixture.homeEntryId), away: squadOf(fixture.awayEntryId) };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; fixtureId: string }> }) {
  const { response } = await requirePermission(request, "selection.manage");
  if (response) return response;
  const { id, fixtureId } = await params;
  const r = await load(request, id, fixtureId);
  if ("error" in r && r.error) return r.error;
  const { db, fixture, home, away } = r as Exclude<typeof r, { error: NextResponse }>;
  const ids = [...new Set([...home, ...away])];
  const people = ids.length ? ((await db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, "personalInfo.firstName": 1, "personalInfo.lastName": 1 } }).toArray()) as Doc[]) : [];
  const nameOf = new Map(people.map((m) => [String(m.memberId), `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim() || String(m.memberId)]));
  const squad = (list: string[]) => list.map((memberId) => ({ memberId, name: nameOf.get(memberId) ?? memberId }));
  const side = (e: Doc) => (e.teamId === fixture.homeEntryId ? "home" : "away");
  return NextResponse.json({
    home: { teamName: fixture.homeTeamName ?? "Home", squad: squad(home) },
    away: { teamName: fixture.awayTeamName ?? "Away", squad: squad(away) },
    homePlayerIds: fixture.homePlayerIds ?? [], awayPlayerIds: fixture.awayPlayerIds ?? [],
    liveScored: fixture.liveScored === true,
    events: ((fixture.matchEvents as Doc[] | undefined) ?? []).map((e) => ({ kind: e.kind, side: side(e), memberId: e.memberId, assistMemberId: e.assistMemberId ?? null, minute: e.minute ?? null })),
  });
}

async function PUT_handler(request: NextRequest, { params }: { params: Promise<{ id: string; fixtureId: string }> }) {
  const areaDenied = await areaGuard("competitions", "PUT");
  if (areaDenied) return areaDenied;
  const { response } = await requirePermission(request, "selection.manage");
  if (response) return response;
  const { id, fixtureId } = await params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That match sheet isn't valid." }, { status: 400 });
  const r = await load(request, id, fixtureId);
  if ("error" in r && r.error) return r.error;
  const { db, fixture, home, away } = r as Exclude<typeof r, { error: NextResponse }>;
  // A game scored live keeps its live events (bonus attempts, shootout, corners): the sheet then only sets who played.
  const live = fixture.liveScored === true;
  const built = buildSheet(live ? { ...parsed.data, events: [] } : parsed.data, { home, away }, { home: String(fixture.homeEntryId), away: String(fixture.awayEntryId) }, () => `ev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  if ("error" in built) return NextResponse.json({ error: built.error }, { status: 400 });
  await db.collection("rep_tournament_fixtures").updateOne({ fixtureId, tournamentId: fixture.tournamentId }, { $set: { playerIds: built.playerIds, homePlayerIds: built.homePlayerIds, awayPlayerIds: built.awayPlayerIds, ...(live ? {} : { matchEvents: built.matchEvents }), sheetSavedAt: new Date().toISOString(), updatedAt: new Date().toISOString() } });
  return NextResponse.json({ ok: true, players: built.playerIds.length, events: built.matchEvents.length });
}
export const PUT = auditedRoute(PUT_handler);
