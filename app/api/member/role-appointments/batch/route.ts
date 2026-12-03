/**
 * POST /api/member/role-appointments/batch
 *   { termLabel: "AGM 2026", termEnd: "2027-10-30", appointments: [{ roleKey, memberId, teamIds?, ageGroups?, … }] }
 * The positions an AGM or committee meeting elected. Each person gets an invitation; their role starts when they
 * accept and ends on the term end date. Every row is checked like a single invitation, and one failing row doesn't
 * stop the others: the reply lists what happened to each.
 */
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { effectiveAccess } from "@/lib/access/memberAccess";
import { createAppointment } from "@/lib/access/createAppointment";
import { cleanTermEnd } from "@/lib/access/agm";

const MAX_ROWS = 60;

async function POST_handler(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const body = (await request.json().catch(() => null)) as { termLabel?: unknown; termEnd?: unknown; appointments?: unknown } | null;
    if (!body || !Array.isArray(body.appointments) || body.appointments.length === 0) return NextResponse.json({ error: "Add at least one appointment" }, { status: 400 });
    if (body.appointments.length > MAX_ROWS) return NextResponse.json({ error: `At most ${MAX_ROWS} appointments at a time` }, { status: 400 });
    const term = cleanTermEnd(body.termEnd);
    if (!term.ok) return NextResponse.json({ error: term.error }, { status: 400 });
    if (!term.value) return NextResponse.json({ error: "Choose when the term ends" }, { status: 400 });

    const db = await getDatabase();
    const access = await effectiveAccess(db, session);
    const me = await resolveSessionMemberId(db, session);
    const by = { access, isSuperAdmin: session.role === "super-admin", memberId: me, name: session.name };
    const termLabel = String(body.termLabel ?? "").trim().slice(0, 60);

    const results: { index: number; ok: boolean; memberId?: string; memberName?: string; roleKey?: string; error?: string }[] = [];
    for (const [index, row] of (body.appointments as Record<string, unknown>[]).entries()) {
      const r = await createAppointment(db, by, row ?? {}, { termLabel, expiresAt: String(body.termEnd).slice(0, 10) });
      results.push(r.ok
        ? { index, ok: true, memberId: r.appointment.memberId, memberName: r.appointment.memberName, roleKey: r.appointment.roleKey }
        : { index, ok: false, memberId: String((row as { memberId?: unknown })?.memberId ?? ""), roleKey: String((row as { roleKey?: unknown })?.roleKey ?? ""), error: r.error });
    }
    return NextResponse.json({ sent: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results });
  } catch (e) {
    console.error("role-appointments batch error:", e);
    return NextResponse.json({ error: "Failed to send invitations" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
