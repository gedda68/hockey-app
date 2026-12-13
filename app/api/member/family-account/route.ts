/**
 * GET /api/member/family-account
 * Me and the people I'm a recorded parent/guardian of, in one view: clubs, teams, what is owing, the next match and what
 * is waiting for me. Only people I am recorded as a guardian of are included.
 */
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { childrenOf } from "@/lib/access/guardians";
import { buildFamilyAccount } from "@/lib/family/account";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const db = await getDatabase();
    const me = await resolveSessionMemberId(db, session);
    if (!me) return NextResponse.json({ people: [], owingCents: 0, waitingCount: 0 });

    const kids = await childrenOf(db, me);
    const ids = [me, ...kids.map((k) => String(k.memberId))];
    const members = (await db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, personalInfo: 1, clubId: 1, "membership.clubId": 1, "membership.status": 1, secondaryClubs: 1, repLoans: 1 } }).toArray()) as Doc[];
    const kidIds = ids.filter((x) => x !== me);
    const [teams, payments, pool, transfers, reqs, appts] = await Promise.all([
      db.collection("teams").find({ "roster.memberId": { $in: ids } }, { projection: { teamId: 1, name: 1, clubId: 1, roster: 1 } }).limit(200).toArray() as Promise<Doc[]>,
      db.collection("payments").find({ memberId: { $in: ids }, status: { $in: ["pending", "failed"] } }, { projection: { memberId: 1, amount: 1, amountCents: 1, status: 1 } }).limit(500).toArray() as Promise<Doc[]>,
      db.collection("association_player_pool").find({ memberId: { $in: ids }, status: { $in: ["awaiting_consent", "awaiting_payment"] } }).limit(100).toArray() as Promise<Doc[]>,
      db.collection("transfers").find({ memberId: { $in: ids }, status: { $in: ["requested", "awaiting_release", "awaiting_clearance", "awaiting_payment"] } }).limit(100).toArray() as Promise<Doc[]>,
      kidIds.length ? db.collection("role_requests").find({ memberId: { $in: kidIds }, "guardianApproval.status": "pending", status: { $in: ["pending_payment", "awaiting_approval"] } }, { projection: { memberId: 1 } }).toArray() : [],
      kidIds.length ? db.collection("role_appointments").find({ memberId: { $in: kidIds }, status: "pending", "guardianApproval.status": "pending" }, { projection: { memberId: 1 } }).toArray() : [],
    ]);
    const teamIds = teams.map((t) => String(t.teamId));
    const fixtures = teamIds.length ? ((await db.collection("league_fixtures").find({ $or: [{ homeTeamId: { $in: teamIds } }, { awayTeamId: { $in: teamIds } }], scheduledStart: { $gte: new Date().toISOString() }, status: { $nin: ["cancelled"] } }, { projection: { homeTeamId: 1, awayTeamId: 1, scheduledStart: 1 } }).sort({ scheduledStart: 1 }).limit(300).toArray()) as Doc[]) : [];
    const clubIds = [...new Set([...members.map((m) => String(m.membership?.clubId ?? m.clubId ?? "")), ...teams.map((t) => String(t.clubId ?? "")), ...members.flatMap((m) => ((m.secondaryClubs ?? []) as Doc[]).map((s) => String(s.clubId ?? "")))].filter(Boolean))];
    const clubs = clubIds.length ? ((await db.collection("clubs").find({ $or: [{ id: { $in: clubIds } }, { clubId: { $in: clubIds } }] }, { projection: { id: 1, clubId: 1, name: 1 } }).toArray()) as Doc[]) : [];
    const clubNames = new Map<string, string>();
    for (const c of clubs) { if (c.id) clubNames.set(String(c.id), String(c.name)); if (c.clubId) clubNames.set(String(c.clubId), String(c.name)); }
    const approvals = new Map<string, number>();
    for (const r of [...reqs, ...appts] as Doc[]) approvals.set(String(r.memberId), (approvals.get(String(r.memberId)) ?? 0) + 1);
    return NextResponse.json(buildFamilyAccount({ me, members, clubNames, teams, payments, fixtures, approvals, pool, transfers }));
  } catch (e) {
    console.error("family-account GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}
