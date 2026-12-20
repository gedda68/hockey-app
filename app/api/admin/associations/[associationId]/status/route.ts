// PATCH /api/admin/associations/[associationId]/status  { active: boolean, reason?: string, cascade?: boolean }
// Deactivate or reactivate an association. Only an administrator of its PARENT association (or a super-admin) may do so,
// so an association cannot switch itself off. Deactivating one that still has active clubs or child associations needs
// cascade: true, which deactivates those too. Nothing is deleted.

import { invalidatePortalFrames } from "@/lib/public/portalFrame";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { areaGuard } from "@/lib/access/enforce";
import { requireAuth, requireResourceAccess } from "@/lib/auth/middleware";
import { canChangeLifecycle, lifecycleFields, descendantIds } from "@/lib/access/lifecycle";

type Ctx = { params: Promise<{ associationId: string }> };

async function PATCH_handler(req: NextRequest, ctx: Ctx) {
  const areaDenied = await areaGuard("settings", "PATCH");
  if (areaDenied) return areaDenied;

  const { user, response } = await requireAuth(req);
  if (response) return response;
  if (!canChangeLifecycle(user.role)) {
    return NextResponse.json({ error: "Only an administrator can activate or deactivate an association" }, { status: 403 });
  }

  const { associationId } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { active?: unknown; reason?: unknown; cascade?: unknown };
  if (typeof body.active !== "boolean") {
    return NextResponse.json({ error: "active (true/false) is required" }, { status: 400 });
  }

  const db = (await clientPromise).db(dbName());
  const assoc = await db.collection("associations").findOne({ associationId });
  if (!assoc) return NextResponse.json({ error: "Association not found" }, { status: 404 });

  // The parent controls its children; only a super-admin can change a top-level association.
  const parentId = String(assoc.parentAssociationId ?? "").trim();
  if (parentId) {
    const scope = await requireResourceAccess(req, "association", parentId);
    if (scope.response) {
      return NextResponse.json({ error: "Only an administrator of the parent association can activate or deactivate this association" }, { status: 403 });
    }
  } else if (user.role !== "super-admin") {
    return NextResponse.json({ error: "Only a super administrator can change a top-level association" }, { status: 403 });
  }

  const by = String((user as { userId?: string; id?: string }).userId ?? (user as { id?: string }).id ?? user.role);
  const reason = typeof body.reason === "string" ? body.reason : undefined;
  const at = new Date().toISOString();

  if (!body.active) {
    const all = await db.collection("associations").find({}, { projection: { associationId: 1, parentAssociationId: 1, status: 1, active: 1 } }).limit(5000).toArray();
    const below = descendantIds(associationId, all.map((a) => ({ associationId: String(a.associationId), parentAssociationId: a.parentAssociationId as string | undefined })));
    const activeBelow = below.filter((id) => { const a = all.find((x) => x.associationId === id); return a && a.active !== false && a.status !== "inactive"; });
    const activeClubs = await db.collection("clubs").countDocuments({ active: { $ne: false }, $or: [{ associationId: { $in: [associationId, ...below] } }, { parentAssociationId: { $in: [associationId, ...below] } }] });
    if ((activeBelow.length || activeClubs) && body.cascade !== true) {
      return NextResponse.json({ error: "This association still has active clubs or child associations", activeAssociations: activeBelow.length, activeClubs, hint: "Send cascade: true to deactivate those too" }, { status: 409 });
    }
    if (body.cascade === true) {
      const cascadeSet = lifecycleFields({ active: false, by: `cascade:${associationId}`, reason, at }, "association");
      if (below.length) await db.collection("associations").updateMany({ associationId: { $in: below }, active: { $ne: false } }, { $set: cascadeSet });
      await db.collection("clubs").updateMany(
        { active: { $ne: false }, $or: [{ associationId: { $in: [associationId, ...below] } }, { parentAssociationId: { $in: [associationId, ...below] } }] },
        { $set: lifecycleFields({ active: false, by: `cascade:${associationId}`, reason, at }, "club") },
      );
    }
  }

  await db.collection("associations").updateOne({ associationId }, { $set: lifecycleFields({ active: body.active, by, reason, at }, "association") });
  await db.collection("lifecycle_events").insertOne({ kind: "association", targetId: associationId, name: assoc.name, active: body.active, by, reason: reason ?? null, cascade: body.cascade === true, at }).catch(() => undefined);

  invalidatePortalFrames();
  return NextResponse.json({ ok: true, active: body.active });
}

export const PATCH = auditedRoute(PATCH_handler);
