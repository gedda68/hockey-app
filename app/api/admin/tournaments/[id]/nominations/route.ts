// GET /api/admin/tournaments/[id]/nominations — which participating associations have nominated their teams, and which teams still need players.
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { areaGuard } from "@/lib/access/enforce";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { requirePermission } from "@/lib/auth/middleware";
import { requireRepTournamentResourceAccess, type RepTournamentHostDoc } from "@/lib/auth/repTournamentScope";
import { nominationStatus } from "@/lib/tournaments/nominations";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await areaGuard("competitions", "GET");
  if (denied) return denied;
  const { response } = await requirePermission(request, "selection.manage");
  if (response) return response;
  const { id } = await params;
  const db = (await clientPromise).db(dbName());
  const t = await db.collection("rep_tournaments").findOne(ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { tournamentId: id });
  if (!t) return NextResponse.json({ error: "Tournament not found" }, { status: 404 });
  const scope = await requireRepTournamentResourceAccess(request, t as unknown as RepTournamentHostDoc);
  if (scope.response) return scope.response;
  return NextResponse.json(await nominationStatus(db, t as unknown as Record<string, unknown>));
}
