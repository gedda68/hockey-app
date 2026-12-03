// GET /uploads/<news|events>/… — serves files that were uploaded after the server started.
// Next.js serves public/ files itself, but only those that existed when it started (always in production, and
// sometimes in development). This route is the fallback for anything it misses. Public by design: these folders
// hold content shown on the public site (news pictures, event documents).

import { readFile } from "fs/promises";
import path from "path";
import { TYPES, resolveUpload } from "@/lib/uploads/publicUpload";
import { NextRequest, NextResponse } from "next/server";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;
  const file = resolveUpload(segments.map((s) => decodeURIComponent(s)));
  if (!file) return new NextResponse("Not found", { status: 404 });
  try {
    const data = await readFile(file);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": TYPES[path.extname(file).toLowerCase()],
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
