// app/api/admin/relationship-types/route.ts
// The relationship types now live in the one list store (Configuration → Lists). This older endpoint only reads them, in its
// old shape, for the screens that still call it; add, change and remove happen in Configuration → Lists.

import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission } from "@/lib/auth/middleware";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { activeOnly, listItemsFor } from "@/lib/registration/listCompat";

export async function GET(request: NextRequest) {
  try {
    const { response: authRes } = await requirePermission(request, "system.settings");
    if (authRes) return authRes;
    const sp = new URL(request.url).searchParams;
    const db = (await clientPromise).db(dbName());
    let rows = await listItemsFor(db, "relationship", sp.get("clubId"));
    if (sp.get("activeOnly") === "true") rows = activeOnly(rows);
    const out = rows.map((r, i) => ({ relationshipId: r.id, id: r.id, name: r.name, description: r.description ?? "", isActive: r.isActive, displayOrder: i + 1 }));
    return NextResponse.json({ relationshipTypes: out, count: out.length });
  } catch (error: unknown) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

const moved = async () => NextResponse.json({ error: "This list is now managed in Configuration → Lists." }, { status: 410 });
export const POST = auditedRoute(moved);
export const PUT = auditedRoute(moved);
export const DELETE = auditedRoute(moved);
