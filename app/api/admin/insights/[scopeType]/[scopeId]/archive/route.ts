// GET  /api/admin/insights/{club|association}/{id}/archive[?kind=]   — saved reports, newest first (no figures)
// POST same path { kinds?: [...], label?, year?, season?, minSquad? } — save today's figures so they can be reopened exactly as they were
import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { rateLimitResponse } from "@/lib/rateLimit";
import { buildReport, insightAccess, KIND_LABEL, KINDS, kindAllowed, orgName, parseKind, SNAPSHOTS, type Kind, type ReportParams } from "@/lib/insights/server";
import { MIN_SQUAD_DEFAULT } from "@/lib/insights/league";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  const only = request.nextUrl.searchParams.get("kind");
  const rows = await acc.a.db.collection(SNAPSHOTS).find({ scopeType: acc.a.scope.type, scopeId: acc.a.scope.id, ...(only && parseKind(only) ? { kind: only } : {}) }, { projection: { data: 0, sheets: 0, _id: 0 } }).sort({ createdAt: -1 }).limit(300).toArray();
  const visible = [];
  for (const r of rows) { const k = parseKind(String(r.kind)); if (k && (await kindAllowed(acc.a, k, "GET", areaGuard))) { const { data: _d, sheets: _s, ...meta } = r as Record<string, unknown>; void _d; void _s; visible.push(meta); } }
  return NextResponse.json({ snapshots: visible });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const limited = rateLimitResponse(request, "insights-archive");
  if (limited) return limited;
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const asked = Array.isArray(body.kinds) ? (body.kinds as unknown[]).map((x) => parseKind(String(x))).filter((x): x is Kind => !!x) : [...KINDS];
  const kinds: Kind[] = [];
  for (const k of asked) {
    if (await kindAllowed(acc.a, k, "POST", areaGuard)) kinds.push(k);
    else if (Array.isArray(body.kinds)) return NextResponse.json({ error: `You don't have access to save the ${KIND_LABEL[k]} report` }, { status: 403 });
  }
  if (!kinds.length) return NextResponse.json({ error: "Nothing to save" }, { status: 400 });

  const now = new Date();
  const fyEnd = now.getUTCMonth() >= 6 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  const y = Number(body.year); const year = Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : fyEnd;
  const s = String(body.season ?? ""); const season = /^\d{4}$/.test(s) ? s : String(year);
  const m = Number(body.minSquad);
  const p: ReportParams = { year, season, minSquad: Number.isInteger(m) && m >= 1 && m <= 40 ? m : MIN_SQUAD_DEFAULT, opening: null, from: `${year - 1}-07-01`, to: `${year}-06-30` };
  const label = String(body.label ?? "").trim().slice(0, 120);
  const name = await orgName(acc.a.db, acc.a.scope);
  const packId = `pack-${uuidv4()}`;
  const saved = [];
  for (const kind of kinds) {
    const out = await buildReport(acc.a.db, acc.a.scope, kind, p);
    const doc = { snapshotId: `rpt-${uuidv4()}`, packId, scopeType: acc.a.scope.type, scopeId: acc.a.scope.id, organisation: name, kind, title: `${KIND_LABEL[kind]}${label ? `: ${label}` : ""}`, label, params: p, data: out.data, sheets: out.sheets, auto: false, createdAt: now.toISOString(), createdBy: acc.a.userId };
    await acc.a.db.collection(SNAPSHOTS).insertOne(doc);
    saved.push({ snapshotId: doc.snapshotId, kind, title: doc.title });
  }
  return NextResponse.json({ saved, packId }, { status: 201 });
}
export const POST = auditedRoute(POST_handler);
