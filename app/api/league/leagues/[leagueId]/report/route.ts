/** POST /api/league/leagues/[leagueId]/report → { nickname, reason: offensive|impersonation|other } report a nickname seen on this league's board */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFanSession } from "@/lib/fan/session";
import { rateLimitResponse } from "@/lib/rateLimit";
import { reportNickname } from "@/lib/fantasy/moderation";

export async function POST(req: NextRequest, { params }: { params: Promise<{ leagueId: string }> }): Promise<NextResponse> {
  const fan = await getFanSession();
  if (!fan) return NextResponse.json({ error: "Sign in to report a nickname." }, { status: 401 });
  const limited = rateLimitResponse(req, "fan-report");
  if (limited) return limited;
  const b = (await req.json().catch(() => ({}))) as { nickname?: unknown; reason?: unknown };
  const r = await reportNickname(await getDatabase(), { reporterFanId: fan.fanId, leagueId: (await params).leagueId, nickname: b.nickname, reason: b.reason });
  return r.ok ? NextResponse.json({ ok: true, message: "Thanks. The league organisers will take a look." }) : NextResponse.json({ error: r.error }, { status: r.status });
}
