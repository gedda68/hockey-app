/**
 * GET /api/league/leagues/[leagueId]/board[?group=<groupId>] → leaderboard (nicknames and points only).
 * A league board is public; a private group's board is for its members.
 */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFanSession } from "@/lib/fan/session";
import { isGroupMember, leaderboard } from "@/lib/fantasy/boards";
import { LEAGUES } from "@/lib/fantasy/service";

type Ctx = { params: Promise<{ leagueId: string }> };

export async function GET(req: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const { leagueId } = await params;
  const db = await getDatabase();
  if (!(await db.collection(LEAGUES).findOne({ leagueId, enabled: true }, { projection: { _id: 1 } }))) return NextResponse.json({ error: "That league isn't open." }, { status: 404 });
  const fan = await getFanSession();
  const groupId = req.nextUrl.searchParams.get("group") || undefined;
  if (groupId && !(fan && (await isGroupMember(db, fan.fanId, groupId)))) return NextResponse.json({ error: "That group is for its members." }, { status: 403 });
  return NextResponse.json(await leaderboard(db, leagueId, fan?.fanId ?? null, groupId), { headers: { "Cache-Control": "no-store" } });
}
