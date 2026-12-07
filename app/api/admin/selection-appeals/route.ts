// /api/admin/selection-appeals
//   GET  ?view=mine            my nominations I can appeal, and my appeals (a parent sees their children's)
//   GET  ?windowId=            appeals for a window (administrators of that organisation)
//   POST { nominationId, ground, statement }   lodge an appeal
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { adminGuard, loadWindow } from "@/lib/selection/panelAccess";
import { childrenOf, guardianIdsFor } from "@/lib/access/guardians";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { appealProblem, deadline, newAppealId, validateLodge, type Appeal, type Ground } from "@/lib/selection/appeals";
import { settingsOf } from "@/lib/selection/feedback";
import { notifyMember } from "@/lib/exemptions/notify";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const APPEALS = "selection_appeals";
const strip = (d: Doc) => { const { _id, ...rest } = d; void _id; return rest; };

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const sp = new URL(request.url).searchParams;
  const db = (await clientPromise).db(dbName());

  if (sp.get("windowId")) {
    const win = await loadWindow(db, sp.get("windowId")!);
    if (!win) return NextResponse.json({ error: "Window not found" }, { status: 404 });
    const denied = await adminGuard(session, win);
    if (denied) return denied;
    const rows = await db.collection(APPEALS).find({ windowId: win.windowId }).sort({ createdAt: -1 }).toArray();
    return NextResponse.json({ window: { windowId: win.windowId, title: win.title }, appeals: rows.map(strip) });
  }

  const me = await resolveSessionMemberId(db, session);
  if (!me) return NextResponse.json({ appeals: [], eligible: [] });
  const kids = (await childrenOf(db, me)).map((k: Doc) => String(k.memberId));
  const ids = [me, ...kids];
  const appeals = (await db.collection(APPEALS).find({ memberId: { $in: ids } }).sort({ createdAt: -1 }).toArray()).map(strip) as unknown as Appeal[];
  const noms = (await db.collection("rep_nominations").find({ $or: [{ memberId: { $in: ids } }, { nomineeId: { $in: ids } }] }).toArray()) as Doc[];
  const eligible: Doc[] = [];
  for (const n of noms) {
    const win = await loadWindow(db, String(n.windowId));
    if (!win || win.category !== "rep-team") continue;
    const mine = appeals.filter((a) => a.nominationId === n.nominationId);
    const pnl = (await db.collection("selection_panels").findOne({ windowId: win.windowId })) as Doc | null;
    if (appealProblem(win as never, n as never, mine, new Date(), settingsOf(pnl).appealsEnabled) === null) eligible.push({ nominationId: n.nominationId, nomineeName: n.nomineeName, windowTitle: win.title, closes: deadline(String(win.publishedAt ?? win.updatedAt ?? new Date().toISOString())) });
  }
  return NextResponse.json({ appeals, eligible });
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("teams", "POST");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as Doc;
  const problems = validateLodge(b);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const me = await resolveSessionMemberId(db, session);
  const nom = (await db.collection("rep_nominations").findOne({ nominationId: String(b.nominationId ?? "") })) as Doc | null;
  if (!me || !nom) return NextResponse.json({ error: "Nomination not found" }, { status: 404 });
  const nomineeId = String(nom.memberId ?? nom.nomineeId ?? "");
  const nominee = (await db.collection("members").findOne({ memberId: nomineeId })) as Doc | null;
  const guardians = nominee ? await guardianIdsFor(db, nominee) : [];
  if (me !== nomineeId && !guardians.includes(me)) return NextResponse.json({ error: "Only the player, or their parent or guardian, can appeal" }, { status: 403 });
  const win = await loadWindow(db, String(nom.windowId));
  if (!win) return NextResponse.json({ error: "Window not found" }, { status: 404 });
  const existing = (await db.collection(APPEALS).find({ nominationId: nom.nominationId }).toArray()) as unknown as Appeal[];
  const pnl = (await db.collection("selection_panels").findOne({ windowId: win.windowId })) as Doc | null;
  const problem = appealProblem(win as never, nom as never, existing, new Date(), settingsOf(pnl).appealsEnabled);
  if (problem) return NextResponse.json({ error: problem }, { status: 409 });
  const now = new Date().toISOString();
  const appeal: Appeal = {
    appealId: newAppealId(), windowId: win.windowId, nominationId: nom.nominationId, memberId: nomineeId, memberName: nom.nomineeName, clubId: nom.clubId,
    scopeType: win.scopeType, scopeId: win.scopeId, ground: b.ground as Ground, statement: String(b.statement).trim().slice(0, 3000), status: "lodged",
    lodgedBy: session.userId, ...(session.name ? { lodgedByName: session.name } : {}), steps: [{ action: "lodged", by: session.userId, at: now }], createdAt: now, updatedAt: now,
  };
  await db.collection(APPEALS).insertOne({ ...appeal });
  await notifyMember(db, me, { key: `${appeal.appealId}:lodged`, type: "selection-appeal", link: "/admin/selection-appeals", clubId: nom.clubId, title: "Appeal received", message: `Your appeal about ${win.title} was lodged. Someone who wasn't involved in the selection will decide it.` });
  return NextResponse.json({ appeal }, { status: 201 });
}
export const POST = auditedRoute(POST_handler);
