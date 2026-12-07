// POST /api/admin/selection-panels/[windowId]/squad  { squad: [{ nominationId, order, isShadow?, isReserve? }] }
// The chair finalises the squad (window closed -> finalised). Every pick must be accepted, still eligible today,
// scored by a quorum of non-conflicted panel members, and free of a conflict with the chair.
// Ratifying and publishing stay on the window route and are done by someone other than the chair.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { blockIfKeptApart } from "@/lib/protection/server";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { summarise, squadProblems, type PanelMember, type ScoreRow, type SquadPick } from "@/lib/selection/panel";
import { loadWindow, panelSeat } from "@/lib/selection/panelAccess";
import { summarise as summariseAttendance, type SelEvent } from "@/lib/selection/events";
import { conflictBetween } from "@/lib/selection/conflictFacts";
import { evaluateEligibility } from "@/lib/nominations/evaluateEligibility";
import { loadEligibilityFacts } from "@/lib/nominations/eligibilityFacts";
import type { NominationWindow } from "@/types/nominations";

type Params = { params: Promise<{ windowId: string }> };
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function POST_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("teams", "POST");
  if (areaDenied) return areaDenied;

  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { windowId } = await params;
  const body = (await request.json().catch(() => ({}))) as { squad?: SquadPick[] };
  const squad = (body.squad ?? []).map((s, i) => ({ nominationId: String(s.nominationId), order: Number(s.order) || i + 1, isShadow: !!s.isShadow, isReserve: !!s.isReserve }));

  const db = (await clientPromise).db(dbName());
  const win = await loadWindow(db, windowId);
  if (!win) return NextResponse.json({ error: "Window not found" }, { status: 404 });
  const panel = (await db.collection("selection_panels").findOne({ windowId })) as Doc | null;
  const seat = panelSeat(session, panel);
  if (!panel || seat?.role !== "chair") return NextResponse.json({ error: "Only the chair of the selection panel can finalise the squad" }, { status: 403 });
  if (win.status !== "closed") return NextResponse.json({ error: `The window must be closed to finalise (it is ${win.status})` }, { status: 409 });

  const noms = (await db.collection("rep_nominations").find({ windowId, nominationId: { $in: squad.map((s) => s.nominationId) } }).toArray()) as Doc[];
  const scores = (await db.collection("selection_scores").find({ windowId }).toArray()) as unknown as (ScoreRow & Doc)[];
  const conflicts = new Set<string>(scores.filter((s) => s.declaredConflict).map((s) => `${s.panelMemberId}:${s.nominationId}`));
  {
    const kept = await blockIfKeptApart(db, noms.map((n) => String(n.memberId ?? n.nomineeId ?? "")), { place: "rep_squad", resourceId: windowId, userId: session.userId });
    if (kept) return kept;
  }
  const problems: string[] = [];
  for (const n of noms) {
    const nomineeId = String(n.memberId ?? n.nomineeId ?? "");
    for (const pm of panel.members as PanelMember[]) {
      if ((await conflictBetween(db, pm.memberId, nomineeId, { clubMates: true })).length) conflicts.add(`${pm.memberId}:${n.nominationId}`);
    }
    if (conflicts.has(`${seat.memberId}:${n.nominationId}`)) problems.push(`${n.nomineeName ?? n.nominationId}: you have a conflict, so another panel member must be chair for this squad`);
    const loaded = n.nomineeId && (n.nomineeType === "user" || n.nomineeType === "member") ? await loadEligibilityFacts(db, win as unknown as NominationWindow, n.nomineeType, String(n.nomineeId)) : null;
    const elig = loaded ? evaluateEligibility(win as unknown as NominationWindow, loaded.facts, "decide") : null;
    if (elig && !elig.eligible) problems.push(`${n.nomineeName ?? n.nominationId}: ${elig.blocks.map((b) => b.message).join("; ")}`);
  }
  const accepted = new Set(noms.filter((n) => n.status === "accepted").map((n) => String(n.nominationId)));
  const summaries = summarise(squad.map((s) => s.nominationId), scores, conflicts, panel.quorum);
  problems.push(...squadProblems(squad, summaries, accepted));
  if (problems.length) return NextResponse.json({ error: problems.join(". "), problems }, { status: 422 });

  const now = new Date().toISOString();
  const moved = await db.collection("nomination_windows").updateOne(
    { windowId, status: "closed" },
    { $set: { status: "finalised", finalisedAt: now, finalisedBy: session.userId, updatedAt: now } },
  );
  if (!moved.modifiedCount) return NextResponse.json({ error: "The window changed while you were finalising. Reload and try again." }, { status: 409 });
  await db.collection("rep_nominations").updateMany({ windowId }, { $unset: { squadOrder: "", isShadow: "", isReserve: "" } });
  for (const s of squad) {
    await db.collection("rep_nominations").updateOne({ windowId, nominationId: s.nominationId }, { $set: { squadOrder: s.order, isShadow: !!s.isShadow, isReserve: !!s.isReserve, updatedAt: now } });
  }
  await db.collection("selection_panels").updateOne({ windowId }, { $set: { squad, finalisedAt: now, finalisedBy: session.userId, summaries } });
  // Attendance is advice, not a gate: tell the chair who missed a compulsory session without being excused.
  const evs = (await db.collection("selection_events").find({ windowId }).toArray()) as unknown as SelEvent[];
  const attendance = summariseAttendance(squad.map((s) => s.nominationId), evs);
  const attendanceWarnings = attendance.filter((a) => a.concern).map((a) => `${noms.find((n) => String(n.nominationId) === a.nominationId)?.nomineeName ?? a.nominationId} missed ${a.missedCompulsory} compulsory session(s) without being excused`);
  return NextResponse.json({ ok: true, squad, summaries, attendanceWarnings });
}

export const POST = auditedRoute(POST_handler);
