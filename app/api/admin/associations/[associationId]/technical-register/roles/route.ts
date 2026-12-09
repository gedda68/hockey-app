// PUT /api/admin/associations/{id}/technical-register/roles  { roles: [{ label }] }
// The list of technical official roles this association uses. A role someone still holds cannot be removed.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import clientPromise from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { REGISTER_COL, ROLES_COL, rolesInUse, validRoleList } from "@/lib/officiating/technicalRegister";

type Ctx = { params: Promise<{ associationId: string }> };

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "PUT");
  if (denied) return denied;
  const { associationId } = await ctx.params;
  const { user, response } = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures"]);
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const v = validRoleList(((await request.json().catch(() => ({}))) as { roles?: unknown }).roles);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const db = (await clientPromise).db();
  const entries = (await db.collection(REGISTER_COL).find({ associationId, isActive: { $ne: false } }, { projection: { roleKeys: 1 } }).limit(2000).toArray()) as { roleKeys?: string[] }[];
  const orphaned = rolesInUse(entries, v.roles);
  if (orphaned.length) return NextResponse.json({ error: `Still held by someone on the register: ${orphaned.join(", ")}. Remove or change those people first.` }, { status: 409 });
  await db.collection(ROLES_COL).updateOne({ associationId }, { $set: { roles: v.roles, updatedAt: new Date().toISOString(), updatedBy: String((user as { userId?: string }).userId ?? "") }, $setOnInsert: { associationId } }, { upsert: true });
  return NextResponse.json({ roles: v.roles });
}

export const PUT = auditedRoute(PUT_handler);
