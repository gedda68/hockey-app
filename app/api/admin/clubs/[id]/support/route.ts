// GET /api/admin/clubs/[id]/support
// A read-only picture of one club for the people helping it: setup checklist, administrators, what's overdue, recent changes.

import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { loadClubSupport } from "@/lib/clubs/supportView";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("settings", "GET");
  if (denied) return denied;
  const { id } = await ctx.params;
  const { response: permRes } = await requirePermission(req, "club.view");
  if (permRes) return permRes;
  const scope = await requireResourceAccess(req, "club", id);
  if (scope.response) return scope.response;

  const db = (await clientPromise).db();
  const club = await db.collection("clubs").findOne({ $or: [{ slug: id }, { id }] });
  if (!club) return NextResponse.json({ error: "Club not found" }, { status: 404 });
  const { _id, ...doc } = club; void _id;
  return NextResponse.json(await loadClubSupport(db, doc));
}
