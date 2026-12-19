/**
 * PUT /api/league/leagues/[leagueId]/tips { tips: [{ fixtureId, pick: "home"|"draw"|"away", homeScore?, awayScore? }] }
 * Saves the signed-in fan's tips (up to 60 at once). A closed or unknown game is reported and skipped; the rest are saved.
 */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFanSession } from "@/lib/fan/session";
import { rateLimitResponse } from "@/lib/rateLimit";
import { saveTips } from "@/lib/fantasy/service";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ leagueId: string }> }): Promise<NextResponse> {
  const fan = await getFanSession();
  if (!fan) return NextResponse.json({ error: "Sign in to tip." }, { status: 401 });
  const limited = rateLimitResponse(request, "fan-tips");
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as { tips?: unknown } | null;
  if (!Array.isArray(body?.tips) || body.tips.length === 0) return NextResponse.json({ error: "No tips to save." }, { status: 400 });
  const r = await saveTips(await getDatabase(), { fanId: fan.fanId, leagueId: (await params).leagueId, tips: body.tips });
  return r.ok ? NextResponse.json({ saved: r.saved, rejected: r.rejected }) : NextResponse.json({ error: r.error }, { status: r.status });
}
