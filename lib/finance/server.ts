// lib/finance/server.ts — who may see and change an organisation's books, and loading everything the reports need.
import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { getDatabase } from "@/lib/mongodb";
import { inYear, rowsFromLedger, rowsFromManual, rowsFromPayments, type BudgetLine, type Row } from "@/lib/finance/books";

export const ENTRIES = "finance_entries";
export const BUDGETS = "finance_budgets";
export type Scope = { type: "club" | "association"; id: string };
type Params = { params: Promise<{ scopeType: string; scopeId: string }> };

/** Treasurer-level permission plus access to the named club or association. Call areaGuard("fees", method) in the route first. */
export async function financeScope(request: NextRequest, params: Params["params"]): Promise<{ ok: true; scope: Scope; db: Db; userId: string } | { ok: false; res: NextResponse }> {
  const { scopeType, scopeId } = await params;
  if (scopeType !== "club" && scopeType !== "association") return { ok: false, res: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const id = decodeURIComponent(scopeId).trim();
  if (!id) return { ok: false, res: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const { user, response } = await requireAnyPermission(request, ["club.fees", "association.fees", "reports.financial", "system.manage"]);
  if (response) return { ok: false, res: response };
  const access = await requireResourceAccess(request, scopeType, id);
  if (access.response) return { ok: false, res: access.response };
  return { ok: true, scope: { type: scopeType, id }, db: await getDatabase(), userId: user.userId };
}

export const yearParam = (request: NextRequest): number => {
  const y = Number(request.nextUrl.searchParams.get("year"));
  if (Number.isInteger(y) && y >= 2000 && y <= 2100) return y;
  const now = new Date(); // current Australian financial year
  return now.getUTCMonth() >= 6 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
};

export async function loadRows(db: Db, scope: Scope, year: number): Promise<Row[]> {
  const payQuery = scope.type === "club" ? { clubId: scope.id, status: "paid" } : { "lineItems.associationId": scope.id, status: "paid" };
  const [payments, ledger, manual] = await Promise.all([
    db.collection("payments").find(payQuery).limit(20000).toArray(),
    db.collection("expense_ledger").find({ scopeType: scope.type, scopeId: scope.id }).limit(20000).toArray(),
    db.collection(ENTRIES).find({ scopeType: scope.type, scopeId: scope.id }).limit(20000).toArray(),
  ]);
  const rows = [...rowsFromPayments(payments as never, scope), ...rowsFromLedger(ledger as never), ...rowsFromManual(manual as never)];
  return inYear(rows, year);
}

export async function loadBudget(db: Db, scope: Scope, year: number): Promise<BudgetLine[]> {
  const doc = await db.collection(BUDGETS).findOne({ scopeType: scope.type, scopeId: scope.id, year });
  return (doc?.lines as BudgetLine[] | undefined) ?? [];
}
