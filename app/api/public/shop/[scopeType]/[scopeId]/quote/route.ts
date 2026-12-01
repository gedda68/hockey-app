// POST /api/public/shop/{club|association}/{id}/quote   { lines, address: { state, postcode } }   the postage for these items.
import { NextRequest, NextResponse } from "next/server";
import { rateLimitResponse } from "@/lib/rateLimit";
import { orderWeight } from "@/lib/shop/rules";
import { dbOf, loadProducts, shippingFor, type Scope } from "@/lib/shop/server";

export async function POST(request: NextRequest, { params }: { params: Promise<{ scopeType: string; scopeId: string }> }) {
  const limited = rateLimitResponse(request, "shop-quote");
  if (limited) return limited;
  const { scopeType, scopeId } = await params;
  if (scopeType !== "club" && scopeType !== "association") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const scope: Scope = { type: scopeType, id: decodeURIComponent(scopeId) };
  const b = (await request.json().catch(() => ({}))) as { lines?: { productId?: string; qty?: number }[]; address?: { state?: string; postcode?: string } };
  const lines = (Array.isArray(b.lines) ? b.lines : []).map((l) => ({ productId: String(l?.productId ?? ""), qty: Number(l?.qty) }));
  const state = String(b.address?.state ?? "").trim().toUpperCase(), postcode = String(b.address?.postcode ?? "").trim();
  if (!state || !/^\d{4}$/.test(postcode)) return NextResponse.json({ error: "Enter your state and a 4-digit postcode." }, { status: 400 });
  const db = await dbOf();
  const products = await loadProducts(db, scope, [...new Set(lines.map((l) => l.productId))]);
  const q = await shippingFor(db, scope, orderWeight(lines, products), { state, postcode });
  if (!q.ok) return NextResponse.json({ error: q.error }, { status: 400 });
  const flat = Math.max(0, ...[...products.values()].filter((p) => lines.some((l) => l.productId === p.productId)).map((p) => p.shippingCents));
  return NextResponse.json({ shippingCents: q.cents ?? flat });
}
