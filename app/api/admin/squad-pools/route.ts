// /api/admin/squad-pools
//   GET ?scopeType=association|club&scopeId=…            the squads for that association or club
//   GET ?scopeType=…&scopeId=…&find=text                 members to add (name or member number), with whether they are financial
//   POST { scopeType, scopeId, name, purpose, season, ageGroup?, gender?, tournamentId?, maxSize? }   start a squad
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { areaGuard } from "@/lib/access/enforce";
import { getDatabase } from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getEligibilityRange } from "@/types/nominations";
import { normalizeClubId } from "@/lib/rosters/associationRosterDivisions";
import { newPool } from "@/lib/squads/rules";
import { findMembers, listPools, savePool } from "@/lib/squads/server";

const PERMS = ["selection.manage", "team.roster", "team.edit"] as never[];

async function scopeOf(request: NextRequest, type: string, id: string) {
  if ((type !== "association" && type !== "club") || !id) return { response: NextResponse.json({ error: "Choose an association or club." }, { status: 400 }) };
  const perm = await requireAnyPermission(request, PERMS);
  if (perm.response) return { response: perm.response };
  const access = await requireResourceAccess(request, type, id);
  if (access.response) return { response: access.response };
  const db = await getDatabase();
  if (type === "club") {
    const club = await db.collection("clubs").findOne({ $or: [{ slug: id }, { id }, { clubId: id }] });
    if (!club) return { response: NextResponse.json({ error: "Club not found" }, { status: 404 }) };
    return { db, scope: { type: "club" as const, id: normalizeClubId(club) }, name: String(club.name ?? id), user: perm.user };
  }
  const a = await db.collection("associations").findOne({ associationId: id });
  if (!a) return { response: NextResponse.json({ error: "Association not found" }, { status: 404 }) };
  return { db, scope: { type: "association" as const, id }, name: String(a.name ?? id), user: perm.user };
}

export async function GET(request: NextRequest) {
  const denied = await areaGuard("teams", "GET");
  if (denied) return denied;
  const q = request.nextUrl.searchParams;
  const s = await scopeOf(request, q.get("scopeType") ?? "", q.get("scopeId") ?? "");
  if ("response" in s && s.response) return s.response;
  const { db, scope } = s as { db: Awaited<ReturnType<typeof getDatabase>>; scope: { type: "association" | "club"; id: string } };
  const find = q.get("find");
  if (find !== null) return NextResponse.json({ members: await findMembers(db, scope, find) });
  return NextResponse.json({ pools: await listPools(db, scope) });
}

async function POST_handler(request: NextRequest) {
  const denied = await areaGuard("teams", "POST");
  if (denied) return denied;
  const b = await request.json().catch(() => ({}));
  const s = await scopeOf(request, String(b.scopeType ?? ""), String(b.scopeId ?? ""));
  if ("response" in s && s.response) return s.response;
  const { db, scope, name, user } = s as { db: Awaited<ReturnType<typeof getDatabase>>; scope: { type: "association" | "club"; id: string }; name: string; user: { userId: string } };
  const season = Number(b.season) || new Date().getFullYear();
  const purpose = b.purpose === "training" ? "training" : "rep";
  if (b.ageGroup && !getEligibilityRange(String(b.ageGroup))) return NextResponse.json({ error: "Choose an age group such as Under 16, Open or Masters 40." }, { status: 400 });
  const r = newPool({ poolId: `sq-${randomUUID()}`, scopeType: scope.type, scopeId: scope.id, scopeName: name, name: String(b.name ?? ""), purpose, season, ageGroup: b.ageGroup ? String(b.ageGroup) : undefined, gender: b.gender ? String(b.gender) : null, tournamentId: b.tournamentId ? String(b.tournamentId) : undefined, maxSize: b.maxSize, by: user.userId, now: new Date().toISOString() });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  await savePool(db, r.pool);
  return NextResponse.json({ ok: true, pool: r.pool }, { status: 201 });
}
export const POST = auditedRoute(POST_handler);
