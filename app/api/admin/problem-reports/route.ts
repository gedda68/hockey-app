/**
 * GET/PATCH /api/admin/problem-reports?scopeType=club|association&scopeId=
 * Problems reported from the club's or association's pages.
 * GET   the latest reports (newest first), with counts by status
 * PATCH { reportId, status: new|seen|resolved, note? }
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Permission } from "@/lib/types/roles";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { resolveClubByIdOrSlug } from "@/lib/volunteerDuty/resolveClub";
import { PROBLEM_REPORTS, STATUSES } from "@/lib/support/problemReport";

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
  let ids = [ref];
  if (scopeType === "club") {
    const club = await resolveClubByIdOrSlug(db, ref);
    if (!club) return { response: NextResponse.json({ error: "Club not found" }, { status: 404 }) } as const;
    ids = [...new Set([club.clubId, ref])];
  }
  return { db, filter: scopeType === "club" ? { clubId: { $in: ids } } : { associationId: { $in: ids } } } as const;
}

export async function GET(request: NextRequest) {
  try {
    const denied = await areaGuard("settings", "GET");
    if (denied) return denied;
    const s = await scopeOf(request);
    if ("response" in s) return s.response;
    const reports = await s.db.collection(PROBLEM_REPORTS).find(s.filter, { projection: { _id: 0, agent: 0 } }).sort({ createdAt: -1 }).limit(200).toArray();
    const counts = Object.fromEntries(STATUSES.map((st) => [st, reports.filter((r) => r.status === st).length]));
    return NextResponse.json({ reports, counts });
  } catch (e) {
    console.error("problem reports GET:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

const Patch = z.object({ reportId: z.string().min(1), status: z.enum(STATUSES), note: z.string().trim().max(500).optional() });

async function PATCH_handler(request: NextRequest) {
  try {
    const denied = await areaGuard("settings", "PATCH");
    if (denied) return denied;
    const s = await scopeOf(request);
    if ("response" in s) return s.response;
    const p = Patch.safeParse(await request.json().catch(() => null));
    if (!p.success) return NextResponse.json({ error: "Report and status needed" }, { status: 400 });
    const r = await s.db.collection(PROBLEM_REPORTS).updateOne({ ...s.filter, reportId: p.data.reportId }, { $set: { status: p.data.status, ...(p.data.note !== undefined ? { note: p.data.note } : {}), updatedAt: new Date().toISOString() } });
    if (!r.matchedCount) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("problem reports PATCH:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export const PATCH = auditedRoute(PATCH_handler);
