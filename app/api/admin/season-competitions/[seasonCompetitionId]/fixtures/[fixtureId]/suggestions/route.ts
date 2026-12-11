// GET  .../fixtures/[fixtureId]/suggestions  — the AI suggestions waiting for this match, plus how accurate the source has been
// POST .../fixtures/[fixtureId]/suggestions  — confirm (optionally with corrections) or reject one suggestion
//
// A suggestion only becomes a match event when a person confirms it here, using the same checks as the scorer's own events.

import { dbName } from "@/lib/dbName";
import { scopeGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { ZodError, z } from "zod";
import clientPromise from "@/lib/mongodb";
import { runAfter } from "@/lib/notifications/runAfter";
import { notifyLiveScore } from "@/lib/notifications/liveScoreNotify";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { FixtureMatchEventSchema, FixtureMatchEventKindSchema, PenaltyCornerOutcomeSchema } from "@/lib/db/schemas/leagueFixture.schema";
import { FIXTURE_LINEUPS_COLLECTION } from "@/lib/db/schemas/fixtureLineup.schema";
import { playedMemberIds, playersToCheck, type LineupPlayerRow } from "@/lib/competitions/matchLineup";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { loadRosterMemberIdsByTeamId, validateMatchEventsAgainstRosters } from "@/lib/competitions/matchEventRoster";
import { SHOW_FROM_CONFIDENCE, SUGGESTIONS_COLLECTION, accuracyStats, eventFromSuggestion, wasCorrected, type SuggestionRow } from "@/lib/competitions/matchSuggestions";

type Params = { params: Promise<{ seasonCompetitionId: string; fixtureId: string }> };

const Body = z
  .object({
    suggestionId: z.string().trim().min(1).max(80),
    action: z.enum(["confirm", "reject"]),
    edits: z
      .object({
        kind: FixtureMatchEventKindSchema.optional(),
        teamId: z.string().trim().min(1).max(80).optional(),
        memberId: z.string().trim().max(80).optional(),
        assistMemberId: z.string().trim().max(80).nullable().optional(),
        outcome: PenaltyCornerOutcomeSchema.nullable().optional(),
        minute: z.number().int().min(0).max(150).nullable().optional(),
        period: z.number().int().min(1).max(9).nullable().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

async function open(request: NextRequest, params: Params["params"], opts: { forWrite: boolean }) {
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
  if (opts.forWrite && fixture.resultStatus === "approved") {
    return { response: NextResponse.json({ error: "This result has been approved, so events can't be changed here." }, { status: 409 }) } as const;
  }
  return { db, user, seasonCompetitionId, fixtureId, fixture, owningAssociationId: String(sc.owningAssociationId ?? "") } as const;
}

const fail = (error: unknown) => {
  if (error instanceof ZodError) return NextResponse.json({ error: "Validation failed", details: error.issues }, { status: 400 });
  console.error("suggestions route error:", error);
  return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
};

export async function GET(request: NextRequest, { params }: Params) {
  const denied = await scopeGuard("fixtures", "GET", { fixtureId: (await params).fixtureId });
  if (denied) return denied;
  try {
    const ctx = await open(request, params, { forWrite: false });
    if ("response" in ctx && ctx.response) return ctx.response;
    const { db, fixtureId, owningAssociationId } = ctx as Exclude<typeof ctx, { response: NextResponse }>;
    const col = db.collection(SUGGESTIONS_COLLECTION);
    const waiting = (await col
      .find({ fixtureId, status: "proposed", confidence: { $gte: SHOW_FROM_CONFIDENCE } }, { projection: { _id: 0 } })
      .sort({ createdAt: 1 })
      .limit(50)
      .toArray()) as unknown as SuggestionRow[];
    const history = (await col.find({ owningAssociationId }, { projection: { _id: 0, status: 1, confidence: 1, corrected: 1 } }).limit(5000).toArray()) as unknown as SuggestionRow[];
    return NextResponse.json({ suggestions: waiting, accuracy: accuracyStats(history) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  const denied = await scopeGuard("fixtures", "PATCH", { fixtureId: (await params).fixtureId });
  if (denied) return denied;
  try {
    const ctx = await open(request, params, { forWrite: true });
    if ("response" in ctx && ctx.response) return ctx.response;
    const { db, user, seasonCompetitionId, fixtureId, fixture, owningAssociationId } = ctx as Exclude<typeof ctx, { response: NextResponse }>;
    const body = Body.parse(await request.json());
    const col = db.collection(SUGGESTIONS_COLLECTION);
    const s = (await col.findOne({ suggestionId: body.suggestionId, fixtureId, owningAssociationId })) as unknown as SuggestionRow | null;
    if (!s) return NextResponse.json({ error: "Suggestion not found" }, { status: 404 });
    if (s.status !== "proposed") return NextResponse.json({ ok: true, already: s.status });

    const now = new Date().toISOString();
    if (body.action === "reject") {
      await col.updateOne({ suggestionId: s.suggestionId, status: "proposed" }, { $set: { status: "rejected", decidedAt: now, decidedBy: user.userId } });
      return NextResponse.json({ ok: true, status: "rejected" });
    }

    const edits = body.edits ?? {};
    const event = FixtureMatchEventSchema.parse(eventFromSuggestion(s, edits));
    const home = String(fixture.homeTeamId ?? "");
    const away = String(fixture.awayTeamId ?? "");
    if (event.teamId !== home && event.teamId !== away) return NextResponse.json({ error: "That team is not in this match." }, { status: 400 });
    const rosterByTeam = await loadRosterMemberIdsByTeamId(db, [home, away]);
    const check = validateMatchEventsAgainstRosters([event], home, away, rosterByTeam);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });
    const lineup = await db.collection(FIXTURE_LINEUPS_COLLECTION).findOne({ fixtureId, teamId: event.teamId }, { projection: { players: 1 } });
    if (lineup && Array.isArray(lineup.players) && lineup.players.length > 0) {
      const played = playedMemberIds(lineup.players as LineupPlayerRow[]);
      const absent = playersToCheck(event).find((id) => !played.has(id));
      if (absent) return NextResponse.json({ error: "That player is not in the match line-up for this team, so they can't have events." }, { status: 400 });
    }

    // Same safe add as the scorer's own events: confirming twice adds it once.
    await db.collection("league_fixtures").updateOne(
      { fixtureId, seasonCompetitionId, "matchEvents.eventId": { $ne: event.eventId } },
      { $push: { matchEvents: event } as never, $set: { updatedAt: now, updatedBy: user.userId } },
    );
    await col.updateOne(
      { suggestionId: s.suggestionId, status: "proposed" },
      { $set: { status: "confirmed", decidedAt: now, decidedBy: user.userId, confirmedEventId: event.eventId, corrected: wasCorrected(s, edits) } },
    );
    await logPlatformAudit({
      userId: user.userId,
      userEmail: user.email,
      category: "fixture",
      action: "match_suggestion_confirmed",
      resourceType: "fixture",
      resourceId: fixtureId,
      summary: `Confirmed a suggested ${event.kind.replace(/_/g, " ")}`,
      metadata: { seasonCompetitionId, owningAssociationId, eventId: event.eventId, suggestionId: s.suggestionId, source: s.source, corrected: wasCorrected(s, edits) },
    });
    if (event.kind === "goal" || event.kind === "penalty_stroke_goal") runAfter(() => notifyLiveScore(db, { fixtureId, eventId: event.eventId }));
    return NextResponse.json({ ok: true, status: "confirmed", eventId: event.eventId });
  } catch (e) {
    return fail(e);
  }
}
