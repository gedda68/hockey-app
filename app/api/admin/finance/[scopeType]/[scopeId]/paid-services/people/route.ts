// GET /api/admin/finance/{club|association}/{id}/paid-services/people?q=sam
// Finds people this organisation could pay: its own members (a club's, or an association's clubs') and, for an
// association, the officials on its register. Returns the id to record the work against.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { financeScope } from "@/lib/finance/server";
import { memberBelongsToClubFilter } from "@/lib/rosters/memberClubQuery";
import { escapeRegex } from "@/lib/utils/regex";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };
type Doc = Record<string, unknown>;

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 40);
  if (q.length < 2) return NextResponse.json({ people: [] });
  const rx = { $regex: escapeRegex(q), $options: "i" };
  const nameMatch = { $or: [{ "personalInfo.firstName": rx }, { "personalInfo.lastName": rx }, { memberId: rx }] };

  let scope: Doc;
  if (f.scope.type === "club") scope = memberBelongsToClubFilter(f.scope.id) as Doc;
  else {
    const clubs = (await f.db.collection("clubs").find({ parentAssociationId: f.scope.id }, { projection: { id: 1 } }).toArray()) as Doc[];
    const clubIds = clubs.map((c) => String(c.id ?? "")).filter(Boolean);
    scope = { $or: [{ "membership.associationId": f.scope.id }, { associationId: f.scope.id }, ...(clubIds.length ? [{ "membership.clubId": { $in: clubIds } }, { clubId: { $in: clubIds } }] : [])] };
  }
  const members = (await f.db.collection("members").find({ $and: [scope, nameMatch] }, { projection: { memberId: 1, personalInfo: 1 } }).limit(8).toArray()) as Doc[];
  const people = members.filter((m) => m.memberId).map((m) => {
    const p = (m.personalInfo ?? {}) as Doc;
    return { memberId: String(m.memberId), name: `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim() || String(m.memberId), note: "Member" };
  });
  if (f.scope.type === "association" && people.length < 8) {
    const reg = (await f.db.collection("association_official_register").find({ associationId: f.scope.id, isActive: { $ne: false }, memberId: { $exists: true, $ne: "" }, $or: [{ displayName: rx }, { memberId: rx }] }, { projection: { memberId: 1, displayName: 1 } }).limit(8).toArray()) as Doc[];
    for (const r of reg) if (!people.some((p) => p.memberId === String(r.memberId))) people.push({ memberId: String(r.memberId), name: String(r.displayName ?? r.memberId), note: "Official" });
  }
  return NextResponse.json({ people: people.slice(0, 8) });
}
