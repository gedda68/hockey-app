/**
 * GET /api/member/notification-preferences  → { prefs, live }   (live = channels that deliver today)
 * PUT /api/member/notification-preferences  → body is a partial { enabled?, levels?, categories? }; returns the saved prefs
 * Stored on the member (members.notificationPrefs). Always the signed-in member's own.
 */

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { applyPrefsPatch } from "@/lib/notifications/prefs";
import { liveChannels } from "@/lib/notifications/channels";
import { loadPrefs } from "@/lib/notifications/engine";

async function who(): Promise<{ memberId: string } | NextResponse> {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!session.memberId?.trim()) return NextResponse.json({ error: "No member profile on this account" }, { status: 400 });
  // Logins hold the member's Mongo _id; preferences live under the member's own memberId ("MBR-…").
  const memberId = await resolveSessionMemberId(await getDatabase(), session);
  return { memberId };
}

export async function GET(): Promise<NextResponse> {
  try {
    const w = await who();
    if (w instanceof NextResponse) return w;
    const { prefs } = await loadPrefs(await getDatabase(), w.memberId);
    return NextResponse.json({ prefs, live: liveChannels() });
  } catch (e) {
    console.error("notification-preferences GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function PUT_handler(request: NextRequest): Promise<NextResponse> {
  try {
    const w = await who();
    if (w instanceof NextResponse) return w;
    const patch = await request.json().catch(() => null);
    if (!patch || typeof patch !== "object") return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    const db = await getDatabase();
    const { prefs } = await loadPrefs(db, w.memberId);
    const next = applyPrefsPatch(prefs, patch);
    // Clear the refresh stamp so a switched-on category fills its inbox on the next look.
    await db.collection("members").updateOne({ memberId: w.memberId }, { $set: { notificationPrefs: next, notificationsRefreshedAt: null } });
    return NextResponse.json({ prefs: next, live: liveChannels() });
  } catch (e) {
    console.error("notification-preferences PUT error:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

export const PUT = auditedRoute(PUT_handler);
