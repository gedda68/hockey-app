// PUT /api/admin/insights/{club|association}/{id}/targets { season } — lock in a season's player counts as the starting point
//   for growth targets (target +3%, above target +5%, stretch +10% a year). DELETE clears it, so the current season is used.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { rateLimitResponse } from "@/lib/rateLimit";
import { insightAccess, kindAllowed, loadTargets, TARGETS, type ReportParams } from "@/lib/insights/server";
import { MIN_SQUAD_DEFAULT } from "@/lib/insights/league";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const limited = rateLimitResponse(request, "insights-targets");
  if (limited) return limited;
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  if (!(await kindAllowed(acc.a, "targets", "PUT", areaGuard))) return NextResponse.json({ error: "You don't have access to set targets" }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const season = String(body.season ?? "");
  if (!/^\d{4}$/.test(season)) return NextResponse.json({ error: "Choose a season" }, { status: 400 });
  const p: ReportParams = { year: Number(season), season, minSquad: MIN_SQUAD_DEFAULT, opening: null, from: `${Number(season) - 1}-07-01`, to: `${season}-06-30` };
  const rep = await loadTargets(acc.a.db, acc.a.scope, p);
  const counts = rep.history.find((h) => h.season === season)?.counts;
  if (!counts || counts.total === 0) return NextResponse.json({ error: "No players were registered in that season" }, { status: 400 });
  const baseline = { season, counts, lockedAt: new Date().toISOString(), lockedBy: acc.a.userId };
  await acc.a.db.collection(TARGETS).updateOne({ scopeType: acc.a.scope.type, scopeId: acc.a.scope.id }, { $set: { baseline } }, { upsert: true });
  return NextResponse.json({ baseline });
}
async function DELETE_handler(request: NextRequest, ctx: Ctx) {
  const limited = rateLimitResponse(request, "insights-targets");
  if (limited) return limited;
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  if (!(await kindAllowed(acc.a, "targets", "DELETE", areaGuard))) return NextResponse.json({ error: "You don't have access to set targets" }, { status: 403 });
  await acc.a.db.collection(TARGETS).deleteOne({ scopeType: acc.a.scope.type, scopeId: acc.a.scope.id });
  return NextResponse.json({ ok: true });
}
export const PUT = auditedRoute(PUT_handler);
export const DELETE = auditedRoute(DELETE_handler);
