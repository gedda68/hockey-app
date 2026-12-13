// /api/admin/clubs/[id]/team-outlook
//   GET   the club's matches in the next 14 days: who is away, can each team field a side, is the squad named
//   POST  { fixtureId, teamId }  ask the squad "can you play?" (or nudge those who haven't answered); players and a child's guardians
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { getDatabase } from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getSession } from "@/lib/auth/session";
import { canManageTeam } from "@/lib/rsvp/access";
import { askSquad, loadOutlook } from "@/lib/teams/outlookServer";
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
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = await getDatabase();
  if (!(await canManageTeam(session, teamId, db))) return NextResponse.json({ error: "You can't ask that team" }, { status: 403 });
  const r = await askSquad(db, club.clubId, fixtureId, teamId, { id: String(session.memberId ?? session.userId ?? ""), name: String(session.name ?? session.email ?? "") });
  return r.ok ? NextResponse.json({ ok: true, told: r.told, reminded: r.reminded }) : NextResponse.json({ error: r.error }, { status: r.status });
}
export const POST = auditedRoute(POST_handler);
