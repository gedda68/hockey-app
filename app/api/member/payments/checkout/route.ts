// POST /api/member/payments/checkout   { paymentIds: string[], method }
// GET  /api/member/payments/checkout?ids=a,b   which ways of paying are open for these payments
// A signed-in member pays their own pending payments by card, PayPal, PayID, bank transfer or cash.
import { requestOrigin } from "@/lib/shop/origin";
import { NextRequest, NextResponse } from "next/server";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getSession } from "@/lib/auth/session";
import { getDatabase } from "@/lib/mongodb";
import { isMethod, LABELS } from "@/lib/payments/methods";
import { methodsFor, settingsFor, startCheckout } from "@/lib/payments/server";

async function mine(ids: string[]) {
  const session = await getSession();
  if (!session?.memberId) return { ok: false, res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
  const db = await getDatabase();
  const payments = ids.length ? await db.collection("payments").find({ paymentId: { $in: ids.slice(0, 20) }, memberId: session.memberId }).toArray() : [];
  return { ok: true, db, payments, session } as const;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const m = await mine((request.nextUrl.searchParams.get("ids") ?? "").split(",").filter(Boolean));
  if (!m.ok) return m.res;
  const methods = methodsFor(await settingsFor(m.db, m.payments));
  return NextResponse.json({ methods: methods.map((id) => ({ id, label: LABELS[id] })) });
}

async function POST_handler(request: NextRequest): Promise<NextResponse> {
  const b = (await request.json().catch(() => ({}))) as { paymentIds?: unknown; method?: unknown };
  const ids = Array.isArray(b.paymentIds) ? b.paymentIds.map(String) : [];
  if (!isMethod(b.method)) return NextResponse.json({ error: "Choose how to pay." }, { status: 400 });
  const m = await mine(ids);
  if (!m.ok) return m.res;
  if (!m.payments.length) return NextResponse.json({ error: "Payment not found." }, { status: 404 });
  const r = await startCheckout(m.db, { payments: m.payments, method: b.method, origin: requestOrigin(request), returnPath: "/admin/my-fees" });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}

export const POST = auditedRoute(POST_handler);
