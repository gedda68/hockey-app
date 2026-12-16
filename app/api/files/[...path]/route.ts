/**
 * GET /api/files/<path> — serves private files (member photos and documents).
 * Signed-in people can open them. Signed-out visitors can only open a photo its member has agreed to show publicly
 * (photo consent given and not a protected member); anything else is refused. Nothing here is listed or guessable.
 */
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getDatabase } from "@/lib/mongodb";
import { memberPhotoIfConsented } from "@/lib/data/matchPlayers";
import { PRIVATE_PREFIX, privateKey, readPrivate } from "@/lib/uploads/storage";
import { sniffPublicFile } from "@/lib/uploads/safeUpload";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;
  const ref = `${PRIVATE_PREFIX}${segments.map((s) => decodeURIComponent(s)).join("/")}`;
  if (!privateKey(ref)) return new NextResponse("Not found", { status: 404 });

  const session = await getSession();
  let cache = "private, max-age=300";
  if (!session) {
    const db = await getDatabase();
    const owner = await db.collection("members").findOne(
      { "personalInfo.photoUrl": ref },
      { projection: { personalInfo: 1, consents: 1, preferences: 1, privacy: 1 } },
    );
    if (!owner || memberPhotoIfConsented(owner) !== ref) return new NextResponse("Sign in to see this file", { status: 401 });
    cache = "public, max-age=300";
  }

  const file = await readPrivate(ref);
  if (!file) return new NextResponse("Not found", { status: 404 });
  // The type comes from the file's own bytes, never from what was claimed.
  const real = sniffPublicFile(file.data);
  return new NextResponse(file.data as unknown as BodyInit, {
    headers: {
      "Content-Type": real ?? "application/octet-stream",
      "Cache-Control": cache,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
