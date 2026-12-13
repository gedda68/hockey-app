/**
 * GET /api/member/my-checks
 * Things the signed-in person should sort out themselves: blue card missing or running out, and membership not paid for the season.
 */
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { memberChecks } from "@/lib/home/checks";

export async function GET(): Promise<NextResponse> {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const db = await getDatabase();
    const me = await resolveSessionMemberId(db, session);
    if (!me) return NextResponse.json({ checks: [] });
    const year = new Date().getFullYear();
    const [member, reg] = await Promise.all([
      db.collection("members").findOne({ memberId: me }, { projection: { memberId: 1, personalInfo: 1, roles: 1, blueCard: 1, membership: 1 } }),
      db.collection("registrations").findOne({ memberId: me, status: { $in: ["active", "financial"] }, seasonYear: { $in: [year, String(year)] } }, { projection: { _id: 1 } }),
    ]);
    return NextResponse.json({ checks: memberChecks(member, { hasRegistration: !!reg }) });
  } catch (e) {
    console.error("my-checks GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}
