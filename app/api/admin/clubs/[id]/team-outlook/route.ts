// /api/admin/clubs/[id]/team-outlook
//   GET   the club's matches in the next 14 days: who is away, can each team field a side, is the squad named
//   POST  { fixtureId, teamId }  ask the squad (and a child's guardians) to say if they can't play
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { getDatabase } from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { loadOutlook, remindSquad } from "@/lib/teams/outlookServer";
import { normalizeClubId } from "@/lib/rosters/associationRosterDivisions";

type Params = { params: Promise<{ id: string }> };

async function clubIdOf(id: string): Promise<{ clubId: string; name: string } | null> {
  const db = await getDatabase();
  const club = await db.collection("clubs").findOne({ $or: [{ slug: id }, { id }, { clubId: id }] });
  return club ? { clubId: normalizeClubId(club), name: String(club.name ?? id) } : null;
}

export async function GET(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("teams", "GET");
  if (denied) return denied;
  const { response } = await requireAnyPermission(request, ["team.roster", "team.edit"]);
  if (response) return response;
  const { id } = await params;
  const scope = await requireResourceAccess(request, "club", id);
  if (scope.response) return scope.response;
  const club = await clubIdOf(id);
  if (!club) return NextResponse.json({ error: "Club not found" }, { status: 404 });
  return NextResponse.json({ club, matches: await loadOutlook(await getDatabase(), club.clubId) });
}

async function POST_handler(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("teams", "POST");
  if (denied) return denied;
  const { response } = await requireAnyPermission(request, ["team.roster", "team.edit"]);
  if (response) return response;
  const { id } = await params;
  const scope = await requireResourceAccess(request, "club", id);
  if (scope.response) return scope.response;
  const club = await clubIdOf(id);
  if (!club) return NextResponse.json({ error: "Club not found" }, { status: 404 });
  const b = await request.json().catch(() => ({}));
  const fixtureId = String(b.fixtureId ?? ""), teamId = String(b.teamId ?? "");
  if (!fixtureId || !teamId) return NextResponse.json({ error: "Choose a match." }, { status: 400 });
  const r = await remindSquad(await getDatabase(), club.clubId, fixtureId, teamId, typeof b.label === "string" ? b.label.slice(0, 120) : "Your next match");
  return r.ok ? NextResponse.json({ ok: true, told: r.told }) : NextResponse.json({ error: r.error }, { status: r.status });
}
export const POST = auditedRoute(POST_handler);
