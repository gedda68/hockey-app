// GET: how long a signed-in person may be idle before being signed out (minutes). Public: the page needs it
// before it knows anything else.
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getAuthSettings, DEFAULT_AUTH_SETTINGS } from "@/lib/auth/authSettings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const s = await getAuthSettings(await getDatabase());
    return NextResponse.json({ idleMinutes: s.idleMinutes });
  } catch {
    return NextResponse.json({ idleMinutes: DEFAULT_AUTH_SETTINGS.idleMinutes });
  }
}
