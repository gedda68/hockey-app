// /api/admin/selection-feedback
//   GET ?view=mine          feedback for me or my children, only for published squads where the chair switched feedback on
//   GET ?windowId=          the panel and window administrators: who isn't selected, and feedback written so far
//   PUT { windowId, nominationId, text }   chair or a panel member writes (or edits) feedback for an unselected player
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { adminGuard, loadWindow, panelSeat } from "@/lib/selection/panelAccess";
import { childrenOf } from "@/lib/access/guardians";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { conflictBetween } from "@/lib/selection/conflictFacts";
import { feedbackWriteProblem, settingsOf, validateFeedback, visibleToPlayer } from "@/lib/selection/feedback";
import { notifyMember } from "@/lib/exemptions/notify";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const COL = "selection_feedback";
const strip = (d: Doc) => { const { _id, ...rest } = d; void _id; return rest; };

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const sp = new URL(request.url).searchParams;
  const db = (await clientPromise).db(dbName());

  if (sp.get("windowId")) {
    const win = await loadWindow(db, sp.get("windowId")!);
    if (!win) return NextResponse.json({ error: "Window not found" }, { status: 404 });
    const panel = (await db.collection("selection_panels").findOne({ windowId: win.windowId })) as Doc | null;
    if (!panelSeat(session, panel) && (await adminGuard(session, win))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const noms = (await db.collection("rep_nominations").find({ windowId: win.windowId, status: { $in: ["accepted", "rejected", "declined"] } }).toArray()) as Doc[];
    const written = (await db.collection(COL).find({ windowId: win.windowId }).toArray()).map(strip);
    return NextResponse.json({ settings: settingsOf(panel), unselected: noms.filter((n) => n.squadOrder == null).map((n) => ({ nominationId: n.nominationId, name: n.nomineeName, status: n.status })), feedback: written });
  }

  const me = await resolveSessionMemberId(db, session);
  if (!me) return NextResponse.json({ feedback: [] });
  const ids = [me, ...(await childrenOf(db, me)).map((k: Doc) => String(k.memberId))];
  const rows = (await db.collection(COL).find({ memberId: { $in: ids } }).toArray()) as Doc[];
  const out: Doc[] = [];
  for (const r of rows) {
    const win = await loadWindow(db, r.windowId);
    const panel = (await db.collection("selection_panels").findOne({ windowId: r.windowId })) as Doc | null;
    if (win && visibleToPlayer(settingsOf(panel), win as never)) out.push({ windowTitle: win.title, memberId: r.memberId, text: r.text, updatedAt: r.updatedAt });
  }
  return NextResponse.json({ feedback: out });
}

async function PUT_handler(request: NextRequest) {
  const areaDenied = await areaGuard("teams", "PUT");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as Doc;
  const db = (await clientPromise).db(dbName());
  const win = typeof b.windowId === "string" ? await loadWindow(db, b.windowId) : null;
  const panel = win ? ((await db.collection("selection_panels").findOne({ windowId: win.windowId })) as Doc | null) : null;
  const seat = panelSeat(session, panel);
  if (!win || !seat) return NextResponse.json({ error: "Only a member of the selection panel can write feedback" }, { status: 403 });
  const nom = (await db.collection("rep_nominations").findOne({ windowId: win.windowId, nominationId: String(b.nominationId ?? "") })) as Doc | null;
  if (!nom) return NextResponse.json({ error: "Nomination not found" }, { status: 404 });
  const settings = settingsOf(panel);
  const problem = feedbackWriteProblem(settings, win as never, nom as never) ?? validateFeedback(b.text);
  if (problem) return NextResponse.json({ error: problem }, { status: 409 });
  const memberId = String(nom.memberId ?? nom.nomineeId ?? "");
  if ((await conflictBetween(db, seat.memberId, memberId, { clubMates: true })).length) return NextResponse.json({ error: "You have a conflict with this player, so another panel member must write their feedback" }, { status: 403 });
  const now = new Date().toISOString();
  await db.collection(COL).updateOne({ windowId: win.windowId, nominationId: nom.nominationId }, { $set: { windowId: win.windowId, nominationId: nom.nominationId, memberId, text: String(b.text).trim(), by: session.userId, ...(session.name ? { byName: session.name } : {}), updatedAt: now } }, { upsert: true });
  if (win.status === "published") await notifyMember(db, memberId, { key: `fb:${win.windowId}:${nom.nominationId}`, type: "selection-feedback", link: "/admin/selection-appeals", clubId: nom.clubId, title: `Feedback: ${win.title}`, message: "The selection panel has left feedback for you." });
  return NextResponse.json({ ok: true });
}
export const PUT = auditedRoute(PUT_handler);
