/**
 * GET /api/member/my-officiating
 * The signed-in person's umpiring and technical-official record: this season and all time, what is ahead and what awaits a reply.
 * Empty (hasAny false) for people who have never officiated.
 */
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { flattenAssignmentsFromFixtures, umpireIdKeysFromRegister } from "@/lib/member/umpireSelfService";
import { officiatingStats } from "@/lib/members/officiatingStats";
import { APPOINTMENTS_COL } from "@/lib/officiating/technicalPositions";
import { loadTechRoles } from "@/lib/officiating/technicalRegister";

export async function GET(): Promise<NextResponse> {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const db = await getDatabase();
    const me = await resolveSessionMemberId(db, session);
    if (!me) return NextResponse.json(officiatingStats([], []));
    const regs = await db.collection("association_official_register").find({ memberId: me, isActive: { $ne: false } }).project({ umpireNumber: 1 }).toArray();
    const ids = umpireIdKeysFromRegister(me, regs);
    const fixtures = ids.size ? await db.collection("league_fixtures").find({ umpires: { $elemMatch: { umpireId: { $in: [...ids] } } } }).project({ fixtureId: 1, seasonCompetitionId: 1, owningAssociationId: 1, round: 1, scheduledStart: 1, venueName: 1, status: 1, umpires: 1 }).limit(2000).toArray() : [];
    const tech = (await db.collection(APPOINTMENTS_COL).find({ memberId: me }, { projection: { status: 1, dateAllocated: 1, roleKey: 1, owningAssociationId: 1 } }).limit(500).toArray()) as Record<string, unknown>[];
    const labels = new Map<string, Map<string, string>>();
    for (const t of tech) {
      const host = String(t.owningAssociationId ?? "");
      if (!labels.has(host)) labels.set(host, new Map((await loadTechRoles(db, host).catch(() => [])).map((x) => [x.key, x.label])));
    }
    return NextResponse.json(officiatingStats(
      flattenAssignmentsFromFixtures(fixtures, ids),
      tech.map((t) => ({ status: String(t.status ?? ""), dateAllocated: String(t.dateAllocated ?? ""), roleLabel: labels.get(String(t.owningAssociationId ?? ""))?.get(String(t.roleKey)) ?? String(t.roleKey ?? "") })),
    ));
  } catch (e) {
    console.error("my-officiating GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}
