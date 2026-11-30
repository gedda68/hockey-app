// /api/admin/finance/{club|association}/{id}/entries
//   GET ?year=   the year's transactions from every source, newest first (only "manual" ones can be voided)
//   POST         add income or an expense by hand
//   DELETE ?entryId=  void a manual entry (it stays on record, and drops out of the reports)
import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { validEntry } from "@/lib/finance/books";
import { ENTRIES, financeScope, loadRows, yearParam } from "@/lib/finance/server";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const rows = (await loadRows(f.db, f.scope, yearParam(request))).sort((a, b) => b.date.localeCompare(a.date));
  return NextResponse.json({ rows: rows.slice(0, 1000), truncated: rows.length > 1000 });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "POST");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const checked = validEntry((await request.json().catch(() => ({}))) as Record<string, unknown>);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
  const now = new Date().toISOString();
  const doc = { entryId: `fin-${uuidv4()}`, scopeType: f.scope.type, scopeId: f.scope.id, ...checked.value, status: "active", createdAt: now, createdBy: f.userId };
  await f.db.collection(ENTRIES).insertOne(doc);
  return NextResponse.json({ entry: doc }, { status: 201 });
}

async function DELETE_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "DELETE");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const entryId = request.nextUrl.searchParams.get("entryId") ?? "";
  const r = await f.db.collection(ENTRIES).updateOne({ entryId, scopeType: f.scope.type, scopeId: f.scope.id, status: { $ne: "voided" } }, { $set: { status: "voided", voidedAt: new Date().toISOString(), voidedBy: f.userId } });
  if (!r.matchedCount) return NextResponse.json({ error: "Entry not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export const POST = auditedRoute(POST_handler);
export const DELETE = auditedRoute(DELETE_handler);
