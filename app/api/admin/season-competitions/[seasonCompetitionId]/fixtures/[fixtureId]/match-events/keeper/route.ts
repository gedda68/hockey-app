// PATCH .../fixtures/[fixtureId]/match-events/keeper { teamId, memberId }
// Say which of a team's goalkeepers is in goal now (when the keepers swap). Bonus attempts face this keeper.

import { dbName } from "@/lib/dbName";
import { areaGuard, scopeGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { FIXTURE_LINEUPS_COLLECTION } from "@/lib/db/schemas/fixtureLineup.schema";
import { lineupKeepers, type LineupPlayerRow } from "@/lib/competitions/matchLineup";

type Params = { params: Promise<{ seasonCompetitionId: string; fixtureId: string }> };
const Body = z.object({ teamId: z.string().trim().min(1), memberId: z.string().trim().min(1) }).strict();

async function PATCH_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fixtures", "PATCH");
  if (areaDenied) return areaDenied;
  const { seasonCompetitionId, fixtureId } = await params;
  const denied = await scopeGuard("fixtures", "PATCH", { fixtureId });
  if (denied) return denied;
  const { user, response } = await requirePermission(request, "results.manage");
  if (response) return response;

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Say which team and which goalkeeper." }, { status: 400 });
  const { teamId, memberId } = parsed.data;

  const db = (await clientPromise).db(dbName());
  const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId });
  if (!sc) return NextResponse.json({ error: "Season competition not found" }, { status: 404 });
  const scope = await requireResourceAccess(request, "association", sc.owningAssociationId as string);
  if (scope.response) return scope.response;
  const fixture = await db.collection("league_fixtures").findOne({ seasonCompetitionId, fixtureId });
  if (!fixture) return NextResponse.json({ error: "Fixture not found" }, { status: 404 });
  if (fixture.resultStatus === "approved") return NextResponse.json({ error: "This result has been approved, so it can't be changed here." }, { status: 409 });
  if (teamId !== fixture.homeTeamId && teamId !== fixture.awayTeamId) return NextResponse.json({ error: "That team isn't in this match." }, { status: 400 });

  const lineup = await db.collection(FIXTURE_LINEUPS_COLLECTION).findOne({ fixtureId, teamId }, { projection: { players: 1 } });
  if (!lineupKeepers((lineup?.players ?? []) as LineupPlayerRow[]).includes(memberId)) {
    return NextResponse.json({ error: "That player isn't one of the goalkeepers in this team's match line-up." }, { status: 400 });
  }
  await db.collection("league_fixtures").updateOne(
    { seasonCompetitionId, fixtureId },
    { $set: { [`keeperOnField.${teamId}`]: memberId, updatedAt: new Date().toISOString(), updatedBy: user.userId } },
  );
  return NextResponse.json({ ok: true });
}

export const PATCH = auditedRoute(PATCH_handler);
