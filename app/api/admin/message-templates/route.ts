/**
 * GET/POST/DELETE /api/admin/message-templates?level=club|association&scopeId=
 * Ready-made announcement wording. GET returns the club's or association's own templates plus the starters; POST saves
 * one; DELETE ?id= removes one of your own. Same permissions as writing announcements to that audience.
 */
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { canWriteTo, writableAudiences } from "@/lib/announcements/access";
import { MESSAGE_TEMPLATES, STARTERS, TemplateInput } from "@/lib/announcements/templates";
import { requireResourceAccess } from "@/lib/auth/middleware";

async function scopeOf(request: NextRequest) {
  const session = await getSession();
  if (!session) return { response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
  const audiences = await writableAudiences(session);
  if (!audiences) return { response: NextResponse.json({ error: "You can't write announcements" }, { status: 403 }) } as const;
  const q = request.nextUrl.searchParams;
  const level = q.get("level") === "association" ? "association" : "club";
  const scopeId = String(q.get("scopeId") ?? "").trim();
  if (!scopeId) return { response: NextResponse.json({ error: "Choose a club or association" }, { status: 400 }) } as const;
  if (!audiences.includes(level) || !(await canWriteTo(session, level, scopeId))) return { response: NextResponse.json({ error: "You can't write to that audience" }, { status: 403 }) } as const;
  const scope = await requireResourceAccess(request, level, scopeId);
  if (scope.response) return { response: scope.response } as const;
  return { session, level, scopeId, db: await getDatabase() } as const;
}

export async function GET(request: NextRequest) {
  const denied = await areaGuard("comms", "GET");
  if (denied) return denied;
  const s = await scopeOf(request);
  if ("response" in s) return s.response;
  const own = await s.db.collection(MESSAGE_TEMPLATES).find({ scopeType: s.level, scopeId: s.scopeId }, { projection: { _id: 0, scopeType: 0, scopeId: 0 } }).sort({ name: 1 }).limit(100).toArray();
  return NextResponse.json({ templates: [...own, ...STARTERS] });
}

async function POST_handler(request: NextRequest) {
  const denied = await areaGuard("comms", "POST");
  if (denied) return denied;
  const s = await scopeOf(request);
  if ("response" in s) return s.response;
  const p = TemplateInput.safeParse(await request.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Check the details" }, { status: 400 });
  const count = await s.db.collection(MESSAGE_TEMPLATES).countDocuments({ scopeType: s.level, scopeId: s.scopeId });
  if (count >= 50) return NextResponse.json({ error: "You have 50 templates already. Delete one first." }, { status: 400 });
  const doc = { templateId: randomUUID(), scopeType: s.level, scopeId: s.scopeId, ...p.data, createdBy: String(s.session.userId ?? ""), createdAt: new Date().toISOString() };
  await s.db.collection(MESSAGE_TEMPLATES).insertOne({ ...doc });
  return NextResponse.json({ ok: true, templateId: doc.templateId }, { status: 201 });
}

async function DELETE_handler(request: NextRequest) {
  const denied = await areaGuard("comms", "DELETE");
  if (denied) return denied;
  const s = await scopeOf(request);
  if ("response" in s) return s.response;
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const r = await s.db.collection(MESSAGE_TEMPLATES).deleteOne({ templateId: id, scopeType: s.level, scopeId: s.scopeId });
  return r.deletedCount ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Template not found" }, { status: 404 });
}

export const POST = auditedRoute(POST_handler);
export const DELETE = auditedRoute(DELETE_handler);
