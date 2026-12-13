// /api/admin/clubs/[id]/dashboard
//   GET  what the club needs to look at: teams that can't field a side, squads not named, rostered players who aren't financial,
//        payment plan requests, and (for treasurers) what is overdue.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { getDatabase } from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { normalizeClubId } from "@/lib/rosters/associationRosterDivisions";
import { allClear, buildAttention } from "@/lib/clubs/dashboard";
import { loadClubFacts } from "@/lib/clubs/dashboardServer";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("teams", "GET");
  if (denied) return denied;
  const { response } = await requireAnyPermission(request, ["team.roster", "team.edit"]);
  if (response) return response;
  const { id } = await params;
  const scope = await requireResourceAccess(request, "club", id);
  if (scope.response) return scope.response;
  const db = await getDatabase();
  const club = await db.collection("clubs").findOne({ $or: [{ slug: id }, { id }, { clubId: id }] });
  if (!club) return NextResponse.json({ error: "Club not found" }, { status: 404 });
  const facts = await loadClubFacts(db, { clubId: normalizeClubId(club), slug: String(club.slug ?? id), refs: [club.slug, club.id, club.clubId].filter(Boolean).map(String) });
  return NextResponse.json({
    facts,
    attention: buildAttention(facts),
    allClear: allClear(facts),
    upcoming: facts.matches.slice(0, 6),
  });
}
