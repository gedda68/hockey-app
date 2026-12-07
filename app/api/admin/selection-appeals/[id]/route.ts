// PATCH /api/admin/selection-appeals/[id]
//   { action: "decide", outcome: "upheld"|"dismissed", reason, remedy? }  someone uninvolved in the selection
//   { action: "withdraw" }                                               the person who lodged it
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { adminGuard, loadWindow } from "@/lib/selection/panelAccess";
import { conflictBetween } from "@/lib/selection/conflictFacts";
import { isOpen, reviewerProblem, validateDecision, type Appeal } from "@/lib/selection/appeals";
import { notifyMember } from "@/lib/exemptions/notify";
import { APPEALS } from "../route";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const areaDenied = await areaGuard("teams", "PATCH");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await params;
  const b = (await request.json().catch(() => ({}))) as Doc;
  const db = (await clientPromise).db(dbName());
  const a = (await db.collection(APPEALS).findOne({ appealId: id })) as unknown as Appeal | null;
  if (!a) return NextResponse.json({ error: "Appeal not found" }, { status: 404 });
  if (!isOpen(a.status)) return NextResponse.json({ error: "This appeal has already been dealt with" }, { status: 409 });
  const now = new Date().toISOString();
  const step = (action: string, note?: string) => ({ action, by: session.userId, ...(session.name ? { byName: session.name } : {}), at: now, ...(note ? { note: note.slice(0, 500) } : {}) });

  if (b.action === "withdraw") {
    if (a.lodgedBy !== session.userId) return NextResponse.json({ error: "Only the person who lodged it can withdraw it" }, { status: 403 });
    await db.collection(APPEALS).updateOne({ appealId: id }, { $set: { status: "withdrawn", updatedAt: now }, $push: { steps: step("withdrawn") } } as never);
    return NextResponse.json({ ok: true });
  }
  if (b.action !== "decide") return NextResponse.json({ error: "Unknown action" }, { status: 400 });

  const win = await loadWindow(db, a.windowId);
  if (!win) return NextResponse.json({ error: "Window not found" }, { status: 404 });
  const denied = await adminGuard(session, win);
  if (denied) return denied;
  const problems = validateDecision(b);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  const panel = (await db.collection("selection_panels").findOne({ windowId: a.windowId })) as Doc | null;
  const conflicts = session.memberId ? await conflictBetween(db, session.memberId, a.memberId, { clubMates: false }) : [];
  const block = reviewerProblem({ userId: session.userId, memberId: session.memberId ?? undefined }, a, {
    panelMemberIds: ((panel?.members ?? []) as Doc[]).map((m) => String(m.memberId)), finalisedBy: win.finalisedBy, ratifiedBy: win.ratifiedBy, conflicted: conflicts.length > 0,
  });
  if (block) return NextResponse.json({ error: block }, { status: 403 });

  const decision = { outcome: b.outcome, reason: String(b.reason).trim().slice(0, 2000), ...(b.remedy ? { remedy: String(b.remedy).slice(0, 1000) } : {}), by: session.userId, ...(session.name ? { byName: session.name } : {}), at: now };
  await db.collection(APPEALS).updateOne({ appealId: id }, { $set: { status: b.outcome, decision, updatedAt: now }, $push: { steps: step(String(b.outcome), decision.reason) } } as never);
  const text = b.outcome === "upheld" ? `Your appeal was upheld. ${decision.remedy ?? ""}` : "Your appeal was not upheld.";
  await notifyMember(db, a.memberId, { key: `${id}:decided`, type: "selection-appeal", link: "/admin/selection-appeals", clubId: a.clubId, title: `Appeal decision: ${win.title}`, message: `${text} Reasons: ${decision.reason}` });
  if (b.outcome === "upheld") {
    await db.collection("nomination_windows").updateOne({ windowId: a.windowId }, { $set: { appealUpheldAt: now, updatedAt: now } });
    const chair = ((panel?.members ?? []) as Doc[]).find((m) => m.role === "chair");
    if (chair?.memberId) await notifyMember(db, String(chair.memberId), { key: `${id}:chair`, type: "selection-appeal", link: "/admin/selection-panel", title: `Appeal upheld: ${win.title}`, message: `${a.memberName ?? "A player"}'s appeal was upheld. ${decision.remedy ?? ""}` });
  }
  return NextResponse.json({ ok: true, decision });
}
export const PATCH = auditedRoute(PATCH_handler);
