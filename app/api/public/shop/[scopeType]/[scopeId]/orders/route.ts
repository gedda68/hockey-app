// POST /api/public/shop/{club|association}/{id}/orders
// Body: { lines: [{ productId, variantId, qty, age? }], fulfilment: "pickup"|"ship", contact?, address?, note? }
// Anyone can order. Members who are signed in pay through their fees; everyone else pays when they collect or at the door.
import { requestOrigin } from "@/lib/shop/origin";
import { NextRequest, NextResponse } from "next/server";
import { rateLimitResponse } from "@/lib/rateLimit";
import { MEMBER_DISCOUNT_PERCENT, orderWeight, priceOrder, stockNeeds, validAddress, validContact, type Fulfilment, type OrderLineInput } from "@/lib/shop/rules";
import { dbOf, isMemberOf, issueTickets, loadProducts, newOrderId, ORDERS, paymentDoc, releaseStock, shippingFor, reserveStock, sessionOrNull, type Order, type Scope } from "@/lib/shop/server";
import { sendEmail } from "@/lib/email/client";
import { methodsFor, settingsFor } from "@/lib/payments/server";
import { randomBytes } from "node:crypto";

export async function POST(request: NextRequest, { params }: { params: Promise<{ scopeType: string; scopeId: string }> }) {
  const limited = rateLimitResponse(request, "shop-order");
  if (limited) return limited;
  const { scopeType, scopeId } = await params;
  if (scopeType !== "club" && scopeType !== "association") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const scope: Scope = { type: scopeType, id: decodeURIComponent(scopeId) };
  const body = (await request.json().catch(() => ({}))) as { lines?: OrderLineInput[]; fulfilment?: string; contact?: unknown; address?: unknown; note?: unknown };
  const inputs = Array.isArray(body.lines) ? body.lines.map((l) => ({ productId: String(l?.productId ?? ""), variantId: String(l?.variantId ?? ""), qty: Number(l?.qty), ...(l?.dob ? { dob: String(l.dob).slice(0, 10) } : {}) })) : [];
  const fulfilment: Fulfilment = body.fulfilment === "ship" ? "ship" : "pickup";

  const db = await dbOf();
  const session = await sessionOrNull();
  const member = session?.memberId ? await db.collection("members").findOne({ memberId: session.memberId }, { projection: { personalInfo: 1, contact: 1, clubId: 1, membership: 1 } }) : null;
  const isMember = await isMemberOf(db, session, scope);
  const products = await loadProducts(db, scope, [...new Set(inputs.map((i) => i.productId))]);
  let address;
  if (fulfilment === "ship") { const a = validAddress(body.address); if (!a.ok) return NextResponse.json({ error: a.error }, { status: 400 }); address = a.value; }
  let shippingCents: number | undefined;
  if (address) {
    const q = await shippingFor(db, scope, orderWeight(inputs, products), address);
    if (!q.ok) return NextResponse.json({ error: q.error }, { status: 400 });
    shippingCents = q.cents;
  }
  const priced = priceOrder(inputs, products, { isMember, signedIn: !!session?.memberId }, fulfilment, new Date(), { shippingCents });
  if (!priced.ok) return NextResponse.json({ error: priced.error }, { status: 400 });

  const memberEmail = String(member?.contact?.primaryEmail ?? member?.contact?.email ?? "");
  const memberName = member ? `${member.personalInfo?.firstName ?? ""} ${member.personalInfo?.lastName ?? ""}`.trim() : "";
  const contact = validContact({ ...(body.contact as object), ...(!(body.contact as { name?: string } | undefined)?.name && memberName ? { name: memberName } : {}), ...(!(body.contact as { email?: string } | undefined)?.email && memberEmail ? { email: memberEmail } : {}) });
  if (!contact.ok) return NextResponse.json({ error: contact.error }, { status: 400 });
  const online = priced.value.payMode === "online" && methodsFor(await settingsFor(db, scope.type === "club" ? [{ clubId: scope.id }] : [{ owningAssociationId: scope.id }])).length > 0;
  const needs = stockNeeds(priced.value.lines);
  const got = await reserveStock(db, needs);
  if (!got.ok) { const l = priced.value.lines.find((x) => x.productId === got.productId && x.variantId === got.variantId); return NextResponse.json({ error: `${l?.productName ?? "An item"} ${l?.variantLabel ?? ""} has sold out or doesn't have enough left.`.replace("  ", " ") }, { status: 409 }); }

  const order: Order = {
    orderId: newOrderId(), scopeType: scope.type, scopeId: scope.id, status: "awaiting_payment", payMode: online ? "online" : "on_pickup", payToken: randomBytes(18).toString("hex"),
    buyer: { ...contact.value, isMember, ...(session?.memberId ? { memberId: session.memberId } : {}), ...(session?.clubId ? { clubId: String(session.clubId) } : {}) },
    lines: priced.value.lines, shippingCents: priced.value.shippingCents, subtotalCents: priced.value.subtotalCents, totalCents: priced.value.totalCents, gstCents: priced.value.gstCents,
    fulfilment, ...(address ? { address } : {}), ...(body.note ? { note: String(body.note).slice(0, 300) } : {}), createdAt: new Date().toISOString(),
  };
  let tickets: Awaited<ReturnType<typeof issueTickets>> = [];
  try {
    if (online) {
      const pay = paymentDoc(order, "pending");
      await db.collection("payments").insertOne(pay);
      order.paymentId = pay.paymentId;
    }
    await db.collection(ORDERS).insertOne({ ...order });
    const org = scope.type === "club" ? await db.collection("clubs").findOne({ id: scope.id }, { projection: { name: 1 } }) : await db.collection("associations").findOne({ associationId: scope.id }, { projection: { name: 1 } });
    tickets = await issueTickets(db, order, products, org?.name ? String(org.name) : undefined);
  } catch (e) {
    await releaseStock(db, needs);
    console.error("shop order failed:", e);
    return NextResponse.json({ error: "Couldn't place the order. Please try again." }, { status: 500 });
  }

  const money = (c: number) => `$${(c / 100).toFixed(2)}`;
  const memberOff = order.lines.reduce((m, l) => m + (l.memberDiscountCents ?? 0), 0);
  const payUrl = `${requestOrigin(request)}/shop-order/${order.orderId}?t=${order.payToken}`;
  void sendEmail({
    to: order.buyer.email, subject: `Your order ${order.orderId}`,
    html: `<p>Thanks ${order.buyer.name.replace(/[<>&]/g, "")}, we have your order <b>${order.orderId}</b>.</p><ul>${order.lines.map((l) => `<li>${l.qty} x ${l.productName.replace(/[<>&]/g, "")} (${l.variantLabel.replace(/[<>&]/g, "")}) ${money(l.unitCents * l.qty)}${l.salePercent ? ` (${l.salePercent}% off sale)` : ""}</li>`).join("")}${memberOff > 0 ? `<li>Member discount (${MEMBER_DISCOUNT_PERCENT}%) -${money(memberOff)}</li>` : ""}</ul>${tickets.length ? `<p>Your tickets (show the QR code at the door):</p><ul>${tickets.map((t) => `<li><a href="${request.nextUrl.origin}/ticket/${t.code}">${t.eventName.replace(/[<>&]/g, "")}, ${t.variantLabel.replace(/[<>&]/g, "")}</a></li>`).join("")}</ul>` : ""}<p>Total ${money(order.totalCents)}. ${order.payMode === "online" ? `Pay it here: <a href="${payUrl}">${payUrl}</a>${order.buyer.memberId ? " (or from My Fees)" : ""}.` : "Pay when you collect it or at the door."}</p>`,
  }).catch(() => undefined);
  return NextResponse.json({ order: { orderId: order.orderId, status: order.status, payMode: order.payMode, totalCents: order.totalCents, gstCents: order.gstCents, lines: order.lines, paymentId: order.paymentId, tickets: tickets.map((t) => ({ code: t.code, label: `${t.eventName}, ${t.variantLabel}` })), payUrl: order.payMode === "online" ? payUrl : undefined } }, { status: 201 });
}
