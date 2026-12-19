/**
 * Club side of team entries.
 *   GET    → competitions open for entry to this club, the club's teams, and the club's entries with their status
 *   POST   { seasonCompetitionId, teamId, divisionId, grade?, venue?, preferredTimes?, unavailableDates?, contactName,
 *            contactEmail?, contactPhone?, feeAcknowledged: true }
 *   DELETE ?entryId=   → take an entry back, until the association has approved it
 * Club admin and committee only; the association decides each entry.
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { clubAssociationId } from "@/lib/rosters/associationRosterDivisions";
import { ENTRIES, WINDOWS, cleanEntry, submitEntry, waitlistPositions, windowOpen, withdrawEntry } from "@/lib/teamEntries";

const PERMS = ["team.edit", "team.create"] as const;

async function clubOf(request: NextRequest): Promise<{ response: NextResponse } | { clubId: string; user: { userId?: unknown } }> {
  const { user, response } = await requireAnyPermission(request, [...PERMS]);
  if (response) return { response };
  const session = await getSession();
  const clubId = session?.clubId || "";
  if (!clubId) return { response: NextResponse.json({ error: "Choose a club first" }, { status: 400 }) };
  const scope = await requireResourceAccess(request, "club", clubId);
  if (scope.response) return { response: scope.response };
  return { clubId, user };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const areaDenied = await areaGuard("teams", "GET");
    if (areaDenied) return areaDenied;
    const c = await clubOf(request);
    if ("response" in c) return c.response;
    const db = await getDatabase();
    const club = await db.collection("clubs").findOne({ $or: [{ id: c.clubId }, { clubId: c.clubId }] });
    const associationId = clubAssociationId(club);
    const teams = await db.collection("teams").find({ clubId: c.clubId, status: { $ne: "archived" } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).limit(300).toArray();
    const windows = associationId ? await db.collection(WINDOWS).find({ associationId, status: "open" }, { projection: { _id: 0 } }).limit(50).toArray() : [];
    const comps = windows.length ? await db.collection("season_competitions").find({ seasonCompetitionId: { $in: windows.map((w) => String(w.seasonCompetitionId)) } }, { projection: { seasonCompetitionId: 1, name: 1, divisions: 1 } }).toArray() : [];
    const open = windows.filter((w) => windowOpen(w).open).map((w) => {
      const sc = comps.find((x) => String(x.seasonCompetitionId) === String(w.seasonCompetitionId));
      const divisions = (Array.isArray(sc?.divisions) ? (sc!.divisions as Record<string, unknown>[]) : []).map((d) => ({ divisionId: String(d.divisionId), name: String(d.name ?? d.divisionId) }));
      return { seasonCompetitionId: String(w.seasonCompetitionId), name: String(sc?.name ?? w.seasonCompetitionId), closesAt: w.closesAt ?? null, entryFeeCents: Number(w.entryFeeCents ?? 0), note: String(w.note ?? ""), divisions };
    });
    const entries = await db.collection(ENTRIES).find({ clubId: c.clubId }, { projection: { _id: 0 } }).sort({ submittedAt: -1 }).limit(200).toArray();
    // A club only learns its own place in the queue, never who else is on it.
    const scIds = [...new Set(entries.filter((e) => e.status === "waitlisted").map((e) => String(e.seasonCompetitionId)))];
    const queue = scIds.length ? await db.collection(ENTRIES).find({ seasonCompetitionId: { $in: scIds }, status: "waitlisted" }, { projection: { entryId: 1, seasonCompetitionId: 1, divisionId: 1, status: 1, decidedAt: 1, submittedAt: 1 } }).limit(1000).toArray() : [];
    const place = waitlistPositions(queue);
    return NextResponse.json({ open, teams: teams.map((t) => ({ teamId: String(t.teamId), name: String(t.displayName || t.name || t.teamId) })), entries: entries.map((e) => (e.status === "waitlisted" ? { ...e, waitlistPosition: place.get(String(e.entryId)) ?? null } : e)) });
  } catch (e) {
    console.error("team-entries GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest): Promise<NextResponse> {
  const areaDenied = await areaGuard("teams", "POST");
  if (areaDenied) return areaDenied;
  try {
    const c = await clubOf(request);
    if ("response" in c) return c.response;
    const body = await request.json().catch(() => null);
    const v = cleanEntry(body);
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const seasonCompetitionId = String((body as Record<string, unknown>)?.seasonCompetitionId ?? "").trim();
    if (!seasonCompetitionId) return NextResponse.json({ error: "Choose the competition" }, { status: 400 });
    const db = await getDatabase();
    const club = await db.collection("clubs").findOne({ $or: [{ id: c.clubId }, { clubId: c.clubId }] });
    const w = await db.collection(WINDOWS).findOne({ seasonCompetitionId });
    if (!w || String(w.associationId) !== String(clubAssociationId(club))) return NextResponse.json({ error: "That competition isn't open to your club" }, { status: 403 });
    const r = await submitEntry(db, { clubId: c.clubId, seasonCompetitionId, input: v.value, by: String(c.user.userId ?? "") });
    return r.ok ? NextResponse.json({ entryId: r.entryId }, { status: 201 }) : NextResponse.json({ error: r.error }, { status: r.status });
  } catch (e) {
    console.error("team-entries POST error:", e);
    return NextResponse.json({ error: "Failed to submit" }, { status: 500 });
  }
}

async function DELETE_handler(request: NextRequest): Promise<NextResponse> {
  const areaDenied = await areaGuard("teams", "DELETE");
  if (areaDenied) return areaDenied;
  try {
    const c = await clubOf(request);
    if ("response" in c) return c.response;
    const entryId = new URL(request.url).searchParams.get("entryId")?.trim();
    if (!entryId) return NextResponse.json({ error: "Choose an entry" }, { status: 400 });
    const r = await withdrawEntry(await getDatabase(), { clubId: c.clubId, entryId });
    return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.status ?? 400 });
  } catch (e) {
    console.error("team-entries DELETE error:", e);
    return NextResponse.json({ error: "Failed to withdraw" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
export const DELETE = auditedRoute(DELETE_handler);
