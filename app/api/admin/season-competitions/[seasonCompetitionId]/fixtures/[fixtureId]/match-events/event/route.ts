// POST   .../fixtures/[fixtureId]/match-events/event   — add ONE event (safe to send twice)
// DELETE .../fixtures/[fixtureId]/match-events/event   — take ONE event off again (undo)
//
// Used by the phone scorer screen. Unlike the PATCH next door, which replaces the whole list, these change a
// single event, so two scorers (or a phone that reconnects) can never wipe each other's events out.

import { dbName } from "@/lib/dbName";
import { scopeGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { ZodError, z } from "zod";
import clientPromise from "@/lib/mongodb";
import { runAfter } from "@/lib/notifications/runAfter";
import { notifyLiveScore } from "@/lib/notifications/liveScoreNotify";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { FixtureMatchEventSchema } from "@/lib/db/schemas/leagueFixture.schema";
import { FIXTURE_LINEUPS_COLLECTION } from "@/lib/db/schemas/fixtureLineup.schema";
import { keeperOnField, lineupKeepers, playedMemberIds, playersToCheck, type LineupPlayerRow } from "@/lib/competitions/matchLineup";
import { bonusAttemptError } from "@/lib/competitions/bonusGoal";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { loadRosterMemberIdsByTeamId, validateMatchEventsAgainstRosters } from "@/lib/competitions/matchEventRoster";

type Params = { params: Promise<{ seasonCompetitionId: string; fixtureId: string }> };

const AddBody = z.object({ event: FixtureMatchEventSchema.safeExtend({ eventId: z.string().trim().min(8).max(80) }) }).strict();
const UndoBody = z.object({ eventId: z.string().trim().min(1).max(80) }).strict();

/** Same checks as the page that edits the whole list: the right permission, the right match, the right association. */
async function open(request: NextRequest, params: Params["params"]) {
  const { seasonCompetitionId, fixtureId } = await params;
  const { user, response } = await requirePermission(request, "results.manage");
  if (response) return { response } as const;

  const db = (await clientPromise).db(dbName());
  const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId });
  if (!sc) return { response: NextResponse.json({ error: "Season competition not found" }, { status: 404 }) } as const;
  const scope = await requireResourceAccess(request, "association", sc.owningAssociationId as string);
  if (scope.response) return { response: scope.response } as const;
  const fixture = await db.collection("league_fixtures").findOne({ seasonCompetitionId, fixtureId });
  if (!fixture) return { response: NextResponse.json({ error: "Fixture not found" }, { status: 404 }) } as const;
  if (fixture.resultStatus === "approved") {
    return { response: NextResponse.json({ error: "This result has been approved, so events can't be changed here." }, { status: 409 }) } as const;
  }
  return { db, user, seasonCompetitionId, fixtureId, fixture, owningAssociationId: String(sc.owningAssociationId ?? ""), bonusGoal: sc.bonusGoal === true } as const;
}

const fail = (error: unknown) => {
  if (error instanceof ZodError) return NextResponse.json({ error: "Validation failed", details: error.issues }, { status: 400 });
  console.error("scorer event route error:", error);
  return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
};

