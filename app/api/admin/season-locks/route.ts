/**
 * GET/PUT/POST /api/admin/season-locks?scopeType=club|association&scopeId=
 * The optional year-end lock for the club or association the signed-in person runs.
 * GET  the seasons (this year and its neighbours, plus any already set up) and their lock state
 * PUT  { season, areas[], closeOn?, note? } choose what to close and when (nothing closes until a date arrives or someone locks it)
 * POST { season, action: "lock" | "reopen", reason? } close it now, or reopen it (a reason is required and kept in the history)
 */
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { Permission } from "@/lib/types/roles";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { resolveClubByIdOrSlug } from "@/lib/volunteerDuty/resolveClub";
import { AREAS, brisbaneToday, lockStatus, LockSettings, SEASON_LOCKS, type LockEvent, type SeasonLock } from "@/lib/season/lock";

const CLUB_PERMS: Permission[] = ["club.edit", "club.members"];
const ASSOC_PERMS: Permission[] = ["association.settings", "association.edit"];

async function scopeOf(request: NextRequest) {
  const session = await getSession();
  if (!session) return { response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
  const q = request.nextUrl.searchParams;
  const scopeType = q.get("scopeType") === "association" ? "association" : q.get("scopeType") === "club" ? "club" : session.clubId || session.clubSlug ? "club" : "association";
  const ref = String(q.get("scopeId") || (scopeType === "club" ? session.clubId || session.clubSlug : session.associationId) || "").trim();
  if (!ref) return { response: NextResponse.json({ error: "No club or association" }, { status: 400 }) } as const;
  const perm = await requireAnyPermission(request, scopeType === "club" ? CLUB_PERMS : ASSOC_PERMS);
  if (perm.response) return { response: perm.response } as const;
  const scope = await requireResourceAccess(request, scopeType, ref);
  if (scope.response) return { response: scope.response } as const;
  const db = await getDatabase();
  let id = ref, name = ref, aliases: string[] = [];
  if (scopeType === "club") {
    const club = await resolveClubByIdOrSlug(db, ref);
    if (!club) return { response: NextResponse.json({ error: "Club not found" }, { status: 404 }) } as const;
    id = club.clubId; name = club.name; aliases = [...new Set([ref, String((club as { slug?: string }).slug ?? "")].filter((a) => a && a !== id))];
  } else {
    const a = await db.collection("associations").findOne({ associationId: ref }, { projection: { name: 1 } });
    if (!a) return { response: NextResponse.json({ error: "Association not found" }, { status: 404 }) } as const;
    name = String(a.name ?? ref);
  }
  return { db, scopeType, scopeId: id, aliases, name, who: String(session.email ?? session.userId ?? "") } as const;
}

export async function GET(request: NextRequest) {
  try {
    const denied = await areaGuard("settings", "GET");
    if (denied) return denied;
    const s = await scopeOf(request);
    if ("response" in s) return s.response;
    const today = brisbaneToday();
    const docs = (await s.db.collection(SEASON_LOCKS).find({ scopeType: s.scopeType, scopeId: s.scopeId }, { projection: { _id: 0 } }).limit(100).toArray()) as unknown as SeasonLock[];
    const year = Number(today.slice(0, 4));
    const seasons = [...new Set([String(year + 1), String(year), String(year - 1), String(year - 2), ...docs.map((d) => d.season)])].sort().reverse();
    return NextResponse.json({
      org: { name: s.name, type: s.scopeType, id: s.scopeId },
      today,
      seasons: seasons.map((season) => {
        const lock = docs.find((d) => d.season === season) ?? null;
        return { season, lock, status: lockStatus(lock, today) };
      }),
    });
  } catch (e) {
    console.error("season locks GET:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function PUT_handler(request: NextRequest) {
  try {
    const denied = await areaGuard("settings", "PUT");
    if (denied) return denied;
    const s = await scopeOf(request);
    if ("response" in s) return s.response;
    const parsed = LockSettings.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the details" }, { status: 400 });
    const { season, areas, closeOn, note } = parsed.data;
    // Changing what is closed while it is closed would sidestep the reopen reason, so reopen first.
    const current = (await s.db.collection(SEASON_LOCKS).findOne({ scopeType: s.scopeType, scopeId: s.scopeId, season })) as unknown as SeasonLock | null;
    if (lockStatus(current, brisbaneToday()) === "closed") return NextResponse.json({ error: "This season is closed. Reopen it first (with a reason), then change what is closed." }, { status: 409 });
    const now = new Date().toISOString();
    const ev: LockEvent = { at: now, by: s.who, action: "set", reason: closeOn ? `Close on ${closeOn}: ${areas.join(", ")}` : `Close: ${areas.join(", ")}` };
    await s.db.collection(SEASON_LOCKS).updateOne(
      { scopeType: s.scopeType, scopeId: s.scopeId, season },
      { $set: { areas, closeOn: closeOn ?? null, note: note ?? "", aliases: s.aliases, updatedAt: now }, $setOnInsert: { lockId: randomUUID(), scopeType: s.scopeType, scopeId: s.scopeId, season, state: "open", createdAt: now }, $push: { history: ev } } as never,
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("season locks PUT:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest) {
  try {
    const denied = await areaGuard("settings", "POST");
    if (denied) return denied;
    const s = await scopeOf(request);
    if ("response" in s) return s.response;
    const body = (await request.json().catch(() => null)) as { season?: unknown; action?: unknown; reason?: unknown } | null;
    const season = String(body?.season ?? "").trim();
    const action = body?.action;
    const reason = String(body?.reason ?? "").trim().slice(0, 300);
    if (!/^\d{4}$/.test(season) || (action !== "lock" && action !== "reopen")) return NextResponse.json({ error: "Season and action needed" }, { status: 400 });
    if (action === "reopen" && reason.length < 5) return NextResponse.json({ error: "Say why you are reopening it (a few words is enough). It is kept in the history." }, { status: 400 });
    const now = new Date().toISOString();
    const col = s.db.collection(SEASON_LOCKS);
    const existing = (await col.findOne({ scopeType: s.scopeType, scopeId: s.scopeId, season })) as unknown as SeasonLock | null;
    if (action === "reopen") {
      if (!existing) return NextResponse.json({ error: "That season isn't closed" }, { status: 404 });
      const ev: LockEvent = { at: now, by: s.who, action: "reopen", reason };
      await col.updateOne({ scopeType: s.scopeType, scopeId: s.scopeId, season }, { $set: { state: "open", closeOn: null, updatedAt: now }, $unset: { lockedAt: "" }, $push: { history: ev } } as never);
      return NextResponse.json({ ok: true });
    }
    const areas = existing?.areas?.length ? existing.areas : [...AREAS];
    const ev: LockEvent = { at: now, by: s.who, action: "lock", ...(reason ? { reason } : {}) };
    await col.updateOne(
      { scopeType: s.scopeType, scopeId: s.scopeId, season },
      { $set: { state: "locked", areas, lockedAt: now, aliases: s.aliases, updatedAt: now }, $setOnInsert: { lockId: randomUUID(), scopeType: s.scopeType, scopeId: s.scopeId, season, closeOn: null, createdAt: now }, $push: { history: ev } } as never,
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("season locks POST:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export const PUT = auditedRoute(PUT_handler);
export const POST = auditedRoute(POST_handler);
