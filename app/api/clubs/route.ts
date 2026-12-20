// app/api/clubs/route.ts
// ADMIN API — clubs for the admin panel (legacy path; /api/admin/clubs is the current one).
// Every method needs a sign-in and the matching club permission, and only ever touches clubs inside the caller's
// own association(s) or their own club. A super administrator sees everything.
//
// Public club directory (name, slug, logo only) → GET /api/public/clubs

import { invalidatePortalFrames } from "@/lib/public/portalFrame";
import { archiveDelete } from "@/lib/audit/archiveDelete";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { areaGuard } from "@/lib/access/enforce";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { getClubListScope } from "@/lib/auth/clubListScope";
import { requirePermission, requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";

const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

// ── GET ───────────────────────────────────────────────────────────────────────

export async function GET(request: NextRequest) {
  const { response } = await requirePermission(request, "club.view");
  if (response) return response;

  try {
    const session = await getSession();
    const scope = getClubListScope(session);
    if (scope.kind === "none") return NextResponse.json({ clubs: [] });

    const filter: Record<string, unknown> = {};
    if (scope.kind === "associations") {
      filter.$or = [{ associationId: { $in: scope.associationIds } }, { parentAssociationId: { $in: scope.associationIds } }];
    } else if (scope.kind === "clubs") {
      filter.$or = [{ id: { $in: scope.clubRefs } }, { slug: { $in: scope.clubRefs } }];
    }
    // Deactivated clubs are kept but not listed unless asked for.
    if (new URL(request.url).searchParams.get("status") !== "all") filter.active = { $ne: false };

    const db = (await clientPromise).db(dbName());
    const clubs = await db.collection("clubs").find(filter).sort({ name: 1 }).limit(5000).toArray();
    return NextResponse.json({ clubs });
  } catch (error) {
    console.error("❌ Error fetching clubs:", error);
    return NextResponse.json({ error: "Failed to fetch clubs" }, { status: 500 });
  }
}

// ── POST ──────────────────────────────────────────────────────────────────────

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("settings", "POST");
  if (areaDenied) return areaDenied;
  const { response } = await requireAnyPermission(request, ["club.create", "system.manage"]);
  if (response) return response;

  try {
    const body = await request.json();
    if (!body?.name || typeof body.name !== "string") return NextResponse.json({ error: "Club name is required" }, { status: 400 });

    // A new club must be placed inside an association the caller can manage.
    const parent = String(body.parentAssociationId ?? body.associationId ?? "").trim();
    if (!parent) return NextResponse.json({ error: "parentAssociationId is required" }, { status: 400 });
    const scope = await requireResourceAccess(request, "association", parent);
    if (scope.response) return scope.response;

    const slug = slugOf(body.name);
    const db = (await clientPromise).db(dbName());
    const result = await db.collection("clubs").insertOne({ ...body, parentAssociationId: parent, slug, active: body.active !== false });
    invalidatePortalFrames();
    return NextResponse.json({ success: true, id: result.insertedId, slug }, { status: 201 });
  } catch (error) {
    console.error("❌ Error creating club:", error);
    return NextResponse.json({ error: "Failed to create club" }, { status: 500 });
  }
}

// ── PUT ───────────────────────────────────────────────────────────────────────

async function PUT_handler(request: NextRequest) {
  const areaDenied = await areaGuard("settings", "PUT");
  if (areaDenied) return areaDenied;
  const { response } = await requireAnyPermission(request, ["club.edit", "system.manage"]);
  if (response) return response;

  try {
    const body = await request.json();
    const { id, _id, active, deactivatedAt, deactivatedBy, ...updateData } = body ?? {};
    void _id; void active; void deactivatedAt; void deactivatedBy; // status changes go through /api/admin/clubs/[id]/status
    if (!id) return NextResponse.json({ error: "Club ID required" }, { status: 400 });

    const scope = await requireResourceAccess(request, "club", String(id));
    if (scope.response) return scope.response;

    // Moving a club to another association needs access to that one too.
    const newParent = String(updateData.parentAssociationId ?? updateData.associationId ?? "").trim();
    if (newParent) {
      const to = await requireResourceAccess(request, "association", newParent);
      if (to.response) return to.response;
    }

    if (updateData.name) updateData.slug = slugOf(updateData.name);

    const db = (await clientPromise).db(dbName());
    const result = await db.collection("clubs").updateOne({ id }, { $set: { ...updateData, updatedAt: new Date().toISOString() } });
    if (result.matchedCount === 0) return NextResponse.json({ error: "Club not found" }, { status: 404 });
    invalidatePortalFrames();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("❌ Error updating club:", error);
    return NextResponse.json({ error: "Failed to update club" }, { status: 500 });
  }
}

// ── DELETE ────────────────────────────────────────────────────────────────────

async function DELETE_handler(request: NextRequest) {
  const areaDenied = await areaGuard("settings", "DELETE");
  if (areaDenied) return areaDenied;
  const { response } = await requireAnyPermission(request, ["club.delete", "system.manage"]);
  if (response) return response;

  try {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Club ID required" }, { status: 400 });

    const scope = await requireResourceAccess(request, "club", id);
    if (scope.response) return scope.response;

    const db = (await clientPromise).db(dbName());
    const result = await archiveDelete(db.collection("clubs"), { id });
    if (result.deletedCount === 0) return NextResponse.json({ error: "Club not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("❌ Error deleting club:", error);
    return NextResponse.json({ error: "Failed to delete club" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
export const PUT = auditedRoute(PUT_handler);
export const DELETE = auditedRoute(DELETE_handler);
