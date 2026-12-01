// GET /api/public/shop-images/{imageId}   a product photo.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { IMAGES } from "@/lib/shop/server";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ imageId: string }> }) {
  const { imageId } = await params;
  if (!/^img-[A-Za-z0-9_-]{6,40}$/.test(imageId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const d = await (await getDatabase()).collection(IMAGES).findOne({ imageId });
  if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const raw = d.data as { buffer?: Uint8Array } | Uint8Array;
  const bytes = raw instanceof Uint8Array ? raw : (raw as { buffer: Uint8Array }).buffer;
  return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": String(d.contentType), "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
}
