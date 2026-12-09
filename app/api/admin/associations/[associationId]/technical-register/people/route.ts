// GET /api/admin/associations/{id}/technical-register/people?q=sam — members of this association (its own and its clubs')
// who could be added to the technical officials register.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import clientPromise from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { escapeRegex } from "@/lib/utils/regex";

type Ctx = { params: Promise<{ associationId: string }> };
type Doc = Record<string, unknown>;

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "GET");
  if (denied) return denied;
  const { associationId } = await ctx.params;
  const { response } = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures"]);
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 40);
  if (q.length < 2) return NextResponse.json({ people: [] });
  const db = (await clientPromise).db();
  const rx = { $regex: escapeRegex(q), $options: "i" };
  const clubs = (await db.collection("clubs").find({ parentAssociationId: associationId }, { projection: { id: 1 } }).toArray()) as Doc[];
  const clubIds = clubs.map((c) => String(c.id ?? "")).filter(Boolean);
  const inAssociation = { $or: [{ "membership.associationId": associationId }, { associationId }, ...(clubIds.length ? [{ "membership.clubId": { $in: clubIds } }, { clubId: { $in: clubIds } }] : [])] };
  const members = (await db.collection("members").find({ $and: [inAssociation, { $or: [{ "personalInfo.firstName": rx }, { "personalInfo.lastName": rx }, { memberId: rx }] }] }, { projection: { memberId: 1, personalInfo: 1 } }).limit(8).toArray()) as Doc[];
  return NextResponse.json({ people: members.filter((m) => m.memberId).map((m) => { const p = (m.personalInfo ?? {}) as Doc; return { memberId: String(m.memberId), name: `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim() || String(m.memberId) }; }) });
}
