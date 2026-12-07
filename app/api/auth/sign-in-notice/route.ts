// GET /api/auth/sign-in-notice — when this login last signed in before now, and a warning if the current
// sign-in is from a device or country it hasn't used before. Shown once per sign-in by the page.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getDatabase } from "@/lib/mongodb";
import { signInNoticeFor } from "@/lib/auth/signInHistory";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  try {
    return NextResponse.json(await signInNoticeFor(await getDatabase(), session.userId));
  } catch {
    return NextResponse.json({ previous: null, warning: null });
  }
}
