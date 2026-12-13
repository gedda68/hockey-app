// POST /api/admin/associations/[associationId]/affiliation/settle  { invoiceId, action: "paid"|"waived", paidDate?, note? }

import { dbName } from "@/lib/dbName";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { settleAffiliation } from "@/lib/finance/affiliationService";

type Params = { params: Promise<{ associationId: string }> };
const Body = z.object({ invoiceId: z.string().min(1).max(80), action: z.enum(["paid", "waived"]), paidDate: z.string().max(10).optional(), note: z.string().max(300).optional() });

async function POST_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fees", "PUT");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const { response } = await requirePermission(request, "association.fees");
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose an invoice and whether it is paid or waived" }, { status: 400 });
  const session = await getSession();
  const db = (await clientPromise).db(dbName());
  const r = await settleAffiliation(db, { ...parsed.data, issuerAssociationId: associationId, by: session?.userId || session?.email || "unknown" });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}

export const POST = auditedRoute(POST_handler);
