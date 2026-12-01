// GET /api/public/tickets/{code}   the ticket behind a QR code, and which wallets can hold it. The code is the credential.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { TICKETS, ORDERS } from "@/lib/shop/server";
import { walletSupport } from "@/lib/shop/tickets";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Za-z0-9_-]{22}$/.test(code)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = await getDatabase();
  const t = await db.collection(TICKETS).findOne({ code });
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const o = await db.collection(ORDERS).findOne({ orderId: t.orderId }, { projection: { status: 1 } });
  return NextResponse.json({ ticket: { code: t.code, eventName: t.eventName, eventDate: t.eventDate, eventPlace: t.eventPlace, variantLabel: t.variantLabel, tierLabel: t.tierLabel, holder: t.holder, status: t.status, orgName: t.orgName, paid: o?.status === "paid" || o?.status === "fulfilled", orderStatus: o?.status }, wallets: walletSupport() });
}
