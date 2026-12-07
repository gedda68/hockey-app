// PATCH /api/admin/suspensions/[id]  { action: "lift" | "amend", reason, to? }
// Lifting or changing a suspension needs a written reason and is recorded as a step.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { IMPOSER_ROLES, transition, type Action } from "@/lib/suspensions/rules";
import { notifyMember } from "@/lib/exemptions/notify";

type Params = { params: Promise<{ id: string }> };

async function PATCH_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("incidents", "PATCH");
  if (areaDenied) return areaDenied;

  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!(IMPOSER_ROLES as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: Action; reason?: string; to?: string };
  if (body.action !== "lift" && body.action !== "amend") return NextResponse.json({ error: "Unknown action" }, { status: 400 });

  const db = (await clientPromise).db(dbName());
  const s = await db.collection("member_suspensions").findOne({ suspensionId: id });
  if (!s) return NextResponse.json({ error: "Suspension not found" }, { status: 404 });
  if (session.role !== "super-admin") {
    const g = await assertScopeMatch(session, "association", String(s.associationId));
    if (g) return g;
  }
  const isSubject = s.memberId === session.memberId || s.memberId === session.userId;
  const t = transition(s.status, body.action, { isSubject, reason: body.reason, to: body.to, from: s.from });
  if (!t.ok) return NextResponse.json({ error: t.error }, { status: 409 });

  const now = new Date().toISOString();
  const step = { action: body.action, by: session.userId, byName: session.name, at: now, reason: String(body.reason).trim(), ...(body.action === "amend" ? { to: body.to ?? null } : {}) };
  const set = body.action === "lift" ? { status: "lifted", liftedAt: now, liftedBy: session.userId } : { ...(body.to ? { to: body.to } : {}) };
  const unset = body.action === "amend" && !body.to ? { to: "" } : undefined;
  const res = await db.collection("member_suspensions").findOneAndUpdate(
    { suspensionId: id, status: "active" },
    { $set: { ...set, updatedAt: now }, ...(unset ? { $unset: unset } : {}), $push: { steps: step as never } },
    { returnDocument: "after" },
  );
  if (!res) return NextResponse.json({ error: "Someone else just changed this suspension. Reload and check." }, { status: 409 });
  await notifyMember(db, s.memberId, { key: `sus:${id}:${body.action}:${now}`, title: body.action === "lift" ? "Suspension lifted" : "Suspension changed", message: body.action === "lift" ? "Your suspension has been lifted." : `Your suspension was changed${body.to ? ` and now ends ${body.to.slice(0, 10)}` : " and now runs until lifted"}.`, clubId: s.clubId });
  return NextResponse.json({ ...res, _id: undefined });
}

export const PATCH = auditedRoute(PATCH_handler);
