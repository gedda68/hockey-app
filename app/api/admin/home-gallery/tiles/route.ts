import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/middleware";
import { MEDIA_CONTENT_ADMIN_ROLES } from "@/lib/auth/mediaContentRoles";
import { adminHomeGallerySegment } from "@/lib/tenant/homeGalleryScope";
import { loadTilesForSegment, saveTilesForSegment } from "@/lib/data/homeGalleryTiles";
import { sanitizeTiles } from "@/lib/gallery/tiles";

export async function GET(request: NextRequest) {
  const { user, response } = await requireRole(request, MEDIA_CONTENT_ADMIN_ROLES);
  if (response) return response;
  const seg = adminHomeGallerySegment(user, request.nextUrl.searchParams.get("scope"));
  if (!seg.ok) return NextResponse.json({ error: seg.error }, { status: 403 });
  const tiles = await loadTilesForSegment(seg.segment);
  return NextResponse.json({ tiles: tiles ?? [], configured: tiles !== null, scopeKey: seg.segment });
}

async function PUT_handler(request: NextRequest) {
  const areaDenied = await areaGuard("comms", "PUT");
  if (areaDenied) return areaDenied;
  const { user, response } = await requireRole(request, MEDIA_CONTENT_ADMIN_ROLES);
  if (response) return response;
  let body: { tiles?: unknown; scope?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const seg = adminHomeGallerySegment(user, body.scope ?? null);
  if (!seg.ok) return NextResponse.json({ error: seg.error }, { status: 403 });
  const tiles = sanitizeTiles(body.tiles);
  await saveTilesForSegment(seg.segment, tiles, user.userId);
  return NextResponse.json({ tiles });
}

export const PUT = auditedRoute(PUT_handler);
