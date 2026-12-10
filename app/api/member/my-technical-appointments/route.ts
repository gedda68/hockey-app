/**
 * GET   /api/member/my-technical-appointments                          → my competition-wide technical appointments
 * PATCH { appointmentId, allocationStatus: "accepted" | "declined" }  → reply to one
 */
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { loadTechRoles } from "@/lib/officiating/technicalRegister";
import { APPOINTMENTS_COL } from "@/lib/officiating/technicalPositions";
import { notifyDecline } from "@/lib/officiating/coordinators";

type Doc = Record<string, unknown>;

async function who() {
  const session = await getSession();
  if (!session) return { ok: false, response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
  const db = await getDatabase();
  const me = await resolveSessionMemberId(db, session);
  if (!me) return { ok: false, response: NextResponse.json({ error: "No member profile on this account" }, { status: 400 }) } as const;
  return { ok: true, db, me } as const;
}

export async function GET(): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    const rows = (await w.db.collection(APPOINTMENTS_COL).find({ memberId: w.me }, { projection: { _id: 0 } }).sort({ dateAllocated: -1 }).limit(100).toArray()) as Doc[];
    const comps = rows.length ? (await w.db.collection("season_competitions").find({ seasonCompetitionId: { $in: rows.map((r) => String(r.seasonCompetitionId)) } }, { projection: { seasonCompetitionId: 1, displayName: 1, name: 1, owningAssociationId: 1 } }).toArray()) as Doc[] : [];
    const cname = new Map(comps.map((c) => [String(c.seasonCompetitionId), String(c.displayName ?? c.name ?? c.seasonCompetitionId)]));
    const missing = rows.map((r) => String(r.seasonCompetitionId)).filter((id) => !cname.has(id));
    if (missing.length) { // appointments to a representative tournament
      const reps = (await w.db.collection("rep_tournaments").find({ tournamentId: { $in: missing } }, { projection: { tournamentId: 1, title: 1 } }).toArray()) as Doc[];
      for (const t of reps) cname.set(String(t.tournamentId), String(t.title ?? t.tournamentId));
    }
    const labels = new Map<string, Map<string, string>>();
    for (const r of rows) {
      const host = String(r.owningAssociationId ?? "");
      if (!labels.has(host)) labels.set(host, new Map([...(await loadTechRoles(w.db, host)), { key: "umpire", label: "Umpire" }].map((x) => [x.key, x.label])));
    }
    return NextResponse.json({ appointments: rows.map((r) => ({ ...r, competitionName: cname.get(String(r.seasonCompetitionId)) ?? String(r.seasonCompetitionId), roleLabel: labels.get(String(r.owningAssociationId ?? ""))?.get(String(r.roleKey)) ?? String(r.roleKey) })) });
  } catch (e) {
    console.error("my-technical-appointments GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function PATCH_handler(request: NextRequest): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    const b = (await request.json().catch(() => ({}))) as { appointmentId?: unknown; allocationStatus?: unknown };
    const appointmentId = String(b.appointmentId ?? ""), status = b.allocationStatus;
    if (!appointmentId || (status !== "accepted" && status !== "declined")) return NextResponse.json({ error: "appointmentId and allocationStatus (accepted or declined) are required" }, { status: 400 });
    const a = (await w.db.collection(APPOINTMENTS_COL).findOne({ appointmentId, memberId: w.me })) as Doc | null;
    if (!a) return NextResponse.json({ error: "Not your appointment" }, { status: 403 });
    const now = new Date().toISOString();
    await w.db.collection(APPOINTMENTS_COL).updateOne({ appointmentId }, { $set: { status, ...(status === "accepted" ? { dateAccepted: now, dateDeclined: null } : { dateDeclined: now, dateAccepted: null }), dateUpdated: now } });
    if (status === "declined") {
      await notifyDecline(w.db, { associationId: String(a.owningAssociationId ?? ""), official: String(a.displayName ?? "A technical official"), role: String(a.roleKey), fixtureLabel: "the competition", when: "whole competition" });
    }
    return NextResponse.json({ ok: true, allocationStatus: status });
  } catch (e) {
    console.error("my-technical-appointments PATCH error:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

export const PATCH = auditedRoute(PATCH_handler);
