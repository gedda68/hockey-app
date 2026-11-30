// POST /api/admin/exemptions  (multipart: reason, statement, from, to, memberId?, windowId?, files[])
// GET  /api/admin/exemptions  ?view=effects&windowId=&seasonYear=&memberId=
//
// Evidence is private: stored in the database (never the public uploads folder), returned only through
// /[id]/evidence/[evidenceId], which logs every view.

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import { Binary } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { DECIDER_ROLES } from "@/lib/nominations/decisionScope";
import { ALLOWED_MIME, MAX_FILE_BYTES, REASON_RULES, sniffMime, validateRequest, type Reason } from "@/lib/exemptions/rules";
import { reviewerGuard, isRequester } from "@/lib/exemptions/access";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function POST_handler(request: NextRequest) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Send the request as a form with the evidence files attached" }, { status: 400 });
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const reason = str("reason"), statement = str("statement"), from = str("from"), to = str("to");
  const files = form.getAll("files").filter((f): f is File => typeof f !== "string" && f.size > 0);

  const problems = validateRequest({ reason, statement, from, to, evidenceCount: files.length });
  if (problems.length) return NextResponse.json({ error: problems.join(". "), problems }, { status: 422 });

  const client = await clientPromise;
  const db = client.db(dbName());
  const memberId = str("memberId") || session.memberId || "";
  if (!memberId) return NextResponse.json({ error: "No member to request for" }, { status: 400 });
  const member = await db.collection("members").findOne({ memberId });
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  const clubId = String(member.membership?.clubId ?? member.clubId ?? "");

  // Own request, or an administrator lodging one for a member of their organisation.
  const onBehalf = memberId !== session.memberId && memberId !== session.userId;
  if (onBehalf) {
    if (!(DECIDER_ROLES as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (session.role !== "super-admin") {
      const g = await assertScopeMatch(session, "club", clubId);
      if (g) return g;
    }
  }

  // The organisation that owns the request: the window's, else the member's club.
  const windowId = str("windowId");
  const win = windowId ? await db.collection("nomination_windows").findOne({ windowId }) : null;
  if (windowId && !win) return NextResponse.json({ error: "Nomination window not found" }, { status: 404 });
  const scopeType = win?.scopeType === "association" ? "association" : "club";
  const scopeId = String(win?.scopeId ?? clubId);
  if (!scopeId) return NextResponse.json({ error: "This member has no club, so the request has no one to review it" }, { status: 409 });

  // Evidence: check what the file really is, not what the browser said.
  const exemptionId = `ex-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date();
  const evidence: Doc[] = [];
  const blobs: Doc[] = [];
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) return NextResponse.json({ error: `${f.name} is over ${MAX_FILE_BYTES / 1048576} MB` }, { status: 422 });
    const bytes = new Uint8Array(await f.arrayBuffer());
    const mime = sniffMime(bytes);
    if (!mime || !(ALLOWED_MIME as readonly string[]).includes(mime)) return NextResponse.json({ error: `${f.name} must be a JPEG, PNG, WebP or PDF` }, { status: 422 });
    const evidenceId = `ev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const name = f.name.replace(/[^\w.\- ]+/g, "_").slice(0, 80);
    evidence.push({ evidenceId, name, mime, size: bytes.length, uploadedAt: now.toISOString() });
    blobs.push({ evidenceId, exemptionId, name, mime, size: bytes.length, data: new Binary(Buffer.from(bytes)), uploadedBy: session.userId, uploadedAt: now.toISOString(), views: [] });
  }

  const rule = REASON_RULES[reason as Reason];
  const doc = {
    exemptionId, memberId,
    memberName: `${member.personalInfo?.firstName ?? ""} ${member.personalInfo?.lastName ?? ""}`.trim(),
    clubId, scopeType, scopeId, windowId: windowId || undefined,
    seasonYear: String(win?.seasonYear ?? str("seasonYear") ?? now.getFullYear()),
    ageGroup: win?.ageGroup ?? (str("ageGroup") || undefined),
    reason, reasonLabel: rule.label, secondAcceptance: rule.secondAcceptance,
    statement, from, to, evidence,
    status: "requested", steps: [{ action: "request", by: session.userId, byName: session.name, at: now.toISOString() }],
    createdBy: session.userId, createdAt: now.toISOString(), updatedAt: now.toISOString(),
  };
  if (blobs.length) await db.collection("exemption_evidence").insertMany(blobs as never[]);
  await db.collection("selection_exemptions").insertOne(doc);
  return NextResponse.json({ ...doc, _id: undefined }, { status: 201 });
}

async function GET_handler(request: NextRequest) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const url = new URL(request.url);
  const effects = url.searchParams.get("view") === "effects";

  const client = await clientPromise;
  const db = client.db(dbName());
  const q: Doc = {};
  for (const k of ["windowId", "seasonYear", "memberId", "status"]) { const v = url.searchParams.get(k); if (v) q[k] = v; }
  if (effects) q.status = { $in: ["approved", "appeal-upheld"] };

  const mine = { $or: [{ createdBy: session.userId }, ...(session.memberId ? [{ memberId: session.memberId }] : [])] };
  let rows: Doc[];
  if (session.role === "super-admin") {
    rows = await db.collection("selection_exemptions").find(q).sort({ createdAt: -1 }).limit(300).toArray();
  } else {
    const orgIds = [session.associationId, session.clubId].filter(Boolean) as string[];
    if (session.associationId) {
      const kids = await db.collection("clubs").find({ parentAssociationId: session.associationId }, { projection: { id: 1 } }).toArray();
      orgIds.push(...kids.map((c) => String(c.id)));
    }
    const candidates = await db.collection("selection_exemptions")
      .find({ ...q, $or: [...mine.$or, ...(orgIds.length ? [{ scopeId: { $in: orgIds } }, { clubId: { $in: orgIds } }] : [])] })
      .sort({ createdAt: -1 }).limit(300).toArray();
    rows = [];
    for (const ex of candidates) {
      if (isRequester(session, ex) || !(await reviewerGuard(session, ex))) rows.push(ex);
    }
  }

  const out = rows.map((ex) => {
    const own = isRequester(session, ex);
    if (effects && !own) {
      // What selectors see: that the player is excused, why in general, and for when. No statement, no evidence.
      return { exemptionId: ex.exemptionId, memberId: ex.memberId, memberName: ex.memberName, ageGroup: ex.ageGroup, windowId: ex.windowId, reasonLabel: ex.reasonLabel, from: ex.from, to: ex.to, status: ex.status };
    }
    return { ...ex, _id: undefined };
  });
  return NextResponse.json({ exemptions: out, total: out.length });
}

export const POST = auditedRoute(POST_handler);
export const GET = GET_handler;
