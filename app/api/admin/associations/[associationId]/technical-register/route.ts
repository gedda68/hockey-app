// /api/admin/associations/{id}/technical-register
//   GET                         → { roles, entries }
//   POST { memberId, roleKeys } → add a person, or change their roles
//   DELETE ?registerId=         → take someone off the register (kept on file, marked inactive)
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import clientPromise from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { REGISTER_COL, loadTechRoles, validEntryRoles } from "@/lib/officiating/technicalRegister";

type Ctx = { params: Promise<{ associationId: string }> };
type Doc = Record<string, unknown>;

async function gate(request: NextRequest, ctx: Ctx) {
  const { associationId } = await ctx.params;
  const { user, response } = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures"]);
  if (response) return { res: response } as const;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return { res: scope.response } as const;
  return { associationId, user, db: (await clientPromise).db() } as const;
}

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "GET");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const [roles, entries] = await Promise.all([
    loadTechRoles(g.db, g.associationId),
    g.db.collection(REGISTER_COL).find({ associationId: g.associationId, isActive: { $ne: false } }, { projection: { _id: 0 } }).sort({ displayName: 1 }).limit(1000).toArray(),
  ]);
  return NextResponse.json({ roles, entries });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "POST");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const body = (await request.json().catch(() => ({}))) as { memberId?: unknown; roleKeys?: unknown };
  const memberId = typeof body.memberId === "string" ? body.memberId.trim() : "";
  if (!memberId) return NextResponse.json({ error: "Choose a person." }, { status: 400 });
  const v = validEntryRoles(body.roleKeys, await loadTechRoles(g.db, g.associationId));
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const m = (await g.db.collection("members").findOne({ memberId }, { projection: { personalInfo: 1 } })) as Doc | null;
  if (!m) return NextResponse.json({ error: "That person was not found." }, { status: 404 });
  const p = (m.personalInfo ?? {}) as Doc;
  const displayName = `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim() || memberId;
  const now = new Date().toISOString();
  await g.db.collection(REGISTER_COL).updateOne(
    { associationId: g.associationId, memberId },
    { $set: { displayName, roleKeys: v.roleKeys, isActive: true, updatedAt: now, updatedBy: String((g.user as { userId?: string }).userId ?? "") }, $setOnInsert: { registerId: `tor-${randomUUID()}`, associationId: g.associationId, memberId, createdAt: now } },
    { upsert: true },
  );
  return NextResponse.json({ ok: true });
}

async function DELETE_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "DELETE");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const registerId = (request.nextUrl.searchParams.get("registerId") ?? "").trim();
  if (!registerId) return NextResponse.json({ error: "registerId is required." }, { status: 400 });
  const r = await g.db.collection(REGISTER_COL).updateOne({ associationId: g.associationId, registerId }, { $set: { isActive: false, removedAt: new Date().toISOString() } });
  if (!r.matchedCount) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export const POST = auditedRoute(POST_handler);
export const DELETE = auditedRoute(DELETE_handler);
