/** GET /api/league/leagues/[leagueId]/squad-board → squad game leaderboard (nicknames and points only) */
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFanSession } from "@/lib/fan/session";
import { squadBoard } from "@/lib/fantasy/squad";

export async function GET(_req: Request, { params }: { params: Promise<{ leagueId: string }> }): Promise<NextResponse> {
  const fan = await getFanSession();
  return NextResponse.json(await squadBoard(await getDatabase(), (await params).leagueId, fan?.fanId ?? null), { headers: { "Cache-Control": "no-store" } });
}
