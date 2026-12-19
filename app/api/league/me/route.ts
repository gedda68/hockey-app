/**
 * GET    /api/league/me → { fan: { nickname } | null }   who is signed in to the league (nothing else is ever returned)
 * DELETE /api/league/me → deletes the signed-in fan's account and signs them out
 */
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { deleteFan } from "@/lib/fan/accounts";
import { removeFanFromLeagues } from "@/lib/fantasy/service";
import { removeFanFromGroups } from "@/lib/fantasy/boards";
import { removeFanFromModeration } from "@/lib/fantasy/moderation";
import { clearFanCookie, getFanSession } from "@/lib/fan/session";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const s = await getFanSession();
  return NextResponse.json({ fan: s ? { nickname: s.nickname } : null }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(): Promise<NextResponse> {
  const s = await getFanSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = await getDatabase();
  await removeFanFromGroups(db, s.fanId);
  await removeFanFromModeration(db, s.fanId);
  await removeFanFromLeagues(db, s.fanId);
  await deleteFan(db, s.fanId);
  const res = NextResponse.json({ ok: true });
  clearFanCookie(res);
  return res;
}
