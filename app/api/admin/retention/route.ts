// GET /api/admin/retention — the retention schedule (what is kept, for how long, and how it is cleared). Read only.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { RETENTION_RULES, HOW_LABEL } from "@/lib/retention/schedule";

const ALLOWED = ["super-admin", "association-admin", "club-admin", "registrar"];

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!ALLOWED.includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json({ rules: RETENTION_RULES, how: HOW_LABEL });
}
