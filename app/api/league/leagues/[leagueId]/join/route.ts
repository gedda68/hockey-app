/**
 * POST   /api/league/leagues/[leagueId]/join → join this league (a fan can join as many as they like)
 * DELETE /api/league/leagues/[leagueId]/join → leave it, and remove their tips in it
 */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFanSession } from "@/lib/fan/session";
import { joinLeague, leaveLeague } from "@/lib/fantasy/service";
import { leaveLeagueGroups } from "@/lib/fantasy/boards";

type Ctx = { params: Promise<{ leagueId: string }> };

export async function POST(_req: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const fan = await getFanSession();
  if (!fan) return NextResponse.json({ error: "Sign in to join." }, { status: 401 });
  const r = await joinLeague(await getDatabase(), fan.fanId, (await params).leagueId);
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.status ?? 400 });
}

export async function DELETE(_req: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const fan = await getFanSession();
  if (!fan) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const db = await getDatabase(); const { leagueId } = await params;
  await leaveLeagueGroups(db, fan.fanId, leagueId);
  await leaveLeague(db, fan.fanId, leagueId);
  return NextResponse.json({ ok: true });
}
