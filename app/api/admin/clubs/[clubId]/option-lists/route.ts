// /api/admin/clubs/{clubId}/option-lists
//   GET                 every drop-down list as this club sees it
//   PUT    ?key=        save the club's own version of one list  { items: [{ id?, name, isActive }] }
//   DELETE ?key=        go back to the platform list
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { requireResourceAccess } from "@/lib/auth/middleware";
import { getDatabase } from "@/lib/mongodb";
import { OPTION_LISTS, effectiveLists, isListKey, validItems } from "@/lib/registration/clubLists";

type Ctx = { params: Promise<{ clubId: string }> };

async function scope(request: NextRequest, ctx: Ctx, method: string) {
  const denied = await areaGuard("members", method);
  if (denied) return { res: denied } as const;
  const key = decodeURIComponent((await ctx.params).clubId).trim();
  const db = await getDatabase();
  const club = (await db.collection("clubs").findOne({ $or: [{ id: key }, { slug: key }] }, { projection: { id: 1 } })) as { id?: string } | null;
  if (!club?.id) return { res: NextResponse.json({ error: "Club not found" }, { status: 404 }) } as const;
  const access = await requireResourceAccess(request, "club", club.id);
  if (access.response) return { res: access.response } as const;
  return { db, clubId: club.id } as const;
}

export async function GET(request: NextRequest, ctx: Ctx) {
  const s = await scope(request, ctx, "GET");
  if ("res" in s) return s.res;
  return NextResponse.json({ clubId: s.clubId, lists: await effectiveLists(s.db, s.clubId) });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const s = await scope(request, ctx, "PUT");
  if ("res" in s) return s.res;
  const key = request.nextUrl.searchParams.get("key");
  if (!isListKey(key)) return NextResponse.json({ error: "Unknown list." }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as { items?: unknown };
  const c = validItems(body.items);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  if (!c.value.some((i) => i.isActive)) return NextResponse.json({ error: "Keep at least one option switched on, or use Reset to go back to the platform list." }, { status: 400 });
  await s.db.collection(OPTION_LISTS).updateOne({ clubId: s.clubId, key }, { $set: { items: c.value, updatedAt: new Date().toISOString() }, $setOnInsert: { clubId: s.clubId, key } }, { upsert: true });
  return NextResponse.json({ ok: true, items: c.value });
}

async function DELETE_handler(request: NextRequest, ctx: Ctx) {
  const s = await scope(request, ctx, "DELETE");
  if ("res" in s) return s.res;
  const key = request.nextUrl.searchParams.get("key");
  if (!isListKey(key)) return NextResponse.json({ error: "Unknown list." }, { status: 400 });
  await s.db.collection(OPTION_LISTS).deleteOne({ clubId: s.clubId, key });
  return NextResponse.json({ ok: true });
}

export const PUT = auditedRoute(PUT_handler);
export const DELETE = auditedRoute(DELETE_handler);
