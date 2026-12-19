/** GET /api/league/leagues/[leagueId] — the league's games to tip, with the signed-in fan's own tips and points. Scores finished games first. */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFanSession } from "@/lib/fan/session";
import { leagueView } from "@/lib/fantasy/service";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ leagueId: string }> }): Promise<NextResponse> {
  const { leagueId } = await params;
  const fan = await getFanSession();
  const v = await leagueView(await getDatabase(), leagueId, fan?.fanId ?? null);
  if (!v) return NextResponse.json({ error: "League not found" }, { status: 404 });
  return NextResponse.json({ ...v, signedIn: Boolean(fan) }, { headers: { "Cache-Control": "no-store" } });
}
