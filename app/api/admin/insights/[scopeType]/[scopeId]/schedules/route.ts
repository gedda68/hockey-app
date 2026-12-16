// Reports emailed on a schedule.
// GET list this organisation's schedules · POST { kind, frequency, recipients[], linkDays } make one · DELETE ?scheduleId= remove one.
// Only reports that are safe to share by link can be scheduled; the person must be allowed to open that report themselves.
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { requireResourceAccess } from "@/lib/auth/middleware";
import { ADMIN_ROLES } from "@/lib/insights/audience";
import { ScheduleInput } from "@/lib/insights/schedule";
import { SHAREABLE } from "@/lib/insights/shareKinds";
import { canOpen, insightAccess, KIND_LABEL, kindAllowed, parseKind } from "@/lib/insights/server";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };
const SCHEDULES = "report_schedules";

async function gate(request: NextRequest, ctx: Ctx) {
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return { res: acc.res } as const;
  const org = await requireResourceAccess(request, acc.a.scope.type, acc.a.scope.id); // the schedule belongs to this organisation
  if (org.response) return { res: org.response } as const;
  if (!acc.a.roles.some((r) => ADMIN_ROLES.includes(r))) return { res: NextResponse.json({ error: "Only administrators and committee can schedule reports" }, { status: 403 }) } as const;
  return { a: acc.a } as const;
}

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("reports", "GET");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const rows = await g.a.db.collection(SCHEDULES).find({ scopeType: g.a.scope.type, scopeId: g.a.scope.id }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(100).toArray();
  const kinds = SHAREABLE.map(parseKind).filter((k): k is NonNullable<typeof k> => !!k && canOpen(g.a, k)).map((k) => ({ kind: k, label: KIND_LABEL[k] }));
  return NextResponse.json({ kinds, schedules: rows.map((r) => ({ ...r, label: KIND_LABEL[parseKind(String(r.kind)) ?? "counts"] })) });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("reports", "POST");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const parsed = ScheduleInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the details" }, { status: 400 });
  const kind = parseKind(parsed.data.kind);
  if (!kind) return NextResponse.json({ error: "Unknown report" }, { status: 400 });
  if (!(await kindAllowed(g.a, kind, "GET", areaGuard))) return NextResponse.json({ error: "You don't have access to this report" }, { status: 403 });
  const col = g.a.db.collection(SCHEDULES);
  if ((await col.countDocuments({ scopeType: g.a.scope.type, scopeId: g.a.scope.id })) >= 20) return NextResponse.json({ error: "Up to 20 scheduled reports per organisation. Remove one first." }, { status: 400 });
  const scheduleId = `sch-${randomUUID()}`;
  await col.insertOne({ scheduleId, scopeType: g.a.scope.type, scopeId: g.a.scope.id, kind, frequency: parsed.data.frequency, recipients: parsed.data.recipients, linkDays: parsed.data.linkDays, active: true, createdAt: new Date().toISOString(), createdBy: g.a.userId });
  return NextResponse.json({ ok: true, scheduleId }, { status: 201 });
}

async function DELETE_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("reports", "DELETE");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const scheduleId = request.nextUrl.searchParams.get("scheduleId") ?? "";
  const r = await g.a.db.collection(SCHEDULES).deleteOne({ scheduleId, scopeType: g.a.scope.type, scopeId: g.a.scope.id });
  if (!r.deletedCount) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
export const POST = auditedRoute(POST_handler);
export const DELETE = auditedRoute(DELETE_handler);
