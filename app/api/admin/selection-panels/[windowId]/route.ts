// GET /api/admin/selection-panels/[windowId]  panel + nominees with this person's own scores, conflicts, exemptions, eligibility
// PUT /api/admin/selection-panels/[windowId]  { members: [{memberId, role}], quorum }   organisation administrators only
//
// Until the squad is finalised a panel member sees only their own scores (so scores aren't anchored by each other);
// the chair and administrators see all.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { validatePanel, summarise, type PanelMember, type ScoreRow } from "@/lib/selection/panel";
import { loadWindow, adminGuard, panelSeat } from "@/lib/selection/panelAccess";
import { settingsOf } from "@/lib/selection/feedback";
import { conflictBetween } from "@/lib/selection/conflictFacts";
import { evaluateEligibility } from "@/lib/nominations/evaluateEligibility";
import { loadEligibilityFacts } from "@/lib/nominations/eligibilityFacts";
import { notifyMember } from "@/lib/exemptions/notify";
import type { NominationWindow } from "@/types/nominations";

type Params = { params: Promise<{ windowId: string }> };
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function PUT_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("teams", "PUT");
  if (areaDenied) return areaDenied;

  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { windowId } = await params;
  const db = (await clientPromise).db(dbName());
  const win = await loadWindow(db, windowId);
  if (!win) return NextResponse.json({ error: "Window not found" }, { status: 404 });
  if (win.category !== "rep-team") return NextResponse.json({ error: "Selection panels are for rep-team windows" }, { status: 409 });
  const denied = await adminGuard(session, win);
  if (denied) return denied;
  if (["finalised", "ratified", "published"].includes(win.status)) return NextResponse.json({ error: "The squad is already finalised; the panel can't change" }, { status: 409 });

  const body = (await request.json().catch(() => ({}))) as { members?: { memberId: string; role: string }[]; quorum?: number };
  const members = (body.members ?? []).map((m) => ({ memberId: String(m.memberId ?? "").trim(), role: m.role === "chair" ? "chair" : "member" })) as PanelMember[];
  const problems = validatePanel(members, Number(body.quorum));
  if (problems.length) return NextResponse.json({ error: problems.join(". "), problems }, { status: 422 });

  const found = await db.collection("members").find({ memberId: { $in: members.map((m) => m.memberId) } }, { projection: { memberId: 1, personalInfo: 1 } }).toArray();
  const names = new Map(found.map((m) => [String(m.memberId), `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim()]));
  const missing = members.filter((m) => !names.has(m.memberId)).map((m) => m.memberId);
  if (missing.length) return NextResponse.json({ error: `Unknown member(s): ${missing.join(", ")}` }, { status: 422 });

  const before = await db.collection("selection_panels").findOne({ windowId });
  const now = new Date().toISOString();
  const panel = {
    windowId, scopeType: win.scopeType, scopeId: win.scopeId, quorum: Number(body.quorum),
    members: members.map((m) => ({ ...m, name: names.get(m.memberId) })),
    updatedBy: session.userId, updatedAt: now, createdBy: before?.createdBy ?? session.userId, createdAt: before?.createdAt ?? now,
  };
  await db.collection("selection_panels").updateOne({ windowId }, { $set: panel }, { upsert: true });

  const known = new Set((before?.members ?? []).map((m: Doc) => m.memberId));
  for (const m of panel.members) {
    if (!known.has(m.memberId)) await notifyMember(db, m.memberId, { key: `panel:${windowId}`, title: "Selection panel", message: `You have been appointed to the ${win.ageGroup ?? win.title} selection panel${m.role === "chair" ? " as chair" : ""}.` });
  }
  return NextResponse.json({ panel });
}

async function GET_handler(request: NextRequest, { params }: Params) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { windowId } = await params;
  const db = (await clientPromise).db(dbName());
  const win = await loadWindow(db, windowId);
  if (!win) return NextResponse.json({ error: "Window not found" }, { status: 404 });
  const panel = (await db.collection("selection_panels").findOne({ windowId })) as Doc | null;
  const seat = panelSeat(session, panel);
  const admin = !(await adminGuard(session, win));
  if (!seat && !admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!panel) return NextResponse.json({ window: { windowId, title: win.title, status: win.status }, panel: null, nominees: [] });

  const noms = await db.collection("rep_nominations").find({ windowId, status: { $nin: ["withdrawn", "rejected"] } }).toArray();
  const scores = (await db.collection("selection_scores").find({ windowId }).toArray()) as unknown as (ScoreRow & Doc)[];
  const declared = new Set<string>(scores.filter((s) => s.declaredConflict).map((s) => `${s.panelMemberId}:${s.nominationId}`));
  const exemptions = await db.collection("selection_exemptions").find({ windowId, status: { $in: ["approved", "appeal-upheld"] } }).toArray();

  // Conflicts between each panel member and each nominee (club-mates count on a panel).
  const conflicts = new Set<string>(declared);
  const mine = new Map<string, string[]>();
  for (const n of noms) {
    const nomineeId = String(n.memberId ?? n.nomineeId ?? "");
    for (const pm of panel.members as PanelMember[]) {
      const why = await conflictBetween(db, pm.memberId, nomineeId, { clubMates: true });
      if (why.length) { conflicts.add(`${pm.memberId}:${n.nominationId}`); if (seat && pm.memberId === seat.memberId) mine.set(String(n.nominationId), why); }
    }
  }
  const sees = (s: ScoreRow) => seat?.role === "chair" || admin || s.panelMemberId === seat?.memberId || ["finalised", "ratified", "published"].includes(win.status);
  const summaries = summarise(noms.map((n) => String(n.nominationId)), scores, conflicts, panel.quorum);

  const nominees = [];
  for (const n of noms) {
    const loaded = n.nomineeId && (n.nomineeType === "user" || n.nomineeType === "member") ? await loadEligibilityFacts(db, win as unknown as NominationWindow, n.nomineeType, String(n.nomineeId)) : null;
    const elig = loaded ? evaluateEligibility(win as unknown as NominationWindow, loaded.facts, "decide") : null;
    const sum = summaries.find((s) => s.nominationId === n.nominationId);
    nominees.push({
      nominationId: n.nominationId, name: n.nomineeName ?? n.memberName, status: n.status, clubName: n.clubName,
      myScore: scores.find((s) => s.nominationId === n.nominationId && s.panelMemberId === seat?.memberId)?.score ?? null,
      myConflict: mine.get(String(n.nominationId)) ?? [],
      eligible: elig?.eligible ?? null, blocks: elig?.blocks ?? [], warnings: elig?.warnings ?? [],
      exemptions: exemptions.filter((e) => e.memberId === (n.memberId ?? n.nomineeId)).map((e) => ({ reasonLabel: e.reasonLabel, from: e.from, to: e.to })),
      scores: scores.filter((s) => s.nominationId === n.nominationId && sees(s)).map((s) => ({ panelMemberId: s.panelMemberId, score: s.score, comment: s.comment, conflicted: conflicts.has(`${s.panelMemberId}:${n.nominationId}`) })),
      ...(seat?.role === "chair" || admin || ["finalised", "ratified", "published"].includes(win.status) ? { average: sum?.average, scorers: sum?.scorers, quorumMet: sum?.quorumMet } : { scorers: sum?.scorers }),
      squadOrder: n.squadOrder, isShadow: !!n.isShadow, isReserve: !!n.isReserve, loanedFrom: n.loan?.fromAssociationName || (n.loan ? "another association" : null),
    });
  }
  return NextResponse.json({ window: { windowId, title: win.title, status: win.status, finalisedBy: win.finalisedBy, ratifiedBy: win.ratifiedBy }, panel, settings: settingsOf(panel), seat: seat ?? null, nominees });
}

export const PUT = auditedRoute(PUT_handler);
export const GET = GET_handler;
