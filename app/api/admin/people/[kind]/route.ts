/**
 * GET /api/admin/people/{umpires|technical-officials|coaches}?clubId=|associationId=
 * Active people of that kind in the caller's scope (inactive are never listed). Umpires and technical officials
 * include their next appointments. Super admins see everyone unless they pass a club or association.
 */
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { PEOPLE_KINDS, KIND_TITLE, loadPeople, memberScopeQuery, type PeopleKind } from "@/lib/people/directory";

export async function GET(request: NextRequest, ctx: { params: Promise<{ kind: string }> }) {
  const { kind } = await ctx.params;
  if (!PEOPLE_KINDS.includes(kind as PeopleKind)) return NextResponse.json({ error: "Unknown list" }, { status: 404 });

  const { user, response } = await requirePermission(request, "member.view");
  if (response) return response;

  const sp = new URL(request.url).searchParams;
  let scope: "global" | "club" | "association" = "global";
  let scopeId = "";
  const clubId = sp.get("clubId")?.trim();
  const associationId = sp.get("associationId")?.trim();
  if (clubId) { scope = "club"; scopeId = clubId; }
  else if (associationId) { scope = "association"; scopeId = associationId; }
  else if (user.role !== "super-admin") {
    // Everyone else is held to their own club or association
    if (user.clubId) { scope = "club"; scopeId = user.clubId; }
    else if (user.associationId) { scope = "association"; scopeId = user.associationId; }
    else return NextResponse.json({ error: "No club or association on your login" }, { status: 403 });
  }
  if (scope !== "global") {
    const { response: scopeRes } = await requireResourceAccess(request, scope, scopeId);
    if (scopeRes) return scopeRes;
  }

  const db = (await clientPromise).db(dbName());
  const people = await loadPeople(db, kind as PeopleKind, await memberScopeQuery(db, scope, scopeId));
  return NextResponse.json({ kind, title: KIND_TITLE[kind as PeopleKind], scope, scopeId, total: people.length, people });
}
