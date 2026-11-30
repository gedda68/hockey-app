// /api/admin/finance/{club|association}/{id}/budget   GET ?year=   PUT { year, lines: [{ categoryId, amountCents }] }
// The year's budget, in dollars excluding GST per category.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { cleanBudget } from "@/lib/finance/books";
import { BUDGETS, financeScope, loadBudget, yearParam } from "@/lib/finance/server";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const year = yearParam(request);
  return NextResponse.json({ year, lines: await loadBudget(f.db, f.scope, year) });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "PUT");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const b = (await request.json().catch(() => ({}))) as { year?: unknown; lines?: unknown };
  const year = Number(b.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return NextResponse.json({ error: "Choose the financial year." }, { status: 400 });
  const lines = cleanBudget(b.lines);
  const now = new Date().toISOString();
  await f.db.collection(BUDGETS).updateOne({ scopeType: f.scope.type, scopeId: f.scope.id, year }, { $set: { lines, updatedAt: now, updatedBy: f.userId } }, { upsert: true });
  return NextResponse.json({ year, lines });
}
export const PUT = auditedRoute(PUT_handler);
