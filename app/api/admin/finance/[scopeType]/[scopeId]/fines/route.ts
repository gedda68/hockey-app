// /api/admin/finance/association/{id}/fines
//   GET                                       the fines this association has issued and the fines it has been billed, with totals
//   PATCH { invoiceId, action: "paid"|"waived", paidDate?, note? }   the issuer records payment (cash is booked then) or waives it
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { financeScope } from "@/lib/finance/server";
import { INVOICES_COL, fineTotals, settleFine } from "@/lib/finance/fines";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };
type Doc = Record<string, unknown>;

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  if (f.scope.type !== "association") return NextResponse.json({ invoices: [], totals: fineTotals([], f.scope.id) });
  const id = f.scope.id;
  const invoices = (await f.db.collection(INVOICES_COL).find({ kind: "fine", $or: [{ issuerAssociationId: id }, { billedAssociationId: id }] }, { projection: { _id: 0 } }).sort({ issuedAt: -1 }).limit(500).toArray()) as Doc[];
  const ids = [...new Set(invoices.flatMap((i) => [String(i.issuerAssociationId), String(i.billedAssociationId)]))];
  const names = new Map(((await f.db.collection("associations").find({ associationId: { $in: ids } }, { projection: { associationId: 1, name: 1 } }).limit(500).toArray()) as Doc[]).map((a) => [String(a.associationId), String(a.name ?? a.associationId)]));
  return NextResponse.json({
    totals: fineTotals(invoices, id),
    invoices: invoices.map((i) => ({ ...i, direction: i.issuerAssociationId === id ? "issued" : "billed", issuerName: names.get(String(i.issuerAssociationId)) ?? i.issuerAssociationId, billedName: names.get(String(i.billedAssociationId)) ?? i.billedAssociationId })),
  });
}

async function PATCH_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "PATCH");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  if (f.scope.type !== "association") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = (await request.json().catch(() => ({}))) as { invoiceId?: unknown; action?: unknown; paidDate?: unknown; note?: unknown };
  if (b.action !== "paid" && b.action !== "waived") return NextResponse.json({ error: "action must be paid or waived." }, { status: 400 });
  const r = await settleFine(f.db, { invoiceId: String(b.invoiceId ?? ""), issuerAssociationId: f.scope.id, action: b.action, by: f.userId, paidDate: typeof b.paidDate === "string" ? b.paidDate : undefined, note: typeof b.note === "string" ? b.note : undefined });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ invoice: r.invoice });
}
export const PATCH = auditedRoute(PATCH_handler);
