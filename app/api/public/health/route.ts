/**
 * GET /api/public/health — a yes/no for uptime monitors: can the site reach its database? No details, no secrets.
 *   200 { ok: true }   503 { ok: false }
 */
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  try {
    await (await getDatabase()).command({ ping: 1 });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
