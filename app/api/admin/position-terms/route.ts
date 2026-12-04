/** GET /api/admin/position-terms?roleKey=… — who held each position, from when to when, how elected and why it ended (non-confidential). */
import { NextRequest, NextResponse } from "next/server";
import { managerContext, POSITION_TERMS } from "@/lib/meetings/server";

export async function GET(request: NextRequest) {
  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const roleKey = request.nextUrl.searchParams.get("roleKey");
    const rows = await c.db.collection(POSITION_TERMS).find(
      { orgType: c.org.orgType, orgId: c.org.orgId, ...(roleKey ? { roleKey } : {}) },
      { projection: { _id: 0, disciplinaryRecordId: 0 } },
    ).sort({ startDate: -1 }).limit(500).toArray();
    return NextResponse.json({ terms: rows });
  } catch (e) {
    console.error("position terms error:", e);
    return NextResponse.json({ error: "Failed to load history" }, { status: 500 });
  }
}
