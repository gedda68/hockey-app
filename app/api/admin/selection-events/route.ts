// /api/admin/selection-events
//   GET  ?windowId=  sessions for a nomination window, with each nominee's attendance summary
//   POST            schedule a trial, training session or camp; accepted nominees are told
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { adminGuard, loadWindow, panelSeat } from "@/lib/selection/panelAccess";
import { KIND_LABEL, coveringExemption, newEventId, summarise, validateEvent, type Kind, type SelEvent } from "@/lib/selection/events";
import { notifyMember } from "@/lib/exemptions/notify";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const EVENTS = "selection_events";

const strip = (d: Doc) => { const { _id, ...rest } = d; void _id; return rest; };

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const windowId = new URL(request.url).searchParams.get("windowId") ?? "";
  const db = (await clientPromise).db(dbName());
  const win = windowId ? await loadWindow(db, windowId) : null;
  if (!win) return NextResponse.json({ error: "Window not found" }, { status: 404 });
  const panel = (await db.collection("selection_panels").findOne({ windowId })) as Doc | null;
  const admin = (await adminGuard(session, win)) === null;
  const onPanel = !!panelSeat(session, panel);
  if (!admin && !onPanel) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const events = (await db.collection(EVENTS).find({ windowId }).sort({ startsAt: 1 }).toArray()).map(strip) as unknown as SelEvent[];
  const noms = (await db.collection("rep_nominations").find({ windowId, status: "accepted" }).toArray()) as Doc[];
  const exemptions = (await db.collection("selection_exemptions").find({ windowId, status: { $in: ["approved", "appeal-upheld"] } }).toArray()) as Doc[];
  const covered: Record<string, string> = {};
  for (const e of events) for (const n of noms) {
    const c = coveringExemption(exemptions as never, String(n.memberId ?? n.nomineeId ?? ""), e.startsAt, e.endsAt);
    if (c) covered[`${e.eventId}:${n.nominationId}`] = c.exemptionId;
  }
  return NextResponse.json({
    covered,
    window: { windowId, title: win.title, status: win.status },
    canManage: admin,
    events,
    nominees: noms.map((n) => ({ nominationId: n.nominationId, memberId: String(n.memberId ?? n.nomineeId ?? ""), name: n.nomineeName ?? n.nominationId })),
    summaries: summarise(noms.map((n) => String(n.nominationId)), events),
  });
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("teams", "POST");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const db = (await clientPromise).db(dbName());
  const win = typeof b.windowId === "string" ? await loadWindow(db, b.windowId) : null;
  if (!win) return NextResponse.json({ error: "Window not found" }, { status: 404 });
  const denied = await adminGuard(session, win);
  if (denied) return denied;
  if (["ratified", "published"].includes(win.status)) return NextResponse.json({ error: "The squad is already ratified" }, { status: 409 });
  const problems = validateEvent(b as never);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  const now = new Date().toISOString();
  const ev: SelEvent = {
    eventId: newEventId(), windowId: win.windowId, kind: b.kind as Kind, title: String(b.title).trim().slice(0, 120),
    startsAt: new Date(String(b.startsAt)).toISOString(), endsAt: new Date(String(b.endsAt)).toISOString(),
    ...(b.venue ? { venue: String(b.venue).slice(0, 160) } : {}), ...(b.notes ? { notes: String(b.notes).slice(0, 1000) } : {}),
    compulsory: b.compulsory === true, status: "scheduled", attendance: [], createdBy: session.userId, createdAt: now, updatedAt: now,
  };
  await db.collection(EVENTS).insertOne({ ...ev });
  const noms = (await db.collection("rep_nominations").find({ windowId: win.windowId, status: "accepted" }).toArray()) as Doc[];
  const when = new Date(ev.startsAt).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Australia/Brisbane" });
  for (const n of noms) {
    await notifyMember(db, String(n.memberId ?? n.nomineeId ?? ""), {
      key: `${ev.eventId}:${n.nominationId}`, type: "selection-event", link: "/admin/nominate", clubId: n.clubId,
      title: `${KIND_LABEL[ev.kind]}: ${ev.title}`,
      message: `${when}${ev.venue ? ` at ${ev.venue}` : ""}.${ev.compulsory ? " Attendance is compulsory. If you can't attend, lodge an exemption request." : ""}`,
    });
  }
  return NextResponse.json({ event: ev, notified: noms.length }, { status: 201 });
}
export const POST = auditedRoute(POST_handler);
