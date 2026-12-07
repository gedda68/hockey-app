// GET/PUT sign-in settings (idle time-out 1-60 minutes, junior login age). Super admin only to change.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getAuthSettings, saveAuthSettings } from "@/lib/auth/authSettings";
import { requireAccountAdmin } from "@/lib/auth/accountServer";
import { logAuthEvent } from "@/lib/auth/authEvents";

export async function GET() {
  const db = await getDatabase();
  const ctx = await requireAccountAdmin(db);
  if (ctx instanceof NextResponse) return ctx;
  return NextResponse.json({ settings: await getAuthSettings(db), canEdit: ctx.actor.role === "super-admin" });
}

export async function PUT(request: NextRequest) {
  const db = await getDatabase();
  const ctx = await requireAccountAdmin(db);
  if (ctx instanceof NextResponse) return ctx;
  if (ctx.actor.role !== "super-admin") return NextResponse.json({ error: "Only a super admin can change these settings." }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const before = await getAuthSettings(db);
  const settings = await saveAuthSettings(db, { idleMinutes: body.idleMinutes, juniorLoginAge: body.juniorLoginAge, sessionHours: body.sessionHours, allowRemember: body.allowRemember, rememberDays: body.rememberDays, twoStepForAdmins: body.twoStepForAdmins }, ctx.actor.userId);
  await logAuthEvent(db, "settings_change", { actor: ctx.actor, detail: { before, after: settings } });
  return NextResponse.json({ settings });
}
