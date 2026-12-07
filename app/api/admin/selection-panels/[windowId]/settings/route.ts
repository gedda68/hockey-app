// PATCH /api/admin/selection-panels/[windowId]/settings  { appealsEnabled?: boolean, feedbackEnabled?: boolean }
// Only the chair of the selection panel switches appeals and player feedback on or off for this squad.
// Appeals already lodged are still decided when appeals are switched off; the switch only stops new ones.
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { panelSeat } from "@/lib/selection/panelAccess";
import { settingsOf } from "@/lib/selection/feedback";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ windowId: string }> }) {
  const areaDenied = await areaGuard("teams", "PATCH");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { windowId } = await params;
  const b = (await request.json().catch(() => ({}))) as Doc;
  const db = (await clientPromise).db(dbName());
  const panel = (await db.collection("selection_panels").findOne({ windowId })) as Doc | null;
  const seat = panelSeat(session, panel);
  if (!panel || seat?.role !== "chair") return NextResponse.json({ error: "Only the chair of the selection panel can change this" }, { status: 403 });
  const set: Doc = {};
  if (typeof b.appealsEnabled === "boolean") set.appealsEnabled = b.appealsEnabled;
  if (typeof b.feedbackEnabled === "boolean") set.feedbackEnabled = b.feedbackEnabled;
  if (!Object.keys(set).length) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  const now = new Date().toISOString();
  await db.collection("selection_panels").updateOne({ windowId }, { $set: { ...set, updatedAt: now }, $push: { settingsLog: { ...set, by: session.userId, at: now } } } as never);
  return NextResponse.json({ ok: true, settings: settingsOf({ ...panel, ...set }) });
}
export const PATCH = auditedRoute(PATCH_handler);
