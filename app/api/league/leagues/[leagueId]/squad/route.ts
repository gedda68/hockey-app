/**
 * Fantasy squad game (11 adult players who opted in, inside a salary cap).
 *   GET → the player pool with salaries, the cap, and the signed-in fan's current squad
 *   PUT { playerIds: [11 member ids] } → save a squad (the fan joins the league if they haven't); a round counts the squad as it stood when it began
 */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFanSession } from "@/lib/fan/session";
import { rateLimitResponse } from "@/lib/rateLimit";
import { saveSquad, squadView } from "@/lib/fantasy/squad";

type Ctx = { params: Promise<{ leagueId: string }> };

export async function GET(_req: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const fan = await getFanSession();
  const v = await squadView(await getDatabase(), (await params).leagueId, fan?.fanId ?? null);
  return v ? NextResponse.json(v, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "That league isn't open." }, { status: 404 });
}

export async function PUT(req: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const fan = await getFanSession();
  if (!fan) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const limited = rateLimitResponse(req, "fan-squad");
  if (limited) return limited;
  const b = (await req.json().catch(() => ({}))) as { playerIds?: unknown };
  const r = await saveSquad(await getDatabase(), { fanId: fan.fanId, leagueId: (await params).leagueId, playerIds: b.playerIds });
  return r.ok ? NextResponse.json({ ok: true, cost: r.cost, cap: r.cap }) : NextResponse.json({ error: r.error }, { status: r.status });
}
