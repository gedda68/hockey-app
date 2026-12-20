// GET /api/public/shop-orders/{orderId}?t=token   what to pay and the ways to pay it. The token (from the order email) is the credential.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { LABELS, METHODS, manualInstructions, paymentReference } from "@/lib/payments/methods";
import { methodsFor, settingsFor } from "@/lib/payments/server";
import { ORDERS, TICKETS, tokenOk } from "@/lib/shop/server";

export async function GET(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const db = await getDatabase();
  const o = await db.collection(ORDERS).findOne({ orderId });
  if (!o || !tokenOk(o.payToken, request.nextUrl.searchParams.get("t") ?? "")) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const pay = o.paymentId ? await db.collection("payments").findOne({ paymentId: o.paymentId }) : null;
  const settings = pay?.status === "pending" ? await settingsFor(db, [pay]) : {};
  const methods = pay?.status === "pending" ? methodsFor(settings) : [];
  // Every common way to pay, with whether this club or association has it set up, and for the manual ones the exact details to use.
  const reference = pay?.paymentId ? paymentReference(String(pay.paymentId)) : "";
  const options = pay?.status === "pending" ? METHODS.map((id) => ({ id, label: LABELS[id], available: methods.includes(id), details: methods.includes(id) ? manualInstructions(id, settings, reference, Math.round(Number(o.totalCents))) : [] })) : [];
  const tickets = (await db.collection(TICKETS).find({ orderId, status: { $ne: "void" } }).limit(5000).toArray()).map((t) => ({ code: String(t.code), label: `${t.eventName}, ${t.variantLabel}` }));
  return NextResponse.json({ orderId, tickets, status: o.status, totalCents: o.totalCents, subtotalCents: o.subtotalCents, shippingCents: o.shippingCents ?? 0, gstCents: o.gstCents ?? 0, fulfilment: o.fulfilment ?? "pickup", address: o.address ?? null, note: o.note ?? "", buyer: { name: String(o.buyer?.name ?? ""), email: String(o.buyer?.email ?? ""), isMember: o.buyer?.isMember === true }, scopeType: o.scopeType, scopeId: o.scopeId, createdAt: o.createdAt, lines: o.lines, methods: methods.map((id) => ({ id, label: LABELS[id] })), options, manual: pay?.manualMethod ?? null });
}
