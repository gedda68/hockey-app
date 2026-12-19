/**
 * GET  /api/league/leagues/[leagueId]/groups → the signed-in fan's private groups in this league
 * POST /api/league/leagues/[leagueId]/groups → { name } start a private group (the fan joins the league too); returns an invite code
 */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFanSession } from "@/lib/fan/session";
import { rateLimitResponse } from "@/lib/rateLimit";
import { createGroup, myGroups } from "@/lib/fantasy/boards";

type Ctx = { params: Promise<{ leagueId: string }> };

export async function GET(_req: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const fan = await getFanSession();
  if (!fan) return NextResponse.json({ groups: [] });
  return NextResponse.json({ groups: await myGroups(await getDatabase(), fan.fanId, (await params).leagueId) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const fan = await getFanSession();
  if (!fan) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const limited = rateLimitResponse(req, "fan-group-create");
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as { name?: unknown };
  const r = await createGroup(await getDatabase(), { fanId: fan.fanId, leagueId: (await params).leagueId, name: body.name });
  return r.ok ? NextResponse.json({ group: r.group }) : NextResponse.json({ error: r.error }, { status: r.status });
}
