// /api/admin/associations/[associationId]/dashboard
//   GET  what the association needs to look at (nominations closing, waiting decisions, fees owed by clubs, meetings, tournaments),
//        the next events, and its numbers this season and over all time.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { getDatabase } from "@/lib/mongodb";
import { requireResourceAccess } from "@/lib/auth/middleware";
import { buildAssocAttention } from "@/lib/associations/dashboard";
import { loadAssocFacts } from "@/lib/associations/dashboardServer";

type Params = { params: Promise<{ associationId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("competitions", "GET");
  if (denied) return denied;
  const { associationId } = await params;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const db = await getDatabase();
  if (!(await db.collection("associations").findOne({ associationId }, { projection: { _id: 1 } }))) return NextResponse.json({ error: "Association not found" }, { status: 404 });
  const facts = await loadAssocFacts(db, associationId);
  return NextResponse.json({ facts, attention: buildAssocAttention(facts) });
}
