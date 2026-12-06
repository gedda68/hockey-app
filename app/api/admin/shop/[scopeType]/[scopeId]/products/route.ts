// /api/admin/shop/{club|association}/{id}/products
//   GET           every product, with what has sold and what is left
//   POST          add a product        PUT ?productId=  change one        DELETE ?productId=  switch off (kept for past orders)
import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { financeScope } from "@/lib/finance/server";
import { cleanMainLabel, cleanSections } from "@/lib/public/clubSiteMenu";
import { validProduct } from "@/lib/shop/rules";
import { clean, IMAGES, PRODUCTS, stockFor, syncStock, type Scope } from "@/lib/shop/server";
import type { Db } from "mongodb";

/** Photos on a product have to be ones this organisation uploaded. */
async function ownImages<T extends { images: { imageId: string }[] }>(db: Db, scope: Scope, v: T): Promise<T> {
  const ids = v.images.map((i) => i.imageId);
  const own = ids.length ? new Set((await db.collection(IMAGES).find({ imageId: { $in: ids }, scopeType: scope.type, scopeId: scope.id }, { projection: { imageId: 1 } }).toArray()).map((d) => String(d.imageId))) : new Set<string>();
  return { ...v, images: v.images.filter((i) => own.has(i.imageId)) };
}

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const rows = clean(await f.db.collection(PRODUCTS).find({ scopeType: f.scope.type, scopeId: f.scope.id }).sort({ createdAt: -1 }).limit(500).toArray());
  const stock = await stockFor(f.db, rows.map((r) => String(r.productId)));
  // The shop buttons on the club website (Shop, Men's kit, ...) an item can be shown under. Only clubs have them.
  let pages: { id: string; label: string }[] = [];
  if (f.scope.type === "club") {
    const row = await f.db.collection("club_site_pages").findOne({ clubId: f.scope.id, kind: "builtin", key: "shop" }, { projection: { mainLabel: 1, sections: 1 } });
    const secs = cleanSections(row?.sections);
    if (secs.length) pages = [{ id: "main", label: cleanMainLabel(row?.mainLabel) || "Shop" }, ...secs.map((s) => ({ id: s.id, label: s.label }))];
  }
  return NextResponse.json({ pages, products: rows.map((p) => ({ ...p, variants: (p.variants as { variantId: string }[]).map((v) => ({ ...v, sold: stock.get(`${p.productId}|${v.variantId}`)?.sold ?? null, remaining: stock.get(`${p.productId}|${v.variantId}`)?.remaining ?? null })) })) });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "POST");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const c = validProduct((await request.json().catch(() => ({}))) as Record<string, unknown>);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  const doc = { productId: `prod-${uuidv4()}`, scopeType: f.scope.type, scopeId: f.scope.id, ...(await ownImages(f.db, f.scope, c.value)), createdAt: new Date().toISOString(), createdBy: f.userId };
  await f.db.collection(PRODUCTS).insertOne(doc);
  await syncStock(f.db, doc);
  return NextResponse.json({ product: doc }, { status: 201 });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "PUT");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const productId = request.nextUrl.searchParams.get("productId") ?? "";
  const c = validProduct((await request.json().catch(() => ({}))) as Record<string, unknown>);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  const r = await f.db.collection(PRODUCTS).updateOne({ productId, scopeType: f.scope.type, scopeId: f.scope.id }, { $set: { ...(await ownImages(f.db, f.scope, c.value)), updatedAt: new Date().toISOString(), updatedBy: f.userId }, ...(c.value.pageIds ? {} : { $unset: { pageIds: "" } }) });
  if (!r.matchedCount) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  await syncStock(f.db, { productId, variants: c.value.variants });
  return NextResponse.json({ ok: true });
}

async function DELETE_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "DELETE");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const productId = request.nextUrl.searchParams.get("productId") ?? "";
  const r = await f.db.collection(PRODUCTS).updateOne({ productId, scopeType: f.scope.type, scopeId: f.scope.id }, { $set: { active: false, updatedAt: new Date().toISOString(), updatedBy: f.userId } });
  if (!r.matchedCount) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export const POST = auditedRoute(POST_handler);
export const PUT = auditedRoute(PUT_handler);
export const DELETE = auditedRoute(DELETE_handler);
