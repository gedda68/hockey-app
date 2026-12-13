// POST /api/admin/associations/[associationId]/duplicates/merge  { survivorId, loserId }
// Merges the second record into the first. Undo is available for 30 days.

import { dbName } from "@/lib/dbName";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { clubIdsUnder, mergePair } from "@/lib/members/mergeDuplicates";

type Params = { params: Promise<{ associationId: string }> };
const Body = z.object({ survivorId: z.string().min(1).max(80), loserId: z.string().min(1).max(80) });

async function POST_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("members", "DELETE");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const { response } = await requirePermission(request, "member.delete");
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose the record to keep and the one to merge into it" }, { status: 400 });
  const session = await getSession();
  const db = (await clientPromise).db(dbName());
  const clubIds = await clubIdsUnder(db, associationId);
  const r = await mergePair(db, { ...parsed.data, clubIds, actor: { userId: session?.userId, email: session?.email, name: session?.name } });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}

export const POST = auditedRoute(POST_handler);
