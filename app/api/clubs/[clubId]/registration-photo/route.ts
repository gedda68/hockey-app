// POST /api/clubs/{clubId}/registration-photo   public: a new member's photo during sign-up (multipart "file").
// Only real JPEG, PNG or WebP images up to 5 MB. Saved with the other member photos (signed-in people only can view it).
import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import { join } from "path";
import { rateLimitResponse } from "@/lib/rateLimit";
import { extensionFor, sniffPublicFile } from "@/lib/uploads/safeUpload";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: NextRequest) {
  const limited = rateLimitResponse(request, "registration-photo");
  if (limited) return limited;
  try {
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "No photo provided" }, { status: 400 });
    if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "That photo is too large (5 MB at most)." }, { status: 400 });
    const buffer = Buffer.from(await file.arrayBuffer());
    const real = sniffPublicFile(buffer);
    if (!real || !IMAGE_TYPES.has(real)) return NextResponse.json({ error: "Please choose a JPEG, PNG or WebP photo." }, { status: 400 });
    const dir = join(process.cwd(), "public", "uploads", "players");
    await mkdir(dir, { recursive: true });
    const name = `reg-${Date.now()}-${Math.random().toString(36).slice(2, 11)}.${extensionFor(real)}`;
    await writeFile(join(dir, name), buffer);
    return NextResponse.json({ url: `/uploads/players/${name}` });
  } catch (e) {
    console.error("registration photo upload error:", e);
    return NextResponse.json({ error: "Couldn't upload the photo. Please try again." }, { status: 500 });
  }
}
