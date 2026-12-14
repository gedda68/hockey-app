// Live scoring for a rep tournament game.
// GET   the screen's context: both squads, who has played, the events so far, and the game's rules (bonus goal, shootout if drawn).
// PATCH { shootoutIfDrawn } switch the shootout on or off for this game (a drawn game goes to the shootout rules when it is on).

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { loadManageableRepGame, shootoutOn } from "@/lib/tournaments/repScorer";
import { shootersPerSide } from "@/lib/competitions/shootoutRules";

type Params = { params: Promise<{ id: string; fixtureId: string }> };
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function GET(request: NextRequest, { params }: Params) {
  const { id, fixtureId } = await params;
  const g = await loadManageableRepGame(request, id, fixtureId);
  if ("error" in g) return g.error;
  const { db, tournament, fixture, homeSquad, awaySquad } = g;
  const ids = [...new Set([...homeSquad, ...awaySquad])];
  const people = ids.length ? ((await db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, "personalInfo.firstName": 1, "personalInfo.lastName": 1 } }).toArray()) as Doc[]) : [];
  const nameOf = new Map(people.map((m) => [String(m.memberId), `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim() || String(m.memberId)]));
  const roster = (list: string[]) => list.map((memberId) => ({ memberId, displayName: nameOf.get(memberId) ?? memberId, jerseyNumber: null, isPlayer: true, isGoalkeeper: false }));
  // Only a team sheet someone has saved limits who can be picked; otherwise the whole tournament squad can.
  const played = (list: string[] | undefined) => (fixture.sheetSavedAt && list && list.length ? roster(list) : null);
  return NextResponse.json({
    fixtureId,
    homeTeamId: fixture.homeEntryId, awayTeamId: fixture.awayEntryId,
    homeTeamName: fixture.homeTeamName ?? "Home", awayTeamName: fixture.awayTeamName ?? "Away",
    homeRoster: roster(homeSquad), awayRoster: roster(awaySquad),
    homePlayed: played(fixture.homePlayerIds), awayPlayed: played(fixture.awayPlayerIds),
    matchEvents: fixture.matchEvents ?? [],
    bonusGoal: tournament.bonusGoal === true,
    shootoutIfDrawn: shootoutOn(fixture, tournament),
    shooters: shootersPerSide(undefined),
    resultStatus: fixture.resultStatus ?? null,
    result: fixture.result ?? null,
  });
}

const PatchBody = z.object({ shootoutIfDrawn: z.boolean() }).strict();

async function PATCH_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("competitions", "PATCH");
  if (areaDenied) return areaDenied;
  const { id, fixtureId } = await params;
  const parsed = PatchBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Say whether a drawn game goes to a shootout." }, { status: 400 });
  const g = await loadManageableRepGame(request, id, fixtureId);
  if ("error" in g) return g.error;
  if (g.fixture.resultStatus === "approved") return NextResponse.json({ error: "This result has been approved, so the game's rules can't be changed here." }, { status: 409 });
  await g.db.collection("rep_tournament_fixtures").updateOne({ fixtureId, tournamentId: g.fixture.tournamentId }, { $set: { shootoutIfDrawn: parsed.data.shootoutIfDrawn, updatedAt: new Date().toISOString() } });
  return NextResponse.json({ ok: true, shootoutIfDrawn: parsed.data.shootoutIfDrawn });
}
export const PATCH = auditedRoute(PATCH_handler);
