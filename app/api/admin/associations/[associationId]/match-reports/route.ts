// GET /api/admin/associations/[associationId]/match-reports?seasonCompetitionId=&dateFrom=&dateTo=
// Which matches have an umpire report handed in, which are still due, and any incidents the umpires raised.

import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requireAuth, requireResourceAccess } from "@/lib/auth/middleware";
import { canPreviewUmpirePayments } from "@/lib/auth/umpirePaymentAccess";
import { resolveUmpireDisplayMap } from "@/lib/officiating/resolveUmpireDisplay";
import { MATCH_REPORTS_COLLECTION, reportState, summarise, type ReportState } from "@/lib/officiating/matchReport";

type Params = { params: Promise<{ associationId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("reports", "GET");
  if (areaDenied) return areaDenied;
  const { user, response } = await requireAuth(request);
  if (response) return response;
  if (!canPreviewUmpirePayments(user)) return NextResponse.json({ error: "Forbidden - Insufficient permissions" }, { status: 403 });

  const { associationId } = await params;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;

  const sp = new URL(request.url).searchParams;
  const seasonCompetitionId = sp.get("seasonCompetitionId")?.trim() || null;
  const dateFrom = sp.get("dateFrom")?.trim() || null;
  const dateTo = sp.get("dateTo")?.trim() || null;
  const db = (await clientPromise).db(dbName());

  const q: Record<string, unknown> = { owningAssociationId: associationId, "umpires.0": { $exists: true } };
  if (seasonCompetitionId) q.seasonCompetitionId = seasonCompetitionId;
  const range: Record<string, string> = {};
  if (dateFrom) range.$gte = `${dateFrom}T00:00:00.000Z`;
  range.$lte = dateTo ? `${dateTo}T23:59:59.999Z` : new Date().toISOString();
  q.scheduledStart = range;

  const fixtures = await db.collection("league_fixtures").find(q).project({ fixtureId: 1, seasonCompetitionId: 1, round: 1, scheduledStart: 1, venueName: 1, umpires: 1 }).sort({ scheduledStart: -1 }).limit(300).toArray();
  const reports = await db.collection(MATCH_REPORTS_COLLECTION).find({ owningAssociationId: associationId, fixtureId: { $in: fixtures.map((f) => String(f.fixtureId)) } }, { projection: { _id: 0 } }).toArray();
  const names = await resolveUmpireDisplayMap(db, associationId, reports.map((r) => String(r.authorUmpireId)).concat(fixtures.flatMap((f) => ((f.umpires as { umpireId?: string }[]) ?? []).map((s) => String(s.umpireId ?? "")))));

  const states: ReportState[] = [];
  const rows = fixtures.map((f) => {
    const slots = ((f.umpires as { umpireId?: string; umpireType?: string; isStandby?: boolean; allocationStatus?: string }[]) ?? []).filter((s) => s?.umpireId && !s.isStandby && s.allocationStatus !== "declined");
    const fr = reports.filter((r) => String(r.fixtureId) === String(f.fixtureId));
    const umpires = slots.map((s) => {
      const report = fr.find((r) => String(r.authorUmpireId) === String(s.umpireId)) ?? null;
      const state = reportState({ scheduledStart: f.scheduledStart as string | null, report });
      states.push(state);
      return { umpireId: String(s.umpireId), name: names.get(String(s.umpireId))?.displayName ?? String(s.umpireId), role: String(s.umpireType ?? ""), state };
    });
    const submitted = fr.filter((r) => r.status === "submitted");
    return {
      fixtureId: String(f.fixtureId), seasonCompetitionId: String(f.seasonCompetitionId), round: f.round ?? null, scheduledStart: f.scheduledStart ?? null, venueName: f.venueName ?? null,
      umpires,
      reports: submitted.map((r) => ({ author: names.get(String(r.authorUmpireId))?.displayName ?? String(r.authorUmpireId), role: r.role, startedOnTime: r.startedOnTime ?? null, lateStartMinutes: r.lateStartMinutes ?? null, pitch: r.pitch ?? null, scoreAgrees: r.scoreAgrees ?? null, scoreNote: r.scoreNote ?? null, incidents: r.incidents ?? [], notes: r.notes ?? null, submittedAt: r.submittedAt ?? null })),
    };
  });
  return NextResponse.json({ associationId, summary: summarise(states), matches: rows });
}
