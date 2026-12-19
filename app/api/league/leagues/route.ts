/** GET /api/league/leagues — the fantasy leagues that are open (switched on by an association), and which ones the signed-in fan has joined. */
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFanSession } from "@/lib/fan/session";
import { openLeagues } from "@/lib/fantasy/service";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const fan = await getFanSession();
  return NextResponse.json({ leagues: await openLeagues(await getDatabase(), fan?.fanId ?? null), signedIn: Boolean(fan) }, { headers: { "Cache-Control": "no-store" } });
}
