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
  const keeperSet = new Set([...g.homeKeepers, ...g.awayKeepers]);
  const roster = (list: string[]) => list.map((memberId) => ({ memberId, displayName: nameOf.get(memberId) ?? memberId, jerseyNumber: null, isPlayer: true, isGoalkeeper: keeperSet.has(memberId) }));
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
    homeKeepers: g.homeKeepers, awayKeepers: g.awayKeepers, homeKeeperOnField: g.homeOnField, awayKeeperOnField: g.awayOnField,
    confirmations: fixture.confirmations ?? {},
    confirmationOverride: fixture.confirmationOverride ?? null,
    shooters: shootersPerSide(undefined),
    resultStatus: fixture.resultStatus ?? null,
    result: fixture.result ?? null,
  });
}

const Side = z.object({ home: z.array(z.string().min(1)).max(2).optional(), away: z.array(z.string().min(1)).max(2).optional() }).strict();
const PatchBody = z.object({
  shootoutIfDrawn: z.boolean().optional(),
  /** Each team has one or two goalkeepers for the game. */
  keepers: Side.optional(),
  /** The goalkeeper currently on the field for each team (takes the bonus attempt against them). */
  onField: z.object({ home: z.string().min(1).nullable().optional(), away: z.string().min(1).nullable().optional() }).strict().optional(),
  /** A manager, coach or another person from a team has checked the game's details. */
  confirm: z.object({ side: z.enum(["home", "away"]), name: z.string().trim().min(2).max(80), role: z.string().trim().min(2).max(60) }).strict().optional(),
  unconfirm: z.enum(["home", "away"]).optional(),
}).strict();

async function PATCH_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("competitions", "PATCH");
  if (areaDenied) return areaDenied;
  const { id, fixtureId } = await params;
  const parsed = PatchBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That change isn't valid." }, { status: 400 });
  const g = await loadManageableRepGame(request, id, fixtureId);
  if ("error" in g) return g.error;
  if (g.fixture.resultStatus === "approved") return NextResponse.json({ error: "This result has been approved, so the game's rules can't be changed here." }, { status: 409 });
  const b = parsed.data;
  const set: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  const unset: Record<string, ""> = {};
  const squads = { home: g.homeSquad, away: g.awaySquad };
  for (const side of ["home", "away"] as const) {
    const list = b.keepers?.[side];
    if (list) {
      if (list.length < 1) return NextResponse.json({ error: "Each team needs at least one goalkeeper." }, { status: 400 });
      if (new Set(list).size !== list.length || list.some((m) => !squads[side].includes(m))) return NextResponse.json({ error: "Goalkeepers must be different players from that team's tournament squad (at most 2)." }, { status: 400 });
      set[`${side}KeeperIds`] = list;
    }
    const chosen = b.onField?.[side];
    const keepers = list ?? (side === "home" ? g.homeKeepers : g.awayKeepers);
    if (chosen !== undefined) {
      if (chosen !== null && !keepers.includes(chosen)) return NextResponse.json({ error: "The goalkeeper on the field must be one of the team's goalkeepers." }, { status: 400 });
      set[`${side}KeeperOnField`] = chosen;
    } else if (list && !list.includes(String(side === "home" ? g.fixture.homeKeeperOnField : g.fixture.awayKeeperOnField))) set[`${side}KeeperOnField`] = list[0];
  }
  if (b.shootoutIfDrawn !== undefined) set.shootoutIfDrawn = b.shootoutIfDrawn;
  if (b.confirm) set[`confirmations.${b.confirm.side}`] = { name: b.confirm.name, role: b.confirm.role, at: new Date().toISOString(), by: g.userId };
  if (b.unconfirm) unset[`confirmations.${b.unconfirm}`] = "";
  // Changing the game's details means both teams check them again.
  if ((b.keepers || b.onField || b.shootoutIfDrawn !== undefined) && !b.confirm && !b.unconfirm) set.confirmations = {};
  await g.db.collection("rep_tournament_fixtures").updateOne({ fixtureId, tournamentId: g.fixture.tournamentId }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  // A team's goalkeepers carry over to its later games.
  for (const [side, eid] of [["home", g.fixture.homeEntryId], ["away", g.fixture.awayEntryId]] as const) {
    if (b.keepers?.[side]) await g.db.collection("team_tournament_entries").updateOne({ entryId: eid }, { $set: { keeperMemberIds: b.keepers[side] } });
  }
  return NextResponse.json({ ok: true });
}
export const PATCH = auditedRoute(PATCH_handler);
