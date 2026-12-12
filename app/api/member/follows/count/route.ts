// GET /api/member/follows/count — how many unread live updates the signed-in member has for things they follow.
// Small and cheap: the menu asks for it every 45 seconds.

import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getDatabase } from "@/lib/mongodb";

export async function GET() {
  const session = await getSession();
  if (!session?.memberId) return NextResponse.json({ count: 0 }, { status: 401 });
  try {
    const db = await getDatabase();
    const count = await db.collection("member_notifications").countDocuments({ memberId: String(session.memberId), source: "live", readAt: null, dismissedAt: null }, { limit: 100 });
    return NextResponse.json({ count }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("GET /api/member/follows/count:", e);
    return NextResponse.json({ count: 0 }, { status: 500 });
  }
}
