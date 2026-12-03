/**
 * Role appointments.
 *   GET  ?box=inbox (default) → invitations sent to me (pending first)
 *        ?box=sent            → invitations I sent
 *        ?box=org             → everything in my organisation (needs Users & Roles read, or a legacy admin)
 *   POST { roleKey, memberId, teamIds?, ageGroups?, repSquadIds?, fixtureIds?, season?, expiresAt?, termLabel?, message? } → invite
 * The role itself is only created when the nominee accepts (see [id]/route.ts).
 */

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { effectiveAccess } from "@/lib/access/memberAccess";
import { getMatrixRole, codeAtLeast } from "@/lib/access/matrix";
import { createAppointment } from "@/lib/access/createAppointment";
import type { RoleAppointment } from "@/lib/access/appointments";

const COLLECTION = "role_appointments";

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const db = await getDatabase();
    const me = await resolveSessionMemberId(db, session);
    const box = new URL(request.url).searchParams.get("box") ?? "inbox";

    let filter: Record<string, unknown>;
    if (box === "sent") filter = { sentByMemberId: me };
    else if (box === "guardian") {
      // Invitations for children I can approve for.
      if (!me) return NextResponse.json({ appointments: [] });
      filter = { status: "pending", "guardianApproval.status": "pending", "guardianApproval.guardianIds": me };
    } else if (box === "org") {
      const access = await effectiveAccess(db, session);
      if (access.context.kind !== "org" || !(codeAtLeast(access.areas.usersRoles, "R") || access.synthetic)) {
        return NextResponse.json({ error: "Not permitted" }, { status: 403 });
      }
      filter = { orgType: access.context.orgType, orgId: access.context.orgId };
    } else {
      if (!me) return NextResponse.json({ appointments: [] });
      filter = { memberId: me };
    }

    const appointments = await db.collection(COLLECTION).find(filter, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(200).toArray();
    const withRole = (appointments as unknown as RoleAppointment[]).map((a) => ({ ...a, roleName: getMatrixRole(String(a.roleKey))?.name ?? a.roleKey, blueCardRequired: getMatrixRole(String(a.roleKey))?.blueCardRequired ?? false }));
    // Pending first.
    withRole.sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending"));
    return NextResponse.json({ appointments: withRole });
  } catch (e) {
    console.error("role-appointments GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });

    const db = await getDatabase();
    const access = await effectiveAccess(db, session);
    const me = await resolveSessionMemberId(db, session);
    const r = await createAppointment(db, { access, isSuperAdmin: session.role === "super-admin", memberId: me, name: session.name }, body as Record<string, unknown>);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ success: true, appointment: r.appointment }, { status: 201 });
  } catch (e) {
    console.error("role-appointments POST error:", e);
    return NextResponse.json({ error: "Failed to send invitation" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
