// GET /api/public/shop/{club|association}/{id}
// What is on sale: products that are switched on and not yet closed, with sizes/tickets (and what's left) and prices.
import { NextRequest, NextResponse } from "next/server";
import { clean, dbOf, isMemberOf, PRODUCTS, sessionOrNull, stockFor, type Scope } from "@/lib/shop/server";
import { windowState, type Product } from "@/lib/shop/rules";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ scopeType: string; scopeId: string }> }) {
  const { scopeType, scopeId } = await params;
  if (scopeType !== "club" && scopeType !== "association") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const scope: Scope = { type: scopeType, id: decodeURIComponent(scopeId) };
  const db = await dbOf();
  const org = scope.type === "club" ? await db.collection("clubs").findOne({ id: scope.id }, { projection: { name: 1 } }) : await db.collection("associations").findOne({ associationId: scope.id }, { projection: { name: 1 } });
  if (!org) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const now = new Date();
  const products = (clean(await db.collection(PRODUCTS).find({ scopeType: scope.type, scopeId: scope.id, active: true }).limit(200).toArray()) as unknown as Product[]).filter((p) => windowState(p, now) !== "closed");
  const stock = await stockFor(db, products.map((p) => p.productId));
  const session = await sessionOrNull();
  return NextResponse.json({
    name: String(org.name ?? scope.id), viewer: { signedIn: !!session?.memberId, isMember: await isMemberOf(db, session, scope) },
    products: products.map((p) => ({ ...p, state: windowState(p, now), variants: p.variants.map((v) => ({ ...v, remaining: v.limit === null ? null : stock.get(`${p.productId}|${v.variantId}`)?.remaining ?? 0 })) })),
  });
}
