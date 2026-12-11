// Private view-only links to saved reports.
// GET list this organisation's links · POST { snapshotId, days } make one (the link is returned once) · DELETE ?shareId= switch one off.
import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { requireResourceAccess } from "@/lib/auth/middleware";
import { rateLimitResponse } from "@/lib/rateLimit";
import { ADMIN_ROLES } from "@/lib/insights/audience";
import { clampDays, hashToken, isShareable, newToken, SHARES } from "@/lib/insights/share";
import { insightAccess, KIND_LABEL, kindAllowed, parseKind, SNAPSHOTS } from "@/lib/insights/server";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

async function gate(request: NextRequest, ctx: Ctx, method: string) {
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return { res: acc.res } as const;
  const org = await requireResourceAccess(request, acc.a.scope.type, acc.a.scope.id); // the record belongs to this organisation
  if (org.response) return { res: org.response } as const;
  if (!acc.a.roles.some((r) => ADMIN_ROLES.includes(r))) return { res: NextResponse.json({ error: "Only administrators and committee can share reports" }, { status: 403 }) } as const;
  if (await areaGuard("reports", method)) return { res: NextResponse.json({ error: "You don't have access to share reports" }, { status: 403 }) } as const;
  return { a: acc.a } as const;
}

export async function GET(request: NextRequest, ctx: Ctx) {
  const g = await gate(request, ctx, "GET");
  if ("res" in g) return g.res;
  const rows = await g.a.db.collection(SHARES).find({ scopeType: g.a.scope.type, scopeId: g.a.scope.id }, { projection: { _id: 0, tokenHash: 0 } }).sort({ createdAt: -1 }).limit(100).toArray();
  const now = new Date().toISOString();
  return NextResponse.json({ shares: rows.map(({ tokenHash: _h, ...r }) => { void _h; return { ...r, active: !r.revokedAt && String(r.expiresAt) > now }; }) });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const limited = rateLimitResponse(request, "insights-share");
  if (limited) return limited;
  const g = await gate(request, ctx, "POST");
  if ("res" in g) return g.res;
  const body = (await request.json().catch(() => null)) as { snapshotId?: unknown; days?: unknown } | null;
  const snap = await g.a.db.collection(SNAPSHOTS).findOne({ snapshotId: String(body?.snapshotId ?? ""), scopeType: g.a.scope.type, scopeId: g.a.scope.id }, { projection: { snapshotId: 1, kind: 1, title: 1 } });
  const kind = parseKind(String(snap?.kind));
  if (!snap || !kind) return NextResponse.json({ error: "Save the report first, then share it" }, { status: 404 });
  if (!(await kindAllowed(g.a, kind, "GET", areaGuard))) return NextResponse.json({ error: "You don't have access to this report" }, { status: 403 });
  if (!isShareable(kind)) return NextResponse.json({ error: `${KIND_LABEL[kind]} can list people, so it can't be shared by link. Download it instead.` }, { status: 400 });
  const days = clampDays(body?.days);
  const token = newToken();
  const now = new Date();
  const shareId = `shr-${uuidv4()}`;
  const expiresAt = new Date(now.getTime() + days * 86_400_000).toISOString();
  await g.a.db.collection(SHARES).insertOne({ shareId, tokenHash: hashToken(token), scopeType: g.a.scope.type, scopeId: g.a.scope.id, snapshotId: snap.snapshotId, kind, title: snap.title, createdAt: now.toISOString(), createdBy: g.a.userId, expiresAt });
  return NextResponse.json({ shareId, token, expiresAt, title: snap.title }, { status: 201 });
}

async function DELETE_handler(request: NextRequest, ctx: Ctx) {
  const g = await gate(request, ctx, "DELETE");
  if ("res" in g) return g.res;
  if (await areaGuard("reports", "DELETE")) return NextResponse.json({ error: "You don't have access to switch this off" }, { status: 403 });
  const shareId = request.nextUrl.searchParams.get("shareId") ?? "";
  const r = await g.a.db.collection(SHARES).updateOne({ shareId, scopeType: g.a.scope.type, scopeId: g.a.scope.id, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date().toISOString(), revokedBy: g.a.userId } });
  if (!r.matchedCount) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
export const POST = auditedRoute(POST_handler);
export const DELETE = auditedRoute(DELETE_handler);
