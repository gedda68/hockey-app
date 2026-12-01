// /api/admin/shop/{club|association}/{id}/tickets
//   GET [?productId=]         tickets with who is in, and counts
//   POST { code, action? }    check a ticket in by its scanned QR value or code ("undo" puts a ticket back to valid)
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { financeScope } from "@/lib/finance/server";
import { clean, ORDERS, TICKETS } from "@/lib/shop/server";
import { codeFromScan, evaluateCheckIn, type Ticket } from "@/lib/shop/tickets";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const productId = request.nextUrl.searchParams.get("productId");
  const rows = clean(await f.db.collection(TICKETS).find({ scopeType: f.scope.type, scopeId: f.scope.id, ...(productId ? { productId } : {}) }).sort({ createdAt: -1 }).limit(2000).toArray()) as unknown as Ticket[];
  const live = rows.filter((t) => t.status !== "void");
  return NextResponse.json({ tickets: rows.map((t) => ({ ...t, code: undefined, codeEnd: t.code.slice(-4) })), counts: { total: live.length, in: live.filter((t) => t.status === "checked_in").length } });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "POST");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const b = (await request.json().catch(() => ({}))) as { code?: string; action?: string };
  const code = codeFromScan(String(b.code ?? ""));
  const t = code ? ((await f.db.collection(TICKETS).findOne({ code, scopeType: f.scope.type, scopeId: f.scope.id })) as unknown as Ticket | null) : null;
  if (!t) return NextResponse.json({ result: "not_found" }, { status: 404 });
  const order = await f.db.collection(ORDERS).findOne({ orderId: t.orderId }, { projection: { status: 1 } });
  const info = { holder: t.holder, eventName: t.eventName, ticket: `${t.variantLabel} (${t.tierLabel})`, age: t.age, dob: t.dob };
  if (b.action === "undo") { await f.db.collection(TICKETS).updateOne({ code: t.code, status: "checked_in" }, { $set: { status: "valid" }, $unset: { checkedInAt: "" } }); return NextResponse.json({ result: "undone", ...info }); }
  const verdict = evaluateCheckIn(t, String(order?.status ?? ""));
  if (verdict.result === "ok") {
    // Only one scan can win, so two doors can't both let the same ticket in.
    const r = await f.db.collection(TICKETS).updateOne({ code: t.code, status: "valid" }, { $set: { status: "checked_in", checkedInAt: new Date().toISOString(), checkedInBy: f.userId } });
    if (!r.matchedCount) return NextResponse.json({ result: "already", ...info });
  }
  return NextResponse.json({ ...verdict, ...info });
}
export const POST = auditedRoute(POST_handler);
