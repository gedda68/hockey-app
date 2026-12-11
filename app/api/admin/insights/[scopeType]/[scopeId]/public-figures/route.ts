// Which season totals this club or association shows on its public site (counts only), with a preview of what would show.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { requireResourceAccess } from "@/lib/auth/middleware";
import { rateLimitResponse } from "@/lib/rateLimit";
import { ADMIN_ROLES } from "@/lib/insights/audience";
import { cleanKeys, enabledKeys, FIGURES, MIN_SHOWN, PUBLIC_FIGURES, publishable, rawFigures } from "@/lib/insights/publicFigures";
import { insightAccess } from "@/lib/insights/server";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const limited = rateLimitResponse(request, "insights-public-figures");
  if (limited) return limited;
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  if (!acc.a.reports || (await areaGuard("reports", "GET"))) return NextResponse.json({ error: "You don't have access to this" }, { status: 403 });
  const enabled = await enabledKeys(acc.a.db, acc.a.scope);
  const preview = (await rawFigures(acc.a.db, acc.a.scope, FIGURES.map((f) => f.key))).map((f) => ({ ...f, enabled: enabled.includes(f.key), shown: publishable(f.value) }));
  return NextResponse.json({ min: MIN_SHOWN, canEdit: acc.a.roles.some((r) => ADMIN_ROLES.includes(r)), preview });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const limited = rateLimitResponse(request, "insights-public-figures-set");
  if (limited) return limited;
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  const org = await requireResourceAccess(request, acc.a.scope.type, acc.a.scope.id); // the record belongs to this organisation
  if (org.response) return org.response;
  if (!acc.a.roles.some((r) => ADMIN_ROLES.includes(r))) return NextResponse.json({ error: "Only administrators and committee can choose what is public" }, { status: 403 });
  if (await areaGuard("reports", "PUT")) return NextResponse.json({ error: "You don't have access to change this" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { enabled?: unknown } | null;
  if (!Array.isArray(body?.enabled)) return NextResponse.json({ error: "Send the list of figures to show" }, { status: 400 });
  const enabled = cleanKeys(body.enabled);
  await acc.a.db.collection(PUBLIC_FIGURES).updateOne({ scopeType: acc.a.scope.type, scopeId: acc.a.scope.id }, { $set: { enabled, updatedAt: new Date().toISOString(), updatedBy: acc.a.userId } }, { upsert: true });
  return NextResponse.json({ ok: true, enabled });
}
export const PUT = auditedRoute(PUT_handler);
