/** GET /api/admin/disciplinary/disclosures — the log of every release of a record. President and Secretary only. */
import { NextResponse } from "next/server";
import { registerContext, logRead, DISCLOSURES } from "@/lib/meetings/register";

export async function GET() {
  try {
    const c = await registerContext();
    if ("error" in c) return c.error;
    if (!c.canDisclose) return NextResponse.json({ error: "Only the President or Secretary may see the disclosure log" }, { status: 403 });
    const rows = await c.db.collection(DISCLOSURES).find({ orgType: c.org.orgType, orgId: c.org.orgId }, { projection: { _id: 0 } }).sort({ date: -1 }).limit(500).toArray();
    await logRead(c.db, { me: c.me, name: c.session.name }, c.org, `disclosure log (${rows.length})`);
    return NextResponse.json({ disclosures: rows });
  } catch (e) {
    console.error("disclosures error:", e);
    return NextResponse.json({ error: "Failed to load the log" }, { status: 500 });
  }
}
