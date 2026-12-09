// POST /api/admin/associations/[associationId]/umpire-payment-lines/reprice  { apply?: boolean }
// Without apply it only reports what would change. Re-prices pending automatic lines to the official's current credential.
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { repricePendingLines } from "@/lib/officiating/repricePayLines";

type Params = { params: Promise<{ associationId: string }> };

async function POST_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fees", "POST");
  if (areaDenied) return areaDenied;
  try {
    const { associationId } = await params;
    const { user, response: authRes } = await requirePermission(request, "association.fees");
    if (authRes) return authRes;
    const { response: scopeRes } = await requireResourceAccess(request, "association", associationId);
    if (scopeRes) return scopeRes;
    const body = (await request.json().catch(() => ({}))) as { apply?: unknown };
    const db = (await clientPromise).db();
    const result = await repricePendingLines(db, associationId, { apply: body.apply === true, by: String((user as { userId?: string } | undefined)?.userId ?? "unknown") });
    return NextResponse.json(result);
  } catch (e) {
    console.error("reprice POST failed:", e);
    return NextResponse.json({ error: "Failed to re-price" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
