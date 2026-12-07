// PATCH /api/admin/selection-events/[eventId]
//   { action: "update", ...fields }            change title, times, venue, compulsory (administrator)
//   { action: "cancel", reason }               cancel; nominees are told (administrator)
//   { action: "attendance", marks: [{ nominationId, status, note?, exemptionId? }] }   administrator or panel member
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { adminGuard, loadWindow, panelSeat } from "@/lib/selection/panelAccess";
import { conflictBetween } from "@/lib/selection/conflictFacts";
import { coveringExemption, markProblem, validateEvent, type Mark, type SelEvent } from "@/lib/selection/events";
import { notifyMember } from "@/lib/exemptions/notify";
import { EVENTS } from "../route";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const areaDenied = await areaGuard("teams", "PATCH");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { eventId } = await params;
  const b = (await request.json().catch(() => ({}))) as Doc;
  const db = (await clientPromise).db(dbName());
  const ev = (await db.collection(EVENTS).findOne({ eventId })) as unknown as SelEvent | null;
  if (!ev) return NextResponse.json({ error: "Session not found" }, { status: 404 });
  const win = await loadWindow(db, ev.windowId);
  if (!win) return NextResponse.json({ error: "Window not found" }, { status: 404 });
  const admin = (await adminGuard(session, win)) === null;
  const now = new Date();

  if (b.action === "attendance") {
    const panel = (await db.collection("selection_panels").findOne({ windowId: ev.windowId })) as Doc | null;
    const seat = panelSeat(session, panel);
    if (!admin && !seat) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const marks = Array.isArray(b.marks) ? (b.marks as Doc[]) : [];
    if (!marks.length) return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
    const noms = (await db.collection("rep_nominations").find({ windowId: ev.windowId, status: "accepted" }).toArray()) as Doc[];
    const byNom = new Map(noms.map((n) => [String(n.nominationId), n]));
    const exemptions = (await db.collection("selection_exemptions").find({ memberId: { $in: noms.map((n) => String(n.memberId ?? n.nomineeId ?? "")) }, status: { $in: ["approved", "appeal-upheld"] } }).toArray()) as Doc[];
    const next = [...ev.attendance];
    for (const m of marks) {
      const nom = byNom.get(String(m.nominationId));
      if (!nom) return NextResponse.json({ error: "That nominee is not accepted for this window" }, { status: 422 });
      const memberId = String(nom.memberId ?? nom.nomineeId ?? "");
      const cover = coveringExemption(exemptions as never, memberId, ev.startsAt, ev.endsAt);
      const problem = markProblem(ev, m, cover, now);
      if (problem) return NextResponse.json({ error: `${nom.nomineeName ?? memberId}: ${problem}` }, { status: 422 });
      const judge = session.memberId ?? seat?.memberId ?? "";
      if (judge && (await conflictBetween(db, judge, memberId, { clubMates: false })).length) return NextResponse.json({ error: `${nom.nomineeName ?? memberId}: you have a conflict with this nominee, so someone else must mark them` }, { status: 403 });
      const mark: Mark = { nominationId: String(m.nominationId), memberId, status: m.status, ...(m.note ? { note: String(m.note).slice(0, 500) } : {}), ...(m.status === "excused" && cover ? { exemptionId: cover.exemptionId } : {}), by: session.userId, at: now.toISOString() };
      const i = next.findIndex((x) => x.nominationId === mark.nominationId);
      if (i >= 0) next[i] = mark; else next.push(mark);
    }
    await db.collection(EVENTS).updateOne({ eventId }, { $set: { attendance: next, updatedAt: now.toISOString() } });
    return NextResponse.json({ ok: true, attendance: next });
  }

  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (ev.status === "cancelled") return NextResponse.json({ error: "This session was cancelled" }, { status: 409 });

  if (b.action === "cancel") {
    const reason = String(b.reason ?? "").trim();
    if (reason.length < 10) return NextResponse.json({ error: "Say why it is cancelled (at least 10 characters)" }, { status: 400 });
    await db.collection(EVENTS).updateOne({ eventId }, { $set: { status: "cancelled", cancelReason: reason.slice(0, 300), updatedAt: now.toISOString() } });
    const noms = (await db.collection("rep_nominations").find({ windowId: ev.windowId, status: "accepted" }).toArray()) as Doc[];
    for (const n of noms) await notifyMember(db, String(n.memberId ?? n.nomineeId ?? ""), { key: `${eventId}:cancel:${n.nominationId}`, type: "selection-event", link: "/admin/nominate", clubId: n.clubId, title: `Cancelled: ${ev.title}`, message: reason });
    return NextResponse.json({ ok: true });
  }

  if (b.action === "update") {
    const merged = { title: b.title ?? ev.title, kind: ev.kind, startsAt: b.startsAt ?? ev.startsAt, endsAt: b.endsAt ?? ev.endsAt };
    const problems = validateEvent(merged);
    if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
    const set: Doc = { title: String(merged.title).trim().slice(0, 120), startsAt: new Date(String(merged.startsAt)).toISOString(), endsAt: new Date(String(merged.endsAt)).toISOString(), updatedAt: now.toISOString() };
    if (typeof b.compulsory === "boolean") set.compulsory = b.compulsory;
    if (typeof b.venue === "string") set.venue = b.venue.slice(0, 160);
    await db.collection(EVENTS).updateOne({ eventId }, { $set: set });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
export const PATCH = auditedRoute(PATCH_handler);
