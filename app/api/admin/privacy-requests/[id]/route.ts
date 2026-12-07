// /api/admin/privacy-requests/[id]
//   GET    the request, with its clock, history and (for erasure) the plan
//   PATCH  { action, method?, note?, reason?, ground? }
//            verify_identity | extend | prepare_erasure | approve_erasure | complete | refuse | withdraw
// Erasure is prepared by one administrator and approved by a different association or platform administrator.
// Approving carries it out; the plan is re-checked at that moment.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { guardHandler } from "@/lib/privacy/access";
import { applyObjection, applyRestriction, liftRestriction } from "@/lib/privacy/effects";
import { executeErasure, planErasure } from "@/lib/privacy/service";
import { notifySubject, REQUESTS } from "@/lib/privacy/store";
import { applyAction, clock, type Action, type Req } from "@/lib/privacy/rules";
import { removePublicFile } from "@/lib/uploads/removeFile";
import { sendEmail } from "@/lib/email/client";

type Ctx = { params: Promise<{ id: string }> };
const ACTIONS: Action[] = ["lift_restriction", "verify_identity", "extend", "prepare_erasure", "approve_erasure", "complete", "refuse", "withdraw"];

export async function GET(_request: NextRequest, { params }: Ctx) {
  const session = await getSession();
  const { id } = await params;
  const db = (await clientPromise).db(dbName());
  const r = await db.collection(REQUESTS).findOne({ requestId: id });
  if (!r) return NextResponse.json({ error: "Request not found" }, { status: 404 });
  const denied = await guardHandler(session, { clubId: r.clubId });
  if (denied) return denied;
  const { _id, ...rest } = r;
  void _id;
  return NextResponse.json({ request: { ...rest, clock: clock(r as never) } });
}

async function PATCH_handler(request: NextRequest, { params }: Ctx) {
  const areaDenied = await areaGuard("incidents", "PATCH");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: string; method?: string; note?: string; reason?: string; ground?: string };
  if (!ACTIONS.includes(body.action as Action)) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const action = body.action as Action;

  const db = (await clientPromise).db(dbName());
  const col = db.collection(REQUESTS);
  const found = await col.findOne({ requestId: id });
  if (!found) return NextResponse.json({ error: "Request not found" }, { status: 404 });
  const req = found as unknown as Req & { _id: unknown };

  const myMemberId = await resolveSessionMemberId(db, session);
  const isSubject = !!myMemberId && myMemberId === req.subjectMemberId;
  // People may withdraw their own request. Everything else is for administrators of the person's organisation, and never about themselves.
  if (!((action === "withdraw" || action === "lift_restriction") && (isSubject || req.requesterUserId === session.userId))) {
    const denied = await guardHandler(session, { clubId: req.clubId });
    if (denied) return denied;
    if (isSubject && action !== "withdraw") return NextResponse.json({ error: "You can't work on a request about your own information. Ask another administrator." }, { status: 403 });
  }

  let plan = undefined as Awaited<ReturnType<typeof planErasure>> | undefined;
  if (action === "prepare_erasure" || action === "approve_erasure") {
    plan = await planErasure(db, req.subjectMemberId);
    if (plan.blockers.length) return NextResponse.json({ error: "Erasure can't go ahead yet", blockers: plan.blockers }, { status: 409 });
  }

  const applied = applyAction(req, action, { userId: session.userId, name: session.name, role: session.role, memberId: myMemberId }, body);
  if (!applied.ok) return NextResponse.json({ error: applied.error }, { status: applied.status });

  const set: Record<string, unknown> = { ...applied.patch, updatedAt: new Date().toISOString() };
  if (action === "prepare_erasure" && plan) set.plan = plan;

  let erasureEmail: string | null = null;
  if (applied.execute === "erasure") {
    const m = await db.collection("members").findOne({ memberId: req.subjectMemberId }, { projection: { contact: 1 } });
    erasureEmail = (m as { contact?: { primaryEmail?: string } } | null)?.contact?.primaryEmail ?? null;
    const result = await executeErasure(db, req.subjectMemberId, { requestId: req.requestId, removeFile: removePublicFile });
    set.erasure = result;
    await logPlatformAudit({ userId: session.userId, userEmail: session.email, category: "deletion", action: "privacy.erasure", resourceType: "member", resourceId: req.subjectMemberId, summary: `Erased personal information for a privacy request (${result.done.length} sources)`, metadata: { requestId: req.requestId, done: result.done } });
  }

  await col.updateOne({ requestId: id }, { $set: set, $push: { steps: applied.step } } as never);

  if (applied.execute === "lift") await liftRestriction(db, req.subjectMemberId);
  if (action === "complete") {
    if (req.type === "objection") await applyObjection(db, req.subjectMemberId, req.requestId);
    if (req.type === "restriction") await applyRestriction(db, req.subjectMemberId, req.requestId);
  }

  const next = { ...req, ...applied.patch } as Req;
  if (applied.execute === "erasure") {
    // The member's contact details are gone, so no in-app message: one email to the address we held, then nothing is kept.
    if (erasureEmail && req.channel !== "retention") {
      await sendEmail({ to: erasureEmail, subject: "Your privacy request is complete", html: "<p>We have deleted or de-identified your personal information. Some records, such as payments and safety records, are kept where the law requires. The details are in your request history if you still have access, or ask your club.</p><p>If you are not satisfied you can complain to us, or to the Office of the Australian Information Commissioner (oaic.gov.au), or your local data protection authority.</p>" }).catch(() => undefined);
    }
  } else if (applied.notify) {
    await notifySubject(db, next, applied.notify);
  }
  return NextResponse.json({ ok: true, status: next.status });
}

export const PATCH = auditedRoute(PATCH_handler);
