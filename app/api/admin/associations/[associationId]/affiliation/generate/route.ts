// POST /api/admin/associations/[associationId]/affiliation/generate  { year }
// Raises the year's affiliation invoice for every club (or, with target "associations", every association directly below) that does not have one yet.

import { dbName } from "@/lib/dbName";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { generateAffiliationInvoices, generateAssociationAffiliationInvoices } from "@/lib/finance/affiliationService";

type Params = { params: Promise<{ associationId: string }> };
const Body = z.object({ year: z.number().int().min(2020).max(2100), target: z.enum(["clubs", "associations"]).optional() });

async function POST_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fees", "POST");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const { response } = await requirePermission(request, "association.fees");
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a year" }, { status: 400 });
  const session = await getSession();
  const db = (await clientPromise).db(dbName());
  const run = parsed.data.target === "associations" ? generateAssociationAffiliationInvoices : generateAffiliationInvoices;
  const r = await run(db, { associationId, year: parsed.data.year, by: session?.userId || session?.email || "unknown" });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}

export const POST = auditedRoute(POST_handler);
