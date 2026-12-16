// /api/admin/associations/{id}/official-rules   GET   PUT { minGapMinutes, tournamentExclusive, enforcement, travelGapMinutes, maxVenuesPerDay }
// How this association rations its officials' time. Used by the allocation check and the draw suggestions.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import clientPromise from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { DEFAULT_RULES, validRules } from "@/lib/officiating/officialRules";

type Ctx = { params: Promise<{ associationId: string }> };
const COL = "association_official_rules";

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "GET");
  if (denied) return denied;
  const { associationId } = await ctx.params;
  const { response } = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures"]);
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const d = await (await clientPromise).db().collection(COL).findOne({ associationId });
  return NextResponse.json({ rules: d ? { minGapMinutes: d.minGapMinutes, tournamentExclusive: d.tournamentExclusive !== false, enforcement: d.enforcement === "warn" ? "warn" : "block", reserveRequiredTournament: d.reserveRequiredTournament === true, reserveRequiredFinals: d.reserveRequiredFinals === true, travelGapMinutes: typeof d.travelGapMinutes === "number" ? d.travelGapMinutes : DEFAULT_RULES.travelGapMinutes, maxVenuesPerDay: typeof d.maxVenuesPerDay === "number" ? d.maxVenuesPerDay : DEFAULT_RULES.maxVenuesPerDay } : DEFAULT_RULES, isDefault: !d });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "PUT");
  if (denied) return denied;
  const { associationId } = await ctx.params;
  const { user, response } = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures"]);
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const v = validRules((await request.json().catch(() => ({}))) as Record<string, unknown>);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  await (await clientPromise).db().collection(COL).updateOne({ associationId }, { $set: { ...v.value, updatedAt: new Date().toISOString(), updatedBy: user.userId }, $setOnInsert: { associationId } }, { upsert: true });
  return NextResponse.json({ rules: v.value });
}
export const PUT = auditedRoute(PUT_handler);
