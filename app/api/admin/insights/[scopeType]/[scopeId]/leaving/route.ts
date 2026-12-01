// GET /api/admin/insights/{club|association}/{id}/leaving?season=2027 — people registered last season and not yet this season
//   (names, so it is a live list and is never archived).
// PUT same path { memberId, season, reason, note? } — record why someone did not come back ("" clears it).
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { rateLimitResponse } from "@/lib/rateLimit";
import { insightAccess, kindAllowed, LEAVING, loadLapsedList, paramsFrom } from "@/lib/insights/server";
import { LEAVING_REASONS } from "@/lib/insights/journey";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const limited = rateLimitResponse(request, "insights-leaving");
  if (limited) return limited;
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  if (!(await kindAllowed(acc.a, "leaving", "GET", areaGuard))) return NextResponse.json({ error: "You don't have access to this report" }, { status: 403 });
  const p = paramsFrom(request);
  return NextResponse.json({ season: p.season, reasons: LEAVING_REASONS, lapsed: await loadLapsedList(acc.a.db, acc.a.scope, p) });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const limited = rateLimitResponse(request, "insights-leaving");
  if (limited) return limited;
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  if (!(await kindAllowed(acc.a, "leaving", "PUT", areaGuard))) return NextResponse.json({ error: "You don't have access to record reasons" }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const season = String(body.season ?? ""), memberId = String(body.memberId ?? "").trim(), reason = String(body.reason ?? "");
  if (!/^\d{4}$/.test(season) || !memberId) return NextResponse.json({ error: "Choose a person and a season" }, { status: 400 });
  if (reason && !LEAVING_REASONS.some((r) => r.id === reason)) return NextResponse.json({ error: "Unknown reason" }, { status: 400 });
  const lapsed = await loadLapsedList(acc.a.db, acc.a.scope, { ...paramsFrom(request), season, year: Number(season) });
  if (!lapsed.some((l) => l.memberId === memberId)) return NextResponse.json({ error: "That person isn't on this list" }, { status: 400 });
  const key = { scopeType: acc.a.scope.type, scopeId: acc.a.scope.id, season, memberId };
  if (!reason) { await acc.a.db.collection(LEAVING).deleteOne(key); return NextResponse.json({ ok: true }); }
  const note = String(body.note ?? "").trim().slice(0, 300);
  await acc.a.db.collection(LEAVING).updateOne(key, { $set: { ...key, reason, note, recordedBy: acc.a.userId, recordedAt: new Date().toISOString() } }, { upsert: true });
  return NextResponse.json({ ok: true });
}
export const PUT = auditedRoute(PUT_handler);
