// GET /api/admin/audit?associationId=&clubId=&entityType=&actor=&from=&to=&before=&limit=
// The change history: who changed what, when, in which organisation. Scoped to the caller (see historyQuery).

import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requireAnyPermission } from "@/lib/auth/middleware";
import { userCanAccessAssociationResource, userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";
import { buildHistoryFilter } from "@/lib/audit/historyQuery";

export async function GET(request: NextRequest) {
  const { response } = await requireAnyPermission(request, ["system.manage", "association.view", "club.view"]);
  if (response) return response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const sp = new URL(request.url).searchParams;
  const db = await getDatabase();
  const built = await buildHistoryFilter(
    { role: session.role, associationId: session.associationId, clubId: session.clubId },
    {
      associationId: sp.get("associationId")?.trim() || undefined,
      clubId: sp.get("clubId")?.trim() || undefined,
      entityType: sp.get("entityType")?.trim() || undefined,
      actor: sp.get("actor")?.trim() || undefined,
      from: sp.get("from")?.trim() || undefined,
      to: sp.get("to")?.trim() || undefined,
      before: sp.get("before")?.trim() || undefined,
    },
    {
      associationOk: (id) => userCanAccessAssociationResource(session, id),
      clubOk: (id) => userCanAccessClubResource(session, id),
      clubsOfAssociation: async (id) =>
        (await db.collection("clubs").find({ parentAssociationId: id }).project({ id: 1 }).toArray()).map((c) => String(c.id)),
    },
  );
  if (!built.ok) return NextResponse.json({ error: built.error }, { status: built.status });

  const limit = Math.min(Math.max(parseInt(sp.get("limit") ?? "50", 10) || 50, 1), 200);
  const rows = await db
    .collection("platform_audit_log")
    .find(built.filter, {
      // Before/after snapshots on older entries can hold personal data: only platform administrators see them.
      projection: session.role === "super-admin" ? { _id: 0 } : { _id: 0, before: 0, after: 0 },
    })
    .sort({ timestamp: -1 })
    .limit(limit + 1)
    .toArray();
  const more = rows.length > limit;
  const page = more ? rows.slice(0, limit) : rows;
  return NextResponse.json({ entries: page, next: more ? page[page.length - 1].timestamp : null });
}
