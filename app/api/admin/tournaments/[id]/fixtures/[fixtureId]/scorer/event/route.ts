// POST   add ONE event to a rep game (safe to send twice)   DELETE   take ONE event off again (undo)
// Used by the live scoring screen, so two scorers or a phone that reconnects can never wipe each other's events.
// Everyone who has an event is marked as having played, so their games and goals count towards their record.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { FixtureMatchEventSchema } from "@/lib/db/schemas/leagueFixture.schema";
import { bonusAttemptError } from "@/lib/competitions/bonusGoal";
import { isTeamEvent } from "@/lib/competitions/eventKinds";
import { loadManageableRepGame } from "@/lib/tournaments/repScorer";

type Params = { params: Promise<{ id: string; fixtureId: string }> };
const AddBody = z.object({ event: FixtureMatchEventSchema.safeExtend({ eventId: z.string().trim().min(8).max(80) }) }).strict();
const UndoBody = z.object({ eventId: z.string().trim().min(1).max(80) }).strict();

async function POST_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("competitions", "POST");
  if (areaDenied) return areaDenied;
  const { id, fixtureId } = await params;
  const parsed = AddBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That event isn't valid." }, { status: 400 });
  const { event } = parsed.data;
  const g = await loadManageableRepGame(request, id, fixtureId);
  if ("error" in g) return g.error;
  const { db, tournament, fixture, homeSquad, awaySquad } = g;
  if (fixture.resultStatus === "approved") return NextResponse.json({ error: "This result has been approved, so events can't be changed here." }, { status: 409 });
  const isHome = event.teamId === fixture.homeEntryId;
  if (!isHome && event.teamId !== fixture.awayEntryId) return NextResponse.json({ error: "That event is for a team that isn't in this game." }, { status: 400 });
  const own = isHome ? homeSquad : awaySquad;
  if (!isTeamEvent(event.kind)) {
    if (!own.includes(event.memberId)) return NextResponse.json({ error: "That player isn't in this team's tournament squad." }, { status: 400 });
    if (event.assistMemberId && !own.includes(event.assistMemberId)) return NextResponse.json({ error: "The assist must go to a player in the same squad." }, { status: 400 });
  }
  // Each team has 1 or 2 goalkeepers. A bonus attempt is against the keeper on the field; an after-game shootout shot against either of them.
  const defKeepers = isHome ? g.awayKeepers : g.homeKeepers;
  const defOnField = isHome ? g.awayOnField : g.homeOnField;
  if (event.kind === "bonus_goal" || event.kind === "bonus_miss" || event.kind === "shootout_goal" || event.kind === "shootout_miss") {
    if (!defKeepers.length) return NextResponse.json({ error: "Set each team's goalkeepers first (at least one a team)." }, { status: 400 });
    const gk = event.goalkeeperMemberId ?? (event.kind.startsWith("bonus") ? defOnField : null);
    if (!gk) return NextResponse.json({ error: "Say which goalkeeper faced it." }, { status: 400 });
    if (!defKeepers.includes(gk)) return NextResponse.json({ error: "That isn't one of the other team's goalkeepers." }, { status: 400 });
    if (event.kind.startsWith("bonus") && gk !== defOnField) return NextResponse.json({ error: "A bonus attempt is against the goalkeeper who is on the field." }, { status: 400 });
    event.goalkeeperMemberId = gk;
  }
  const bonusError = bonusAttemptError(tournament.bonusGoal === true, event, (fixture.matchEvents as never[] | undefined) ?? []);
  if (bonusError) return NextResponse.json({ error: bonusError }, { status: 400 });

  const sideField = isHome ? "homePlayerIds" : "awayPlayerIds";
  const mark = isTeamEvent(event.kind) ? [] : [event.memberId, ...(event.assistMemberId ? [event.assistMemberId] : [])];
  const res = await db.collection("rep_tournament_fixtures").updateOne(
    { fixtureId, tournamentId: fixture.tournamentId, "matchEvents.eventId": { $ne: event.eventId } },
    { $push: { matchEvents: event } as never, ...(mark.length ? { $addToSet: { playerIds: { $each: mark }, [sideField]: { $each: mark } } as never } : {}), $set: { liveScored: true, confirmations: {}, updatedAt: new Date().toISOString(), updatedBy: g.userId } },
  );
  return NextResponse.json({ ok: true, duplicate: res.matchedCount === 0, eventId: event.eventId });
}
export const POST = auditedRoute(POST_handler);

async function DELETE_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("competitions", "DELETE");
  if (areaDenied) return areaDenied;
  const { id, fixtureId } = await params;
  const parsed = UndoBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Say which event to take back." }, { status: 400 });
  const g = await loadManageableRepGame(request, id, fixtureId);
  if ("error" in g) return g.error;
  if (g.fixture.resultStatus === "approved") return NextResponse.json({ error: "This result has been approved, so events can't be changed here." }, { status: 409 });
  const { eventId } = parsed.data;
  const res = await g.db.collection("rep_tournament_fixtures").updateOne(
    { fixtureId, tournamentId: g.fixture.tournamentId, "matchEvents.eventId": eventId },
    // Taking a goal back also takes back its bonus attempt. Players stay marked as having played.
    { $pull: { matchEvents: { $or: [{ eventId }, { forEventId: eventId }] } } as never, $set: { confirmations: {}, updatedAt: new Date().toISOString(), updatedBy: g.userId } },
  );
  return NextResponse.json({ ok: true, removed: res.matchedCount > 0 });
}
export const DELETE = auditedRoute(DELETE_handler);
