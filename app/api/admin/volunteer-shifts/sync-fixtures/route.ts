/**
 * POST /api/admin/volunteer-shifts/sync-fixtures   { dryRun?, clubId? }
 * Checks the club's automatically planned shifts against its home fixtures as they are now.
 *   moved      the match changed time or ground: the shift is updated and its volunteers are emailed
 *   cancelled  the match is off or on another day: the shift is cancelled and its volunteers are emailed
 *   missing    shifts the plan would add (use "Plan shifts from fixtures" to create them): reported only
 * dryRun only reports. Hand-made shifts (no autoKey) are never touched.
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email/client";
import { buildShiftChangedEmail } from "@/lib/email/templates/shiftChanged";
import { SHIFTS, SIGNUPS, coordinatedClub } from "@/lib/volunteers/access";
import { planShifts, type PlanTemplate } from "@/lib/volunteers/plan";
import { diffShifts, type ExistingShift } from "@/lib/volunteers/sync";
import { timeRange } from "@/lib/volunteers/logic";
import { todayInZone } from "@/lib/member/availability";

const OFFSET = "+10:00";
const MAX_EMAILS = 200;
const dayText = (date: string) => new Date(`${date}T00:00:00${OFFSET}`).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: "Australia/Brisbane" });

async function POST_handler(request: NextRequest): Promise<NextResponse> {
  const areaDenied = await areaGuard("volunteers", "POST");
  if (areaDenied) return areaDenied;
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const db = await getDatabase();
    const club = await coordinatedClub(session, db, body?.clubId);
    if (!club) return NextResponse.json({ error: "Volunteer shifts are managed by each club. Sign in as a club administrator or volunteer coordinator to manage them" }, { status: 403 });
    const today = todayInZone();

    const all = (await db.collection(SHIFTS).find({ clubId: club.clubId, autoKey: { $exists: true } }, { projection: { _id: 0 } }).limit(3000).toArray()) as unknown as (ExistingShift & { status: string; clubName?: string })[];
    const open = all.filter((s) => s.status === "open" && s.date >= today);
    if (!open.length) return NextResponse.json({ checked: 0, moved: [], cancelled: [], missing: 0, applied: false });
    const from = open.map((s) => s.date).sort()[0], to = open.map((s) => s.date).sort().at(-1)!;
    const templates: PlanTemplate[] = (["ground_setup", "canteen", "scoring"] as const).map((kind) => ({ kind, enabled: all.some((s) => s.kind === kind), slots: 1 }));

    const teams = await db.collection("teams").find({ clubId: club.clubId, status: { $ne: "archived" } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).limit(300).toArray();
    const nameOf = new Map(teams.map((t) => [String(t.teamId), String(t.displayName || t.name || "")]));
    const fixtures = await db.collection("league_fixtures").find(
      { homeTeamId: { $in: [...nameOf.keys()] }, scheduledStart: { $gte: new Date(`${from}T00:00:00${OFFSET}`).toISOString(), $lt: new Date(Date.parse(`${to}T00:00:00${OFFSET}`) + 86400000).toISOString() }, status: { $nin: ["cancelled", "postponed"] } },
      { projection: { fixtureId: 1, scheduledStart: 1, venueName: 1, homeTeamId: 1, awayTeamId: 1 } },
    ).sort({ scheduledStart: 1 }).limit(900).toArray();
    const awayIds = [...new Set(fixtures.map((f) => String(f.awayTeamId ?? "")).filter(Boolean))];
    const away = awayIds.length ? await db.collection("teams").find({ teamId: { $in: awayIds } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).toArray() : [];
    const awayName = new Map(away.map((t) => [String(t.teamId), String(t.displayName || t.name || "")]));

    const plan = planShifts(fixtures.map((f) => ({ fixtureId: String(f.fixtureId), startsAt: new Date(f.scheduledStart as string).toISOString(), venue: f.venueName ? String(f.venueName) : undefined, label: `${nameOf.get(String(f.homeTeamId)) ?? ""} v ${awayName.get(String(f.awayTeamId)) ?? "TBC"}`.trim() })), templates);
    const d = diffShifts(open, plan, new Set(all.map((s) => s.autoKey)), today);
    const summary = {
      checked: open.length, missing: d.missing.length,
      moved: d.moved.map((m) => ({ shiftId: m.shift.shiftId, label: m.shift.label, from: m.from, to: m.to })),
      cancelled: d.cancelled.map((s) => ({ shiftId: s.shiftId, label: s.label, date: s.date, startTime: s.startTime, endTime: s.endTime })),
    };
    if (body.dryRun === true) return NextResponse.json({ ...summary, applied: false });

    const now = new Date().toISOString();
    let emails = 0;
    const tell = async (shiftId: string, o: { label: string; kind: "moved" | "cancelled"; was: string; now?: string; location?: string }) => {
      const signups = await db.collection(SIGNUPS).find({ shiftId, status: { $in: ["confirmed", "swap_requested"] } }).limit(60).toArray();
      for (const su of signups) {
        if (emails >= MAX_EMAILS) return;
        const m = await db.collection("members").findOne({ memberId: su.memberId }, { projection: { personalInfo: 1, firstName: 1, contact: 1, notificationPrefs: 1 } });
        const to_ = String(m?.contact?.primaryEmail ?? m?.contact?.email ?? "").trim();
        if (!to_ || m?.notificationPrefs?.enabled === false) continue;
        const mail = buildShiftChangedEmail({ name: String(m?.personalInfo?.firstName ?? m?.firstName ?? ""), clubName: club.name, ...o });
        if ((await sendEmail({ to: to_, ...mail }).catch(() => ({ success: false }))).success) emails++;
      }
    };
    for (const m of d.moved) {
      await db.collection(SHIFTS).updateOne({ shiftId: m.shift.shiftId, clubId: club.clubId }, { $set: { date: m.to.date, startTime: m.to.startTime, endTime: m.to.endTime, ...(m.to.location ? { location: m.to.location } : {}), changedAt: now, changedReason: "match changed" } });
      await tell(m.shift.shiftId, { label: m.shift.label, kind: "moved", was: `${dayText(m.from.date)}, ${timeRange(m.from as never)}`, now: `${dayText(m.to.date)}, ${timeRange(m.to as never)}`, location: m.to.location });
    }
    for (const s of d.cancelled) {
      await db.collection(SHIFTS).updateOne({ shiftId: s.shiftId, clubId: club.clubId }, { $set: { status: "cancelled", cancelledAt: now, cancelReason: "match no longer on this day" } });
      await tell(s.shiftId, { label: s.label, kind: "cancelled", was: `${dayText(s.date)}, ${timeRange(s as never)}` });
    }
    return NextResponse.json({ ...summary, applied: true, emailed: emails });
  } catch (e) {
    console.error("shift sync error:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
