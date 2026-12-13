/**
 * GET /api/member/my-dues
 * What the signed-in person has coming up to pay: unpaid charges with their due dates and the next instalments on a payment plan.
 */
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { DEFAULT_DUE_DAYS, dayOf } from "@/lib/fees/overdue";
import { PLANS, loadSettings, toSumPayment } from "@/lib/fees/service";
import { upcomingDues } from "@/lib/home/dues";

export async function GET(): Promise<NextResponse> {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const db = await getDatabase();
    const me = await resolveSessionMemberId(db, session);
    if (!me) return NextResponse.json({ rows: [], overdueCents: 0, nextSevenDaysCents: 0, totalCents: 0 });
    const [pays, plans] = await Promise.all([
      db.collection("payments").find({ memberId: me, status: "pending" }).limit(200).toArray(),
      db.collection(PLANS).find({ memberId: me, status: "active" }).limit(10).toArray(),
    ]);
    const clubs = [...new Set(pays.map((p) => String(p.clubId ?? "")).filter(Boolean))];
    const days = new Map<string, number>();
    for (const c of clubs) days.set(c, (await loadSettings(db, c).catch(() => null))?.dueDays ?? DEFAULT_DUE_DAYS);
    const today = dayOf(new Date().toISOString());
    // Due-day terms differ per club, so work each club's charges out on its own terms, then merge.
    const label = (p: Record<string, any>) => String(p.description ?? p.name ?? p.lineItems?.[0]?.description ?? "Fees"); // eslint-disable-line @typescript-eslint/no-explicit-any
    const parts = (clubs.length ? clubs : [""]).map((c) => upcomingDues(pays.filter((p) => String(p.clubId ?? "") === c).map((p) => ({ ...toSumPayment(p), label: label(p) })), [], today, days.get(c) ?? DEFAULT_DUE_DAYS, 50));
    const planView = upcomingDues([], plans.map((p) => ({ planId: String(p.planId), status: String(p.status), instalments: p.instalments ?? [] })), today, DEFAULT_DUE_DAYS, 50);
    const all = [...parts, planView];
    const rows = all.flatMap((v) => v.rows).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.key.localeCompare(b.key));
    const sum = (k: "overdueCents" | "nextSevenDaysCents" | "totalCents") => all.reduce((s, v) => s + v[k], 0);
    return NextResponse.json({ rows: rows.slice(0, 8), overdueCents: sum("overdueCents"), nextSevenDaysCents: sum("nextSevenDaysCents"), totalCents: sum("totalCents") });
  } catch (e) {
    console.error("my-dues GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}
