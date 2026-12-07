// PATCH /api/admin/exemptions/[id]  { action, reason? }
//   approve | decline | second-accept | second-decline   (reviewers; decline needs a written reason)
//   withdraw | appeal                                    (the person who asked)
//   uphold-appeal | dismiss-appeal                       (a reviewer who did not decline it)
// GET   /api/admin/exemptions/[id]  full request (requester and reviewers only)

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { transition, retainUntil, isInEffect, type Action, type Status, type Step, type Reason } from "@/lib/exemptions/rules";
import { reviewerGuard, isRequester } from "@/lib/exemptions/access";
import { notifyMember } from "@/lib/exemptions/notify";

type Params = { params: Promise<{ id: string }> };
const ACTIONS: Action[] = ["approve", "decline", "second-accept", "second-decline", "withdraw", "appeal", "uphold-appeal", "dismiss-appeal"];

const MESSAGE: Partial<Record<Status, string>> = {
  approved: "Your exemption request was approved.",
  "awaiting-second": "Your exemption request was approved by one reviewer and needs a second acceptance.",
  declined: "Your exemption request was declined. You can appeal with a written reason.",
  "appeal-upheld": "Your appeal was upheld: the exemption is approved.",
  "appeal-dismissed": "Your appeal was dismissed.",
};

async function PATCH_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("members", "PATCH");
  if (areaDenied) return areaDenied;

  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: Action; reason?: string };
  if (!body.action || !ACTIONS.includes(body.action)) return NextResponse.json({ error: "Unknown action" }, { status: 400 });

  const db = (await clientPromise).db(dbName());
  const ex = await db.collection("selection_exemptions").findOne({ exemptionId: id });
  if (!ex) return NextResponse.json({ error: "Exemption request not found" }, { status: 404 });

  const own = isRequester(session, ex);
  const requesterActions: Action[] = ["withdraw", "appeal"];
  let isReviewer = false;
  if (requesterActions.includes(body.action)) {
    if (!own) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  } else {
    const denied = await reviewerGuard(session, ex);
    if (denied) return denied;
    isReviewer = true;
  }

  const t = transition(ex.status as Status, body.action, {
    actor: session.userId, isRequester: own, isReviewer, steps: ex.steps as Step[],
    reason: ex.reason as Reason, reasonText: body.reason,
  });
  if (!t.ok) return NextResponse.json({ error: t.error }, { status: 409 });

  const now = new Date();
  const step: Step = { action: body.action, by: session.userId, byName: session.name, at: now.toISOString(), ...(body.reason?.trim() ? { reason: body.reason.trim() } : {}) };
  const finished = !["requested", "awaiting-second", "appealed"].includes(t.status);
  const res = await db.collection("selection_exemptions").findOneAndUpdate(
    // Compare-and-set on the old status so two reviewers can't both act on the same step.
    { exemptionId: id, status: ex.status },
    { $set: { status: t.status, updatedAt: now.toISOString(), inEffect: isInEffect(t.status), ...(finished ? { retainUntil: retainUntil(now) } : {}) },
      ...(t.status === "appealed" ? { $unset: { retainUntil: "" } } : {}), $push: { steps: step as never } },
    { returnDocument: "after" },
  );
  if (!res) return NextResponse.json({ error: "Someone else just acted on this request. Reload and check." }, { status: 409 });

  if (finished) await db.collection("exemption_evidence").updateMany({ exemptionId: id }, { $set: { retainUntil: retainUntil(now) } });
  if (t.status === "appealed") await db.collection("exemption_evidence").updateMany({ exemptionId: id }, { $unset: { retainUntil: "" } });
  const msg = MESSAGE[t.status];
  if (msg && !own) await notifyMember(db, ex.memberId, { key: `${id}:${t.status}`, title: "Exemption request", message: msg, clubId: ex.clubId });
  return NextResponse.json({ ...res, _id: undefined });
}

async function GET_handler(request: NextRequest, { params }: Params) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await params;
  const db = (await clientPromise).db(dbName());
  const ex = await db.collection("selection_exemptions").findOne({ exemptionId: id });
  if (!ex) return NextResponse.json({ error: "Exemption request not found" }, { status: 404 });
  if (!isRequester(session, ex)) {
    const denied = await reviewerGuard(session, ex);
    if (denied) return denied;
  }
  return NextResponse.json({ ...ex, _id: undefined });
}

export const PATCH = auditedRoute(PATCH_handler);
export const GET = GET_handler;