export async function POST(request: NextRequest, { params }: Params) {
  // A scorer appointed to particular matches may only change those matches.
  const denied = await scopeGuard("fixtures", "PATCH", { fixtureId: (await params).fixtureId });
  if (denied) return denied;
  try {
    const ctx = await open(request, params);
    if ("response" in ctx && ctx.response) return ctx.response;
    const { db, user, seasonCompetitionId, fixtureId, fixture } = ctx as Exclude<typeof ctx, { response: NextResponse }>;

    const { event } = AddBody.parse(await request.json());
    const home = String(fixture.homeTeamId ?? "");
    const away = String(fixture.awayTeamId ?? "");

    if (event.teamId !== home && event.teamId !== away) {
      return NextResponse.json({ error: `Event teamId must be home or away team (${home} / ${away})` }, { status: 400 });
    }
    if (event.kind === "goal" && event.assistMemberId && event.assistMemberId === event.memberId) {
      return NextResponse.json({ error: "assistMemberId cannot match scorer memberId" }, { status: 400 });
    }
    const bonusError = bonusAttemptError(ctx.bonusGoal, event, (fixture.matchEvents as { eventId?: string; kind: string; teamId: string; memberId?: string; origin?: string | null; forEventId?: string | null }[] | undefined) ?? []);
    if (bonusError) return NextResponse.json({ error: bonusError }, { status: 400 });
    const rosterByTeam = await loadRosterMemberIdsByTeamId(db, [home, away]);
    const check = validateMatchEventsAgainstRosters([event], home, away, rosterByTeam);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

    // When the match line-up is recorded, only people who played can have events. (No line-up: the roster check above stands.)
    const lineup = await db.collection(FIXTURE_LINEUPS_COLLECTION).findOne({ fixtureId, teamId: event.teamId }, { projection: { players: 1 } });
    if (lineup && Array.isArray(lineup.players) && lineup.players.length > 0) {
      const played = playedMemberIds(lineup.players as LineupPlayerRow[]);
      const absent = playersToCheck(event).find((id) => !played.has(id));
      if (absent) return NextResponse.json({ error: "That player is not in the match line-up for this team, so they can't have events." }, { status: 400 });
    }

    // A bonus attempt is against the goalkeeper on the field for the defending team; an after-game shootout shot is against either of its (up to two) keepers.
    const isBonus = event.kind === "bonus_goal" || event.kind === "bonus_miss";
    if (isBonus || event.kind === "shootout_goal" || event.kind === "shootout_miss") {
      const defTeam = event.teamId === home ? away : home;
      const defLineup = await db.collection(FIXTURE_LINEUPS_COLLECTION).findOne({ fixtureId, teamId: defTeam }, { projection: { players: 1 } });
      const players = (defLineup?.players ?? []) as LineupPlayerRow[];
      const keepers = lineupKeepers(players);
      if (keepers.length === 0) return NextResponse.json({ error: "The other team has no goalkeeper in its match line-up, so this can't be recorded. Add the line-up first." }, { status: 400 });
      if (isBonus) {
        const onField = keeperOnField(players, fixture.keeperOnField?.[defTeam]);
        if (event.goalkeeperMemberId && event.goalkeeperMemberId !== onField) return NextResponse.json({ error: "The attempt is against the goalkeeper on the field. Change who is in goal first if the keepers swapped." }, { status: 400 });
        event.goalkeeperMemberId = onField;
      } else {
        const gk = event.goalkeeperMemberId ?? (keepers.length === 1 ? keepers[0] : null);
        if (!gk) return NextResponse.json({ error: "Say which goalkeeper faced the shot." }, { status: 400 });
        if (!keepers.includes(gk)) return NextResponse.json({ error: "That isn't one of the other team's goalkeepers in its match line-up." }, { status: 400 });
        event.goalkeeperMemberId = gk;
      }
    }

    // Add it only if no event with this id is already there, so a repeat send changes nothing.
    const res = await db.collection("league_fixtures").updateOne(
      { fixtureId, seasonCompetitionId, "matchEvents.eventId": { $ne: event.eventId } },
      { $push: { matchEvents: event } as never, $set: { updatedAt: new Date().toISOString(), updatedBy: user.userId } },
    );
    const duplicate = res.matchedCount === 0;

    if (!duplicate) {
      await logPlatformAudit({
        userId: user.userId,
        userEmail: user.email,
        category: "fixture",
        action: "match_event_added",
        resourceType: "fixture",
        resourceId: fixtureId,
        summary: `Recorded ${event.kind.replace(/_/g, " ")}`,
        metadata: { seasonCompetitionId, owningAssociationId: ctx.owningAssociationId, eventId: event.eventId, kind: event.kind, teamId: event.teamId },
      });
    }
    // Followers who asked for live scores get a push for a goal (once, and only while the match is on).
    if (!duplicate && (event.kind === "goal" || event.kind === "penalty_stroke_goal")) {
      runAfter(() => notifyLiveScore(db, { fixtureId, eventId: event.eventId }));
    }
    return NextResponse.json({ ok: true, duplicate, eventId: event.eventId });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  // A scorer appointed to particular matches may only change those matches.
  const denied = await scopeGuard("fixtures", "PATCH", { fixtureId: (await params).fixtureId });
  if (denied) return denied;
  try {
    const ctx = await open(request, params);
    if ("response" in ctx && ctx.response) return ctx.response;
    const { db, user, seasonCompetitionId, fixtureId } = ctx as Exclude<typeof ctx, { response: NextResponse }>;

    const { eventId } = UndoBody.parse(await request.json());
    const res = await db.collection("league_fixtures").updateOne(
      { fixtureId, seasonCompetitionId, "matchEvents.eventId": eventId },
      // Taking a goal back also takes back its bonus attempt, if it had one.
      { $pull: { matchEvents: { $or: [{ eventId }, { forEventId: eventId }] } } as never, $set: { updatedAt: new Date().toISOString(), updatedBy: user.userId } },
    );
    const removed = res.matchedCount > 0;
    if (removed) {
      await logPlatformAudit({
        userId: user.userId,
        userEmail: user.email,
        category: "fixture",
        action: "match_event_removed",
        resourceType: "fixture",
        resourceId: fixtureId,
        summary: "Took back a recorded event",
        metadata: { seasonCompetitionId, owningAssociationId: ctx.owningAssociationId, eventId },
      });
    }
    return NextResponse.json({ ok: true, removed });
  } catch (e) {
    return fail(e);
  }
}
