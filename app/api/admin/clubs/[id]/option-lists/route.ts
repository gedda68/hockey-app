// /api/admin/clubs/{clubId}/option-lists
//   GET                 every drop-down list as this club sees it
//   PUT    ?key=        save the club's own version of one list  { items: [{ id?, name, isActive }] }
//   DELETE ?key=        go back to the platform list
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { requireResourceAccess } from "@/lib/auth/middleware";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { OPTION_LISTS, PLATFORM_ID, clearPlatformListCache, effectiveLists, isListKey, seedPlatformLists, validItems } from "@/lib/registration/clubLists";

type Ctx = { params: Promise<{ id: string }> };

async function scope(request: NextRequest, ctx: Ctx, method: string) {
  // The platform lists every club starts from: only the super administrator may see or change them here.
  if (decodeURIComponent((await ctx.params).id).trim() === PLATFORM_ID) {
    const session = await getSession();
    if (!session) return { res: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
    if (session.role !== "super-admin") return { res: NextResponse.json({ error: "Only the super administrator can change the platform lists" }, { status: 403 }) } as const;
    const db = await getDatabase();
    if (method === "GET") await seedPlatformLists(db);
    return { db, clubId: PLATFORM_ID, orgType: "platform", orgName: "All clubs and associations" } as const;
  }
  const denied = await areaGuard("members", method);
  if (denied) return { res: denied } as const;
  const key = decodeURIComponent((await ctx.params).id).trim();
  const db = await getDatabase();
  // The same lists belong to a club or to an association: each organisation keeps its own.
  const club = (await db.collection("clubs").findOne({ $or: [{ id: key }, { slug: key }] }, { projection: { id: 1, name: 1 } })) as { id?: string; name?: string } | null;
  let orgId = club?.id;
  let orgName = club?.name ?? "";
  let type: "club" | "association" = "club";
  if (!orgId) {
    const assoc = (await db.collection("associations").findOne({ $or: [{ associationId: key }, { id: key }, { slug: key }] }, { projection: { associationId: 1, id: 1, name: 1 } })) as { associationId?: string; id?: string; name?: string } | null;
    orgId = assoc?.associationId ?? assoc?.id;
    orgName = assoc?.name ?? "";
    type = "association";
  }
  if (!orgId) return { res: NextResponse.json({ error: "Club or association not found" }, { status: 404 }) } as const;
  const access = await requireResourceAccess(request, type, orgId);
  if (access.response) return { res: access.response } as const;
  return { db, clubId: orgId, orgType: type, orgName } as const;
}

export async function GET(request: NextRequest, ctx: Ctx) {
  const s = await scope(request, ctx, "GET");
  if ("res" in s) return s.res;
  return NextResponse.json({ clubId: s.clubId, lists: await effectiveLists(s.db, s.clubId) });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const areaDenied = await areaGuard("settings", "PUT");
  if (areaDenied) return areaDenied;

  const s = await scope(request, ctx, "PUT");
  if ("res" in s) return s.res;
  const key = request.nextUrl.searchParams.get("key");
  if (!isListKey(key)) return NextResponse.json({ error: "Unknown list." }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as { items?: unknown };
  const c = validItems(body.items, key);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  if (!c.value.some((i) => i.isActive)) return NextResponse.json({ error: "Keep at least one option switched on, or use Reset to go back to the platform list." }, { status: 400 });
  await s.db.collection(OPTION_LISTS).updateOne({ clubId: s.clubId, key }, { $set: { items: c.value, orgType: s.orgType, orgName: s.orgName, updatedAt: new Date().toISOString() }, $setOnInsert: { clubId: s.clubId, key } }, { upsert: true });
  if (s.clubId === PLATFORM_ID) clearPlatformListCache();
  return NextResponse.json({ ok: true, items: c.value });
}

async function DELETE_handler(request: NextRequest, ctx: Ctx) {
  const areaDenied = await areaGuard("settings", "DELETE");
  if (areaDenied) return areaDenied;

  const s = await scope(request, ctx, "DELETE");
  if ("res" in s) return s.res;
  const key = request.nextUrl.searchParams.get("key");
  if (!isListKey(key)) return NextResponse.json({ error: "Unknown list." }, { status: 400 });
  await s.db.collection(OPTION_LISTS).deleteOne({ clubId: s.clubId, key });
  if (s.clubId === PLATFORM_ID) clearPlatformListCache();
  return NextResponse.json({ ok: true });
}

export const PUT = auditedRoute(PUT_handler);
export const DELETE = auditedRoute(DELETE_handler);
