// POST /api/admin/shop/{club|association}/{id}/images   multipart "file"   upload a product photo; returns { imageId }
// Photos are kept in the database (so they work on any host) and served from /api/public/shop-images/{imageId}.
import { NextRequest, NextResponse } from "next/server";
import { Binary } from "mongodb";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { financeScope } from "@/lib/finance/server";
import { IMAGES } from "@/lib/shop/server";
import { sniffPublicFile } from "@/lib/uploads/safeUpload";

const MAX = 3 * 1024 * 1024;

async function POST_handler(request: NextRequest, ctx: { params: Promise<{ scopeType: string; scopeId: string }> }) {
  const denied = await areaGuard("fees", "POST");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a photo." }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: "That photo is over 3 MB. Choose a smaller one." }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  const type = sniffPublicFile(buf);
  if (!type || !type.startsWith("image/")) return NextResponse.json({ error: "Photos must be JPEG, PNG, GIF or WebP images." }, { status: 400 });
  const imageId = `img-${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
  await f.db.collection(IMAGES).insertOne({ imageId, scopeType: f.scope.type, scopeId: f.scope.id, contentType: type, size: buf.length, data: new Binary(buf), createdAt: new Date().toISOString(), createdBy: f.userId });
  return NextResponse.json({ imageId, url: `/api/public/shop-images/${imageId}` }, { status: 201 });
}
export const POST = auditedRoute(POST_handler);
