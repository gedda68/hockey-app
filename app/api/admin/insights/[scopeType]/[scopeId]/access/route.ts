// The reports this person may open here, and who can see each one. Used by the Insights page to show only what they may open.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { requireResourceAccess } from "@/lib/auth/middleware";
import { rateLimitResponse } from "@/lib/rateLimit";
import { ADMIN_ROLES, DEFAULT_AUDIENCE, ROLE_LABEL, whoCanSee } from "@/lib/insights/audience";
import { canOpenAdminPath } from "@/lib/auth/adminRouteAccess";
import { OTHER_REPORTS } from "@/lib/insights/groups";
import { insightAccess, KINDS, kindAllowed, parseKind } from "@/lib/insights/server";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const limited = rateLimitResponse(request, "insights-access");
  if (limited) return limited;
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  const allowed: string[] = [];
  const who: Record<string, string> = {};
  for (const k of KINDS) {
    if (await kindAllowed(acc.a, k, "GET", areaGuard)) { allowed.push(k); who[k] = whoCanSee(k, k === "sales" || k === "money" || k === "cash" || k === "assocmoney" || k === "reminders" || k === "fines", acc.a.overrides); }
  }
  const others = OTHER_REPORTS.filter((o) => (!o.association || acc.a.scope.type === "association") && (acc.a.roles.length === 0 || canOpenAdminPath(o.href.split("?")[0], acc.a.roles)));
  const canEdit = acc.a.roles.some((r) => ADMIN_ROLES.includes(r));
  return NextResponse.json({ why: { reports: acc.a.reports, finance: acc.a.finance, roles: acc.a.roles }, others, kinds: allowed, who, canEdit, roleLabels: ROLE_LABEL, defaults: DEFAULT_AUDIENCE, overrides: acc.a.overrides });
}

/** An administrator sets who may open one report: { kind, roles } (roles beyond administrators and committee), or { kind, roles: null } to go back to the default. */
async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const limited = rateLimitResponse(request, "insights-access-set");
  if (limited) return limited;
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  const org = await requireResourceAccess(request, acc.a.scope.type, acc.a.scope.id); // the record belongs to this organisation
  if (org.response) return org.response;
  if (!acc.a.roles.some((r) => ADMIN_ROLES.includes(r))) return NextResponse.json({ error: "Only administrators and committee can change who sees a report" }, { status: 403 });
  if (await areaGuard("reports", "PUT")) return NextResponse.json({ error: "You don't have access to change this" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { kind?: string; roles?: unknown } | null;
  const kind = parseKind(String(body?.kind ?? ""));
  if (!kind) return NextResponse.json({ error: "Unknown report" }, { status: 400 });
  const key = `audiences.${kind}`;
  const filter = { scopeType: acc.a.scope.type, scopeId: acc.a.scope.id };
  if (body?.roles === null) {
    await acc.a.db.collection("report_audiences").updateOne(filter, { $unset: { [key]: "" } });
    return NextResponse.json({ ok: true });
  }
  if (!Array.isArray(body?.roles) || !body.roles.every((r) => typeof r === "string" && r in ROLE_LABEL)) return NextResponse.json({ error: "Pick roles from the list" }, { status: 400 });
  const roles = [...new Set((body.roles as string[]).filter((r) => !ADMIN_ROLES.includes(r)))];
  await acc.a.db.collection("report_audiences").updateOne(filter, { $set: { [key]: roles, updatedAt: new Date().toISOString(), updatedBy: acc.a.userId } }, { upsert: true });
  return NextResponse.json({ ok: true });
}
export const PUT = auditedRoute(PUT_handler);
