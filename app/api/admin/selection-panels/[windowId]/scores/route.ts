// POST /api/admin/selection-panels/[windowId]/scores
//   { nominationId, score: 1-10, comment? }   score a nominee (panel members only, window closed)
//   { nominationId, declareConflict: true, comment? }   say you can't judge this nominee
// A panel member with a conflict (own child, relative, household, club-mate) can't score that nominee.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { validScore, SCORE_MIN, SCORE_MAX } from "@/lib/selection/panel";
import { loadWindow, panelSeat } from "@/lib/selection/panelAccess";
import { conflictBetween } from "@/lib/selection/conflictFacts";

type Params = { params: Promise<{ windowId: string }> };

async function POST_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("teams", "POST");
  if (areaDenied) return areaDenied;

  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { windowId } = await params;
  const body = (await request.json().catch(() => ({}))) as { nominationId?: string; score?: unknown; comment?: string; declareConflict?: boolean };

  const db = (await clientPromise).db(dbName());
  const win = await loadWindow(db, windowId);
  if (!win) return NextResponse.json({ error: "Window not found" }, { status: 404 });
  const panel = await db.collection("selection_panels").findOne({ windowId });
  const seat = panelSeat(session, panel);
  if (!seat) return NextResponse.json({ error: "You are not on this selection panel" }, { status: 403 });
  if (win.status !== "closed") return NextResponse.json({ error: "Scoring is open only after nominations have closed and before the squad is finalised" }, { status: 409 });

  const nom = await db.collection("rep_nominations").findOne({ windowId, nominationId: body.nominationId });
  if (!nom || ["withdrawn", "rejected"].includes(nom.status)) return NextResponse.json({ error: "Nomination not found" }, { status: 404 });

  const key = { windowId, nominationId: String(nom.nominationId), panelMemberId: seat.memberId };
  const now = new Date().toISOString();
  if (body.declareConflict) {
    await db.collection("selection_scores").updateOne(key, { $set: { declaredConflict: true, comment: (body.comment ?? "").trim(), scoredAt: now }, $unset: { score: "" } }, { upsert: true });
    return NextResponse.json({ ok: true, declared: true });
  }

  const why = await conflictBetween(db, seat.memberId, String(nom.memberId ?? nom.nomineeId ?? ""), { clubMates: true });
  const declared = await db.collection("selection_scores").findOne({ ...key, declaredConflict: true });
  if (why.length || declared) return NextResponse.json({ error: `You can't score this nominee: ${why.join(", ") || "you declared a conflict"}`, conflict: why }, { status: 403 });
  if (!validScore(body.score)) return NextResponse.json({ error: `Score must be a whole number from ${SCORE_MIN} to ${SCORE_MAX}` }, { status: 422 });

  await db.collection("selection_scores").updateOne(key, { $set: { score: body.score, comment: (body.comment ?? "").trim(), scoredAt: now } }, { upsert: true });
  return NextResponse.json({ ok: true });
}

export const POST = auditedRoute(POST_handler);
