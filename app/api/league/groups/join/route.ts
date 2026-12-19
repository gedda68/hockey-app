/** POST /api/league/groups/join → { code } join a private group with its invite code (also joins its league) */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFanSession } from "@/lib/fan/session";
import { rateLimitResponse } from "@/lib/rateLimit";
import { joinGroup } from "@/lib/fantasy/boards";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const fan = await getFanSession();
  if (!fan) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  // codes are guessable only by brute force, so guesses are rate-limited
  const limited = rateLimitResponse(req, "fan-group-join");
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as { code?: unknown };
  const r = await joinGroup(await getDatabase(), { fanId: fan.fanId, code: body.code });
  return r.ok ? NextResponse.json({ group: r.group }) : NextResponse.json({ error: r.error }, { status: r.status });
}
