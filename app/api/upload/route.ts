// app/api/upload/route.ts
// Simple file upload endpoint - works immediately without external services

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/middleware";
import { storeFile } from "@/lib/uploads/storage";
import { safeStem, sniffPublicFile, extensionFor } from "@/lib/uploads/safeUpload";

export async function POST(request: NextRequest) {
  // Uploads are only for signed-in users.
  const { response: authRes } = await requireAuth(request);
  if (authRes) return authRes;

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // Validate file size (10MB max)
    const maxSize = 10 * 1024 * 1024;
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: "File too large (max 10MB)" },
        { status: 400 },
      );
    }

    // Check the real type from the file's own bytes (not the browser's claim or the file name)
    const buffer = Buffer.from(await file.arrayBuffer());
    const real = sniffPublicFile(buffer);
    if (!real) {
      return NextResponse.json(
        { error: "Invalid file type. Only JPEG, PNG, GIF, WebP images and PDFs allowed." },
        { status: 400 },
      );
    }

    // Unique filename with our own extension from the real type
    const randomString = Math.random().toString(36).substring(2, 11);
    const filename = `${Date.now()}-${randomString}-${safeStem(file.name)}.${extensionFor(real)}`;
    const url = await storeFile(`uploads/players/${filename}`, buffer, real);

    return NextResponse.json({
      url,
      filename: file.name,
      size: file.size,
      type: real,
    });
  } catch (error: unknown) {
    console.error("❌ Upload error:", error);
    return NextResponse.json(
      {
        error:
          (error instanceof Error ? error.message : String(error)) ||
          "Upload failed",
      },
      { status: 500 },
    );
  }
}

// Optional: GET endpoint to list uploaded files
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const playerId = searchParams.get("playerId");

    // This would list files for a specific player
    // For now, just return success
    return NextResponse.json({
      message: "Upload endpoint ready",
      maxSize: "10MB",
      allowedTypes: ["image/*", "application/pdf"],
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
