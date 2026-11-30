// lib/selection/panelAccess.ts — loading a window's panel and who the signed-in person is on it.
import { NextResponse } from "next/server";
import type { Db } from "mongodb";
import type { SessionData } from "@/lib/auth/session";
import { DECIDER_ROLES } from "@/lib/nominations/decisionScope";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import type { PanelMember } from "@/lib/selection/panel";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function loadWindow(db: Db, windowId: string): Promise<Doc | null> {
  return (await db.collection("nomination_windows").findOne({ windowId })) as Doc | null;
}

/** Administrators of the window's organisation (not just anyone with a selector role). */
export async function adminGuard(s: SessionData, win: Doc): Promise<NextResponse | null> {
  if (!(DECIDER_ROLES as readonly string[]).includes(s.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (s.role === "super-admin") return null;
  return assertScopeMatch(s, win.scopeType, win.scopeId);
}

export function panelSeat(s: SessionData, panel: Doc | null): PanelMember | undefined {
  const members = (panel?.members ?? []) as PanelMember[];
  return members.find((m) => (!!s.memberId && m.memberId === s.memberId) || m.memberId === s.userId);
}
