// /api/admin/result-disputes
//   GET   disputes you raised (club) or may decide (association), and the recent matches your club could still dispute
//   POST  { seasonCompetitionId, fixtureId, reason }  dispute a result (club officials, within 7 days of the result)
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFreshSession } from "@/lib/auth/sessionFreshness";
import { loadOrgTree } from "@/lib/auth/accountServer";
import { orgRelation } from "@/lib/auth/accountRules";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { DISPUTE_DAYS, canRaise, windowEnds } from "@/lib/disputes/rules";
import { listDisputes, raiseDispute, type Actor } from "@/lib/disputes/server";

async function requireActor(): Promise<Actor | null> {
  const s = await getFreshSession();
  if (!s) return null;
  return { userId: s.userId, name: s.name, memberId: s.memberId ? String(s.memberId) : null, role: s.role, clubId: s.clubId ?? null, associationId: s.associationId ?? null };
}

export async function GET() {
  const actor = await requireActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const db = await getDatabase();
  const tree = await loadOrgTree(db);
  const disputes = await listDisputes(db, actor, (assocId) => orgRelation(tree, { ...actor, kind: "user", id: actor.userId } as never, { associationId: assocId }) === "below");

  // Matches this club could still dispute.
  let raisable: { seasonCompetitionId: string; fixtureId: string; label: string; score: string; closes: string }[] = [];
  if (actor.clubId) {
    const teams = await db.collection("teams").find({ clubId: actor.clubId }, { projection: { teamId: 1 } }).limit(200).toArray();
    const ids = teams.map((t) => String(t.teamId));
    if (ids.length) {
      const since = new Date(Date.now() - DISPUTE_DAYS * 86400000).toISOString();
      const fx = await db.collection("league_fixtures").find({ $or: [{ homeTeamId: { $in: ids } }, { awayTeamId: { $in: ids } }], resultStatus: { $in: ["submitted", "approved"] }, updatedAt: { $gte: since } }).sort({ updatedAt: -1 }).limit(60).toArray();
      raisable = fx.filter((f) => canRaise(actor, f as never, [actor.clubId as string]).ok).map((f) => ({
        seasonCompetitionId: String(f.seasonCompetitionId), fixtureId: String(f.fixtureId),
        label: `${f.homeTeamName ?? f.homeTeamId} v ${f.awayTeamName ?? f.awayTeamId}`,
        score: `${f.result?.homeScore ?? "-"} – ${f.result?.awayScore ?? "-"}`,
        closes: windowEnds(String(f.resultApprovedAt || f.resultSubmittedAt || f.updatedAt)),
      }));
    }
  }
  return NextResponse.json({ me: { userId: actor.userId, role: actor.role, clubId: actor.clubId }, disputes, raisable, windowDays: DISPUTE_DAYS });
}

async function POST_handler(request: NextRequest) {
  const actor = await requireActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  const seasonCompetitionId = String(b.seasonCompetitionId ?? ""), fixtureId = String(b.fixtureId ?? "");
  if (!seasonCompetitionId || !fixtureId) return NextResponse.json({ error: "Choose the match to dispute." }, { status: 400 });
  const r = await raiseDispute(await getDatabase(), actor, { seasonCompetitionId, fixtureId, reason: String(b.reason ?? "") });
  return r.ok ? NextResponse.json({ ok: true, dispute: r.dispute }, { status: 201 }) : NextResponse.json({ error: r.error }, { status: r.status });
}

export const POST = auditedRoute(POST_handler);
