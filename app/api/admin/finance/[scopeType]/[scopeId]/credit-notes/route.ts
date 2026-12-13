// /api/admin/finance/{club|association}/{id}/credit-notes
//   GET                                           credit notes this organisation has issued
//   POST { action:"issue", memberId, amountCents, reason, paymentId? }
//   POST { action:"void", creditNoteId, reason }  (only while nothing has been taken off it)
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { financeScope } from "@/lib/finance/server";
import { CREDIT_NOTES, issueCreditNote, voidCreditNote } from "@/lib/finance/creditNotes";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const notes = (await f.db.collection(CREDIT_NOTES).find({ scopeType: f.scope.type, scopeId: f.scope.id }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(300).toArray()) as Record<string, unknown>[];
  const ids = [...new Set(notes.map((n) => String(n.memberId)))];
  const members = (await f.db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, personalInfo: 1 } }).toArray()) as unknown as { memberId: string; personalInfo?: { firstName?: string; lastName?: string } }[];
  const nameOf = new Map(members.map((m) => [m.memberId, `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim()]));
  return NextResponse.json({ notes: notes.map((n) => ({ ...n, memberName: nameOf.get(String(n.memberId)) || String(n.memberId) })) });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "POST");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const b = (await request.json().catch(() => ({}))) as { action?: string; memberId?: string; amountCents?: number; reason?: string; paymentId?: string; creditNoteId?: string };
  if (b.action === "issue") {
    const r = await issueCreditNote(f.db, { scope: f.scope, memberId: String(b.memberId ?? "").trim(), amountCents: Number(b.amountCents), reason: String(b.reason ?? ""), paymentId: b.paymentId ? String(b.paymentId) : undefined, by: f.userId });
    return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: r.status });
  }
  if (b.action === "void") {
    const r = await voidCreditNote(f.db, { scope: f.scope, creditNoteId: String(b.creditNoteId ?? ""), reason: String(b.reason ?? ""), by: f.userId });
    return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: r.status });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
export const POST = auditedRoute(POST_handler);
