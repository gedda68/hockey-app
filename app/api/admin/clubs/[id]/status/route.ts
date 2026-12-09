// PATCH /api/admin/clubs/[id]/status  { active: boolean, reason?: string }
// Deactivate or reactivate a club. History is kept; only administrators of the club's association may do this.

import { invalidatePortalFrames } from "@/lib/public/portalFrame";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { areaGuard } from "@/lib/access/enforce";
import { requireAuth, requireResourceAccess } from "@/lib/auth/middleware";
import { canChangeLifecycle, lifecycleFields } from "@/lib/access/lifecycle";

type Ctx = { params: Promise<{ id: string }> };

async function PATCH_handler(req: NextRequest, ctx: Ctx) {
  const areaDenied = await areaGuard("settings", "PATCH");
  if (areaDenied) return areaDenied;

  const { user, response } = await requireAuth(req);
  if (response) return response;
  if (!canChangeLifecycle(user.role)) {
    return NextResponse.json({ error: "Only an administrator can activate or deactivate a club" }, { status: 403 });
  }

  const { id } = await ctx.params;
  const scope = await requireResourceAccess(req, "club", id);
  if (scope.response) return scope.response;

  const body = (await req.json().catch(() => ({}))) as { active?: unknown; reason?: unknown };
  if (typeof body.active !== "boolean") {
    return NextResponse.json({ error: "active (true/false) is required" }, { status: 400 });
  }

  const db = (await clientPromise).db(dbName());
  const club = await db.collection("clubs").findOne({ $or: [{ slug: id }, { id }] });
  if (!club) return NextResponse.json({ error: "Club not found" }, { status: 404 });

  const by = String((user as { userId?: string; id?: string }).userId ?? (user as { id?: string }).id ?? user.role);
  const reason = typeof body.reason === "string" ? body.reason : undefined;
  const set = lifecycleFields({ active: body.active, by, reason }, "club");
  await db.collection("clubs").updateOne({ _id: club._id }, { $set: set });
  await db.collection("lifecycle_events").insertOne({
    kind: "club", targetId: String(club.id ?? club.slug), name: club.name, active: body.active, by, reason: reason ?? null, at: set.updatedAt,
  }).catch(() => undefined);

  invalidatePortalFrames();
  return NextResponse.json({ ok: true, active: body.active });
}

export const PATCH = auditedRoute(PATCH_handler);
