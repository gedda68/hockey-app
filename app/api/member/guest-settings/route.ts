/**
 * GET → { onRegister, guestAvailable, associations }
 * PUT { guestAvailable: boolean } → whether other associations may offer me matches as a guest official.
 * Applies to every association whose official register I am on.
 */
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { getGuestSetting, setGuestSetting } from "@/lib/officiating/guestSettings";

async function who() {
  const session = await getSession();
  if (!session) return { ok: false, response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
  const db = await getDatabase();
  const me = await resolveSessionMemberId(db, session);
  if (!me) return { ok: false, response: NextResponse.json({ error: "No member profile on this account" }, { status: 400 }) } as const;
  return { ok: true, db, me } as const;
}

export async function GET(): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    return NextResponse.json(await getGuestSetting(w.db, w.me));
  } catch (e) {
    console.error("guest-settings GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function PUT_handler(request: NextRequest): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    const body = (await request.json().catch(() => ({}))) as { guestAvailable?: unknown };
    if (typeof body.guestAvailable !== "boolean") return NextResponse.json({ error: "guestAvailable must be true or false" }, { status: 400 });
    const n = await setGuestSetting(w.db, w.me, body.guestAvailable);
    if (!n) return NextResponse.json({ error: "You are not on an official register" }, { status: 404 });
    return NextResponse.json({ ok: true, guestAvailable: body.guestAvailable });
  } catch (e) {
    console.error("guest-settings PUT error:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

export const PUT = auditedRoute(PUT_handler);
